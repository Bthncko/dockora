//! Sistem olayı algılayıcısı: Ses aygıtı bağlandı / ayrıldı.
//!
//! Eşleşmiş klasik Bluetooth ses aygıtları (`MajorClass == AudioVideo`) için
//! `BluetoothDevice::ConnectionStatusChanged` dinlenir; aygıt listesi bir
//! `DeviceWatcher` ile izlenir (başlangıçtaki ve sonradan eşleşen aygıtlar).
//! Başlangıç durumu kayıt sırasında okunur, kart yalnızca geçişte çıkar.
//! Pil (varsa) bağlanınca aygıt düğümünün `{104EA319-...} 2` özelliğinden
//! (cfgmgr32) okunur; okunamazsa çubuk gösterilmez.

use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::Duration;

use tauri::AppHandle;
use windows::Devices::Bluetooth::{BluetoothConnectionStatus, BluetoothDevice};
use windows::Devices::Enumeration::{DeviceInformation, DeviceWatcher};
use windows::Foundation::TypedEventHandler;
use windows::Win32::Devices::DeviceAndDriverInstallation::{
    CM_GETIDLIST_FILTER_ENUMERATOR, CM_Get_DevNode_PropertyW, CM_Get_Device_ID_List_SizeW,
    CM_Get_Device_ID_ListW, CM_LOCATE_DEVNODE_NORMAL, CM_Locate_DevNodeW, CR_SUCCESS,
};
use windows::Win32::Devices::Properties::DEVPROPTYPE;
use windows::Win32::Foundation::DEVPROPKEY;
use windows::core::{GUID, HSTRING, IInspectable, PCWSTR};

use super::{Card, Kind};

/// Klasik Bluetooth ses aygıtı sınıfı (Class of Device ana sınıfı: AudioVideo).
const MAJOR_CLASS_AUDIO: i32 = 4;
/// Pil yüzdesi özelliği (DEVPKEY, pid 2: 0-100, bayt).
const BATTERY_KEY: DEVPROPKEY = DEVPROPKEY {
    fmtid: GUID::from_u128(0x104EA319_6EE2_4701_BD47_8DDBF425BBE5),
    pid: 2,
};

enum Msg {
    /// Eşleşmiş aygıt göründü (kimlik).
    Added(String),
    /// Bağlantı durumu değişti (kimlik, bağlı mı).
    Changed(String, bool),
    Stop,
}

static TX: Mutex<Option<Sender<Msg>>> = Mutex::new(None);

/// `flyouts.system.<tür>` açılınca çağrılır (aynı tür için üst üste çağrılmaz).
/// Hızlı dönmeli: kendi iş parçacığını / aboneliğini kurar.
pub fn start(_app: &AppHandle) {
    let (tx, rx) = mpsc::channel();
    *TX.lock().unwrap_or_else(|e| e.into_inner()) = Some(tx.clone());
    let app = _app.clone();
    let spawned = std::thread::Builder::new()
        .name("sys-bluetooth".into())
        .spawn(move || run(&app, tx, rx));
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

/// İzlenen aygıt: ad, son bilinen durum ve olay kaydı.
struct Tracked {
    device: BluetoothDevice,
    token: i64,
    name: String,
    address: u64,
    connected: bool,
}

fn run(app: &AppHandle, tx: Sender<Msg>, rx: Receiver<Msg>) {
    crate::win::com_mta();
    let watcher = make_watcher(&tx);
    let mut tracked: HashMap<String, Tracked> = HashMap::new();
    loop {
        match rx.recv_timeout(Duration::from_secs(3600)) {
            Ok(Msg::Added(id)) => {
                if !tracked.contains_key(&id)
                    && let Some(t) = track(&id, &tx)
                {
                    tracked.insert(id, t);
                }
            }
            Ok(Msg::Changed(id, connected)) => {
                let Some(t) = tracked.get_mut(&id) else {
                    continue;
                };
                if t.connected == connected {
                    continue;
                }
                t.connected = connected;
                let mut card = Card::new(Kind::Bluetooth, connected).detail(t.name.clone());
                if connected && let Some(level) = battery(t.address) {
                    card = card.level(level);
                }
                card.show(app);
            }
            Ok(Msg::Stop) | Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => {}
        }
    }
    if let Some((w, token)) = watcher {
        let _ = w.RemoveAdded(token);
        let _ = w.Stop();
    }
    for t in tracked.values() {
        let _ = t.device.RemoveConnectionStatusChanged(t.token);
    }
}

/// Eşleşmiş klasik aygıtları izleyen gözlemci (ilk `Added` olayları mevcut aygıtlar).
fn make_watcher(tx: &Sender<Msg>) -> Option<(DeviceWatcher, i64)> {
    let selector = BluetoothDevice::GetDeviceSelectorFromPairingState(true).ok()?;
    let watcher = DeviceInformation::CreateWatcherAqsFilter(&selector).ok()?;
    let tx = tx.clone();
    let token = watcher
        .Added(&TypedEventHandler::<DeviceWatcher, DeviceInformation>::new(
            move |_, info| {
                if let Some(id) = info.as_ref().and_then(|i| i.Id().ok()) {
                    let _ = tx.send(Msg::Added(id.to_string()));
                }
                Ok(())
            },
        ))
        .ok()?;
    watcher.Start().ok()?;
    Some((watcher, token))
}

/// Ses aygıtıysa durum değişimini dinlemeye başlar; başlangıç durumu kayda geçer.
fn track(id: &str, tx: &Sender<Msg>) -> Option<Tracked> {
    let device = BluetoothDevice::FromIdAsync(&HSTRING::from(id))
        .ok()?
        .join()
        .ok()?;
    let major = device.ClassOfDevice().ok()?.MajorClass().ok()?.0;
    if major != MAJOR_CLASS_AUDIO {
        return None;
    }
    let name = device.Name().ok()?.to_string();
    if name.is_empty() {
        return None;
    }
    let connected = device.ConnectionStatus().ok()? == BluetoothConnectionStatus::Connected;
    let tx = tx.clone();
    let id = id.to_string();
    let token = device
        .ConnectionStatusChanged(&TypedEventHandler::<BluetoothDevice, IInspectable>::new(
            move |sender, _| {
                if let Some(d) = sender.as_ref() {
                    let up = d.ConnectionStatus() == Ok(BluetoothConnectionStatus::Connected);
                    let _ = tx.send(Msg::Changed(id.clone(), up));
                }
                Ok(())
            },
        ))
        .ok()?;
    let address = device.BluetoothAddress().ok()?;
    Some(Tracked {
        device,
        token,
        name,
        address,
        connected,
    })
}

/// Pil yüzdesi (1-100); özellik yoksa ya da geçersizse `None`. Bağlantıdan hemen
/// sonra dolmayabilir: kısa aralıklarla birkaç kez denenir.
fn battery(address: u64) -> Option<u8> {
    for attempt in 0..3 {
        if attempt > 0 {
            std::thread::sleep(Duration::from_millis(500));
        }
        if let Some(v) = read_battery(address).and_then(valid_level) {
            return Some(v);
        }
    }
    None
}

/// Aygıtın `BTHENUM\DEV_<adres>` düğümlerinden pil özelliğini okur.
fn read_battery(address: u64) -> Option<u8> {
    let filter = crate::win::wide("BTHENUM");
    let mut len = 0u32;
    unsafe {
        if CM_Get_Device_ID_List_SizeW(
            &mut len,
            PCWSTR(filter.as_ptr()),
            CM_GETIDLIST_FILTER_ENUMERATOR,
        ) != CR_SUCCESS
        {
            return None;
        }
    }
    let mut buf = vec![0u16; len as usize];
    unsafe {
        if CM_Get_Device_ID_ListW(
            PCWSTR(filter.as_ptr()),
            &mut buf,
            CM_GETIDLIST_FILTER_ENUMERATOR,
        ) != CR_SUCCESS
        {
            return None;
        }
    }
    for instance in multi_sz(&buf)
        .into_iter()
        .filter(|i| instance_matches(i, address))
    {
        let wide = crate::win::wide(&instance);
        let mut node = 0u32;
        let found = unsafe {
            CM_Locate_DevNodeW(&mut node, PCWSTR(wide.as_ptr()), CM_LOCATE_DEVNODE_NORMAL)
        };
        if found != CR_SUCCESS {
            continue;
        }
        let mut kind = DEVPROPTYPE::default();
        let mut value = [0u8; 4];
        let mut size = value.len() as u32;
        let got = unsafe {
            CM_Get_DevNode_PropertyW(
                node,
                &BATTERY_KEY,
                &mut kind,
                Some(value.as_mut_ptr()),
                &mut size,
                0,
            )
        };
        // DEVPROP_TYPE_BYTE = 3: tek bayt.
        if got == CR_SUCCESS && kind.0 == 3 && size == 1 {
            return Some(value[0]);
        }
    }
    None
}

/// Sıfırla ayrılmış, çift sıfırla biten dize listesini ayırır.
fn multi_sz(buf: &[u16]) -> Vec<String> {
    buf.split(|c| *c == 0)
        .filter(|s| !s.is_empty())
        .map(String::from_utf16_lossy)
        .collect()
}

/// `BTHENUM\DEV_7415F56A6359\...` düğümü bu adresin aygıtı mı.
fn instance_matches(instance: &str, address: u64) -> bool {
    let tag = format!("DEV_{address:012X}");
    instance.to_ascii_uppercase().contains(&tag)
}

/// Pil değeri güvenilir mi: 1-100 arası (0 / yok sayılır).
fn valid_level(v: u8) -> Option<u8> {
    (1..=100).contains(&v).then_some(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn multi_sz_splits_instances() {
        let raw: Vec<u16> = "BTHENUM\\DEV_A\\1\0BTHENUM\\DEV_B\\2\0\0"
            .encode_utf16()
            .collect();
        assert_eq!(multi_sz(&raw), ["BTHENUM\\DEV_A\\1", "BTHENUM\\DEV_B\\2"]);
        assert!(multi_sz(&[0, 0]).is_empty());
    }

    #[test]
    fn instance_is_matched_by_address() {
        let addr = 0x7415F56A6359u64;
        assert!(instance_matches(
            r"BTHENUM\DEV_7415F56A6359\8&2A&0&BLUETOOTHDEVICE_7415F56A6359",
            addr
        ));
        assert!(instance_matches(r"bthenum\dev_7415f56a6359\x", addr));
        assert!(!instance_matches(r"BTHENUM\DEV_000000000001\x", addr));
        assert!(!instance_matches(
            r"BTHENUM\{0000110B-0000-1000-8000-00805F9B34FB}_VID&0001\x",
            addr
        ));
    }

    #[test]
    fn battery_level_validation() {
        assert_eq!(valid_level(0), None);
        assert_eq!(valid_level(64), Some(64));
        assert_eq!(valid_level(100), Some(100));
        assert_eq!(valid_level(101), None);
        assert_eq!(valid_level(255), None);
    }
}
