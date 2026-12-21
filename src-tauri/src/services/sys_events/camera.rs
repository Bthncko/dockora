//! Sistem olayı algılayıcısı: Bir uygulama kamerayı kullanmaya başladı / bıraktı.
//!
//! Windows, kamerayı kullanan her uygulama için
//! `HKCU\...\CapabilityAccessManager\ConsentStore\webcam\<uygulama>` altına
//! `LastUsedTimeStart` / `LastUsedTimeStop` (FILETIME) yazar; kullanımdayken
//! Stop 0'dır. Anahtar ağacı `RegNotifyChangeKeyValue` ile (olay tabanlı, yoklama
//! yok) izlenir, her değişimde ağaç taranır ve "kullanımda mı" geçişte kart olur.

use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::AppHandle;
use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0, WAIT_TIMEOUT};
use windows::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, KEY_NOTIFY, REG_NOTIFY_CHANGE_LAST_SET, RegCloseKey,
    RegNotifyChangeKeyValue, RegOpenKeyExW,
};
use windows::Win32::System::Threading::{
    CreateEventW, INFINITE, SetEvent, WaitForMultipleObjects, WaitForSingleObject,
};
use windows::core::PCWSTR;
use windows_registry::CURRENT_USER;

use super::{Card, Kind};

const STORE: &str = "webcam";
const BASE: &str =
    r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore";

fn root_of(store: &str) -> String {
    format!(r"{BASE}\{store}")
}

/// Stop yazılmadan takılı kalmış (uygulama çökmüş) kayıtları saymamak için üst sınır.
const MAX_AGE_TICKS: u64 = 12 * 3600 * 10_000_000;
/// 1601-01-01 ile 1970-01-01 arası saniye (FILETIME dönüşümü).
const EPOCH_DIFF_SECS: u64 = 11_644_473_600;

/// Olay tutamacı (kapanışta kapatılır); iş parçacıkları arası paylaşılır.
struct Event(HANDLE);

// SAFETY: olay tutamaçları iş parçacıkları arasında kullanılabilir.
unsafe impl Send for Event {}
unsafe impl Sync for Event {}

impl Drop for Event {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

static STOP: Mutex<Option<Arc<Event>>> = Mutex::new(None);

/// `flyouts.system.<tür>` açılınca çağrılır (aynı tür için üst üste çağrılmaz).
/// Hızlı dönmeli: kendi iş parçacığını / aboneliğini kurar.
pub fn start(app: &AppHandle) {
    let Ok(handle) = (unsafe { CreateEventW(None, true, false, None) }) else {
        return;
    };
    let stop = Arc::new(Event(handle));
    *STOP.lock().unwrap_or_else(|e| e.into_inner()) = Some(stop.clone());
    let app = app.clone();
    let spawned = std::thread::Builder::new()
        .name("sys-camera".into())
        .spawn(move || watch(&app, &stop));
    if spawned.is_err() {
        STOP.lock().unwrap_or_else(|e| e.into_inner()).take();
    }
}

/// Ayar kapanınca çağrılır: iş parçacığını / aboneliği bırak.
pub fn stop() {
    if let Some(ev) = STOP.lock().unwrap_or_else(|e| e.into_inner()).take() {
        unsafe {
            let _ = SetEvent(ev.0);
        }
    }
}

/// Tek uygulamanın izin kaydı ("kullanımda" ise uygulama adı ve başlangıç, FILETIME).
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Use {
    pub name: String,
    pub start: u64,
}

/// Anahtar yokken (kamera izni henüz hiç kullanılmamış) yeniden deneme aralığı.
const REOPEN_MS: u32 = 30_000;

fn watch(app: &AppHandle, stop: &Event) {
    let path = crate::win::wide(&root_of(STORE));
    let mut key = HKEY::default();
    // Anahtar henüz yoksa (hiçbir uygulama kamerayı kullanmadı) durdurulana dek seyrek dene.
    loop {
        let opened = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                PCWSTR(path.as_ptr()),
                None,
                KEY_NOTIFY,
                &mut key,
            )
        };
        if opened.is_ok() {
            break;
        }
        if unsafe { WaitForSingleObject(stop.0, REOPEN_MS) } != WAIT_TIMEOUT {
            return;
        }
    }
    let Ok(changed) = (unsafe { CreateEventW(None, false, false, None) }) else {
        unsafe {
            let _ = RegCloseKey(key);
        }
        return;
    };
    let changed = Event(changed);
    let mut last: Option<Use> = None;
    let mut first = true;
    loop {
        // Önce bildirimi kur, sonra tara: arada olan değişiklik kaçmaz.
        let armed = unsafe {
            RegNotifyChangeKeyValue(key, true, REG_NOTIFY_CHANGE_LAST_SET, Some(changed.0), true)
        };
        if armed.is_err() {
            break;
        }
        let now = scan(STORE);
        if first {
            first = false;
        } else if now.is_some() != last.is_some() {
            let on = now.is_some();
            let who = now.as_ref().or(last.as_ref()).map(|u| u.name.clone());
            let card = Card::new(Kind::Camera, on);
            let card = match who {
                Some(w) => card.detail(w),
                None => card,
            };
            card.show(app);
        }
        last = now;
        let r = unsafe { WaitForMultipleObjects(&[changed.0, stop.0], false, INFINITE) };
        if r != WAIT_OBJECT_0 {
            break;
        }
    }
    unsafe {
        let _ = RegCloseKey(key);
    }
}

fn filetime_now() -> u64 {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    (secs + EPOCH_DIFF_SECS) * 10_000_000
}

/// `ConsentStore\<izin>` altında şu an kullanımda olan uygulama (birden çoksa en son
/// başlayan). Salt okunur: `webcam`, `microphone`, `graphicsCaptureProgrammatic`, ...
pub(crate) fn scan(store: &str) -> Option<Use> {
    let now = filetime_now();
    let root = CURRENT_USER.open(root_of(store)).ok()?;
    let mut best: Option<Use> = None;
    let mut consider = |key: &windows_registry::Key, name: &str| {
        let start = key.get_u64("LastUsedTimeStart").unwrap_or(0);
        let stop = key.get_u64("LastUsedTimeStop").unwrap_or(0);
        if in_use(start, stop, now) && best.as_ref().is_none_or(|b| start > b.start) {
            best = Some(Use {
                name: app_name(name),
                start,
            });
        }
    };
    for name in root.keys().ok()? {
        let Ok(sub) = root.open(&name) else { continue };
        if name.eq_ignore_ascii_case("NonPackaged") {
            if let Ok(inner) = sub.keys() {
                for n in inner {
                    if let Ok(k) = sub.open(&n) {
                        consider(&k, &n);
                    }
                }
            }
        } else {
            consider(&sub, &name);
        }
    }
    best
}

/// Kayıt "kullanımda" mı: başlamış, bitmemiş (Stop 0 ya da Start'tan önce) ve
/// çok eski değil.
fn in_use(start: u64, stop: u64, now: u64) -> bool {
    start > 0 && (stop == 0 || stop < start) && now.saturating_sub(start) < MAX_AGE_TICKS
}

/// FILETIME (1601'den 100 ns) -> Unix ms.
pub(crate) fn filetime_to_unix_ms(ft: u64) -> u64 {
    (ft / 10_000).saturating_sub(EPOCH_DIFF_SECS * 1000)
}

pub(crate) fn now_ms() -> u64 {
    filetime_to_unix_ms(filetime_now())
}

/// Anahtar adından okunur uygulama adı:
/// `C:#Program Files#Zoom#Zoom.exe` -> `Zoom`,
/// `Microsoft.WindowsCamera_8wekyb3d8bbwe` -> `WindowsCamera`.
fn app_name(key: &str) -> String {
    if key.contains('#') {
        let file = key.rsplit('#').next().unwrap_or(key);
        let stem = file.rsplit_once('.').map_or(file, |(s, _)| s);
        return stem.to_string();
    }
    let pkg = key.split('_').next().unwrap_or(key);
    pkg.rsplit('.').next().unwrap_or(pkg).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 140_000_000_000_000_000;

    #[test]
    fn running_entry_is_in_use() {
        assert!(in_use(NOW - 10_000_000, 0, NOW));
        assert!(
            in_use(NOW - 10_000_000, NOW - 20_000_000, NOW),
            "Stop < Start"
        );
    }

    #[test]
    fn finished_or_unused_entry_is_not_in_use() {
        assert!(!in_use(0, 0, NOW));
        assert!(!in_use(NOW - 20_000_000, NOW - 10_000_000, NOW));
        assert!(!in_use(NOW - 10_000_000, NOW - 10_000_000, NOW));
    }

    #[test]
    fn stuck_entry_expires() {
        assert!(!in_use(NOW - MAX_AGE_TICKS - 1, 0, NOW));
        assert!(in_use(NOW - MAX_AGE_TICKS + 10_000_000, 0, NOW));
    }

    #[test]
    fn store_roots_and_time_conversion() {
        assert!(root_of("microphone").ends_with(r"ConsentStore\microphone"));
        assert!(root_of("webcam").ends_with(r"ConsentStore\webcam"));
        // 1970-01-01 00:00:01 UTC.
        assert_eq!(
            filetime_to_unix_ms((EPOCH_DIFF_SECS + 1) * 10_000_000),
            1000
        );
        assert_eq!(filetime_to_unix_ms(0), 0);
    }

    #[test]
    fn app_names_are_prettified() {
        assert_eq!(app_name("C:#Program Files#Zoom#bin#Zoom.exe"), "Zoom");
        assert_eq!(
            app_name("Microsoft.WindowsCamera_8wekyb3d8bbwe"),
            "WindowsCamera"
        );
        assert_eq!(app_name("Discord"), "Discord");
    }
}
