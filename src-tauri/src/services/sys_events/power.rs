//! Sistem olayı algılayıcısı: şarj takıldı / çıkarıldı, pil %20 ve %10.
//!
//! `power` servisi widget yoksa çalışmadığı için kendi `PowerSettingRegisterNotification`
//! kaydı (güç kaynağı + pil yüzdesi). Geri çağrı sistem iş parçacığında yalnızca
//! kanala yazar; okuma ve kart kurma işçi iş parçacığında (`GetSystemPowerStatus`).
//! Başlangıç durumu okunur, kart yalnızca geçişte çıkar. Pil yoksa hiçbir şey olmaz.

use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use tauri::AppHandle;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::Power::{
    DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS, GetSystemPowerStatus, HPOWERNOTIFY,
    PowerSettingRegisterNotification, PowerSettingUnregisterNotification, SYSTEM_POWER_STATUS,
};
use windows::Win32::UI::WindowsAndMessaging::DEVICE_NOTIFY_CALLBACK;
use windows::core::GUID;

use super::{Card, Kind};

/// Bildirim kaçarsa yedek okuma.
const BACKUP: Duration = Duration::from_secs(30);
const COALESCE: Duration = Duration::from_millis(100);
/// `BatteryFlag`: sistemde pil yok.
const NO_BATTERY: u8 = 128;
/// `BatteryFlag`: şarj oluyor.
const CHARGING: u8 = 8;
/// `BatteryLifePercent` / `ACLineStatus`: bilinmiyor.
const UNKNOWN: u8 = 255;
/// Pil uyarı eşikleri (yüksekten düşüğe).
const LOW: [u8; 2] = [20, 10];
/// Bir eşiğin bayrağı yüzde eşiğin bu kadar üstüne çıkınca silinir (%20↔%21 titremesi).
const HYSTERESIS: u8 = 2;

const GUID_ACDC_POWER_SOURCE: GUID = GUID::from_u128(0x5d3e9a59_e9d5_4b00_a6bd_ff34ff516548);
const GUID_BATTERY_PERCENTAGE_REMAINING: GUID =
    GUID::from_u128(0xa7ad8041_b45a_4cae_87a3_eecbb468a9e1);

enum Msg {
    Wake,
    Stop,
}

static HANDLE_TX: Mutex<Option<Sender<Msg>>> = Mutex::new(None);
/// Geri çağrının yazdığı kanal (kayıt süresince dolu).
static CALLBACK_TX: Mutex<Option<Sender<Msg>>> = Mutex::new(None);
/// `DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS` süreç boyu yaşar (bir kez, adres olarak).
static PARAMS: OnceLock<usize> = OnceLock::new();

/// `flyouts.system.power` açılınca çağrılır.
pub fn start(app: &AppHandle) {
    let mut slot = HANDLE_TX.lock().unwrap_or_else(|e| e.into_inner());
    if slot.is_some() {
        return;
    }
    let (tx, rx) = mpsc::channel();
    *slot = Some(tx.clone());
    let app = app.clone();
    let spawned = std::thread::Builder::new()
        .name("sys-power".into())
        .spawn(move || run(&app, tx, rx));
    if let Err(err) = spawned {
        eprintln!("[sys_events/power] iş parçacığı açılamadı: {err}");
        *slot = None;
    }
}

/// Ayar kapanınca: kayıtlar silinir, iş parçacığı çıkar.
pub fn stop() {
    if let Some(tx) = HANDLE_TX.lock().unwrap_or_else(|e| e.into_inner()).take() {
        let _ = tx.send(Msg::Stop);
    }
}

/// Sistem iş parçacığında çağrılır: yalnızca kanala yazar.
unsafe extern "system" fn on_power_setting(
    _context: *const core::ffi::c_void,
    _kind: u32,
    _setting: *const core::ffi::c_void,
) -> u32 {
    if let Some(tx) = CALLBACK_TX
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
    {
        let _ = tx.send(Msg::Wake);
    }
    0
}

fn register() -> Vec<HPOWERNOTIFY> {
    let params = *PARAMS.get_or_init(|| {
        Box::leak(Box::new(DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS {
            Callback: Some(on_power_setting),
            Context: std::ptr::null_mut(),
        })) as *const _ as usize
    });
    let mut handles = Vec::new();
    for (name, guid) in [
        ("güç kaynağı", GUID_ACDC_POWER_SOURCE),
        ("pil yüzdesi", GUID_BATTERY_PERCENTAGE_REMAINING),
    ] {
        let mut handle = std::ptr::null_mut();
        let err = unsafe {
            PowerSettingRegisterNotification(
                &guid,
                DEVICE_NOTIFY_CALLBACK,
                HANDLE(params as *mut _),
                &mut handle,
            )
        };
        if err.0 == 0 {
            handles.push(HPOWERNOTIFY(handle as isize));
        } else {
            eprintln!(
                "[sys_events/power] {name} bildirimi kaydedilemedi: {}",
                err.0
            );
        }
    }
    handles
}

/// Pil durumu: prizde mi, şarj oluyor mu (`BatteryFlag` 8), yüzde.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Battery {
    pub plugged: bool,
    pub charging: bool,
    pub percent: u8,
}

/// Pil yoksa / bilinmiyorsa `None`.
pub(crate) fn read_battery() -> Option<Battery> {
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut status) }.ok()?;
    if status.BatteryFlag & NO_BATTERY != 0 || status.BatteryLifePercent == UNKNOWN {
        return None;
    }
    Some(Battery {
        plugged: status.ACLineStatus == 1,
        charging: status.BatteryFlag & CHARGING != 0,
        percent: status.BatteryLifePercent.min(100),
    })
}

/// `(prizde, yüzde)`; pil yoksa / bilinmiyorsa `None`.
fn read() -> Option<(bool, u8)> {
    read_battery().map(|b| (b.plugged, b.percent))
}

#[derive(Debug, PartialEq, Eq)]
enum Event {
    /// Şarj takıldı (`true`) / çıkarıldı (`false`).
    Plug(bool),
    /// Pil bu eşiğin altına indi (20 ya da 10).
    Low(u8),
}

/// Geçiş algılama: önceki durumla karşılaştırır, eşik bayrakları "bir geçişte bir kez".
struct Tracker {
    plugged: bool,
    /// `LOW` ile aynı sırada: o eşik için uyarı verildi (ya da başlangıçta zaten altındaydı).
    warned: [bool; 2],
}

impl Tracker {
    fn new(plugged: bool, percent: u8) -> Self {
        let mut t = Self {
            plugged,
            warned: [false; 2],
        };
        t.apply(plugged, percent);
        t
    }

    /// Bayrakları günceller; hangi eşiklerin bu güncellemede yeni geçildiğini döner.
    fn apply(&mut self, plugged: bool, percent: u8) -> Vec<u8> {
        let mut crossed = Vec::new();
        for (flag, &limit) in self.warned.iter_mut().zip(LOW.iter()) {
            if plugged || percent > limit + HYSTERESIS {
                *flag = false;
            } else if percent <= limit && !*flag {
                *flag = true;
                crossed.push(limit);
            }
        }
        crossed
    }

    fn update(&mut self, plugged: bool, percent: u8) -> Vec<Event> {
        let plug_changed = plugged != self.plugged;
        self.plugged = plugged;
        let crossed = self.apply(plugged, percent);
        let mut out = Vec::new();
        if plug_changed {
            // Prizden çıkarılırken zaten eşiğin altındaysa ayrıca uyarı verilmez.
            out.push(Event::Plug(plugged));
        } else if let Some(&limit) = crossed.iter().min() {
            // Atlayan düşüşte yalnızca en düşük eşik.
            out.push(Event::Low(limit));
        }
        out
    }
}

fn run(app: &AppHandle, tx: Sender<Msg>, rx: mpsc::Receiver<Msg>) {
    *CALLBACK_TX.lock().unwrap_or_else(|e| e.into_inner()) = Some(tx);
    let handles = register();
    let mut tracker = read().map(|(plugged, percent)| Tracker::new(plugged, percent));
    loop {
        match rx.recv_timeout(BACKUP) {
            Ok(Msg::Stop) | Err(RecvTimeoutError::Disconnected) => break,
            Ok(Msg::Wake) => {
                std::thread::sleep(COALESCE);
                let mut stop = false;
                while let Ok(m) = rx.try_recv() {
                    stop |= matches!(m, Msg::Stop);
                }
                if stop {
                    break;
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
        }
        let Some((plugged, percent)) = read() else {
            continue;
        };
        let t = tracker.get_or_insert_with(|| Tracker::new(plugged, percent));
        for event in t.update(plugged, percent) {
            match event {
                Event::Plug(on) => {
                    Card::new(Kind::Power, on)
                        .detail(format!("%{percent}"))
                        .level(percent)
                        .show(app);
                }
                Event::Low(_) => {
                    Card::battery_low(percent).show(app);
                }
            }
        }
    }
    for h in handles {
        let _ = unsafe { PowerSettingUnregisterNotification(h) };
    }
    *CALLBACK_TX.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

#[cfg(test)]
mod tests {
    use super::{Event, Tracker};

    #[test]
    fn plug_and_unplug() {
        let mut t = Tracker::new(false, 50);
        assert!(t.update(false, 49).is_empty());
        assert_eq!(t.update(true, 49), [Event::Plug(true)]);
        assert!(t.update(true, 50).is_empty());
        assert_eq!(t.update(false, 50), [Event::Plug(false)]);
    }

    #[test]
    fn low_battery_crosses_once_per_threshold() {
        let mut t = Tracker::new(false, 22);
        assert!(t.update(false, 21).is_empty());
        assert_eq!(t.update(false, 20), [Event::Low(20)]);
        assert!(t.update(false, 19).is_empty());
        assert!(t.update(false, 20).is_empty());
        assert_eq!(t.update(false, 10), [Event::Low(10)]);
        assert!(t.update(false, 9).is_empty());
    }

    #[test]
    fn jump_over_both_reports_lowest_and_charging_resets() {
        let mut t = Tracker::new(false, 25);
        assert_eq!(t.update(false, 9), [Event::Low(10)]);
        assert_eq!(t.update(true, 9), [Event::Plug(true)]);
        assert!(t.update(true, 30).is_empty());
        assert_eq!(t.update(false, 30), [Event::Plug(false)]);
        assert_eq!(
            t.update(false, 20),
            [Event::Low(20)],
            "şarjdan sonra yeniden"
        );
    }

    #[test]
    fn no_card_at_start_or_for_unplug_below_threshold() {
        let mut t = Tracker::new(false, 15);
        assert!(t.update(false, 15).is_empty(), "başlangıçta zaten altında");
        let mut t = Tracker::new(true, 15);
        assert_eq!(t.update(false, 15), [Event::Plug(false)]);
        assert!(t.update(false, 14).is_empty(), "çıkarma anında işaretlendi");
        assert_eq!(t.update(false, 10), [Event::Low(10)]);
    }

    #[test]
    fn flicker_around_threshold_does_not_repeat() {
        let mut t = Tracker::new(false, 25);
        assert_eq!(t.update(false, 20), [Event::Low(20)]);
        assert!(t.update(false, 21).is_empty());
        assert!(t.update(false, 20).is_empty());
    }
}
