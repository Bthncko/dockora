//! Dock penceresinin ekrandaki yeri.
//!
//! Ekranda ayrılan şerit (AppBar, bölüm 4.1) yalnızca bar yüksekliğindedir.
//! Pencere ise her zaman bar + büyütme payı yüksekliğindedir ve hiç yeniden
//! boyutlanmaz (bölüm 3.2).
//!
//! Neden Plan A değil: pencereyi yukarı doğru büyütmek alt kenarda hem ilk
//! karede titreme (WebView eski boyutta çiziliyor) hem de büyüyen ikonların
//! eski pencere sınırında kesilmesine yol açtı.
//!
//! Plan B'nin yoklamasız türevi: pencereye `SetWindowRgn` ile bölge veriyoruz.
//! Normalde bölge yalnızca bar şeridi; dışındaki şeffaf pay hem görünmez hem
//! de tıklamaları alttaki pencereye geçirir. İmleç bara girince (frontend
//! bildirir) bölge tüm pencereye açılır, çıkınca geri daralır. Bar her zaman
//! bölgenin içinde olduğundan girişi sayfa kendisi algılar; imleç yoklamaya gerek yok.

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    CreateRectRgn, DeleteObject, GetMonitorInfoW, HGDIOBJ, HRGN, MONITOR_DEFAULTTONEAREST,
    MONITOR_DEFAULTTOPRIMARY, MONITORINFO, MonitorFromPoint, RDW_ALLCHILDREN, RDW_INVALIDATE,
    RDW_UPDATENOW, RedrawWindow, SetWindowRgn,
};
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::WindowsAndMessaging::{SWP_NOACTIVATE, SWP_NOZORDER, SetWindowPos};

use super::appbar;
use crate::config::{Config, DOCK_PERCENT, DockConfig, DockWidth};
use crate::error::AppResult;

/// Çubuğun ekran kenarının karşı tarafındaki payı (mantıksal piksel).
pub const TOP_PAD: f64 = 4.0;
/// Tam genişlikte çubuğun iki yandaki boşluğu → `--bar-gap-side`.
pub const SIDE_GAP: f64 = 12.0;
/// Ayrılan şerit varsayılanı: 4 üst pay + 52 çubuk + 8 alt boşluk. Gerçek değer
/// `theme.dock` ayarından hesaplanır (`Spec::strip`); sayfa `--bar-height`'ı
/// `lib/theme.ts` ile aynı formülden yazar, `tokens.css` varsayılanı bununla aynıdır.
#[cfg(test)]
pub const BAR_HEIGHT: f64 = 64.0;
/// Büyütülen ikonların taştığı en az pay (bölüm 3.2) → `--magnify-pad`.
pub const MAGNIFY_PAD: f64 = 44.0;
/// Otomatik gizlenmede kenardaki tetik şeridi (mantıksal piksel).
const TRIGGER: f64 = 2.0;

/// Kullanıcının boyut ayarı (7.9, `theme.scale`): sayfa CSS `zoom` ile aynı
/// çarpanla büyür, ayrılan şerit ve pay da. f64 bitleri olarak saklanır.
static UI_SCALE: AtomicU64 = AtomicU64::new(0x3FF0_0000_0000_0000); // 1.0

pub fn set_ui_scale(scale: f64) {
    UI_SCALE.store(scale.to_bits(), Ordering::SeqCst);
}

pub fn ui_scale() -> f64 {
    f64::from_bits(UI_SCALE.load(Ordering::SeqCst))
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Edge {
    #[allow(dead_code)] // Geliştirmede üst kenar kullanılmıştı; ayarlara açılacak.
    Top,
    Bottom,
}

/// Frontend'deki `DOCK_EDGE` ile aynı tutulmalı.
pub const EDGE: Edge = Edge::Bottom;

/// Dock genişliği (çözülmüş hâl).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Width {
    Full,
    Content,
    Percent(f64),
}

/// `theme.dock` geometrisi, mantıksal piksel (boyut ayarı hariç) ve sınırlanmış.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spec {
    pub height: f64,
    pub edge_gap: f64,
    pub floating: bool,
    pub width: Width,
    pub magnify: f64,
    pub icon_size: f64,
    pub reserve: bool,
    /// Gölgenin / parıltının çubuğun dışına taştığı mesafe (mantıksal px); yüzen /
    /// dar dock'ta pencere bölgesi bu kadar genişler (yoksa gölge kırpılır).
    pub halo: f64,
}

impl Default for Spec {
    fn default() -> Self {
        Self::from_dock(&DockConfig::default())
    }
}

impl Spec {
    pub fn from_dock(d: &DockConfig) -> Self {
        let width = match &d.width {
            DockWidth::Percent(p) if p.is_finite() => {
                Width::Percent(p.clamp(DOCK_PERCENT.0, DOCK_PERCENT.1))
            }
            DockWidth::Mode(m) if m == "content" => Width::Content,
            _ => Width::Full,
        };
        Self {
            height: d.height_px(),
            edge_gap: d.edge_gap_px(),
            floating: d.floating,
            width,
            magnify: d.magnify_value(),
            icon_size: d.icon_size_px(),
            reserve: d.reserve,
            halo: d.halo_px(),
        }
    }

    /// Yerleşimi (şerit kalınlığı, genişlik) etkileyen alanlar; `halo` yalnızca bölgeyi değiştirir.
    pub fn geometry(&self) -> Self {
        Self { halo: 0.0, ..*self }
    }

    /// Bugünkü dock gibi: ayrılan şeridin tamamı pencere bölgesi.
    pub fn legacy_region(&self) -> bool {
        !self.floating && self.width == Width::Full
    }

    /// Ayrılan şerit (mantıksal): üst pay + çubuk + kenar boşluğu.
    pub fn strip(&self) -> f64 {
        TOP_PAD + self.height + self.edge_gap
    }

    /// Büyüyen ikonların taştığı pay (mantıksal): varsayılanda 44.
    pub fn pad(&self) -> f64 {
        (self.icon_size * (self.magnify - 1.0) + 12.0)
            .round()
            .max(MAGNIFY_PAD)
    }
}

/// Ayrılan şeridin kalınlığı (fiziksel piksel).
pub fn thickness(spec: &Spec, scale: f64) -> i32 {
    (spec.strip() * scale).round() as i32
}

/// Büyütme payı (fiziksel piksel).
pub fn pad_px(spec: &Spec, scale: f64) -> i32 {
    (spec.pad() * scale).round() as i32
}

/// Çubuğun görünen genişliği (fiziksel piksel). `content_px`: sayfanın bildirdiği
/// gerçek genişlik (0 = henüz yok: tam genişlik, tıklamayı hiç kesmesin).
pub fn bar_width(spec: &Spec, window_w: i32, content_px: i32, scale: f64) -> i32 {
    let full = (window_w - 2 * (SIDE_GAP * scale).round() as i32).max(0);
    match spec.width {
        Width::Full => full,
        Width::Content if content_px > 0 => content_px.min(window_w),
        Width::Content => full,
        Width::Percent(p) => ((f64::from(window_w) * p / 100.0).round() as i32).min(window_w),
    }
}

/// Yerleşimin fiziksel piksel ölçüleri.
#[derive(Clone, Copy, Debug)]
pub struct Dims {
    pub window_w: i32,
    /// Büyütme payı.
    pub pad: i32,
    /// Ayrılan şerit kalınlığı.
    pub thickness: i32,
    /// Sayfanın bildirdiği çubuk genişliği (0 = yok).
    pub content_px: i32,
    pub scale: f64,
}

/// Görünen çubuğun pencere içindeki dikdörtgeni (fiziksel piksel).
/// Pencere = şerit + `pad`; alt kenarda şerit pencerenin altında.
pub fn bar_box(spec: &Spec, edge: Edge, d: Dims) -> RECT {
    let w = bar_width(spec, d.window_w, d.content_px, d.scale);
    let left = (d.window_w - w) / 2;
    let h = (spec.height * d.scale).round() as i32;
    let gap = (spec.edge_gap * d.scale).round() as i32;
    let (top, bottom) = match edge {
        Edge::Bottom => {
            let bottom = d.pad + d.thickness - gap;
            (bottom - h, bottom)
        }
        Edge::Top => (gap, gap + h),
    };
    RECT {
        left,
        top,
        right: left + w,
        bottom,
    }
}

/// Çubuk dikdörtgenini gölge payı kadar genişletir (pencerenin içinde kalacak şekilde).
fn with_halo(b: RECT, halo: i32, window_w: i32, window_h: i32) -> RECT {
    RECT {
        left: (b.left - halo).max(0),
        top: (b.top - halo).max(0),
        right: (b.right + halo).min(window_w),
        bottom: (b.bottom + halo).min(window_h),
    }
}

/// Pencere bölgesi (pencere koordinatı). `None` = bölge yok (tüm pencere).
/// Büyütme sürerken yalnızca bugünkü tam genişlikli şeritte tüm pencere açılır;
/// dar / yüzen dock çubuğun yatay aralığında kalır (dışı tıklamayı geçirir).
///
/// Yüzen / dar dock'ta bölge çubuğun gölge payı (`Spec::halo`) kadar dışına taşar:
/// gölge ve parıltı kırpılmaz. Karşılığı: çubuğun çevresindeki o ince halka tıklamayı
/// alttaki pencereye geçirmez; gölge yoksa (0) pay da yok, çubuk dışı tamamen geçirgendir.
pub fn region(spec: &Spec, edge: Edge, d: Dims, expanded: bool) -> Option<RECT> {
    if spec.legacy_region() {
        if expanded {
            return None;
        }
        return Some(match edge {
            Edge::Bottom => RECT {
                left: 0,
                top: d.pad,
                right: d.window_w,
                bottom: d.pad + d.thickness,
            },
            Edge::Top => RECT {
                left: 0,
                top: 0,
                right: d.window_w,
                bottom: d.thickness,
            },
        });
    }
    let window_h = d.pad + d.thickness;
    let halo = (spec.halo * d.scale).ceil() as i32;
    let b = with_halo(bar_box(spec, edge, d), halo, d.window_w, window_h);
    if expanded {
        return Some(RECT {
            top: 0,
            bottom: window_h,
            ..b
        });
    }
    Some(b)
}

/// Otomatik gizlenmede kenardaki tetik şeridi (pencere koordinatı, tüm genişlik).
pub fn trigger_region(edge: Edge, d: Dims, trigger: i32) -> RECT {
    match edge {
        Edge::Bottom => RECT {
            left: 0,
            top: d.pad + d.thickness - trigger,
            right: d.window_w,
            bottom: d.pad + d.thickness,
        },
        Edge::Top => RECT {
            left: 0,
            top: 0,
            right: d.window_w,
            bottom: trigger,
        },
    }
}

struct Geometry {
    expanded: bool,
    /// Otomatik gizlenme (8.10): bölge kenardaki tetik şeridi.
    hidden: bool,
    /// AppBar'ın ayırdığı şerit (fiziksel piksel, ekran koordinatı).
    reserved: Option<RECT>,
    /// Büyütme payı (fiziksel piksel).
    pad: i32,
    /// Ayrılan şeridin kalınlığı (fiziksel piksel).
    thickness: i32,
    /// Sayfanın bildirdiği çubuk genişliği (fiziksel piksel; 0 = bilinmiyor).
    content_px: i32,
    /// `scale(hwnd)` × boyut ayarı: son yerleşimdeki çarpan.
    scale: f64,
    spec: Spec,
}

static GEOMETRY: Mutex<Geometry> = Mutex::new(Geometry {
    expanded: false,
    hidden: false,
    reserved: None,
    pad: 0,
    thickness: 0,
    content_px: 0,
    scale: 1.0,
    spec: Spec {
        height: 52.0,
        edge_gap: 8.0,
        floating: false,
        width: Width::Full,
        magnify: 1.8,
        icon_size: 40.0,
        reserve: true,
        halo: 8.0,
    },
});

/// Config'teki dock geometrisini yerleşime bildirir (çağıran ardından yeniden yerleştirir).
pub fn set_spec(config: &Config) {
    GEOMETRY.lock().unwrap_or_else(|e| e.into_inner()).spec = Spec::from_dock(&config.theme.dock);
}

pub fn spec() -> Spec {
    GEOMETRY.lock().unwrap_or_else(|e| e.into_inner()).spec
}

/// Sayfa çubuğun gerçek genişliğini bildirdi (fiziksel piksel, "content" kipi).
pub fn set_content_width(hwnd: HWND, px: i32) {
    let changed = {
        let mut g = GEOMETRY.lock().unwrap_or_else(|e| e.into_inner());
        let px = px.max(0);
        let changed = g.content_px != px;
        g.content_px = px;
        changed && g.spec.width == Width::Content
    };
    if changed {
        apply_region(hwnd);
    }
}

/// Ekranda ayrılan yeri yeniden hesaplar (açılış, çözünürlük/DPI değişimi,
/// başka bir appbar'ın değişmesi) ve pencereyi yerleştirir.
pub fn reposition(hwnd: HWND) -> AppResult<()> {
    let monitor = primary_monitor_rect();
    let scale = scale(hwnd) * ui_scale();
    let spec = spec();
    let thickness = thickness(&spec, scale);
    let pad = pad_px(&spec, scale);
    let reserved = appbar::set_pos(hwnd, monitor, thickness, spec.reserve)
        .unwrap_or_else(|| edge_strip(monitor, thickness));
    {
        let mut g = GEOMETRY.lock().unwrap_or_else(|e| e.into_inner());
        g.reserved = Some(reserved);
        g.pad = pad;
        g.thickness = thickness;
        g.scale = scale;
    }

    // Pencere = ayrılan şerit + ekranın içine doğru pay.
    let window = match EDGE {
        Edge::Bottom => RECT {
            top: reserved.top - pad,
            ..reserved
        },
        Edge::Top => RECT {
            bottom: reserved.bottom + pad,
            ..reserved
        },
    };
    // Kilit bırakıldı: SetWindowPos pencere mesajı tetikler.
    unsafe {
        SetWindowPos(
            hwnd,
            None,
            window.left,
            window.top,
            window.right - window.left,
            window.bottom - window.top,
            SWP_NOZORDER | SWP_NOACTIVATE,
        )?;
    }
    apply_region(hwnd);
    Ok(())
}

/// Yalnızca pencere bölgesini yeniden hesaplar (gölge payı değişti; yerleşim aynı).
pub fn refresh_region(hwnd: HWND) {
    apply_region(hwnd);
}

/// Büyütme sırasında görünür/tıklanır bölgeyi tüm pencereye açar / bara daraltır.
pub fn set_expanded(hwnd: HWND, expanded: bool) {
    GEOMETRY.lock().unwrap_or_else(|e| e.into_inner()).expanded = expanded;
    apply_region(hwnd);
    if !expanded {
        appbar::poke_autohide();
    }
}

/// Büyütme / sürükleme sürüyor (otomatik gizlenme beklesin).
pub fn is_expanded() -> bool {
    GEOMETRY.lock().unwrap_or_else(|e| e.into_inner()).expanded
}

/// Otomatik gizlenme (8.10): bölgeyi kenardaki tetik şeridine indir / geri aç.
pub fn set_hidden(hwnd: HWND, hidden: bool) {
    GEOMETRY.lock().unwrap_or_else(|e| e.into_inner()).hidden = hidden;
    apply_region(hwnd);
}

/// Bölgeyi pencereye verir. Başarılıysa sahibi sistemdir; başarısızsa biz bırakırız.
unsafe fn set_region(hwnd: HWND, region: HRGN) {
    unsafe {
        if SetWindowRgn(hwnd, Some(region), true) == 0 {
            let _ = DeleteObject(HGDIOBJ(region.0));
        }
    }
}

fn apply_region(hwnd: HWND) {
    let (expanded, hidden, reserved, pad, thickness, content_px, scale, spec) = {
        let g = GEOMETRY.lock().unwrap_or_else(|e| e.into_inner());
        (
            g.expanded,
            g.hidden,
            g.reserved,
            g.pad,
            g.thickness,
            g.content_px,
            g.scale,
            g.spec,
        )
    };
    let Some(reserved) = reserved else { return };
    let dims = Dims {
        window_w: reserved.right - reserved.left,
        pad,
        thickness,
        content_px,
        scale,
    };
    unsafe {
        if hidden {
            // Ekran kenarında ince tetik şeridi: imleç değince sayfa haber verir.
            let trigger = (TRIGGER * self::scale(hwnd)).round().max(2.0) as i32;
            let r = trigger_region(EDGE, dims, trigger);
            set_region(hwnd, CreateRectRgn(r.left, r.top, r.right, r.bottom));
            return;
        }
        match region(&spec, EDGE, dims, expanded) {
            Some(r) => set_region(hwnd, CreateRectRgn(r.left, r.top, r.right, r.bottom)),
            None => {
                // Bölge yok = tüm pencere.
                SetWindowRgn(hwnd, None, true);
                // WebView2 bölge dışındaki alanı çizmeyi atlıyor; bölge açılınca
                // yeni kare üretmezse büyüyen ikonların üstü kesik kalıyordu.
                let _ = RedrawWindow(
                    Some(hwnd),
                    None,
                    None,
                    RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW,
                );
            }
        }
    }
}

/// Bar şeridi (fiziksel piksel, ekran koordinatı); popup'lar bunun üstüne açılır.
pub fn reserved_rect() -> Option<RECT> {
    GEOMETRY.lock().unwrap_or_else(|e| e.into_inner()).reserved
}

/// Görünen dock şekli (fiziksel piksel, ekran koordinatı): paneller, önizleme ve
/// taşma penceresi bunun kenarına yaslanır. Bugünkü tam genişlikli şeritte ayrılan
/// şeridin kendisidir; yüzen / dar dock'ta çubuğun görünen dikdörtgeni.
pub fn shape_rect() -> Option<RECT> {
    let (reserved, pad, thickness, content_px, scale, spec) = {
        let g = GEOMETRY.lock().unwrap_or_else(|e| e.into_inner());
        (
            g.reserved?,
            g.pad,
            g.thickness,
            g.content_px,
            g.scale,
            g.spec,
        )
    };
    if spec.legacy_region() {
        return Some(reserved);
    }
    let dims = Dims {
        window_w: reserved.right - reserved.left,
        pad,
        thickness,
        content_px,
        scale,
    };
    let b = bar_box(&spec, EDGE, dims);
    // Pencerenin ekrandaki sol / üst kenarı: şerit + pay.
    let top = match EDGE {
        Edge::Bottom => reserved.top - pad,
        Edge::Top => reserved.top,
    };
    Some(RECT {
        left: reserved.left + b.left,
        top: top + b.top,
        right: reserved.left + b.right,
        bottom: top + b.bottom,
    })
}

/// AppBar yoksa: monitörün kenarında bar kalınlığında şerit.
fn edge_strip(monitor: RECT, thickness: i32) -> RECT {
    match EDGE {
        Edge::Bottom => RECT {
            top: monitor.bottom - thickness,
            ..monitor
        },
        Edge::Top => RECT {
            bottom: monitor.top + thickness,
            ..monitor
        },
    }
}

/// v1 yalnızca birincil ekran (bölüm 11).
pub fn primary_monitor_rect() -> RECT {
    unsafe {
        let monitor = MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY);
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let _ = GetMonitorInfoW(monitor, &mut info);
        info.rcMonitor
    }
}

/// Noktanın bulunduğu (ya da en yakın) monitörün dikdörtgeni (8.1: çoklu monitöre hazırlık).
pub fn monitor_rect_at(x: i32, y: i32) -> RECT {
    unsafe {
        let monitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let _ = GetMonitorInfoW(monitor, &mut info);
        info.rcMonitor
    }
}

pub fn scale(hwnd: HWND) -> f64 {
    match unsafe { GetDpiForWindow(hwnd) } {
        0 => 1.0,
        dpi => dpi as f64 / 96.0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dims(spec: &Spec, window_w: i32, content_px: i32, scale: f64) -> Dims {
        Dims {
            window_w,
            pad: pad_px(spec, scale),
            thickness: thickness(spec, scale),
            content_px,
            scale,
        }
    }

    fn rect(l: i32, t: i32, r: i32, b: i32) -> RECT {
        RECT {
            left: l,
            top: t,
            right: r,
            bottom: b,
        }
    }

    #[test]
    fn default_spec_is_todays_dock() {
        let spec = Spec::default();
        assert_eq!(spec.strip(), BAR_HEIGHT);
        assert_eq!(spec.pad(), MAGNIFY_PAD);
        assert!(spec.legacy_region() && spec.reserve);
        assert_eq!(thickness(&spec, 1.0), 64);
        assert_eq!(thickness(&spec, 1.5), 96);
        assert_eq!(pad_px(&spec, 1.25), 55);
    }

    #[test]
    fn thickness_follows_height_and_edge_gap() {
        let spec = Spec {
            height: 60.0,
            edge_gap: 16.0,
            ..Spec::default()
        };
        assert_eq!(thickness(&spec, 1.0), 80);
        // Büyük simge + büyütme payı büyür, küçükte en az 44.
        let big = Spec {
            icon_size: 64.0,
            magnify: 2.2,
            ..Spec::default()
        };
        assert_eq!(big.pad(), 89.0);
        let small = Spec {
            icon_size: 28.0,
            magnify: 1.0,
            ..Spec::default()
        };
        assert_eq!(small.pad(), 44.0);
    }

    #[test]
    fn spec_clamps_config() {
        let mut d = DockConfig {
            height: 500.0,
            edge_gap: -3.0,
            width: DockWidth::Percent(10.0),
            ..DockConfig::default()
        };
        let s = Spec::from_dock(&d);
        assert_eq!((s.height, s.edge_gap), (88.0, 0.0));
        assert_eq!(s.width, Width::Percent(40.0));
        d.width = DockWidth::Mode("content".into());
        assert_eq!(Spec::from_dock(&d).width, Width::Content);
        d.width = DockWidth::Mode("bozuk".into());
        assert_eq!(Spec::from_dock(&d).width, Width::Full);
    }

    #[test]
    fn widths() {
        let mut spec = Spec::default();
        assert_eq!(bar_width(&spec, 1920, 0, 1.0), 1896);
        assert_eq!(bar_width(&spec, 1920, 0, 1.5), 1884);
        spec.width = Width::Percent(50.0);
        assert_eq!(bar_width(&spec, 1920, 0, 1.0), 960);
        spec.width = Width::Content;
        // Genişlik henüz bildirilmediyse tam genişlik (tıklama kesilmez).
        assert_eq!(bar_width(&spec, 1920, 0, 1.0), 1896);
        assert_eq!(bar_width(&spec, 1920, 700, 1.0), 700);
        assert_eq!(bar_width(&spec, 1920, 5000, 1.0), 1920);
    }

    #[test]
    fn legacy_region_is_whole_strip() {
        let spec = Spec::default();
        let d = dims(&spec, 1920, 0, 1.0);
        assert_eq!(
            region(&spec, Edge::Bottom, d, false),
            Some(rect(0, 44, 1920, 108))
        );
        assert_eq!(
            region(&spec, Edge::Top, d, false),
            Some(rect(0, 0, 1920, 64))
        );
        assert_eq!(region(&spec, Edge::Bottom, d, true), None);
    }

    #[test]
    fn bar_box_matches_css_for_default_bar() {
        // Bugünkü dock: alt kenarda çubuk kenardan 8, şeridin üstünden 4 px içeride.
        let spec = Spec::default();
        let d = dims(&spec, 1920, 0, 1.0);
        assert_eq!(bar_box(&spec, Edge::Bottom, d), rect(12, 48, 1908, 100));
        assert_eq!(bar_box(&spec, Edge::Top, d), rect(12, 8, 1908, 60));
    }

    #[test]
    fn floating_region_covers_only_the_shape() {
        let spec = Spec {
            floating: true,
            width: Width::Content,
            edge_gap: 16.0,
            height: 56.0,
            halo: 0.0,
            ..Spec::default()
        };
        let d = dims(&spec, 1920, 600, 1.0);
        // şerit 4 + 56 + 16 = 76, pay 44 → pencere yüksekliği 120.
        assert_eq!(d.thickness, 76);
        let bottom = region(&spec, Edge::Bottom, d, false).unwrap();
        assert_eq!(bottom, rect(660, 48, 1260, 104));
        let top = region(&spec, Edge::Top, d, false).unwrap();
        assert_eq!(top, rect(660, 16, 1260, 72));
        // Büyütmede yatay aralık aynı, dikey tüm pencere.
        let open = region(&spec, Edge::Bottom, d, true).unwrap();
        assert_eq!(
            (open.left, open.right, open.top, open.bottom),
            (660, 1260, 0, 120)
        );
        // Tam genişlikli yüzen dock da dar bölge alır.
        let wide = Spec {
            width: Width::Full,
            ..spec
        };
        assert!(!wide.legacy_region());
        let r = region(&wide, Edge::Bottom, dims(&wide, 1920, 0, 1.0), false).unwrap();
        assert_eq!((r.left, r.right), (12, 1908));
    }

    #[test]
    fn halo_widens_region_without_leaving_the_window() {
        let spec = Spec {
            floating: true,
            width: Width::Content,
            edge_gap: 16.0,
            height: 56.0,
            halo: 20.0,
            ..Spec::default()
        };
        let d = dims(&spec, 1920, 600, 1.0);
        // Çubuk (660, 48, 1260, 104) her yönde 20 px; alt pencerenin dışına çıkmaz (120).
        assert_eq!(
            region(&spec, Edge::Bottom, d, false),
            Some(rect(640, 28, 1280, 120))
        );
        // Büyütmede yatay pay korunur, dikey tüm pencere.
        let open = region(&spec, Edge::Bottom, d, true).unwrap();
        assert_eq!(
            (open.left, open.right, open.top, open.bottom),
            (640, 1280, 0, 120)
        );
        // Ölçekte pay da büyür; üst kenarda 0'ın altına inmez.
        let d2 = dims(&spec, 1920, 600, 1.5);
        let r = region(&spec, Edge::Top, d2, false).unwrap();
        assert_eq!((r.left, r.top), (630, 0));
        // Bugünkü tam şerit etkilenmez.
        let legacy = Spec::default();
        assert_eq!(
            region(&legacy, Edge::Bottom, dims(&legacy, 1920, 0, 1.0), false),
            Some(rect(0, 44, 1920, 108))
        );
    }

    #[test]
    fn halo_follows_shadow_and_glow_and_is_not_geometry() {
        let mut d = DockConfig::default();
        assert_eq!(Spec::from_dock(&d).halo, 8.0);
        d.shadow = 0.0;
        assert_eq!(Spec::from_dock(&d).halo, 0.0);
        d.border = "glow".into();
        assert_eq!(Spec::from_dock(&d).halo, 14.0);
        d.shadow = 1.0;
        assert_eq!(Spec::from_dock(&d).halo, 34.0);
        // Yalnızca gölge değişince yerleşim (AppBar) yenilenmez.
        let a = Spec::from_dock(&DockConfig::default());
        let b = Spec::from_dock(&d);
        assert_ne!(a, b);
        assert_eq!(a.geometry(), b.geometry());
    }

    #[test]
    fn scaled_floating_box() {
        let spec = Spec {
            floating: true,
            width: Width::Percent(50.0),
            ..Spec::default()
        };
        let d = dims(&spec, 3000, 0, 1.5);
        let b = bar_box(&spec, Edge::Bottom, d);
        assert_eq!((b.left, b.right), (750, 2250));
        assert_eq!(b.bottom, d.pad + d.thickness - 12);
        assert_eq!(b.bottom - b.top, 78);
    }

    #[test]
    fn trigger_strip_spans_the_edge() {
        let spec = Spec::default();
        let d = dims(&spec, 1920, 0, 1.0);
        assert_eq!(trigger_region(Edge::Bottom, d, 2), rect(0, 106, 1920, 108));
        assert_eq!(trigger_region(Edge::Top, d, 2), rect(0, 0, 1920, 2));
    }
}
