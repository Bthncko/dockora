//! Sistem olayı algılayıcısı: Ekran Görüntüleri klasörüne yeni dosya.
//!
//! Klasör `FOLDERID_Screenshots` ile bulunur (OneDrive'a yönlendirilmiş olabilir);
//! `ReadDirectoryChangesW` (eşzamansız, durdurma olayıyla birlikte beklenir)
//! yalnızca EKLENEN / yeniden adlandırılarak gelen taze png / jpg / bmp
//! dosyalarını yakalar. Dosya tamamen yazılıp çözülebilene dek beklenir, küçük
//! bir önizleme (en çok 240 px) veri URL'si olarak karta konur. Yalnızca panoya
//! kopyalanan görüntüler (dosya yazılmayan) algılanmaz.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use tauri::AppHandle;
use windows::Win32::Foundation::{
    CloseHandle, ERROR_IO_PENDING, GetLastError, HANDLE, WAIT_OBJECT_0,
};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OVERLAPPED, FILE_LIST_DIRECTORY,
    FILE_NOTIFY_CHANGE_FILE_NAME, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE,
    OPEN_EXISTING, ReadDirectoryChangesW,
};
use windows::Win32::System::IO::{CancelIoEx, GetOverlappedResult, OVERLAPPED};
use windows::Win32::System::Threading::{
    CreateEventW, INFINITE, SetEvent, WaitForMultipleObjects, WaitForSingleObject,
};
use windows::Win32::UI::Shell::{FOLDERID_Screenshots, KF_FLAG_DEFAULT, SHGetKnownFolderPath};
use windows::core::PCWSTR;

use super::{Card, Kind};

const ACTION_ADDED: u32 = 1;
const ACTION_RENAMED_NEW: u32 = 5;
/// Bundan eski dosya (OneDrive eşitlemesi vb.) "yeni ekran görüntüsü" sayılmaz.
const MAX_AGE: Duration = Duration::from_secs(15);
/// Önizleme en büyük kenarı (px).
const THUMB: u32 = 240;
/// Klasör yoksa yeniden deneme aralığı (ms).
const RETRY_MS: u32 = 30_000;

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
        .name("sys-screenshot".into())
        .spawn(move || run(&app, &stop));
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

fn run(app: &AppHandle, stop: &Event) {
    loop {
        if let Some(dir) = screenshots_dir()
            && dir.is_dir()
            && watch(app, stop, &dir)
        {
            return;
        }
        // Klasör yok / izlenemedi: durdurulana dek ara sıra yeniden dene.
        if unsafe { WaitForSingleObject(stop.0, RETRY_MS) } == WAIT_OBJECT_0 {
            return;
        }
    }
}

fn screenshots_dir() -> Option<PathBuf> {
    unsafe {
        let p = SHGetKnownFolderPath(&FOLDERID_Screenshots, KF_FLAG_DEFAULT, None).ok()?;
        Some(PathBuf::from(crate::win::take_pwstr(p)))
    }
}

/// Klasörü izler; durdurulunca `true`, kurulamazsa / bozulursa `false` döner.
fn watch(app: &AppHandle, stop: &Event, dir: &Path) -> bool {
    let wide = crate::win::wide(&dir.to_string_lossy());
    let handle = unsafe {
        CreateFileW(
            PCWSTR(wide.as_ptr()),
            FILE_LIST_DIRECTORY.0,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            None,
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OVERLAPPED,
            None,
        )
    };
    let Ok(dir_handle) = handle else {
        return false;
    };
    let Ok(io) = (unsafe { CreateEventW(None, true, false, None) }) else {
        unsafe {
            let _ = CloseHandle(dir_handle);
        }
        return false;
    };
    let io = Event(io);
    // DWORD hizalı arabellek (FILE_NOTIFY_INFORMATION).
    let mut buf = vec![0u32; 16 * 1024];
    let mut recent: Vec<String> = Vec::new();
    let stopped = loop {
        let mut ov = OVERLAPPED {
            hEvent: io.0,
            ..Default::default()
        };
        let armed = unsafe {
            ReadDirectoryChangesW(
                dir_handle,
                buf.as_mut_ptr().cast(),
                (buf.len() * 4) as u32,
                false,
                FILE_NOTIFY_CHANGE_FILE_NAME,
                None,
                Some(&mut ov),
                None,
            )
        };
        if armed.is_err() && unsafe { GetLastError() } != ERROR_IO_PENDING {
            break false;
        }
        let r = unsafe { WaitForMultipleObjects(&[io.0, stop.0], false, INFINITE) };
        if r != WAIT_OBJECT_0 {
            // Durduruldu (ya da bekleme bozuldu): bekleyen isteği iptal edip bitmesini bekle,
            // arabellek düşmeden önce çekirdek yazmasın.
            unsafe {
                let _ = CancelIoEx(dir_handle, Some(&ov));
                let mut n = 0u32;
                let _ = GetOverlappedResult(dir_handle, &ov, &mut n, true);
            }
            break r.0 == WAIT_OBJECT_0.0 + 1;
        }
        let mut n = 0u32;
        let ok = unsafe { GetOverlappedResult(dir_handle, &ov, &mut n, false) };
        if ok.is_err() || n == 0 {
            // Arabellek taştı (n == 0): kaçan olaylar için bir şey yapılamaz, sürdür.
            if ok.is_err() {
                break false;
            }
            continue;
        }
        let bytes = unsafe { std::slice::from_raw_parts(buf.as_ptr().cast::<u8>(), n as usize) };
        for (action, name) in parse_changes(bytes) {
            if !is_new_shot(action, &name) || recent.contains(&name) {
                continue;
            }
            recent.push(name.clone());
            if recent.len() > 32 {
                recent.remove(0);
            }
            let path = dir.join(&name);
            let app = app.clone();
            // Çözme / bekleme dinleyiciyi tutmasın.
            let _ = std::thread::Builder::new()
                .name("sys-screenshot-card".into())
                .spawn(move || announce(&app, &path, &name));
        }
    };
    unsafe {
        let _ = CloseHandle(dir_handle);
    }
    stopped
}

/// Dosya hazır olunca (en çok ~4 sn) önizlemeli kartı gösterir.
fn announce(app: &AppHandle, path: &Path, name: &str) {
    let fresh = std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| SystemTime::now().duration_since(t).ok())
        .is_none_or(|age| age < MAX_AGE);
    if !fresh {
        return;
    }
    std::thread::sleep(Duration::from_millis(300));
    let mut thumb = None;
    for _ in 0..16 {
        // Yazma bitmeden ya da paylaşım ihlalinde okuma / çözme başarısız olur: yeniden dene.
        if let Some(url) = std::fs::read(path).ok().and_then(|b| thumbnail(&b)) {
            thumb = Some(url);
            break;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    let Some(url) = thumb else {
        // Çözülemeyen (örn. bozuk / desteklenmeyen) dosyada yine de kart, önizlemesiz.
        if path.exists() {
            Card::new(Kind::Screenshot, true).detail(name).show(app);
        }
        return;
    };
    Card::new(Kind::Screenshot, true)
        .detail(name)
        .image(url)
        .show(app);
}

/// Resmi en çok `THUMB` px'e küçültüp PNG veri URL'si yapar.
fn thumbnail(bytes: &[u8]) -> Option<String> {
    let img = image::load_from_memory(bytes).ok()?;
    let small = img.thumbnail(THUMB, THUMB);
    let mut png = std::io::Cursor::new(Vec::new());
    small.write_to(&mut png, image::ImageFormat::Png).ok()?;
    Some(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(png.into_inner())
    ))
}

/// `FILE_NOTIFY_INFORMATION` zincirini (eylem, dosya adı) çiftlerine ayırır.
fn parse_changes(buf: &[u8]) -> Vec<(u32, String)> {
    let mut out = Vec::new();
    let mut at = 0usize;
    while at + 12 <= buf.len() {
        let word = |o: usize| u32::from_le_bytes(buf[at + o..at + o + 4].try_into().unwrap());
        let next = word(0) as usize;
        let action = word(4);
        let len = word(8) as usize;
        let start = at + 12;
        if start + len > buf.len() {
            break;
        }
        let name: Vec<u16> = buf[start..start + len]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| u16::from_le_bytes(*c))
            .collect();
        out.push((action, String::from_utf16_lossy(&name)));
        if next == 0 {
            break;
        }
        at += next;
    }
    out
}

/// Eklenen / yeniden adlandırılarak gelen, görüntü uzantılı, geçici olmayan dosya mı.
fn is_new_shot(action: u32, name: &str) -> bool {
    if action != ACTION_ADDED && action != ACTION_RENAMED_NEW {
        return false;
    }
    if name.starts_with('~') || name.starts_with('.') || name.contains(['\\', '/']) {
        return false;
    }
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
    matches!(ext.as_deref(), Some("png" | "jpg" | "jpeg" | "bmp"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(next: u32, action: u32, name: &str) -> Vec<u8> {
        let units: Vec<u8> = name.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
        let mut v = Vec::new();
        v.extend(next.to_le_bytes());
        v.extend(action.to_le_bytes());
        v.extend((units.len() as u32).to_le_bytes());
        v.extend(units);
        v
    }

    #[test]
    fn filter_accepts_only_fresh_image_files() {
        assert!(is_new_shot(1, "Ekran görüntüsü 2026-12-14 100000.png"));
        assert!(is_new_shot(5, "shot.JPG"));
        assert!(is_new_shot(1, "a.jpeg"));
        assert!(
            !is_new_shot(3, "shot.png"),
            "değişiklik (MODIFIED) sayılmaz"
        );
        assert!(!is_new_shot(2, "shot.png"), "silme sayılmaz");
        assert!(!is_new_shot(4, "shot.png"), "eski ad sayılmaz");
        assert!(!is_new_shot(1, "shot.tmp"));
        assert!(!is_new_shot(1, "~shot.png"));
        assert!(!is_new_shot(1, "noext"));
        assert!(!is_new_shot(1, "sub\\shot.png"));
    }

    #[test]
    fn change_records_are_parsed() {
        let mut first = entry(0, 1, "a.png");
        while !first.len().is_multiple_of(4) {
            first.push(0);
        }
        let next = first.len() as u32;
        first[..4].copy_from_slice(&next.to_le_bytes());
        first.extend(entry(0, 5, "Ekran görüntüsü.png"));
        let parsed = parse_changes(&first);
        assert_eq!(
            parsed,
            vec![
                (1, "a.png".to_string()),
                (5, "Ekran görüntüsü.png".to_string())
            ]
        );
        assert!(parse_changes(&[1, 2, 3]).is_empty());
        // Bozuk uzunluk: taşma olmadan durur.
        let mut bad = entry(0, 1, "a.png");
        bad[8..12].copy_from_slice(&1000u32.to_le_bytes());
        assert!(parse_changes(&bad).is_empty());
    }

    #[test]
    fn thumbnail_is_small_png_data_url() {
        let img = image::RgbaImage::from_pixel(800, 400, image::Rgba([10, 20, 30, 255]));
        let mut png = std::io::Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img)
            .write_to(&mut png, image::ImageFormat::Png)
            .unwrap();
        let url = thumbnail(&png.into_inner()).unwrap();
        let b64 = url.strip_prefix("data:image/png;base64,").unwrap();
        let bytes = STANDARD.decode(b64).unwrap();
        let out = image::load_from_memory(&bytes).unwrap();
        assert_eq!((out.width(), out.height()), (240, 120));
        assert!(thumbnail(b"bozuk").is_none());
    }
}
