//! Sistem olayı algılayıcısı: giriş dili değişti (kısa ad: TR / EN).
//!
//! Windows düzen değişimi için güvenilir, pencere gerektirmeyen bir olay vermiyor
//! (`HSHELL_LANGUAGE` gizli pencere ister ve ön plan değişiminde de gelir); bu yüzden
//! 1 sn'de bir ön plan iş parçacığının `GetKeyboardLayout` değeri okunur (ucuz).
//! Düzen pencere başınadır: ön plan penceresi değişince fark kart sayılmaz, yalnızca
//! aynı pencerede düzen değişince çıkar. Bazı pencereler (konsol) düzen döndürmez:
//! o okuma yok sayılır.

use std::sync::Mutex;
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::time::Duration;

use tauri::AppHandle;
use windows::Win32::Globalization::LCIDToLocaleName;
use windows::Win32::UI::Input::KeyboardAndMouse::GetKeyboardLayout;
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

use super::{Card, Kind};

const POLL: Duration = Duration::from_secs(1);

static HANDLE: Mutex<Option<Sender<()>>> = Mutex::new(None);

/// `flyouts.system.keyboardLayout` açılınca çağrılır.
pub fn start(app: &AppHandle) {
    let mut slot = HANDLE.lock().unwrap_or_else(|e| e.into_inner());
    if slot.is_some() {
        return;
    }
    let (tx, rx) = mpsc::channel();
    *slot = Some(tx);
    let app = app.clone();
    let spawned = std::thread::Builder::new()
        .name("sys-keyboard".into())
        .spawn(move || run(&app, rx));
    if let Err(err) = spawned {
        eprintln!("[sys_events/keyboard_layout] iş parçacığı açılamadı: {err}");
        *slot = None;
    }
}

/// Ayar kapanınca: iş parçacığı çıkar (gönderici bırakılınca bekleme biter).
pub fn stop() {
    drop(HANDLE.lock().unwrap_or_else(|e| e.into_inner()).take());
}

/// Ön plan penceresi ve giriş dili (LANGID); okunamazsa `None`.
fn read() -> Option<(isize, u16)> {
    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() {
            return None;
        }
        let thread = GetWindowThreadProcessId(fg, None);
        let layout = GetKeyboardLayout(thread);
        let lang = (layout.0 as usize & 0xFFFF) as u16;
        (lang != 0).then_some((fg.0 as isize, lang))
    }
}

/// "tr-TR" -> "TR", "en-US" -> "EN".
fn short_name(locale: &str) -> String {
    locale.split('-').next().unwrap_or(locale).to_uppercase()
}

fn short_of(lang: u16) -> Option<String> {
    let mut buf = [0u16; 85];
    let n = unsafe { LCIDToLocaleName(lang as u32, Some(&mut buf), 0) };
    if n <= 1 {
        return None;
    }
    Some(short_name(&String::from_utf16_lossy(
        &buf[..n as usize - 1],
    )))
}

/// Aynı pencerede düzen değiştiyse yeni dil.
fn changed(prev: Option<(isize, u16)>, now: Option<(isize, u16)>) -> Option<u16> {
    let ((pw, pl), (nw, nl)) = (prev?, now?);
    (pw == nw && pl != nl).then_some(nl)
}

fn run(app: &AppHandle, rx: mpsc::Receiver<()>) {
    let mut last = read();
    // Gönderici bırakılınca (`stop`) bekleme `Disconnected` ile biter.
    while let Err(RecvTimeoutError::Timeout) = rx.recv_timeout(POLL) {
        let now = read();
        if let Some(lang) = changed(last, now)
            && let Some(short) = short_of(lang)
        {
            Card::new(Kind::KeyboardLayout, true)
                .title(short.clone())
                .detail(short)
                .show(app);
        }
        // Okunamayan tur (konsol, kilit ekranı) son bilinen değeri korur.
        last = now.or(last);
    }
}

#[cfg(test)]
mod tests {
    use super::{changed, short_name};

    #[test]
    fn short_names() {
        assert_eq!(short_name("tr-TR"), "TR");
        assert_eq!(short_name("en-US"), "EN");
        assert_eq!(short_name("zh-Hans-CN"), "ZH");
    }

    #[test]
    fn only_same_window_layout_change_counts() {
        assert_eq!(changed(Some((1, 0x41f)), Some((1, 0x409))), Some(0x409));
        assert_eq!(changed(Some((1, 0x41f)), Some((1, 0x41f))), None);
        assert_eq!(
            changed(Some((1, 0x41f)), Some((2, 0x409))),
            None,
            "pencere değişti"
        );
        assert_eq!(changed(None, Some((1, 0x409))), None);
        assert_eq!(changed(Some((1, 0x41f)), None), None);
    }
}
