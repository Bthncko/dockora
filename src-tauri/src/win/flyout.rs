//! Ekran üstü kartlar penceresi ("flyout"): medya, sıradaki şarkı, kilit
//! tuşları, ses, parlaklık. Odak almaz.
//!
//! Sayfa içeriğinin boyunu bildirir (`layout`); pencere tam o boyutta (gölge
//! payı sayfanın kendi boyutuna dahil) ayarlardaki yere (`flyouts.placement`,
//! bildirim kartlarıyla aynı köşe/uzaklık mantığı) konur ve gösterilir.
//! Otomatik gizleme sayfada; Rust yalnızca gizler.
//!
//! Ekran: `flyouts.monitor` ("primary" | "cursor" | "focused"). Alt kenarda ve
//! ana ekranda alan dock'un üstünde biter (`notify::area_in`).

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    GetMonitorInfoW, HMONITOR, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTOPRIMARY, MONITORINFO,
    MonitorFromPoint, MonitorFromWindow,
};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Shell::{
    QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN, SHQueryUserNotificationState,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetForegroundWindow, HWND_TOPMOST, IsWindowVisible, SW_HIDE, SW_SHOWNOACTIVATE,
    SWP_NOACTIVATE, SetWindowPos, ShowWindow,
};

use super::notify::{OFFSET_MAX, Spot, area_in};
use super::placement;
use crate::config::{ConfigStore, FlyoutsConfig, NotifyPosition};
use crate::error::{AppError, AppResult};
use crate::services::flylog::log;
use crate::services::flyout_profiles;

pub const LABEL: &str = "flyout";
pub const FLYOUT_SHOW: &str = "flyout:show";

/// İmleç kartın üstünde (sayfa bildirir; şimdilik yalnızca bilgi).
static HELD: AtomicBool = AtomicBool::new(false);

/// `flyout:show` yükü.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Show {
    /// Durum mevcut medya komutlarından / olaylarından okunur.
    Media {
        trigger: &'static str,
    },
    NextUp {
        title: String,
        artist: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        album: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        art: Option<String>,
        app_id: String,
    },
    LockKey {
        key: &'static str,
        on: bool,
    },
    Volume {
        level: u8,
        muted: bool,
        device: String,
    },
    Brightness {
        level: u8,
    },
    /// Sistem olayı hapı (`services/sys_events`): simge + başlık + ayrıntı.
    Status {
        /// Tür: `mic`, `camera`, `power`, `bluetooth`, `network`, `keyboardLayout`,
        /// `screenshot`, `usb`. Sayfada `sys` (`kind` etiket alanı olduğu için).
        #[serde(rename = "sys")]
        kind: &'static str,
        /// Olumlu / etkin durum (mikrofon açık, şarj takılı, bağlandı, internet var...).
        on: bool,
        title: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        detail: Option<String>,
        /// 0–100: küçük seviye çubuğu (pil gibi).
        #[serde(skip_serializing_if = "Option::is_none")]
        level: Option<u8>,
        /// Küçük önizleme resmi (veri URL'si: `data:image/png;base64,...`).
        #[serde(skip_serializing_if = "Option::is_none")]
        image: Option<String>,
    },
}

pub(super) fn window(app: &AppHandle) -> AppResult<WebviewWindow> {
    app.get_webview_window(LABEL)
        .ok_or_else(|| AppError::Win32("kart penceresi bulunamadı".into()))
}

pub fn init(app: &AppHandle) -> AppResult<()> {
    super::window_style::apply_dock_style(&window(app)?)
}

/// Sayfa dinleyicisi hazır olmadan gelen kart: en yeni tek olay, bu süreden
/// eskiyse atılır (geç gelen eski tuş kartı kullanıcıyı şaşırtır).
const PENDING_MAX_AGE: Duration = Duration::from_secs(3);

struct Pending {
    /// Sayfa `flyout_ready` dedi mi (dinleyici kayıtlı).
    ready: bool,
    latest: Option<(Instant, Show)>,
}

static PENDING: Mutex<Pending> = Mutex::new(Pending {
    ready: false,
    latest: None,
});

/// Sayfa dinleyicisini kaydetti. Bekleyen (≤ 3 sn) kart varsa şimdi gönderilir.
pub fn ready(app: &AppHandle) {
    let mut p = PENDING.lock().unwrap_or_else(|e| e.into_inner());
    p.ready = true;
    log(&format!(
        "kart sayfası hazır (bekleyen: {})",
        if p.latest.is_some() { "var" } else { "yok" }
    ));
    if let Some((at, payload)) = p.latest.take() {
        if at.elapsed() <= PENDING_MAX_AGE {
            let ok = app.emit_to(LABEL, FLYOUT_SHOW, &payload).is_ok();
            log(&format!(
                "bekleyen kart gönderildi (yaş {} ms): {}",
                at.elapsed().as_millis(),
                if ok { "ok" } else { "emit hatası" }
            ));
        } else {
            log("bekleyen kart çok eski, atıldı");
        }
    }
}

fn kind_name(p: &Show) -> String {
    match p {
        Show::Media { trigger } => format!("media/{trigger}"),
        Show::NextUp { .. } => "nextUp".into(),
        Show::LockKey { key, .. } => format!("lockKey/{key}"),
        Show::Volume { .. } => "volume".into(),
        Show::Brightness { .. } => "brightness".into(),
        Show::Status { kind, .. } => format!("status/{kind}"),
    }
}

/// Tam ekran oyun / sunum gibi durumlar (kart gösterilmez). Yalnızca
/// `QUNS_BUSY`, `QUNS_RUNNING_D3D_FULL_SCREEN`, `QUNS_PRESENTATION_MODE`
/// bastırır; `QUNS_NOT_PRESENT` (oturum açılışında olur), `QUNS_QUIET_TIME`,
/// `QUNS_ACCEPTS_NOTIFICATIONS`, `QUNS_APP` bastırmaz. Dönüş: (bastır, ham değer).
pub fn busy() -> (bool, Option<i32>) {
    match unsafe { SHQueryUserNotificationState() } {
        Ok(state) => (
            matches!(
                state,
                QUNS_BUSY | QUNS_RUNNING_D3D_FULL_SCREEN | QUNS_PRESENTATION_MODE
            ),
            Some(state.0),
        ),
        Err(_) => (false, None),
    }
}

/// Profil kuralları için: (tam ekran uygulama / oyun, sunum modu). Tam ekran =
/// `QUNS_BUSY` ya da `QUNS_RUNNING_D3D_FULL_SCREEN`; sunum = `QUNS_PRESENTATION_MODE`.
pub fn quns_flags() -> (bool, bool) {
    match unsafe { SHQueryUserNotificationState() } {
        Ok(state) => (
            matches!(state, QUNS_BUSY | QUNS_RUNNING_D3D_FULL_SCREEN),
            state == QUNS_PRESENTATION_MODE,
        ),
        Err(_) => (false, false),
    }
}

/// Windows "Rahatsız etmeyin" açık mı. `SHQueryUserNotificationState` bunu
/// göstermiyor (Windows 11'de açıkken de `QUNS_ACCEPTS_NOTIFICATIONS` döner);
/// durum WNF `WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED` içinde: 0 kapalı,
/// 1 yalnız öncelikli, 2 yalnız alarmlar. Okunamazsa kapalı sayılır.
pub fn do_not_disturb() -> bool {
    #[link(name = "ntdll")]
    unsafe extern "system" {
        fn NtQueryWnfStateData(
            state_name: *const u64,
            type_id: *const core::ffi::c_void,
            explicit_scope: *const core::ffi::c_void,
            change_stamp: *mut u32,
            buffer: *mut core::ffi::c_void,
            buffer_size: *mut u32,
        ) -> i32;
    }
    const WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED: u64 = 0x0D83_063E_A3BF_1C75;
    let name = WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED;
    let mut stamp = 0u32;
    let mut profile = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    let status = unsafe {
        NtQueryWnfStateData(
            &name,
            std::ptr::null(),
            std::ptr::null(),
            &mut stamp,
            (&mut profile as *mut u32).cast(),
            &mut size,
        )
    };
    status >= 0 && size == 4 && profile != 0
}

/// Öndeki pencerenin exe adı (küçük harf).
pub fn foreground_exe() -> Option<String> {
    knockout::foreground().map(|(_, exe)| exe)
}

/// Özel (exclusive) tam ekran D3D uygulaması önde mi. Bu kipte üstüne çıkan her
/// pencere oyunu tam ekrandan düşürür (Windows oyunu küçültür, Alt+Tab gibi
/// görünür) ve kart zaten görünmez; bu yüzden ayardan bağımsız gösterilmez.
pub fn exclusive_fullscreen() -> bool {
    matches!(
        unsafe { SHQueryUserNotificationState() },
        Ok(QUNS_RUNNING_D3D_FULL_SCREEN)
    )
}

/// Bildirim kartı da oyunu küçültür mü (özel tam ekran ya da listedeki oyun).
pub fn cards_unsafe() -> bool {
    exclusive_fullscreen()
        || (busy().0 && knockout::foreground().is_some_and(|(_, exe)| knockout::known(&exe)))
}

/// Config'e göre kart gösterilebilir mi; gösterilebilirse `flyout:show` yayınlar.
/// `app_id`: medya kartlarında oturumun uygulaması (uygulama süzgeci için).
pub fn show(app: &AppHandle, payload: Show, app_id: Option<&str>) -> bool {
    let kind = kind_name(&payload);
    if app.try_state::<ConfigStore>().is_none() {
        log(&format!("show {kind}: reddedildi (ayar deposu yok)"));
        return false;
    }
    // Etkin profilin ayarları (profil yoksa düz `flyouts`).
    let cfg = flyout_profiles::effective(app);
    if !cfg.enabled {
        log(&format!("show {kind}: reddedildi (flyout kapalı)"));
        return false;
    }
    let kind_on = match &payload {
        Show::Media { .. } => cfg.media.enabled,
        Show::NextUp { .. } => cfg.next_up.enabled,
        Show::LockKey { key, .. } => {
            cfg.lock_keys.enabled
                && match *key {
                    "caps" => cfg.lock_keys.caps,
                    "num" => cfg.lock_keys.num,
                    "scroll" => cfg.lock_keys.scroll,
                    "touchpad" => cfg.lock_keys.touchpad,
                    _ => cfg.lock_keys.insert,
                }
        }
        Show::Volume { .. } => cfg.volume.enabled,
        Show::Brightness { .. } => cfg.brightness.enabled,
        Show::Status { kind, .. } => cfg.system.enabled(kind),
    };
    if !kind_on {
        log(&format!("show {kind}: reddedildi (tür kapalı)"));
        return false;
    }
    if matches!(payload, Show::Media { .. } | Show::NextUp { .. })
        && let Some(id) = app_id
        && !cfg.app_filter.allows(id)
    {
        log(&format!("show {kind}: reddedildi (uygulama süzgeci, {id})"));
        return false;
    }
    if exclusive_fullscreen() {
        log(&format!("show {kind}: reddedildi (özel tam ekran oyun)"));
        return false;
    }
    // Tam ekran bir uygulama önde: daha önce kartla küçülen bir oyunsa gösterme;
    // değilse kart sonrası küçülüp küçülmediğini izle.
    let watch = match busy() {
        (true, _) => knockout::foreground(),
        _ => None,
    };
    if let Some((_, exe)) = &watch
        && knockout::known(exe)
    {
        log(&format!(
            "show {kind}: reddedildi (kart {exe} oyununu küçültüyor)"
        ));
        return false;
    }
    // Ada kipi sürekli görünür kaldığı için tam ekranda her zaman bastırılır.
    if cfg.hide_in_fullscreen || cfg.island.enabled {
        let (suppress, quns) = busy();
        if suppress {
            log(&format!("show {kind}: reddedildi (busy, QUNS={quns:?})"));
            return false;
        }
        log(&format!("show {kind}: busy değil (QUNS={quns:?})"));
    }
    let mut p = PENDING.lock().unwrap_or_else(|e| e.into_inner());
    if !p.ready {
        p.latest = Some((Instant::now(), payload));
        log(&format!("show {kind}: sayfa hazır değil, beklemeye alındı"));
        return true;
    }
    match app.emit_to(LABEL, FLYOUT_SHOW, &payload) {
        Ok(()) => {
            log(&format!("show {kind}: gönderildi"));
            if let Some((hwnd, exe)) = watch {
                knockout::watch(hwnd, exe);
            }
            true
        }
        Err(e) => {
            log(&format!("show {kind}: emit hatası: {e}"));
            false
        }
    }
}

pub(super) fn monitor_of(mode: &str) -> HMONITOR {
    unsafe {
        let primary = || MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY);
        match mode {
            "cursor" => {
                let mut p = POINT::default();
                if GetCursorPos(&mut p).is_ok() {
                    MonitorFromPoint(p, MONITOR_DEFAULTTONEAREST)
                } else {
                    primary()
                }
            }
            "focused" => {
                let fg: HWND = GetForegroundWindow();
                if fg.is_invalid() {
                    primary()
                } else {
                    MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST)
                }
            }
            _ => primary(),
        }
    }
}

/// Ekranın dikdörtgeni (fiziksel piksel) ve DPI ölçeği.
pub(super) fn monitor_rect(monitor: HMONITOR) -> (RECT, f64) {
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    let rect = if unsafe { GetMonitorInfoW(monitor, &mut info) }.as_bool() {
        info.rcMonitor
    } else {
        placement::primary_monitor_rect()
    };
    let (mut dx, mut dy) = (0u32, 0u32);
    let scale = match unsafe { GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dx, &mut dy) } {
        Ok(()) if dx > 0 => f64::from(dx) / 96.0,
        _ => 1.0,
    };
    (rect, scale)
}

/// Sayfadaki kartın çevresindeki gölge payı (CSS piksel; FlyoutWindow → PAD).
pub(super) const PAD: f64 = 24.0;

/// Kartın buzlu camı: kart görünmeden hemen önce arkasındaki ekran.
#[derive(Serialize, Clone)]
pub struct Backdrop {
    pub image: String,
    pub luma: f64,
}

/// Kartın yeri: kendi `placement`'ı, yoksa genel; dikey stilde ses / parlaklık /
/// kilit kartları varsayılan olarak ekranın sağ kenarının ortasındadır
/// (`true`: sağ kenar ortası).
fn placement_for(cfg: &FlyoutsConfig, kind: &str) -> (NotifyPosition, bool) {
    let own = match kind {
        "media" => cfg.media.placement.as_ref(),
        "lockKey" => cfg.lock_keys.placement.as_ref(),
        "volume" => cfg.volume.placement.as_ref(),
        "brightness" => cfg.brightness.placement.as_ref(),
        "status" => cfg.system.placement.as_ref(),
        _ => None,
    };
    match own {
        Some(p) => (p.clone(), false),
        None => (
            cfg.placement.clone(),
            cfg.style.preset == "vertical" && matches!(kind, "lockKey" | "volume" | "brightness"),
        ),
    }
}

/// `width`/`height`: sayfanın tam içeriği (CSS piksel). 0 → gizle.
/// `kind`: gösterilen kartın türü (konumu ona göre seçilir).
/// Her kart gösterilişinde / boyutu değişince sayfa yeniden çağırır.
/// Kart yeni beliriyorsa arkasının camını döner (görünürken alınmaz: kendisi de
/// görüntüye girerdi; oyunda alınmaz: ekran okumak oyunu takıltabilir).
pub fn layout(app: &AppHandle, width: f64, height: f64, kind: &str) -> AppResult<Option<Backdrop>> {
    let hwnd = window(app)?.hwnd()?;
    // Ada kipinden dönüş: kalan bölgeyi kaldır (pencere aşağıda yeniden gösterilir).
    super::island::leave(hwnd, false);
    if width <= 0.0 || height <= 0.0 {
        unsafe {
            let _ = ShowWindow(hwnd, SW_HIDE);
        }
        return Ok(None);
    }
    let cfg = flyout_profiles::effective(app);
    let (monitor, dpi) = monitor_rect(monitor_of(&cfg.monitor));
    let px = |v: f64| (v.clamp(0.0, OFFSET_MAX) * dpi).round() as i32;
    let (place, right_middle) = placement_for(&cfg, kind);
    let spot = Spot::parse(&place.anchor, px(place.x), px(place.y));
    let w = (width * dpi).round() as i32;
    let h = (height * dpi).round() as i32;
    let area = area_in(monitor);
    let (x, y) = if right_middle {
        (area.right - w, area.top + (area.bottom - area.top - h) / 2)
    } else {
        spot.origin(area, w, h)
    };
    let appearing = !unsafe { IsWindowVisible(hwnd) }.as_bool();
    let backdrop = if appearing && cfg.glass && !busy().0 {
        let pad = (PAD * placement::ui_scale() * dpi).round() as i32;
        super::glass::capture(x + pad, y + pad, w - 2 * pad, h - 2 * pad).map(|g| Backdrop {
            image: g.image,
            luma: g.luma,
        })
    } else {
        None
    };
    unsafe {
        // Pencere başka DPI'lı ekrana geçince Windows boyutu yeniden hesaplar:
        // ikinci çağrı hedef boyutu o DPI'da yeniden oturtur.
        let before = placement::scale(hwnd);
        SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, w, h, SWP_NOACTIVATE)?;
        if (placement::scale(hwnd) - before).abs() > f64::EPSILON {
            SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, w, h, SWP_NOACTIVATE)?;
        }
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
    }
    Ok(backdrop)
}

pub fn hide(app: &AppHandle) -> AppResult<()> {
    HELD.store(false, Ordering::SeqCst);
    // Ada kipinde pencere hiç gizlenmez: hap boşta kalır (sayfa küçültür).
    if super::island::active() {
        return Ok(());
    }
    let hwnd = window(app)?.hwnd()?;
    unsafe {
        let _ = ShowWindow(hwnd, SW_HIDE);
    }
    Ok(())
}

pub fn hold(held: bool) {
    HELD.store(held, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payload_shape() {
        let v = serde_json::to_value(Show::Volume {
            level: 40,
            muted: false,
            device: "Hoparlör".into(),
        })
        .unwrap();
        assert_eq!(v["kind"], "volume");
        assert_eq!(v["level"], 40);
        let v = serde_json::to_value(Show::NextUp {
            title: "a".into(),
            artist: "b".into(),
            album: None,
            art: None,
            app_id: "Spotify.exe".into(),
        })
        .unwrap();
        assert_eq!(v["kind"], "nextUp");
        assert_eq!(v["appId"], "Spotify.exe");
        assert!(v.get("album").is_none());
        let v = serde_json::to_value(Show::Media {
            trigger: "mediaKey",
        })
        .unwrap();
        assert_eq!(v["trigger"], "mediaKey");
        let v = serde_json::to_value(Show::Status {
            kind: "keyboardLayout",
            on: true,
            title: "Giriş dili değişti".into(),
            detail: Some("TR".into()),
            level: None,
            image: None,
        })
        .unwrap();
        assert_eq!(
            (v["kind"].as_str(), v["sys"].as_str()),
            (Some("status"), Some("keyboardLayout"))
        );
        assert_eq!(v["detail"], "TR");
        assert!(v.get("level").is_none() && v.get("image").is_none());
    }

    #[test]
    fn placement_per_card_and_vertical_default() {
        let mut c = FlyoutsConfig::default();
        assert_eq!(placement_for(&c, "volume"), (c.placement.clone(), false));
        c.style.preset = "vertical".into();
        assert!(placement_for(&c, "volume").1);
        assert!(!placement_for(&c, "media").1);
        assert_eq!(placement_for(&c, "status"), (c.placement.clone(), false));
        let own = NotifyPosition {
            anchor: "topLeft".into(),
            x: 5.0,
            y: 6.0,
        };
        c.volume.placement = Some(own.clone());
        assert_eq!(placement_for(&c, "volume"), (own, false));
    }
}

/// Kart çıkınca küçülen (tam ekrandan düşen) oyunlar. Bazı oyunlar Windows 11'de
/// "tam ekran iyileştirmeleri" altında çalıştığı için özel tam ekran gibi
/// görünmez ama üstlerine pencere çıkınca kendilerini küçültür (Alt+Tab gibi).
/// Bu oyunlar `flyout-skip.txt` dosyasına (ayar klasörü, satır başına bir exe)
/// yazılır ve orada bir daha kart gösterilmez; dosyadan silmek yeterli.
mod knockout {
    use std::collections::HashSet;
    use std::sync::Mutex;
    use std::time::Duration;

    use windows::Win32::Foundation::{CloseHandle, HWND};
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
        QueryFullProcessImageNameW,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowThreadProcessId, IsIconic,
    };
    use windows::core::PWSTR;

    use crate::services::flylog::{self, log};

    const FILE: &str = "flyout-skip.txt";
    static SET: Mutex<Option<HashSet<String>>> = Mutex::new(None);

    fn with<R>(f: impl FnOnce(&mut HashSet<String>) -> R) -> R {
        let mut g = SET.lock().unwrap_or_else(|e| e.into_inner());
        let set = g.get_or_insert_with(|| {
            flylog::dir()
                .and_then(|d| std::fs::read_to_string(d.join(FILE)).ok())
                .map(|t| {
                    t.lines()
                        .map(|l| l.trim().to_lowercase())
                        .filter(|l| !l.is_empty())
                        .collect()
                })
                .unwrap_or_default()
        });
        f(set)
    }

    pub fn known(exe: &str) -> bool {
        with(|s| s.contains(exe))
    }

    /// Öndeki pencere ve exe adı (küçük harf).
    pub fn foreground() -> Option<(isize, String)> {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.is_invalid() {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                h,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            );
            let _ = CloseHandle(h);
            ok.ok()?;
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            let name = std::path::Path::new(&path)
                .file_name()?
                .to_string_lossy()
                .to_lowercase();
            Some((hwnd.0 as isize, name))
        }
    }

    /// Kart çıktıktan kısa süre sonra oyun küçüldüyse listeye ekle.
    pub fn watch(hwnd: isize, exe: String) {
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(900));
            let minimized = unsafe { IsIconic(HWND(hwnd as *mut _)) }.as_bool();
            if !minimized || !with(|s| s.insert(exe.clone())) {
                return;
            }
            log(&format!(
                "kart {exe} oyununu küçülttü: bu oyunda kart gösterilmeyecek"
            ));
            if let Some(d) = flylog::dir() {
                let text = with(|s| {
                    let mut v: Vec<_> = s.iter().cloned().collect();
                    v.sort();
                    v.join(
                        "
",
                    ) + "
"
                });
                let _ = std::fs::write(d.join(FILE), text);
            }
        });
    }
}
