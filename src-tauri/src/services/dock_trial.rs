//! "Ekranda dene" (PLAN-DOCK D3): ayarlardaki kaydedilmemiş dock görünümü, yerleşimi ve
//! araç görünümleri 10 sn gerçek dock'a uygulanır, sonra eski hâline döner.
//!
//! Deneme bellekte yaşar: `ConfigStore` ve `config.json` değişmez, `config://changed`
//! yalnızca dock penceresine gider (ayarlar penceresi denemeyi kendi ayarı sanıp
//! kaydetmesin). Geometri (yükseklik, genişlik, kenar boşluğu, gölge payı) gerçek ayar
//! gibi yeniden yerleştirilir. `set_config` (Kaydet ya da başka bir ayar) denemeyi hemen bitirir.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use crate::config::{CONFIG_CHANGED, Config, ConfigStore, DockConfig, Layout, Widgets};
use crate::win::{appbar, placement};

/// Denemenin süresi.
pub const TRIAL_MS: u64 = 10_000;

/// Her deneme / bitişte artar: eski denemenin zamanlayıcısı yeni olanı bitirmesin.
static GENERATION: AtomicU64 = AtomicU64::new(0);
/// Dock'ta şu an bir deneme görünüyor.
static ACTIVE: AtomicBool = AtomicBool::new(false);

/// Dock yerleşimini (`placement`) verilen ayara getirir: geometri değiştiyse AppBar'ı
/// yeniden yerleştirir, yalnızca gölge payı değiştiyse pencere bölgesini yeniler.
/// Fark, yerleşimin şu an uyguladığı `Spec`'e göre alınır (deneme sürerken de doğru).
pub fn apply_dock(app: &AppHandle, after: &Config) {
    let old = placement::spec();
    let new = placement::Spec::from_dock(&after.theme.dock);
    if old == new {
        return;
    }
    placement::set_spec(after);
    let Some(dock) = app.get_webview_window("dock") else {
        return;
    };
    let Ok(hwnd) = dock.hwnd() else { return };
    if old.geometry() != new.geometry() {
        appbar::post_reposition(hwnd);
    } else {
        placement::refresh_region(hwnd);
    }
}

fn send_to_dock(app: &AppHandle, config: &Config) {
    let _ = app.emit_to("dock", CONFIG_CHANGED, config);
}

/// Denemeyi başlatır; gerçek ayar `saved`, dock'ta görünen `trial`. Dönen sayı: süre (ms).
pub fn start(app: &AppHandle, dock: DockConfig, layout: Layout, widgets: Widgets) -> u64 {
    let store = app.state::<ConfigStore>();
    let saved = store.get();
    let mut trial = saved.clone();
    trial.theme.dock = dock;
    trial.layout = layout;
    trial.widgets = widgets;
    trial.reconcile_magnify(&saved);
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    ACTIVE.store(true, Ordering::SeqCst);
    apply_dock(app, &trial);
    send_to_dock(app, &trial);
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(TRIAL_MS));
        if GENERATION.load(Ordering::SeqCst) == generation {
            end(&app);
        }
    });
    TRIAL_MS
}

/// Denemeyi bitirir: dock gerçek ayara döner (deneme yoksa zararsız).
pub fn end(app: &AppHandle) {
    GENERATION.fetch_add(1, Ordering::SeqCst);
    if !ACTIVE.swap(false, Ordering::SeqCst) {
        return;
    }
    let saved = app.state::<ConfigStore>().get();
    apply_dock(app, &super::flyout_profiles::effective_config(&saved));
    send_to_dock(app, &saved);
}
