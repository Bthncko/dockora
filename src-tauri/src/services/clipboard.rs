//! Ada (A7): pano geçmişi. Son 20 pano öğesi (metin, resim, dosya listesi) bellekte tutulur;
//! adada listelenir, tıklayınca panoya geri konur.
//!
//! Gizlilik (varsayılan KAPALI; ayar `liveClipboard`):
//! - Pano içeriği hiçbir yere yazılmaz / loglanmaz; arayüze yalnızca kısa önizleme gider.
//! - Parola yöneticilerinin işaretlediği içerik asla kaydedilmez: panoda
//!   `ExcludeClipboardContentFromMonitorProcessing` ya da `Clipboard Viewer Ignore` biçimi
//!   varsa, ya da `CanIncludeInClipboardHistory` / `CanUploadToCloudClipboard` biçimlerinin
//!   değeri 0 (okunamıyorsa da) ise öğe atlanır.
//! - Özellik kapanınca bellekteki geçmiş silinir. Diske kaydetme (`clipboardKeep`) ayrı ve
//!   varsayılan kapalı; ayar klasöründeki `clipboard.json`'a yazılır (büyük resimler yazılmaz).
//!
//! Dinleme: ileti penceresi + `AddClipboardFormatListener` (`WM_CLIPBOARDUPDATE`); aynı
//! iş parçacığı isteğe bağlı genel kısayolu (`RegisterHotKey`) da dinler. Geri koyma kendi
//! penceremizin sahipliğinde yapılır; o güncelleme geçmişe yeniden eklenmez, yalnız öğe
//! listenin başına taşınır.

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::Engine;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND};
use windows::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, EmptyClipboard, EnumClipboardFormats,
    GetClipboardData, GetClipboardFormatNameW, GetClipboardOwner, GetClipboardSequenceNumber,
    OpenClipboard, RegisterClipboardFormatW, RemoveClipboardFormatListener, SetClipboardData,
};
use windows::Win32::System::Memory::{
    GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock,
};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    HOT_KEY_MODIFIERS, RegisterHotKey, UnregisterHotKey,
};
use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DispatchMessageW, GetMessageW, HWND_MESSAGE, MSG, PM_NOREMOVE, PeekMessageW,
    PostThreadMessageW, TranslateMessage, WINDOW_EX_STYLE, WINDOW_STYLE, WM_APP,
    WM_CLIPBOARDUPDATE, WM_HOTKEY,
};
use windows::core::w;

use super::{flyout_profiles, shelf};
use crate::config::Config;

pub const CLIPBOARD_CHANGED: &str = "clipboard://changed";
/// Kısayola basıldı: ada doğrudan pano listesine açılsın.
pub const CLIPBOARD_OPEN: &str = "clipboard://open";

/// Geçmişte tutulan en çok öğe.
const MAX_ITEMS: usize = 20;
/// Bundan uzun metin kaydedilmez (karakter).
const MAX_TEXT_CHARS: usize = 100_000;
/// Listede gösterilen önizlemenin uzunluğu (karakter).
const PREVIEW_CHARS: usize = 200;
/// Bellekteki resimlerin (PNG) toplam üst sınırı ve tek resim sınırı (bayt).
const MAX_IMAGE_TOTAL: usize = 48 * 1024 * 1024;
const MAX_IMAGE_PNG: usize = 8 * 1024 * 1024;
/// Panodan okunan ham veri sınırı ve çözülecek en büyük resim (piksel).
const MAX_RAW: usize = 96 * 1024 * 1024;
const MAX_PIXELS: u64 = 36_000_000;
/// Küçük resim kenarı (piksel).
const THUMB_PX: u32 = 160;
/// Diske yazılacak en büyük resim (PNG baytı); fazlası yalnızca bellekte kalır.
const MAX_DISK_IMAGE: usize = 512 * 1024;
const FILE_NAME: &str = "clipboard.json";
/// Dosya listesinde tutulan en çok yol.
const MAX_PATHS: usize = 200;

const CF_UNICODETEXT: u32 = 13;
const CF_DIB: u32 = 8;
const CF_HDROP: u32 = 15;
const MSG_SYNC: u32 = WM_APP + 61;
const HOTKEY_ID: i32 = 1;
/// `RegisterHotKey` değiştiricileri.
const MOD_ALT: u32 = 1;
const MOD_CONTROL: u32 = 2;
const MOD_SHIFT: u32 = 4;
const MOD_WIN: u32 = 8;
const MOD_NOREPEAT: u32 = 0x4000;

// --- veri ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
enum Content {
    Text(String),
    /// PNG baytları + küçük resim data URL'i + boyut.
    Image {
        png: Vec<u8>,
        thumb: String,
        w: u32,
        h: u32,
    },
    Files(Vec<String>),
}

#[derive(Debug, Clone)]
struct Entry {
    id: u64,
    /// İçerik özeti: aynı içerik ikinci kez eklenmez, başa taşınır.
    key: u64,
    at: u64,
    content: Content,
}

/// Arayüze giden öğe: yalnızca önizleme.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ClipItem {
    pub id: u64,
    /// "text" | "image" | "files"
    pub kind: String,
    pub preview: String,
    pub thumb: Option<String>,
    /// Dosya sayısı (yalnız "files").
    pub count: usize,
    pub at: u64,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardState {
    pub items: Vec<ClipItem>,
    /// İstenen kısayol başka uygulamada kullanımda / geçersiz.
    pub hotkey_failed: bool,
}

#[derive(Default)]
struct History {
    items: Vec<Entry>,
    next_id: u64,
}

fn hash_of(content: &Content) -> u64 {
    let mut h = DefaultHasher::new();
    match content {
        Content::Text(s) => {
            0u8.hash(&mut h);
            s.hash(&mut h);
        }
        Content::Image { png, w, h: hh, .. } => {
            1u8.hash(&mut h);
            w.hash(&mut h);
            hh.hash(&mut h);
            png.hash(&mut h);
        }
        Content::Files(p) => {
            2u8.hash(&mut h);
            p.hash(&mut h);
        }
    }
    h.finish()
}

fn image_bytes(items: &[Entry]) -> usize {
    items
        .iter()
        .map(|e| match &e.content {
            Content::Image { png, .. } => png.len(),
            _ => 0,
        })
        .sum()
}

impl History {
    /// Öğeyi listenin başına koyar: aynı içerik varsa yenisi eklenmez, eskisi başa taşınır.
    /// En çok `MAX_ITEMS` öğe, resimler toplamda `MAX_IMAGE_TOTAL` bayt. Değişiklik olduysa `true`.
    fn push(&mut self, content: Content, at: u64) -> bool {
        let key = hash_of(&content);
        if let Some(pos) = self.items.iter().position(|e| e.key == key) {
            if pos == 0 {
                return false;
            }
            let mut e = self.items.remove(pos);
            e.at = at;
            self.items.insert(0, e);
            return true;
        }
        self.next_id += 1;
        self.items.insert(
            0,
            Entry {
                id: self.next_id,
                key,
                at,
                content,
            },
        );
        self.items.truncate(MAX_ITEMS);
        while image_bytes(&self.items) > MAX_IMAGE_TOTAL && self.items.len() > 1 {
            // En eski resmi at.
            match self
                .items
                .iter()
                .rposition(|e| matches!(e.content, Content::Image { .. }))
            {
                Some(i) => {
                    self.items.remove(i);
                }
                None => break,
            }
        }
        true
    }

    /// Var olan öğeyi başa taşır.
    fn bump(&mut self, id: u64, at: u64) -> bool {
        match self.items.iter().position(|e| e.id == id) {
            Some(0) => false,
            Some(pos) => {
                let mut e = self.items.remove(pos);
                e.at = at;
                self.items.insert(0, e);
                true
            }
            None => false,
        }
    }

    fn remove(&mut self, id: u64) -> bool {
        let before = self.items.len();
        self.items.retain(|e| e.id != id);
        self.items.len() != before
    }

    fn get(&self, id: u64) -> Option<&Entry> {
        self.items.iter().find(|e| e.id == id)
    }
}

/// Listede görünen tek satırlık önizleme: boşluklar sadeleşir, en çok `PREVIEW_CHARS` karakter.
fn preview_of(text: &str) -> String {
    let mut out = String::new();
    let mut count = 0;
    for word in text.split_whitespace() {
        if !out.is_empty() {
            out.push(' ');
            count += 1;
        }
        for c in word.chars() {
            if count >= PREVIEW_CHARS {
                out.push('…');
                return out;
            }
            out.push(c);
            count += 1;
        }
    }
    out
}

fn name_of(path: &str) -> String {
    Path::new(path)
        .file_name()
        .map_or_else(|| path.to_string(), |n| n.to_string_lossy().into_owned())
}

fn item_of(e: &Entry) -> ClipItem {
    let (kind, preview, thumb, count) = match &e.content {
        Content::Text(s) => ("text", preview_of(s), None, 0),
        Content::Image { thumb, w, h, .. } => {
            ("image", format!("{w} × {h}"), Some(thumb.clone()), 0)
        }
        Content::Files(p) => {
            let names: Vec<String> = p.iter().take(3).map(|x| name_of(x)).collect();
            let mut s = names.join(", ");
            if p.len() > 3 {
                s.push('…');
            }
            ("files", preview_of(&s), None, p.len())
        }
    };
    ClipItem {
        id: e.id,
        kind: kind.into(),
        preview,
        thumb,
        count,
        at: e.at,
    }
}

// --- gizlilik: dışlama biçimleri -------------------------------------------------------

/// Panodaki bir biçim: kayıtlı adı (yoksa boş) ve (yalnız ilgili iki biçimde) DWORD değeri.
type Format = (String, Option<u32>);

/// Pano içeriği kaydedilmemeli mi (parola yöneticisi vb.)?
/// - `ExcludeClipboardContentFromMonitorProcessing` / `Clipboard Viewer Ignore`: var olması yeter;
/// - `CanIncludeInClipboardHistory` / `CanUploadToCloudClipboard`: değer 0 ya da okunamıyorsa.
fn is_private(formats: &[Format]) -> bool {
    formats.iter().any(|(name, value)| {
        let n = name.to_ascii_lowercase();
        match n.as_str() {
            "excludeclipboardcontentfrommonitorprocessing" | "clipboard viewer ignore" => true,
            "canincludeinclipboardhistory" | "canuploadtocloudclipboard" => {
                value.is_none_or(|v| v == 0)
            }
            _ => false,
        }
    })
}

// --- resim: DIB <-> RGBA -------------------------------------------------------------

/// `CF_DIB` (BITMAPINFOHEADER + piksel) → RGBA. 24 ve 32 bit (BI_RGB / standart BI_BITFIELDS).
fn dib_to_rgba(d: &[u8]) -> Option<image::RgbaImage> {
    let u32_at = |o: usize| {
        d.get(o..o + 4)
            .map(|b| u32::from_le_bytes(b.try_into().unwrap()))
    };
    let hdr = u32_at(0)? as usize;
    if hdr < 40 {
        return None;
    }
    let width = u32_at(4)? as i32;
    let height = u32_at(8)? as i32;
    let bpc = u16::from_le_bytes(d.get(14..16)?.try_into().ok()?) as usize;
    let comp = u32_at(16)?;
    let clr_used = u32_at(32)? as usize;
    if width <= 0 || height == 0 || !(bpc == 24 || bpc == 32) || !(comp == 0 || comp == 3) {
        return None;
    }
    let (w, h) = (width as u32, height.unsigned_abs());
    if u64::from(w) * u64::from(h) > MAX_PIXELS {
        return None;
    }
    if comp == 3 && bpc == 32 {
        // Yalnızca standart BGRA maskesi.
        let masks = [u32_at(40)?, u32_at(44)?, u32_at(48)?];
        if masks != [0x00FF_0000, 0x0000_FF00, 0x0000_00FF] {
            return None;
        }
    }
    let mut off = hdr;
    if comp == 3 && hdr == 40 {
        off += 12;
    }
    off += clr_used * 4;
    let stride = (w as usize * bpc).div_ceil(32) * 4;
    let need = stride.checked_mul(h as usize)?;
    let px = d.get(off..off.checked_add(need)?)?;
    let bottom_up = height > 0;
    let bytes = bpc / 8;
    let mut out = Vec::with_capacity(w as usize * h as usize * 4);
    for y in 0..h as usize {
        let row_idx = if bottom_up { h as usize - 1 - y } else { y };
        let row = &px[row_idx * stride..row_idx * stride + w as usize * bytes];
        for p in row.chunks_exact(bytes) {
            let a = if bytes == 4 { p[3] } else { 255 };
            out.extend_from_slice(&[p[2], p[1], p[0], a]);
        }
    }
    // BI_RGB 32 bit'te alfa genellikle kullanılmaz (hep 0): görünür say.
    if bytes == 4 && out.as_chunks::<4>().0.iter().all(|p| p[3] == 0) {
        for p in out.as_chunks_mut::<4>().0 {
            p[3] = 255;
        }
    }
    image::RgbaImage::from_raw(w, h, out)
}

/// RGBA → `CF_DIB` (32 bit, alttan üste, BI_RGB).
fn rgba_to_dib(img: &image::RgbaImage) -> Vec<u8> {
    let (w, h) = img.dimensions();
    let mut out = Vec::with_capacity(40 + (w * h * 4) as usize);
    out.extend_from_slice(&40u32.to_le_bytes());
    out.extend_from_slice(&(w as i32).to_le_bytes());
    out.extend_from_slice(&(h as i32).to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&32u16.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes()); // BI_RGB
    out.extend_from_slice(&(w * h * 4).to_le_bytes());
    out.extend_from_slice(&[0u8; 16]);
    for y in (0..h).rev() {
        for x in 0..w {
            let p = img.get_pixel(x, y).0;
            out.extend_from_slice(&[p[2], p[1], p[0], p[3]]);
        }
    }
    out
}

fn encode_png(img: &image::RgbaImage) -> Option<Vec<u8>> {
    let mut png = Vec::new();
    img.write_to(&mut Cursor::new(&mut png), image::ImageFormat::Png)
        .ok()?;
    Some(png)
}

fn thumb_url(img: &image::RgbaImage) -> Option<String> {
    let small = image::DynamicImage::ImageRgba8(img.clone())
        .resize(THUMB_PX, THUMB_PX, image::imageops::FilterType::Triangle)
        .to_rgba8();
    let png = encode_png(&small)?;
    Some(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(png)
    ))
}

/// Çözülmüş resimden geçmiş içeriği: PNG (varsa özgün PNG baytları) + küçük resim.
fn image_content(img: &image::RgbaImage, original_png: Option<Vec<u8>>) -> Option<Content> {
    let png = match original_png {
        Some(p) if p.len() <= MAX_IMAGE_PNG => p,
        _ => encode_png(img)?,
    };
    if png.len() > MAX_IMAGE_PNG {
        return None;
    }
    Some(Content::Image {
        png,
        thumb: thumb_url(img)?,
        w: img.width(),
        h: img.height(),
    })
}

fn decode_png(bytes: &[u8]) -> Option<image::RgbaImage> {
    let reader = image::ImageReader::with_format(Cursor::new(bytes), image::ImageFormat::Png);
    let (w, h) = reader.into_dimensions().ok()?;
    if u64::from(w) * u64::from(h) > MAX_PIXELS {
        return None;
    }
    image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
        .ok()
        .map(|i| i.to_rgba8())
}

// --- kısayol ayrıştırma ------------------------------------------------------------------

/// "Ctrl+Shift+V" → (değiştiriciler, sanal tuş). En az bir değiştirici gerekir (tek tuş
/// yazmayı bozar); anahtar A-Z, 0-9, F1-F24, Space.
fn parse_hotkey(s: &str) -> Option<(u32, u32)> {
    let mut mods = 0;
    let mut vk = None;
    for part in s.split('+').map(str::trim).filter(|p| !p.is_empty()) {
        let up = part.to_ascii_uppercase();
        match up.as_str() {
            "CTRL" | "CONTROL" => mods |= MOD_CONTROL,
            "ALT" => mods |= MOD_ALT,
            "SHIFT" => mods |= MOD_SHIFT,
            "WIN" | "META" | "SUPER" => mods |= MOD_WIN,
            "SPACE" => vk = Some(0x20),
            k if k.len() == 1 && k.as_bytes()[0].is_ascii_alphanumeric() => {
                vk = Some(u32::from(k.as_bytes()[0]));
            }
            k if k.starts_with('F') => {
                let n: u32 = k[1..].parse().ok()?;
                if !(1..=24).contains(&n) {
                    return None;
                }
                vk = Some(0x70 + n - 1);
            }
            _ => return None,
        }
    }
    (mods != 0).then_some(())?;
    Some((mods, vk?))
}

// --- diske kaydetme --------------------------------------------------------------------

#[derive(Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "camelCase")]
enum Saved {
    Text { s: String, at: u64 },
    Files { p: Vec<String>, at: u64 },
    Image { png: String, at: u64 },
}

fn to_saved(items: &[Entry]) -> Vec<Saved> {
    items
        .iter()
        .filter_map(|e| match &e.content {
            Content::Text(s) => Some(Saved::Text {
                s: s.clone(),
                at: e.at,
            }),
            Content::Files(p) => Some(Saved::Files {
                p: p.clone(),
                at: e.at,
            }),
            Content::Image { png, .. } if png.len() <= MAX_DISK_IMAGE => Some(Saved::Image {
                png: base64::engine::general_purpose::STANDARD.encode(png),
                at: e.at,
            }),
            Content::Image { .. } => None,
        })
        .collect()
}

/// Kaydedilmiş öğeler (yeniden eskiye) → geçmiş.
fn from_saved(saved: Vec<Saved>) -> History {
    let mut hist = History::default();
    // En eskiden başlayıp başa ekle: sıra korunur.
    for s in saved.into_iter().take(MAX_ITEMS).rev() {
        let (content, at) = match s {
            Saved::Text { s, at } => (Content::Text(s), at),
            Saved::Files { p, at } => (Content::Files(p), at),
            Saved::Image { png, at } => {
                let Some(bytes) = base64::engine::general_purpose::STANDARD.decode(png).ok() else {
                    continue;
                };
                let Some(img) = decode_png(&bytes) else {
                    continue;
                };
                let Some(c) = image_content(&img, Some(bytes)) else {
                    continue;
                };
                (c, at)
            }
        };
        hist.push(content, at);
    }
    hist
}

fn save(file: &Path, items: &[Entry]) {
    if let Ok(json) = serde_json::to_string(&to_saved(items)) {
        let _ = std::fs::write(file, json);
    }
}

fn load(file: &Path) -> History {
    std::fs::read_to_string(file)
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<Saved>>(&s).ok())
        .map(from_saved)
        .unwrap_or_default()
}

// --- paylaşılan durum ------------------------------------------------------------------

struct State {
    hist: History,
    /// İstenen durum (ayarlar).
    want: bool,
    keep: bool,
    hotkey: String,
    hotkey_failed: bool,
    file: Option<PathBuf>,
    /// Kendi penceremiz (geri koyma sahibi) ve son işlenen pano sıra numarası.
    last_seq: u32,
}

static STATE: Mutex<State> = Mutex::new(State {
    hist: History {
        items: Vec::new(),
        next_id: 0,
    },
    want: false,
    keep: false,
    hotkey: String::new(),
    hotkey_failed: false,
    file: None,
    last_seq: 0,
});
static WINDOW: AtomicIsize = AtomicIsize::new(0);
static THREAD: AtomicU32 = AtomicU32::new(0);
static APP: OnceLock<AppHandle> = OnceLock::new();
static LISTENING: AtomicBool = AtomicBool::new(false);

fn state() -> MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(|e| e.into_inner())
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn snapshot(st: &State) -> ClipboardState {
    ClipboardState {
        items: st.hist.items.iter().map(item_of).collect(),
        hotkey_failed: st.hotkey_failed,
    }
}

fn persist(st: &State) {
    if let (true, true, Some(file)) = (st.want, st.keep, &st.file) {
        save(file, &st.hist.items);
    }
}

fn commit(st: &State) {
    persist(st);
    if let Some(app) = APP.get() {
        let _ = app.emit(CLIPBOARD_CHANGED, snapshot(st));
    }
}

fn window() -> HWND {
    HWND(WINDOW.load(Ordering::SeqCst) as *mut _)
}

// --- ayarlar ---------------------------------------------------------------------------

/// Açılışta: kayıt dosyasının yeri ve iş parçacığı.
pub fn init(app: &AppHandle, config_dir: PathBuf) {
    let _ = APP.set(app.clone());
    state().file = Some(config_dir.join(FILE_NAME));
    std::thread::Builder::new()
        .name("clipboard".into())
        .spawn(thread_main)
        .ok();
}

/// Ayar değişti (`services::sync_active`): dinleme, kısayol ve kalıcılık yeniden kurulur.
pub fn sync(config: &Config) {
    let want = flyout_profiles::any(&config.flyouts, |f| {
        f.enabled && f.island.enabled && f.island.idle != "hidden" && f.island.live_clipboard
    });
    let keep = flyout_profiles::any(&config.flyouts, |f| {
        f.enabled && f.island.enabled && f.island.live_clipboard && f.island.clipboard_keep
    });
    let hotkey = config.flyouts.island.clipboard_hotkey.trim().to_string();
    {
        let mut st = state();
        let was_want = st.want;
        let was_keep = st.keep;
        st.want = want;
        st.keep = keep;
        st.hotkey = hotkey;
        if want
            && !was_want
            && keep
            && st.hist.items.is_empty()
            && let Some(file) = &st.file
        {
            st.hist = load(file);
        }
        if !want && was_want {
            st.hist = History::default();
            st.hotkey_failed = false;
        }
        if keep && !was_keep {
            persist(&st);
        } else if !keep
            && was_keep
            && let Some(file) = &st.file
        {
            let _ = std::fs::remove_file(file);
        }
        if was_want != want {
            commit(&st);
        }
    }
    let tid = THREAD.load(Ordering::SeqCst);
    if tid != 0 {
        unsafe {
            let _ = PostThreadMessageW(tid, MSG_SYNC, Default::default(), Default::default());
        }
    }
}

// --- iş parçacığı ----------------------------------------------------------------------

fn thread_main() {
    unsafe {
        let mut msg = MSG::default();
        let _ = PeekMessageW(&mut msg, None, WM_APP, WM_APP, PM_NOREMOVE);
        let window = CreateWindowExW(
            WINDOW_EX_STYLE(0),
            w!("STATIC"),
            w!(""),
            WINDOW_STYLE(0),
            0,
            0,
            0,
            0,
            Some(HWND_MESSAGE),
            None,
            None,
            None,
        )
        .unwrap_or_default();
        if window.is_invalid() {
            return;
        }
        WINDOW.store(window.0 as isize, Ordering::SeqCst);
        THREAD.store(GetCurrentThreadId(), Ordering::SeqCst);
        let mut hotkey_set: Option<(u32, u32)> = None;
        apply(window, &mut hotkey_set);
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            match msg.message {
                MSG_SYNC => apply(window, &mut hotkey_set),
                WM_CLIPBOARDUPDATE => on_update(window),
                WM_HOTKEY => {
                    if let Some(app) = APP.get() {
                        let _ = app.emit(CLIPBOARD_OPEN, ());
                    }
                }
                _ => {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
        }
    }
}

/// İstenen dinleme / kısayol durumuna getirir (yalnızca bu iş parçacığında).
fn apply(window: HWND, hotkey_set: &mut Option<(u32, u32)>) {
    let (want, hotkey) = {
        let st = state();
        (st.want, st.hotkey.clone())
    };
    unsafe {
        if want && !LISTENING.load(Ordering::SeqCst) {
            if AddClipboardFormatListener(window).is_ok() {
                LISTENING.store(true, Ordering::SeqCst);
                // Açılış anındaki pano önceden vardı: geçmişe alınmaz.
                state().last_seq = GetClipboardSequenceNumber();
            }
        } else if !want && LISTENING.load(Ordering::SeqCst) {
            let _ = RemoveClipboardFormatListener(window);
            LISTENING.store(false, Ordering::SeqCst);
        }
        let wanted = if want { parse_hotkey(&hotkey) } else { None };
        if wanted != *hotkey_set {
            if hotkey_set.take().is_some() {
                let _ = UnregisterHotKey(Some(window), HOTKEY_ID);
            }
            let mut failed = false;
            if let Some((mods, vk)) = wanted {
                if RegisterHotKey(
                    Some(window),
                    HOTKEY_ID,
                    HOT_KEY_MODIFIERS(mods | MOD_NOREPEAT),
                    vk,
                )
                .is_ok()
                {
                    *hotkey_set = wanted;
                } else {
                    failed = true;
                }
            } else if want && !hotkey.is_empty() {
                failed = true;
            }
            let mut st = state();
            if st.hotkey_failed != failed {
                st.hotkey_failed = failed;
                commit(&st);
            }
        }
    }
}

// --- panoyu okuma ----------------------------------------------------------------------

/// Pano açık tutulurken belleğin içeriği (kilitle, kopyala, bırak).
unsafe fn global_bytes(h: HANDLE) -> Option<Vec<u8>> {
    unsafe {
        let mem = HGLOBAL(h.0);
        let size = GlobalSize(mem);
        if size == 0 || size > MAX_RAW {
            return None;
        }
        let p = GlobalLock(mem);
        if p.is_null() {
            return None;
        }
        let v = std::slice::from_raw_parts(p.cast::<u8>(), size).to_vec();
        let _ = GlobalUnlock(mem);
        Some(v)
    }
}

fn utf16_text(bytes: &[u8]) -> String {
    let units: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|c| u16::from_le_bytes(*c))
        .take_while(|u| *u != 0)
        .collect();
    String::from_utf16_lossy(&units)
}

fn open_clipboard(window: HWND) -> bool {
    for _ in 0..10 {
        if unsafe { OpenClipboard(Some(window)) }.is_ok() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(25));
    }
    false
}

/// Açık panonun biçimleri (kayıtlı adlar; ilgili ikisinin DWORD değeri de okunur).
unsafe fn read_formats() -> Vec<Format> {
    unsafe {
        let mut out = Vec::new();
        let mut fmt = 0;
        loop {
            fmt = EnumClipboardFormats(fmt);
            if fmt == 0 {
                break;
            }
            if fmt < 0xC000 {
                continue;
            }
            let mut buf = [0u16; 128];
            let n = GetClipboardFormatNameW(fmt, &mut buf);
            if n <= 0 {
                continue;
            }
            let name = String::from_utf16_lossy(&buf[..n as usize]);
            let lower = name.to_ascii_lowercase();
            let value = if lower == "canincludeinclipboardhistory"
                || lower == "canuploadtocloudclipboard"
            {
                GetClipboardData(fmt)
                    .ok()
                    .and_then(|h| global_bytes(h))
                    .and_then(|b| {
                        b.get(..4)
                            .map(|b| u32::from_le_bytes(b.try_into().unwrap()))
                    })
            } else {
                None
            };
            out.push((name, value));
        }
        out
    }
}

fn png_format() -> u32 {
    unsafe { RegisterClipboardFormatW(w!("PNG")) }
}

/// Açık panodan geçmişe girecek içerik (dosya listesi > metin > resim). `None`: gizli ya da
/// desteklenmeyen / çok büyük içerik.
unsafe fn read_content() -> Option<Content> {
    unsafe {
        if let Ok(h) = GetClipboardData(CF_HDROP) {
            let hdrop = HDROP(h.0);
            let n = DragQueryFileW(hdrop, u32::MAX, None) as usize;
            let mut paths = Vec::new();
            for i in 0..n.min(MAX_PATHS) {
                let mut buf = [0u16; 1024];
                let len = DragQueryFileW(hdrop, i as u32, Some(&mut buf)) as usize;
                if len > 0 && len < buf.len() {
                    paths.push(String::from_utf16_lossy(&buf[..len]));
                }
            }
            return (!paths.is_empty()).then_some(Content::Files(paths));
        }
        if let Ok(h) = GetClipboardData(CF_UNICODETEXT) {
            let text = utf16_text(&global_bytes(h)?);
            let t = text.trim();
            if t.is_empty() || t.chars().count() > MAX_TEXT_CHARS {
                return None;
            }
            return Some(Content::Text(t.to_string()));
        }
        if let Ok(h) = GetClipboardData(png_format())
            && let Some(bytes) = global_bytes(h)
            && let Some(img) = decode_png(&bytes)
        {
            return image_content(&img, Some(bytes));
        }
        if let Ok(h) = GetClipboardData(CF_DIB) {
            let img = dib_to_rgba(&global_bytes(h)?)?;
            return image_content(&img, None);
        }
        None
    }
}

fn on_update(window: HWND) {
    unsafe {
        let seq = GetClipboardSequenceNumber();
        {
            let mut st = state();
            if !st.want || st.last_seq == seq {
                return;
            }
            st.last_seq = seq;
        }
        // Kendi geri koymamız: öğe zaten başa taşındı.
        if GetClipboardOwner().is_ok_and(|o| o == window) {
            return;
        }
        if !open_clipboard(window) {
            return;
        }
        let content = if is_private(&read_formats()) {
            None
        } else {
            read_content()
        };
        let _ = CloseClipboard();
        if let Some(c) = content {
            let mut st = state();
            if st.want && st.hist.push(c, now_ms()) {
                commit(&st);
            }
        }
    }
}

// --- panoya geri koyma -----------------------------------------------------------------

/// Açık panoya bir biçim koyar; başarıda bellek panonundur.
unsafe fn put(format: u32, bytes: &[u8]) -> windows::core::Result<()> {
    unsafe {
        let mem = GlobalAlloc(GMEM_MOVEABLE, bytes.len())?;
        let dst = GlobalLock(mem);
        if dst.is_null() {
            let _ = GlobalFree(Some(mem));
            return Err(windows::Win32::Foundation::E_FAIL.into());
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), dst.cast::<u8>(), bytes.len());
        let _ = GlobalUnlock(mem);
        if let Err(e) = SetClipboardData(format, Some(HANDLE(mem.0))) {
            let _ = GlobalFree(Some(mem));
            return Err(e);
        }
        Ok(())
    }
}

fn restore(content: &Content, window: HWND) -> Result<(), String> {
    // Hazırlık pano açılmadan: yalnızca yazma kısmı pano kilidi altında.
    let formats: Vec<(u32, Vec<u8>)> = match content {
        Content::Text(s) => vec![(
            CF_UNICODETEXT,
            s.encode_utf16()
                .chain(std::iter::once(0))
                .flat_map(u16::to_le_bytes)
                .collect(),
        )],
        Content::Files(p) => vec![(CF_HDROP, shelf::drop_files(p))],
        Content::Image { png, .. } => {
            let img = decode_png(png).ok_or_else(|| "resim çözülemedi".to_string())?;
            vec![(CF_DIB, rgba_to_dib(&img)), (png_format(), png.clone())]
        }
    };
    if !open_clipboard(window) {
        return Err("pano açılamadı".into());
    }
    let result = unsafe {
        EmptyClipboard().and_then(|()| formats.iter().try_for_each(|(f, bytes)| put(*f, bytes)))
    };
    unsafe {
        let _ = CloseClipboard();
    }
    result.map_err(|e| e.message())
}

// --- komutlar --------------------------------------------------------------------------

#[tauri::command]
pub fn clipboard_get() -> ClipboardState {
    snapshot(&state())
}

/// Öğeyi panoya geri koyar ve listenin başına taşır (yeni kayıt eklenmez).
#[tauri::command]
pub fn clipboard_restore(id: u64) -> Result<(), String> {
    let content = state()
        .hist
        .get(id)
        .map(|e| e.content.clone())
        .ok_or_else(|| "öğe yok".to_string())?;
    let window = window();
    if window.is_invalid() {
        return Err("pano dinleyicisi yok".into());
    }
    restore(&content, window)?;
    let mut st = state();
    st.last_seq = unsafe { GetClipboardSequenceNumber() };
    if st.hist.bump(id, now_ms()) {
        commit(&st);
    }
    Ok(())
}

#[tauri::command]
pub fn clipboard_remove(id: u64) {
    let mut st = state();
    if st.hist.remove(id) {
        commit(&st);
    }
}

/// Geçmişi temizler (bellek ve — açıksa — kayıt dosyası).
#[tauri::command]
pub fn clipboard_clear() {
    let mut st = state();
    st.hist.items.clear();
    commit(&st);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(s: &str) -> Content {
        Content::Text(s.into())
    }

    fn fmt(name: &str, v: Option<u32>) -> Format {
        (name.into(), v)
    }

    #[test]
    fn push_dedupes_and_moves_to_front() {
        let mut h = History::default();
        assert!(h.push(text("a"), 1));
        assert!(h.push(text("b"), 2));
        assert!(h.push(text("c"), 3));
        // Aynı içerik yeniden: yeni öğe yok, eskisi başa taşınır.
        assert!(h.push(text("a"), 4));
        assert_eq!(h.items.len(), 3);
        assert!(matches!(&h.items[0].content, Content::Text(s) if s == "a"));
        assert_eq!(h.items[0].at, 4);
        // Zaten başta: değişiklik yok.
        assert!(!h.push(text("a"), 5));
        let first_id = h.items[0].id;
        assert!(h.bump(h.items[2].id, 6));
        assert_ne!(h.items[0].id, first_id);
        assert!(!h.bump(h.items[0].id, 7));
        assert!(!h.bump(9999, 8));
    }

    #[test]
    fn history_is_capped_and_oldest_drops() {
        let mut h = History::default();
        for i in 0..MAX_ITEMS + 7 {
            h.push(text(&format!("item {i}")), i as u64);
        }
        assert_eq!(h.items.len(), MAX_ITEMS);
        assert!(matches!(&h.items[0].content, Content::Text(s) if s == "item 26"));
        assert!(matches!(&h.items[MAX_ITEMS - 1].content, Content::Text(s) if s == "item 7"));
        let id = h.items[3].id;
        assert!(h.remove(id));
        assert!(!h.remove(id));
        assert_eq!(h.items.len(), MAX_ITEMS - 1);
    }

    #[test]
    fn image_total_is_capped() {
        let mut h = History::default();
        let big = |n: u8| Content::Image {
            png: vec![n; MAX_IMAGE_TOTAL / 2 + 1],
            thumb: String::new(),
            w: 1,
            h: 1,
        };
        h.push(big(1), 1);
        h.push(text("t"), 2);
        h.push(big(2), 3);
        // İki büyük resim sığmaz: en eskisi atılır, metin kalır.
        assert_eq!(h.items.len(), 2);
        assert!(matches!(&h.items[0].content, Content::Image { png, .. } if png[0] == 2));
        assert!(matches!(&h.items[1].content, Content::Text(_)));
    }

    #[test]
    fn private_formats_are_never_recorded() {
        // Parola yöneticisi: dışlama biçimi.
        assert!(is_private(&[
            fmt("Rich Text Format", None),
            fmt("ExcludeClipboardContentFromMonitorProcessing", None),
        ]));
        assert!(is_private(&[fmt("clipboard viewer ignore", None)]));
        // Geçmişe dahil etme 0 ya da okunamadı.
        assert!(is_private(&[fmt("CanIncludeInClipboardHistory", Some(0))]));
        assert!(is_private(&[fmt("CanIncludeInClipboardHistory", None)]));
        assert!(is_private(&[fmt("CanUploadToCloudClipboard", Some(0))]));
        assert!(is_private(&[
            fmt("CanIncludeInClipboardHistory", Some(1)),
            fmt("CanUploadToCloudClipboard", Some(0)),
        ]));
        // Açıkça izinli ve sıradan biçimler kaydedilir.
        assert!(!is_private(&[
            fmt("CanIncludeInClipboardHistory", Some(1)),
            fmt("CanUploadToCloudClipboard", Some(1)),
        ]));
        assert!(!is_private(&[fmt("HTML Format", None), fmt("PNG", None)]));
        assert!(!is_private(&[]));
    }

    #[test]
    fn preview_collapses_whitespace_and_truncates() {
        assert_eq!(preview_of("  a \n\t b   c "), "a b c");
        let long = "x".repeat(500);
        let p = preview_of(&long);
        assert_eq!(p.chars().count(), PREVIEW_CHARS + 1);
        assert!(p.ends_with('…'));
        assert_eq!(preview_of("   "), "");
    }

    #[test]
    fn item_previews_by_kind() {
        let mut h = History::default();
        h.push(
            Content::Files(vec![
                r"C:\a\x.txt".into(),
                r"C:\b\y.png".into(),
                r"C:\c\z.md".into(),
                r"C:\d\w.rs".into(),
            ]),
            1,
        );
        let it = item_of(&h.items[0]);
        assert_eq!((it.kind.as_str(), it.count), ("files", 4));
        assert_eq!(it.preview, "x.txt, y.png, z.md…");
    }

    #[test]
    fn hotkey_parsing() {
        assert_eq!(
            parse_hotkey("Ctrl+Shift+V"),
            Some((MOD_CONTROL | MOD_SHIFT, 0x56))
        );
        assert_eq!(parse_hotkey("alt + f9"), Some((MOD_ALT, 0x78)));
        assert_eq!(parse_hotkey("Win+Space"), Some((MOD_WIN, 0x20)));
        assert_eq!(parse_hotkey("Ctrl+7"), Some((MOD_CONTROL, 0x37)));
        // Değiştiricisiz tek tuş, anahtarsız ya da geçersiz.
        assert_eq!(parse_hotkey("V"), None);
        assert_eq!(parse_hotkey("Ctrl+Shift"), None);
        assert_eq!(parse_hotkey("Ctrl+F25"), None);
        assert_eq!(parse_hotkey("Ctrl+Banana"), None);
        assert_eq!(parse_hotkey(""), None);
    }

    #[test]
    fn dib_24_bit_with_padding_bottom_up() {
        // 3x2, 24 bit: satır 9 bayt + 3 bayt dolgu = 12.
        let mut d = Vec::new();
        d.extend_from_slice(&40u32.to_le_bytes());
        d.extend_from_slice(&3i32.to_le_bytes());
        d.extend_from_slice(&2i32.to_le_bytes());
        d.extend_from_slice(&1u16.to_le_bytes());
        d.extend_from_slice(&24u16.to_le_bytes());
        d.extend_from_slice(&[0u8; 24]);
        // Alt satır (görüntünün 2. satırı): kırmızı, yeşil, mavi (BGR sırası).
        d.extend_from_slice(&[0, 0, 255, 0, 255, 0, 255, 0, 0, 0, 0, 0]);
        // Üst satır: hepsi beyaz.
        d.extend_from_slice(&[255; 9]);
        d.extend_from_slice(&[0, 0, 0]);
        let img = dib_to_rgba(&d).unwrap();
        assert_eq!(img.dimensions(), (3, 2));
        assert_eq!(img.get_pixel(0, 0).0, [255, 255, 255, 255]);
        assert_eq!(img.get_pixel(0, 1).0, [255, 0, 0, 255]);
        assert_eq!(img.get_pixel(1, 1).0, [0, 255, 0, 255]);
        assert_eq!(img.get_pixel(2, 1).0, [0, 0, 255, 255]);
        // Kesik veri ve desteklenmeyen derinlik reddedilir.
        assert!(dib_to_rgba(&d[..60]).is_none());
        let mut bad = d.clone();
        bad[14] = 8;
        assert!(dib_to_rgba(&bad).is_none());
    }

    #[test]
    fn dib_roundtrip_via_rgba() {
        let mut img = image::RgbaImage::new(3, 2);
        for (i, p) in img.pixels_mut().enumerate() {
            *p = image::Rgba([i as u8 * 40, 10, 200, 255]);
        }
        let back = dib_to_rgba(&rgba_to_dib(&img)).unwrap();
        assert_eq!(back, img);
    }

    #[test]
    fn image_content_makes_small_thumb_and_png_roundtrips() {
        let img = image::RgbaImage::from_pixel(640, 480, image::Rgba([10, 120, 220, 255]));
        let Some(Content::Image { png, thumb, w, h }) = image_content(&img, None) else {
            panic!("resim içeriği üretilemedi");
        };
        assert_eq!((w, h), (640, 480));
        assert!(thumb.starts_with("data:image/png;base64,"));
        assert_eq!(decode_png(&png).unwrap(), img);
        // Küçük resim özgün boyuttan çok küçük.
        assert!(thumb.len() < png.len() + 200);
    }

    #[test]
    fn save_and_load_roundtrip_keeps_order_and_skips_big_images() {
        let dir = std::env::temp_dir().join(format!("dockora-clip-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join(FILE_NAME);
        let small = image::RgbaImage::from_pixel(8, 8, image::Rgba([1, 2, 3, 255]));
        let mut h = History::default();
        h.push(text("eski"), 1);
        h.push(Content::Files(vec![r"C:\a\x.txt".into()]), 2);
        h.push(image_content(&small, None).unwrap(), 3);
        h.push(
            Content::Image {
                png: vec![0; MAX_DISK_IMAGE + 1],
                thumb: String::new(),
                w: 1,
                h: 1,
            },
            4,
        );
        h.push(text("yeni"), 5);
        save(&file, &h.items);
        let back = load(&file);
        // Büyük resim diske yazılmaz; sıra (yeniden eskiye) korunur.
        assert_eq!(back.items.len(), 4);
        assert!(matches!(&back.items[0].content, Content::Text(s) if s == "yeni"));
        assert!(matches!(
            &back.items[1].content,
            Content::Image { w: 8, .. }
        ));
        assert!(matches!(&back.items[2].content, Content::Files(p) if p.len() == 1));
        assert!(matches!(&back.items[3].content, Content::Text(s) if s == "eski"));
        assert!(load(&dir.join("nope.json")).items.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn utf16_text_stops_at_nul() {
        let b: Vec<u8> = "hé\0xx".encode_utf16().flat_map(u16::to_le_bytes).collect();
        assert_eq!(utf16_text(&b), "hé");
    }

    #[test]
    fn state_serializes_camel_case() {
        let v = serde_json::to_value(ClipboardState {
            items: vec![ClipItem {
                id: 1,
                kind: "text".into(),
                preview: "x".into(),
                thumb: None,
                count: 0,
                at: 5,
            }],
            hotkey_failed: true,
        })
        .unwrap();
        assert_eq!(v["hotkeyFailed"], true);
        assert_eq!(v["items"][0]["kind"], "text");
    }
}
