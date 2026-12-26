//! Çoğu zaman gizli duran pencerelerin (panel, önizleme, bildirim kartı)
//! WebView2 bellek hedefi: gizliyken `LOW`, gösterilirken `NORMAL`.
//!
//! `TrySuspend` yerine bu: sayfa çalışmayı sürdürür, dolayısıyla pencere
//! gösterilmeden önce gönderilen olaylar (`popup://open` vb.) kaybolmaz.
//! Eski WebView2 sürümünde arayüz yoksa hiçbir şey yapılmaz.

use std::time::Duration;

use tauri::{AppHandle, Manager, WebviewWindow};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    ICoreWebView2_19,
};
use windows::core::Interface;

/// Açılışta sayfalar yüklenip yerleşsin, sonra kısılır.
const STARTUP_DELAY: Duration = Duration::from_secs(20);

/// Herhangi bir iş parçacığından çağrılabilir (iş ana iş parçacığına gönderilir).
pub fn set_low(window: &WebviewWindow, low: bool) {
    let level = if low {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
    } else {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
    };
    let _ = window.with_webview(move |view| unsafe {
        if let Ok(core) = view.controller().CoreWebView2()
            && let Ok(core) = core.cast::<ICoreWebView2_19>()
        {
            let _ = core.SetMemoryUsageTargetLevel(level);
        }
    });
}

/// Açılıştan bir süre sonra hâlâ gizli olan pencereleri kıs.
pub fn init(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(STARTUP_DELAY);
        for label in [
            super::popup::LABEL,
            super::preview::LABEL,
            super::notify::LABEL,
        ] {
            if let Some(w) = app.get_webview_window(label)
                && !w.is_visible().unwrap_or(true)
            {
                set_low(&w, true);
            }
        }
    });
}
