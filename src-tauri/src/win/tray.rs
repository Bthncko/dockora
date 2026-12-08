//! Tepsi taşma penceresini ("gizli simgeler", 8.6) dock'taki tepsi düğmesinin
//! tam üstüne taşır.
//!
//! Pencere Explorer'ın; Windows onu gizli çubuktaki okun yerine göre açar.
//! Açıldıktan sonra konumu `SetWindowPos` ile değiştirilir (aynı bütünlük
//! düzeyindeki başka sürecin penceresi: izin var). Görünümü değiştirilemez;
//! içerik ve menüler Windows'un.

use std::time::{Duration, Instant};

use serde::Deserialize;
use tauri::{AppHandle, Manager};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationElement3,
    IUIAutomationInvokePattern, TreeScope_Descendants, UIA_InvokePatternId,
};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, FindWindowW, GetWindowRect, IsWindowVisible, SWP_NOACTIVATE, SWP_NOSIZE,
    SWP_NOZORDER, SetWindowPos,
};
use windows::core::{Interface, PCWSTR, w};

use super::placement::{self, EDGE, Edge};
use crate::error::{AppError, AppResult};

/// Bar ile pencere arası (popup ile aynı, mantıksal piksel).
const GAP: f64 = 10.0;
const MARGIN: f64 = 8.0;
/// Pencere açıldıktan sonra Windows'un kendi konumlamasını bitirmesi için.
const SETTLE: Duration = Duration::from_millis(120);
const WAIT: Duration = Duration::from_millis(900);

/// Düğmenin dock penceresindeki yatay konumu (CSS piksel).
#[derive(Deserialize, Clone, Copy)]
pub struct Anchor {
    x: f64,
    width: f64,
}

fn overflow() -> Option<HWND> {
    unsafe { FindWindowW(w!("TopLevelWindowForOverflowXamlIsland"), None) }
        .ok()
        .filter(|h| !h.is_invalid())
}

/// Açık taşma penceresi (kapalıyken pencere durur ama görünmezdir).
fn open_overflow() -> Option<HWND> {
    overflow().filter(|h| unsafe { IsWindowVisible(*h) }.as_bool())
}

/// Taşma penceresini aç ve düğmenin üstüne taşı.
/// Düğme yoksa (popup'taki "Windows tepsisi" bağlantısı) pencere dock'un sağ ucuna gelir.
pub fn open(app: &AppHandle, anchor: Option<Anchor>) -> AppResult<()> {
    // Ok aç / kapa çalışır: zaten açıksa yalnızca yerine taşınır.
    if open_overflow().is_none() {
        crate::services::launcher::open_tray()?;
    }
    let start = Instant::now();
    while start.elapsed() < WAIT {
        if let Some(hwnd) = open_overflow() {
            std::thread::sleep(SETTLE);
            return place(app, hwnd, anchor);
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    Ok(())
}

fn place(
    app: &AppHandle,
    overflow: HWND,
    anchor: Option<Anchor>,
) -> AppResult<()> {
    let dock = app
        .get_webview_window("dock")
        .ok_or(AppError::NoDockWindow)?;
    let dock_hwnd = dock.hwnd()?;
    let scale = placement::scale(dock_hwnd);
    let mut dock_rect = RECT::default();
    let mut rect = RECT::default();
    unsafe {
        GetWindowRect(dock_hwnd, &mut dock_rect)?;
        GetWindowRect(overflow, &mut rect)?;
    }
    let bar = placement::reserved_rect().unwrap_or(dock_rect);
    let (w, h) = (rect.right - rect.left, rect.bottom - rect.top);
    let gap = (GAP * scale).round() as i32;
    let margin = (MARGIN * scale).round() as i32;
    let center = match anchor {
        Some(a) => dock_rect.left + ((a.x + a.width / 2.0) * scale).round() as i32,
        None => dock_rect.right - margin - w / 2,
    };
    let monitor = placement::monitor_rect_at(center, (bar.top + bar.bottom) / 2);
    let x = (center - w / 2).clamp(
        monitor.left + margin,
        (monitor.right - margin - w).max(monitor.left + margin),
    );
    let y = match EDGE {
        Edge::Bottom => bar.top - gap - h,
        Edge::Top => bar.bottom + gap,
    };
    unsafe {
        SetWindowPos(
            overflow,
            None,
            x,
            y,
            0,
            0,
            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
        )?;
    }
    Ok(())
}

/// XAML adasının penceresi. Görev çubuğu / taşma penceresi gizliyken UI Automation
/// üst pencereden hiçbir öğe vermez (ölçüm: 0), bu alt pencereden hepsini verir.
const BRIDGE: PCWSTR = w!("Windows.UI.Composition.DesktopWindowContentBridge");

fn automation() -> Option<IUIAutomation> {
    super::com_mta();
    unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER) }.ok()
}

/// `parent`'ın XAML adasındaki (yoksa kendisindeki) bütün öğeler.
fn elements(auto: &IUIAutomation, parent: HWND) -> Vec<IUIAutomationElement> {
    unsafe {
        let root = FindWindowExW(Some(parent), None, BRIDGE, None).unwrap_or(parent);
        let Ok(found) = auto.ElementFromHandle(root).and_then(|r| {
            let all = auto.CreateTrueCondition()?;
            r.FindAll(TreeScope_Descendants, &all)
        }) else {
            return Vec::new();
        };
        (0..found.Length().unwrap_or(0))
            .filter_map(|i| found.GetElement(i).ok())
            .collect()
    }
}

fn name_of(el: &IUIAutomationElement) -> String {
    unsafe { el.CurrentName() }
        .map(|b| b.to_string())
        .unwrap_or_default()
}

fn id_of(el: &IUIAutomationElement) -> String {
    unsafe { el.CurrentAutomationId() }
        .map(|b| b.to_string())
        .unwrap_or_default()
}

fn invoke(el: &IUIAutomationElement) -> bool {
    unsafe {
        el.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId)
            .and_then(|p| p.Invoke())
            .is_ok()
    }
}

/// Windows 11 görev çubuğundaki "Gizli simgeleri göster" okunu UI Automation ile
/// tetikler (çubuk gizli olsa da çalışır; tuş göndermez, Başlat'ı açmaz).
/// `true`: ok bulundu ve tetiklendi.
pub fn invoke_chevron() -> bool {
    let (Some(taskbar), Some(auto)) = (super::tray_host::explorer_tray(), automation()) else {
        return false;
    };
    let all = elements(&auto, taskbar);
    if all
        .iter()
        .any(|el| is_chevron(&id_of(el), &name_of(el)) && invoke(el))
    {
        return true;
    }
    // Başka dilde ad tanınmaz: ok, uygulama simgesi olmayan tek "NormalButton".
    all.iter().any(|el| {
        let class = unsafe { el.CurrentClassName() }
            .map(|b| b.to_string())
            .unwrap_or_default();
        class == "SystemTray.NormalButton" && id_of(el) == "SystemTrayIcon" && invoke(el)
    })
}

/// Windows'un tepsisindeki (kapalı olsa da) `tip` adlı simgeye tıklar: geri çağırma
/// iletisini bilmediğimiz simgeler için (`tray_probe`). `false`: bulunamadı.
pub fn click_icon(tip: &str, right: bool) -> bool {
    let Some(auto) = automation() else {
        return false;
    };
    let icons: Vec<_> = [overflow(), super::tray_host::explorer_tray()]
        .into_iter()
        .flatten()
        .flat_map(|h| elements(&auto, h))
        .filter(|el| id_of(el) == "NotifyItemIcon")
        .collect();
    let names: Vec<String> = icons.iter().map(name_of).collect();
    let Some(i) = best_match(&names, tip) else {
        return false;
    };
    if right {
        icons[i]
            .cast::<IUIAutomationElement3>()
            .and_then(|e| unsafe { e.ShowContextMenu() })
            .is_ok()
    } else {
        invoke(&icons[i])
    }
}

/// Önce aynı ad, sonra biri ötekinin başı (ipucu sonradan uzayabilir).
fn best_match(names: &[String], tip: &str) -> Option<usize> {
    let norm = |s: &str| {
        s.split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .to_lowercase()
    };
    let tip = norm(tip);
    if tip.is_empty() {
        return None;
    }
    let names: Vec<String> = names.iter().map(|n| norm(n)).collect();
    names.iter().position(|n| *n == tip).or_else(|| {
        names
            .iter()
            .position(|n| !n.is_empty() && (n.starts_with(&tip) || tip.starts_with(n.as_str())))
    })
}

/// Win11: AutomationId "NotificationChevron"; ad yerelleşir ("Show hidden icons" /
/// "Gizli simgeleri göster"), yedek olarak ona da bakılır.
fn is_chevron(id: &str, name: &str) -> bool {
    let id = id.to_lowercase();
    let name = name.to_lowercase();
    id.contains("notificationchevron")
        || name.contains("hidden icons")
        || name.contains("gizli simge")
}

#[cfg(test)]
mod tests {
    use super::{best_match, is_chevron};

    #[test]
    fn finds_chevron() {
        assert!(is_chevron("NotificationChevron", ""));
        assert!(is_chevron("", "Show Hidden Icons"));
        assert!(is_chevron("", "Gizli simgeleri göster"));
        assert!(!is_chevron("SystemTrayIcon", "Volume"));
    }
    #[test]
    fn matches_tray_names() {
        let names = ["Spotify Free".into(), "Java Update 0%".into(), "Spotify".into()];
        assert_eq!(best_match(&names, "Spotify"), Some(2));
        assert_eq!(best_match(&names, "Java Update\r\n0% Complete"), Some(1));
        assert_eq!(best_match(&names, "Steam"), None);
        assert_eq!(best_match(&names, ""), None);
    }
}
