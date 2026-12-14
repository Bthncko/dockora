//! Dynamic Island kipi: kart penceresi (`flyout`) ekranın üst ortasında (ya da dock'un
//! üstünde) boşta da görünür kalır; hap CSS ile genişleyip küçülür.
//!
//! Pencere bir kez en büyük kartın boyuna (yalnızca büyüyerek) sabitlenir; kare başına
//! `SetWindowPos` yoktur. Hapın dışı `SetWindowRgn` ile kesilir: bölge dışı çizilmez ve
//! tıklamayı yutmaz (dock'taki `placement.rs` ile aynı yöntem). Sayfa evreyi bildirir:
//! - `Idle`: bölge = küçük hap (+ birkaç piksel pay),
//! - `Expanded`: bölge = hedef kart boyu + gölge payı; genişlemeden ÖNCE açılır,
//!   küçülme bittikten SONRA daraltılır (sayfa sıralar),
//! - `Hidden`: boşta hap yok; pencere gizlenir.
//!
//! Üstteyken hap ekranın fiziksel üst kenarına yapışır (`gap_css`: boşluk 0; sayfa üst
//! köşeleri düz, alt köşeleri yuvarlak çizer); dock'un üstündeyken 10 px havada durur.
//!
//! Üzerine gelme: pencere hapın dışında tıklamayı geçirdiği için fare olaylarına
//! güvenilmez; `hover_thread` imleci ~50 ms'de bir hapın dikdörtgenine karşı yoklar ve
//! değişince `island://hover` (bool) yayınlar. Gecikmeleri (niyet / bırakma) sayfa verir.
//!
//! Tam ekranda gizleme: `appbar` ile aynı karar kaynağı (`set_fullscreen_z` →
//! `suppress`, 2 sn'lik `tick`).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, Once};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    CreateRectRgn, DeleteObject, HGDIOBJ, HRGN, RDW_ALLCHILDREN, RDW_INVALIDATE, RDW_UPDATENOW,
    RedrawWindow, SetWindowRgn,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
use windows::Win32::UI::WindowsAndMessaging::{
    GW_HWNDPREV, GetCursorPos, GetWindow, GetWindowRect, HWND_TOPMOST, IsWindowVisible, SW_HIDE,
    SW_SHOWNOACTIVATE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos, ShowWindow,
};

use super::flyout::{self, PAD};
use super::notify::area_in;
use super::placement;
use crate::error::AppResult;
use crate::services::flyout_profiles;

/// Hapın ekran kenarına uzaklığı (CSS piksel; sayfa `islandGap` ile aynı): üstte kenara
/// yapışık (0), dock'un üstünde 10.
pub fn gap_css(bottom: bool) -> f64 {
    if bottom { 10.0 } else { 0.0 }
}
/// Üzerine gelme dikdörtgeninin hap çevresindeki payı (fiziksel piksel).
const HOVER_MARGIN: i32 = 1;
/// İmleç yoklama aralığı: ada görünürken / değilken.
const HOVER_POLL: Duration = Duration::from_millis(50);
const HOVER_POLL_IDLE: Duration = Duration::from_millis(400);
/// Üzerine gelme olayı (payload: bool).
pub const HOVER_EVENT: &str = "island://hover";
/// Boşta hapın etrafındaki bölge payı (fiziksel piksel alt sınırı).
const IDLE_MARGIN: i32 = 3;

/// Hapın sayfadaki durumu.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    Hidden,
    Idle,
    Expanded,
}

impl Phase {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "hidden" => Some(Self::Hidden),
            "idle" => Some(Self::Idle),
            "expanded" => Some(Self::Expanded),
            _ => None,
        }
    }
}

/// Pencere koordinatında dikdörtgen (fiziksel piksel).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Box4 {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Box4 {
    fn area(self) -> i64 {
        i64::from(self.right - self.left) * i64::from(self.bottom - self.top)
    }
}

/// `w`×`h` pencerenin `area` içindeki sol üst köşesi: yatayda ortalı, üstte ya da altta dipte.
pub fn window_origin(area: RECT, w: i32, h: i32, bottom: bool) -> (i32, i32) {
    let x = area.left + (area.right - area.left - w) / 2;
    let y = if bottom { area.bottom - h } else { area.top };
    (
        x.clamp(area.left, (area.right - w).max(area.left)),
        y.clamp(area.top, (area.bottom - h).max(area.top)),
    )
}

/// Hapın (`pill`, pencerede yatayda ortalı, üst / alt kenardan `gap` içeride) etrafında
/// `margin` paylı bölge; pencereyle kesişir.
pub fn pill_region(win: (i32, i32), pill: (i32, i32), gap: i32, bottom: bool, margin: i32) -> Box4 {
    let left = (win.0 - pill.0) / 2 - margin;
    let (top, bottom_edge) = if bottom {
        (win.1 - gap - pill.1 - margin, win.1 - gap + margin)
    } else {
        (gap - margin, gap + pill.1 + margin)
    };
    Box4 {
        left: left.clamp(0, win.0),
        top: top.clamp(0, win.1),
        right: (left + pill.0 + 2 * margin).clamp(0, win.0),
        bottom: bottom_edge.clamp(0, win.1),
    }
}

/// Bir evrenin sonucu: pencere görünsün mü, bölge ne olsun (`None`: bölgeye dokunma).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Plan {
    pub visible: bool,
    pub region: Option<Box4>,
}

/// Boyutlar fiziksel piksel; `pad`: açıkken gölge payı.
pub fn plan(
    phase: Phase,
    win: (i32, i32),
    pill: (i32, i32),
    gap: i32,
    pad: i32,
    bottom: bool,
) -> Plan {
    match phase {
        Phase::Hidden => Plan {
            visible: false,
            region: None,
        },
        Phase::Idle => Plan {
            visible: true,
            region: Some(pill_region(win, pill, gap, bottom, IDLE_MARGIN)),
        },
        Phase::Expanded => Plan {
            visible: true,
            region: Some(pill_region(win, pill, gap, bottom, pad)),
        },
    }
}

#[derive(Clone, Copy)]
struct Placed {
    hwnd: isize,
    /// Pencerenin ekrandaki sol üst köşesi.
    origin: (i32, i32),
    win: (i32, i32),
    bottom: bool,
}

#[derive(Clone, Copy)]
struct Last {
    phase: Phase,
    pill: (f64, f64),
    zoom: f64,
}

struct State {
    placed: Option<Placed>,
    last: Option<Last>,
    /// Pencereye verilen bölgenin alanı (büyürken yeniden çizdirmek için).
    region_area: i64,
}

static STATE: Mutex<State> = Mutex::new(State {
    placed: None,
    last: None,
    region_area: 0,
});
/// Ada kipi açık (pencereyi sayfa ada olarak yönetiyor).
static ACTIVE: AtomicBool = AtomicBool::new(false);
/// Sayfa pencerenin görünmesini istiyor (`Idle` / `Expanded`).
static WANT_VISIBLE: AtomicBool = AtomicBool::new(false);
/// Tam ekran / sunum nedeniyle gizli.
static SUPPRESSED: AtomicBool = AtomicBool::new(false);
/// İmleç hapın üstünde (son yayınlanan değer).
static HOVER: AtomicBool = AtomicBool::new(false);
static HOVER_THREAD: Once = Once::new();
/// Oyun modu: bildirim damlası için ada tam ekranda da kısa süre görünür (bu ana kadar).
/// Sayfa damla bitince kendisi kapatır; süre yalnızca takılı kalmaya karşı sigorta.
static PEEK_UNTIL: Mutex<Option<Instant>> = Mutex::new(None);
/// Bir damla en çok bu kadar görünür kalabilir (üzerine gelince uzar).
const PEEK_MAX: Duration = Duration::from_secs(40);

fn state() -> std::sync::MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn active() -> bool {
    ACTIVE.load(Ordering::SeqCst)
}

fn hwnd_of(raw: isize) -> HWND {
    HWND(raw as *mut _)
}

/// Bölgeyi pencereye verir. Başarılıysa sahibi sistemdir; başarısızsa biz bırakırız.
unsafe fn set_region(hwnd: HWND, region: HRGN) {
    unsafe {
        if SetWindowRgn(hwnd, Some(region), true) == 0 {
            let _ = DeleteObject(HGDIOBJ(region.0));
        }
    }
}

fn apply_region(st: &mut State, hwnd: HWND, r: Box4) {
    let grow = r.area() > st.region_area;
    st.region_area = r.area();
    unsafe {
        set_region(hwnd, CreateRectRgn(r.left, r.top, r.right, r.bottom));
        if grow {
            // WebView2 bölge dışını çizmeyi atlıyor; bölge açılınca yeni kare üretmezse
            // genişleyen hapın üstü kesik kalıyordu (placement.rs'deki ders).
            let _ = RedrawWindow(
                Some(hwnd),
                None,
                None,
                RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW,
            );
        }
    }
}

/// Son evreye göre bölge ve görünürlüğü uygular (pencere boyu / DPI değişince de).
fn reapply(st: &mut State) {
    let (Some(p), Some(l)) = (st.placed, st.last) else {
        return;
    };
    let hwnd = hwnd_of(p.hwnd);
    let s = l.zoom * placement::scale(hwnd);
    let px = |v: f64| (v * s).round() as i32;
    let plan = plan(
        l.phase,
        p.win,
        (px(l.pill.0), px(l.pill.1)),
        px(gap_css(p.bottom)),
        px(PAD),
        p.bottom,
    );
    WANT_VISIBLE.store(plan.visible, Ordering::SeqCst);
    if let Some(r) = plan.region {
        apply_region(st, hwnd, r);
    }
    apply_visibility(hwnd);
}

fn peeking() -> bool {
    PEEK_UNTIL
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .is_some_and(|t| Instant::now() < t)
}

fn apply_visibility(hwnd: HWND) {
    let show =
        WANT_VISIBLE.load(Ordering::SeqCst) && (!SUPPRESSED.load(Ordering::SeqCst) || peeking());
    unsafe {
        if show {
            if !IsWindowVisible(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            }
        } else if IsWindowVisible(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_HIDE);
        }
    }
}

/// Pencerenin boyu (sayfadaki çerçeve, CSS piksel, zoom öncesi) ve yeri. Aynıysa dokunmaz
/// (her çağrı WebView2'yi boş yere yeniden boyutlar). Görünürlüğü `phase` belirler.
pub fn layout(app: &AppHandle, width: f64, height: f64, zoom: f64) -> AppResult<()> {
    let hwnd = flyout::window(app)?.hwnd()?;
    let cfg = flyout_profiles::effective(app);
    let bottom = cfg.island.position == "aboveDock";
    // Ada hep ana ekranda durur (sürekli göründüğü için "imlecin ekranı" anlamsız).
    let (monitor, dpi) = flyout::monitor_rect(flyout::monitor_of("primary"));
    let w = (width * zoom * dpi).round() as i32;
    let h = (height * zoom * dpi).round() as i32;
    let (x, y) = window_origin(area_in(monitor), w, h, bottom);
    ACTIVE.store(true, Ordering::SeqCst);
    ensure_hover_thread(app);
    unsafe {
        let mut cur = RECT::default();
        let same = GetWindowRect(hwnd, &mut cur).is_ok()
            && (
                cur.left,
                cur.top,
                cur.right - cur.left,
                cur.bottom - cur.top,
            ) == (x, y, w, h);
        if !same {
            // Başka DPI'lı ekrana geçince Windows boyutu yeniden hesaplar: ikinci çağrı
            // hedef boyutu o DPI'da yeniden oturtur.
            let before = placement::scale(hwnd);
            SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, w, h, SWP_NOACTIVATE)?;
            if (placement::scale(hwnd) - before).abs() > f64::EPSILON {
                SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, w, h, SWP_NOACTIVATE)?;
            }
        }
    }
    let mut st = state();
    st.placed = Some(Placed {
        hwnd: hwnd.0 as isize,
        origin: (x, y),
        win: (w, h),
        bottom,
    });
    // Pencere boyu değişince hap pencere içinde kayar: bölgeyi yeniden hesapla.
    reapply(&mut st);
    Ok(())
}

/// Hapın evresi ve hedef boyu (CSS piksel, zoom öncesi): bölgeyi ve görünürlüğü ayarlar.
pub fn set_phase(phase: Phase, pill_w: f64, pill_h: f64, zoom: f64) {
    let mut st = state();
    st.last = Some(Last {
        phase,
        pill: (pill_w.max(0.0), pill_h.max(0.0)),
        zoom: if zoom.is_finite() && zoom > 0.0 {
            zoom
        } else {
            1.0
        },
    });
    reapply(&mut st);
}

/// Ada kipinden çık: bölgeyi kaldır; `hide` ise pencereyi gizle (normal kip kendi
/// `layout`'unda gösterir). Ada zaten kapalıysa hiçbir şey yapmaz.
pub fn leave(hwnd: HWND, hide: bool) {
    if !ACTIVE.swap(false, Ordering::SeqCst) {
        return;
    }
    WANT_VISIBLE.store(false, Ordering::SeqCst);
    let mut st = state();
    *st = State {
        placed: None,
        last: None,
        region_area: 0,
    };
    unsafe {
        SetWindowRgn(hwnd, None, true);
        if hide {
            let _ = ShowWindow(hwnd, SW_HIDE);
        }
    }
}

/// Sayfa ada kipini kapattı: bölgeyi kaldırır ve pencereyi gizler.
pub fn off(app: &AppHandle) -> AppResult<()> {
    leave(flyout::window(app)?.hwnd()?, true);
    Ok(())
}

/// Oyun modu: tam ekranda gizli ada, bildirim damlası için görünsün (`on`) ya da damla
/// bitince yeniden gizlensin. Özel tam ekran oyunda (pencere oyunu küçültür) asla görünmez.
pub fn peek(on: bool) {
    if !active() {
        return;
    }
    let allowed = on && !flyout::cards_unsafe();
    *PEEK_UNTIL.lock().unwrap_or_else(|e| e.into_inner()) =
        allowed.then(|| Instant::now() + PEEK_MAX);
    let placed = state().placed;
    if let Some(p) = placed {
        apply_visibility(hwnd_of(p.hwnd));
    }
}

/// Ada şu an tam ekran / sunum yüzünden gizlenmeli mi (`tick` ile aynı karar).
pub fn fullscreen_now() -> bool {
    flyout::exclusive_fullscreen() || flyout::busy().0 || super::appbar::foreground_is_fullscreen()
}

/// Tam ekran hap gizleme/gösterme (dock'la aynı anda: `appbar::set_fullscreen_z`).
pub fn suppress(opening: bool) {
    if !active() {
        return;
    }
    // Çıkışta özel tam ekran / sunum sürüyorsa görünme.
    let hide = opening || flyout::exclusive_fullscreen() || flyout::busy().0;
    set_suppressed(hide);
}

fn set_suppressed(hide: bool) {
    let placed = state().placed;
    SUPPRESSED.store(hide, Ordering::SeqCst);
    if let Some(p) = placed {
        apply_visibility(hwnd_of(p.hwnd));
    }
}

/// Hapın ekrandaki dikdörtgeni (üzerine gelme için): pencere yeri + hap bölgesi.
pub fn hover_rect(origin: (i32, i32), region: Box4) -> RECT {
    RECT {
        left: origin.0 + region.left,
        top: origin.1 + region.top,
        right: origin.0 + region.right,
        bottom: origin.1 + region.bottom,
    }
}

fn contains(r: RECT, p: POINT) -> bool {
    p.x >= r.left && p.x < r.right && p.y >= r.top && p.y < r.bottom
}

/// İmleç şu an hapın üstünde mi. Gizliyken (boşta görünmez, tam ekran) hep hayır.
fn cursor_over() -> bool {
    if !active() || !WANT_VISIBLE.load(Ordering::SeqCst) || SUPPRESSED.load(Ordering::SeqCst) {
        return false;
    }
    let (placed, last) = {
        let st = state();
        (st.placed, st.last)
    };
    let (Some(p), Some(l)) = (placed, last) else {
        return false;
    };
    let hwnd = hwnd_of(p.hwnd);
    let s = l.zoom * placement::scale(hwnd);
    let px = |v: f64| (v * s).round() as i32;
    let region = pill_region(
        p.win,
        (px(l.pill.0), px(l.pill.1)),
        px(gap_css(p.bottom)),
        p.bottom,
        HOVER_MARGIN,
    );
    let mut pt = POINT::default();
    unsafe {
        if GetCursorPos(&mut pt).is_err() {
            return false;
        }
        // Tuşa basılıyken (pencere / dosya sürüklemek) hapa girmek açmaz; zaten üstündeyken
        // basmak (tıklama) üzerine gelmeyi bozmaz.
        if !HOVER.load(Ordering::SeqCst) && GetAsyncKeyState(i32::from(VK_LBUTTON.0)) < 0 {
            return false;
        }
    }
    contains(hover_rect(p.origin, region), pt)
}

/// İmleç yoklama iş parçacığı (ilk `layout`'ta bir kez başlar).
fn ensure_hover_thread(app: &AppHandle) {
    HOVER_THREAD.call_once(|| {
        let app = app.clone();
        let spawned = std::thread::Builder::new()
            .name("island-hover".into())
            .spawn(move || {
                loop {
                    let over = cursor_over();
                    if HOVER.swap(over, Ordering::SeqCst) != over {
                        let _ = app.emit(HOVER_EVENT, over);
                    }
                    let busy = active() && WANT_VISIBLE.load(Ordering::SeqCst);
                    std::thread::sleep(if busy { HOVER_POLL } else { HOVER_POLL_IDLE });
                }
            });
        if let Err(e) = spawned {
            eprintln!("ada imleç iş parçacığı başlatılamadı: {e}");
        }
    });
}

/// 2 sn'de bir (`appbar::tick`) ve ön plan değişince: tam ekran / sunum / özel tam ekran
/// varsa gizle, yoksa göster ve en üstte tut.
pub fn tick() {
    if !active() {
        return;
    }
    let hide = fullscreen_now();
    set_suppressed(hide);
    if (hide && !peeking()) || !WANT_VISIBLE.load(Ordering::SeqCst) {
        return;
    }
    let Some(p) = state().placed else { return };
    let hwnd = hwnd_of(p.hwnd);
    unsafe {
        // Başka bir en üst pencere üstüne çıktıysa geri al (zaten tepedeyse dokunma).
        if IsWindowVisible(hwnd).as_bool()
            && GetWindow(hwnd, GW_HWNDPREV).is_ok_and(|prev| !prev.is_invalid())
        {
            let _ = SetWindowPos(
                hwnd,
                Some(HWND_TOPMOST),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn area() -> RECT {
        RECT {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1000,
        }
    }

    #[test]
    fn origin_centers_and_anchors() {
        assert_eq!(window_origin(area(), 400, 200, false), (760, 0));
        assert_eq!(window_origin(area(), 400, 200, true), (760, 800));
        // Alan ofsetli (dock üstte): üst kenar alanın üstü.
        let a = RECT { top: 64, ..area() };
        assert_eq!(window_origin(a, 400, 200, false), (760, 64));
        // Alandan büyük pencere taşmaz.
        assert_eq!(window_origin(area(), 3000, 2000, false), (0, 0));
    }

    #[test]
    fn region_top_and_bottom() {
        // Pencere 400x200, hap 100x30, uzaklık 10, pay 3.
        let r = pill_region((400, 200), (100, 30), 10, false, 3);
        assert_eq!(
            r,
            Box4 {
                left: 147,
                top: 7,
                right: 253,
                bottom: 43
            }
        );
        let r = pill_region((400, 200), (100, 30), 10, true, 3);
        assert_eq!(
            r,
            Box4 {
                left: 147,
                top: 157,
                right: 253,
                bottom: 193
            }
        );
    }

    #[test]
    fn region_is_clamped_to_window() {
        // Pay üst kenarı aşarsa 0'da kesilir; hap pencereden büyükse pencereyi kaplar.
        let r = pill_region((400, 200), (100, 30), 2, false, 24);
        assert_eq!((r.top, r.left), (0, 126));
        let r = pill_region((400, 200), (500, 300), 10, false, 24);
        assert_eq!(
            r,
            Box4 {
                left: 0,
                top: 0,
                right: 400,
                bottom: 200
            }
        );
        // Boş hap: yine geçerli (negatif genişlik yok).
        let r = pill_region((400, 200), (0, 0), 10, false, 0);
        assert!(r.right >= r.left && r.bottom >= r.top);
    }

    #[test]
    fn phases_map_to_visibility_and_region() {
        let win = (400, 200);
        let pill = (100, 30);
        let hidden = plan(Phase::Hidden, win, pill, 10, 24, false);
        assert!(!hidden.visible && hidden.region.is_none());
        let idle = plan(Phase::Idle, win, pill, 10, 24, false);
        let open = plan(Phase::Expanded, win, (360, 120), 10, 24, false);
        assert!(idle.visible && open.visible);
        let (i, o) = (idle.region.unwrap(), open.region.unwrap());
        // Açıkken bölge hap + gölge payını kapsar, boşta yalnızca hapı.
        assert!(o.area() > i.area());
        assert_eq!(i, pill_region(win, pill, 10, false, IDLE_MARGIN));
        assert!(o.left <= 20 && o.right >= 380);
        // Daralınca (küçük hedef) bölge de küçülür.
        let small = plan(Phase::Expanded, win, (100, 30), 10, 24, false);
        assert!(small.region.unwrap().area() < o.area());
    }

    #[test]
    fn top_pill_is_flush_with_the_edge() {
        // Üstte uzaklık 0: bölge ekranın üst kenarından başlar (pay taşsa da 0'da kesilir).
        assert_eq!(gap_css(false), 0.0);
        let r = pill_region((400, 200), (100, 30), 0, false, 3);
        assert_eq!((r.top, r.bottom), (0, 33));
        // Dock'un üstünde havada.
        assert_eq!(gap_css(true), 10.0);
    }

    #[test]
    fn hover_rect_is_in_screen_coordinates() {
        let region = pill_region((400, 200), (100, 30), 0, false, 1);
        let r = hover_rect((760, 0), region);
        assert!(contains(r, POINT { x: 960, y: 0 }));
        assert!(contains(r, POINT { x: 960, y: 30 }));
        assert!(!contains(r, POINT { x: 960, y: 32 }));
        assert!(!contains(r, POINT { x: 900, y: 10 }));
        assert!(!contains(r, POINT { x: 1020, y: 10 }));
    }

    #[test]
    fn phase_parse() {
        assert_eq!(Phase::parse("idle"), Some(Phase::Idle));
        assert_eq!(Phase::parse("expanded"), Some(Phase::Expanded));
        assert_eq!(Phase::parse("hidden"), Some(Phase::Hidden));
        assert_eq!(Phase::parse("x"), None);
    }
}
