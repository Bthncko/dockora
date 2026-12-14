//! Sistem olayı algılayıcısı: Depolama aygıtı takıldı / çıkarıldı.
//!
//! `CM_Register_Notification` ile `GUID_DEVINTERFACE_VOLUME` arayüz gelişi /
//! kalkışı dinlenir (pencere gerekmez). Olay gelince kısa bir gecikmeyle (harf
//! ataması geç olur) "hazır çıkarılabilir sürücüler" kümesi yeniden hesaplanır
//! ve öncekiyle farkı kart olur. Çıkarılabilir = `DRIVE_REMOVABLE` ya da USB
//! veriyolundaki sabit sürücü (harici SSD). Ortamı olmayan (boş kart okuyucu)
//! sürücü, birim bilgisi okunamadığı için sayılmaz.

use std::collections::BTreeMap;
use std::ffi::c_void;
use std::sync::Mutex;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::Duration;

use tauri::AppHandle;
use windows::Win32::Devices::DeviceAndDriverInstallation::{
    CM_NOTIFY_ACTION, CM_NOTIFY_EVENT_DATA, CM_NOTIFY_FILTER, CM_NOTIFY_FILTER_0,
    CM_NOTIFY_FILTER_0_0, CM_NOTIFY_FILTER_TYPE_DEVICEINTERFACE, CM_Register_Notification,
    CM_Unregister_Notification, CR_SUCCESS, HCMNOTIFICATION,
};
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Storage::FileSystem::{
    CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, GetDriveTypeW, GetLogicalDrives,
    GetVolumeInformationW, OPEN_EXISTING,
};
use windows::Win32::System::IO::DeviceIoControl;
use windows::Win32::System::Ioctl::{
    IOCTL_STORAGE_QUERY_PROPERTY, PropertyStandardQuery, STORAGE_DEVICE_DESCRIPTOR,
    STORAGE_PROPERTY_QUERY, StorageDeviceProperty,
};
use windows::core::{GUID, PCWSTR};

use super::{Card, Kind};

/// GUID_DEVINTERFACE_VOLUME.
const VOLUME_GUID: GUID = GUID::from_u128(0x53f5630d_b6bf_11d0_94f2_00a0c91efb8b);
const ARRIVAL: i32 = 0; // CM_NOTIFY_ACTION_DEVICEINTERFACEARRIVAL
const REMOVAL: i32 = 1; // CM_NOTIFY_ACTION_DEVICEINTERFACEREMOVAL
const DRIVE_REMOVABLE: u32 = 2;
const DRIVE_FIXED: u32 = 3;
/// STORAGE_BUS_TYPE: BusTypeUsb.
const BUS_USB: i32 = 7;

/// Sürücü listesi: (harf, etiket).
type Drives = Vec<(char, String)>;

enum Msg {
    Changed,
    Stop,
}

static TX: Mutex<Option<Sender<Msg>>> = Mutex::new(None);

/// `flyouts.system.<tür>` açılınca çağrılır (aynı tür için üst üste çağrılmaz).
/// Hızlı dönmeli: kendi iş parçacığını / aboneliğini kurar.
pub fn start(app: &AppHandle) {
    let (tx, rx) = mpsc::channel();
    *TX.lock().unwrap_or_else(|e| e.into_inner()) = Some(tx);
    let app = app.clone();
    let spawned = std::thread::Builder::new()
        .name("sys-usb".into())
        .spawn(move || run(&app, rx));
    if spawned.is_err() {
        TX.lock().unwrap_or_else(|e| e.into_inner()).take();
    }
}

/// Ayar kapanınca çağrılır: iş parçacığını / aboneliği bırak.
pub fn stop() {
    if let Some(tx) = TX.lock().unwrap_or_else(|e| e.into_inner()).take() {
        let _ = tx.send(Msg::Stop);
    }
}

/// Sistem iş parçacığında çalışır: yalnızca kanala yazar.
unsafe extern "system" fn on_volume(
    _notify: HCMNOTIFICATION,
    _context: *const c_void,
    action: CM_NOTIFY_ACTION,
    _data: *const CM_NOTIFY_EVENT_DATA,
    _size: u32,
) -> u32 {
    if (action.0 == ARRIVAL || action.0 == REMOVAL)
        && let Some(tx) = TX.lock().unwrap_or_else(|e| e.into_inner()).as_ref()
    {
        let _ = tx.send(Msg::Changed);
    }
    0 // ERROR_SUCCESS
}

fn run(app: &AppHandle, rx: Receiver<Msg>) {
    let filter = CM_NOTIFY_FILTER {
        cbSize: size_of::<CM_NOTIFY_FILTER>() as u32,
        Flags: 0,
        FilterType: CM_NOTIFY_FILTER_TYPE_DEVICEINTERFACE,
        Reserved: 0,
        u: CM_NOTIFY_FILTER_0 {
            DeviceInterface: CM_NOTIFY_FILTER_0_0 {
                ClassGuid: VOLUME_GUID,
            },
        },
    };
    let mut handle = HCMNOTIFICATION::default();
    let registered =
        unsafe { CM_Register_Notification(&filter, None, Some(on_volume), &mut handle) };
    if registered != CR_SUCCESS {
        return;
    }
    // Başlangıç durumu: kart yalnızca bundan sonraki farklarda çıkar.
    let mut known = ready_drives();
    while let Ok(Msg::Changed) = rx.recv() {
        // Harf ataması / kaldırması geç olur: fark görünene dek (en çok ~3 sn) dene.
        let mut stop = false;
        for _ in 0..6 {
            match rx.recv_timeout(Duration::from_millis(500)) {
                Ok(Msg::Stop) | Err(RecvTimeoutError::Disconnected) => {
                    stop = true;
                    break;
                }
                Ok(Msg::Changed) | Err(RecvTimeoutError::Timeout) => {}
            }
            let now = ready_drives();
            let (added, removed) = diff_drives(&known, &now);
            if added.is_empty() && removed.is_empty() {
                continue;
            }
            for (letter, name) in &added {
                Card::new(Kind::Usb, true)
                    .detail(label(*letter, name))
                    .show(app);
            }
            for (letter, name) in &removed {
                Card::new(Kind::Usb, false)
                    .detail(label(*letter, name))
                    .show(app);
            }
            known = now;
            break;
        }
        if stop {
            break;
        }
    }
    unsafe {
        let _ = CM_Unregister_Notification(handle);
    }
}

/// "E: Yedek" (ad boşsa yalnızca "E:").
fn label(letter: char, name: &str) -> String {
    if name.trim().is_empty() {
        format!("{letter}:")
    } else {
        format!("{letter}: {name}")
    }
}

/// `GetLogicalDrives` bit maskesinden harfler (A = bit 0).
fn letters(mask: u32) -> Vec<char> {
    (0..26u8)
        .filter(|i| mask & (1 << i) != 0)
        .map(|i| (b'A' + i) as char)
        .collect()
}

/// (eklenenler, çıkarılanlar): eski kümede olmayıp yenide olanlar ve tersi.
/// Aynı harfte ad değişirse (takıp başka ortam) hem çıkarıldı hem eklendi sayılır.
fn diff_drives(old: &BTreeMap<char, String>, new: &BTreeMap<char, String>) -> (Drives, Drives) {
    let added = new
        .iter()
        .filter(|(l, n)| old.get(l) != Some(n))
        .map(|(l, n)| (*l, n.clone()))
        .collect();
    let removed = old
        .iter()
        .filter(|(l, n)| new.get(l) != Some(n))
        .map(|(l, n)| (*l, n.clone()))
        .collect();
    (added, removed)
}

/// Şu an hazır (ortamı takılı) çıkarılabilir sürücüler: harf -> etiket.
fn ready_drives() -> BTreeMap<char, String> {
    let mask = unsafe { GetLogicalDrives() };
    letters(mask)
        .into_iter()
        .filter(|l| is_removable(*l))
        .filter_map(|l| volume_label(l).map(|n| (l, n)))
        .collect()
}

fn root(letter: char) -> Vec<u16> {
    crate::win::wide(&format!("{letter}:\\"))
}

fn is_removable(letter: char) -> bool {
    let r = root(letter);
    match unsafe { GetDriveTypeW(PCWSTR(r.as_ptr())) } {
        DRIVE_REMOVABLE => true,
        DRIVE_FIXED => bus_type(letter) == Some(BUS_USB),
        _ => false,
    }
}

/// Sürücünün depolama veriyolu türü (`STORAGE_BUS_TYPE`); sorgulanamazsa `None`.
fn bus_type(letter: char) -> Option<i32> {
    let path = crate::win::wide(&format!(r"\\.\{letter}:"));
    // Erişim hakkı 0: yalnızca sorgu, sürücüye okuma / yazma yok.
    let h = unsafe {
        CreateFileW(
            PCWSTR(path.as_ptr()),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            Default::default(),
            None,
        )
    }
    .ok()?;
    let query = STORAGE_PROPERTY_QUERY {
        PropertyId: StorageDeviceProperty,
        QueryType: PropertyStandardQuery,
        AdditionalParameters: [0],
    };
    // 8 bayt hizalı arabellek (STORAGE_DEVICE_DESCRIPTOR + dizeler).
    let mut out = [0u64; 128];
    let mut got = 0u32;
    let ok = unsafe {
        DeviceIoControl(
            h,
            IOCTL_STORAGE_QUERY_PROPERTY,
            Some((&query as *const STORAGE_PROPERTY_QUERY).cast()),
            size_of::<STORAGE_PROPERTY_QUERY>() as u32,
            Some(out.as_mut_ptr().cast()),
            size_of_val(&out) as u32,
            Some(&mut got),
            None,
        )
    };
    unsafe {
        let _ = CloseHandle(h);
    }
    if ok.is_err() || (got as usize) < size_of::<STORAGE_DEVICE_DESCRIPTOR>() {
        return None;
    }
    // SAFETY: arabellek yeterince büyük ve hizalı, çekirdek doldurdu.
    let desc = unsafe { out.as_ptr().cast::<STORAGE_DEVICE_DESCRIPTOR>().read() };
    Some(desc.BusType.0)
}

/// Birim etiketi; ortam yoksa / okunamıyorsa `None` (boş etiket `Some("")`).
fn volume_label(letter: char) -> Option<String> {
    let r = root(letter);
    let mut name = [0u16; 261];
    unsafe {
        GetVolumeInformationW(PCWSTR(r.as_ptr()), Some(&mut name), None, None, None, None).ok()?;
    }
    let end = name.iter().position(|c| *c == 0).unwrap_or(name.len());
    Some(String::from_utf16_lossy(&name[..end]))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn map(items: &[(char, &str)]) -> BTreeMap<char, String> {
        items.iter().map(|(l, n)| (*l, n.to_string())).collect()
    }

    #[test]
    fn letters_from_mask() {
        assert_eq!(letters(0b1101), vec!['A', 'C', 'D']);
        assert_eq!(letters(1 << 25), vec!['Z']);
        assert!(letters(0).is_empty());
    }

    #[test]
    fn diff_detects_insert_and_removal() {
        let old = map(&[('E', "Yedek")]);
        let (a, r) = diff_drives(&old, &map(&[('E', "Yedek"), ('F', "Kart")]));
        assert_eq!((a, r), (vec![('F', "Kart".to_string())], vec![]));
        let (a, r) = diff_drives(&old, &map(&[]));
        assert_eq!((a, r), (vec![], vec![('E', "Yedek".to_string())]));
        let (a, r) = diff_drives(&old, &old);
        assert!(a.is_empty() && r.is_empty());
    }

    #[test]
    fn media_swap_in_same_slot_reports_both() {
        let (a, r) = diff_drives(&map(&[('G', "Kart1")]), &map(&[('G', "Kart2")]));
        assert_eq!(a, vec![('G', "Kart2".to_string())]);
        assert_eq!(r, vec![('G', "Kart1".to_string())]);
    }

    #[test]
    fn label_formats() {
        assert_eq!(label('E', "Yedek"), "E: Yedek");
        assert_eq!(label('F', ""), "F:");
    }
}
