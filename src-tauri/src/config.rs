//! `%APPDATA%\com.proxd.akillidock\config.json` okuma/yazma (bölüm 7).
//!
//! Okuma/yazma yalnızca Rust'ta; her değişiklikte `config://changed` olayı tüm
//! pencerelere yeni yapılandırmanın tamamını gönderir. `#[serde(default)]`
//! sayesinde eksik alanlı eski dosyalar okunmaya devam eder.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::error::AppResult;

pub const CONFIG_CHANGED: &str = "config://changed";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    /// İleride göç (migration) için.
    pub version: u32,
    pub position: String,
    /// Windows görev çubuğunu gizle (bölüm 4.2). Varsayılan kapalı; tepsiden açılır.
    pub hide_windows_taskbar: bool,
    /// Küçültülen pencere dock'taki ikonuna girer, dock'tan açılınca çıkar (macOS tarzı).
    pub minimize_to_dock: bool,
    /// Yeni sürüm çıkınca kendiliğinden indirip kur (services/updater.rs).
    pub auto_update: bool,
    /// Uygulama bildirimleri dock tarzı kartlarla; Windows'un kutucukları
    /// kapanır (services/notifications.rs).
    pub own_notifications: bool,
    /// Bildirim kartlarının ekrandaki yeri (win/notify.rs).
    pub notify_position: NotifyPosition,
    /// Ekran üstü kartlar: medya, sıradaki şarkı, kilit tuşları, ses, parlaklık
    /// (win/flyout.rs, services/flyouts.rs).
    pub flyouts: FlyoutsConfig,
    /// Arayüz dili: "auto" (Windows'un dili) | "tr" | "en" (i18n.rs).
    pub language: String,
    /// İlk açılış rehberi gösterildi/atlandı. Yeni kurulumda false; config dosyası
    /// zaten olan kullanıcılarda (alan yoksa) true sayılır (`migrate`).
    pub onboarded: bool,
    /// Otomatik gizlenme (8.10): "never" | "always" | "smart" (win/autohide.rs).
    pub auto_hide: String,
    pub theme: Theme,
    pub layout: Layout,
    pub widgets: Widgets,
    /// Kullanıcının kaydettiği temalar (hazır olanlar sayfada).
    pub themes: Vec<UserTheme>,
    /// En son uygulanan temanın kimliği (kartı işaretlemek için; boş: hiçbiri).
    pub active_theme: String,
}

impl Config {
    /// Eski `widgets.apps.magnify` ile `theme.dock.magnify` aynı kalır: kaydedilen
    /// config'te hangisi değiştiyse öteki ona uyar (ikisi de değiştiyse dock kazanır).
    pub fn reconcile_magnify(&mut self, before: &Config) {
        if self.theme.dock.magnify != before.theme.dock.magnify {
            self.widgets.apps.magnify = self.theme.dock.magnify;
        } else if self.widgets.apps.magnify != before.widgets.apps.magnify {
            self.theme.dock.magnify = self.widgets.apps.magnify;
        }
    }

    /// Dosyadan okurken: yalnızca eski alan varsa dock'a taşınır, ikisi de varsa dock kazanır.
    fn migrate(&mut self, raw: &serde_json::Value) {
        // Rehberden önce yazılmış config: kullanıcı zaten kullanıyor, rehber çıkmasın.
        if raw.get("onboarded").is_none() {
            self.onboarded = true;
        }
        if raw.pointer("/theme/dock/magnify").is_some() {
            self.widgets.apps.magnify = self.theme.dock.magnify;
        } else {
            self.theme.dock.magnify = self.widgets.apps.magnify;
        }
    }
}

impl Config {
    /// Dosya metninden okur ve eski biçimleri taşır (`migrate`).
    fn parse(text: &str) -> Result<Config, serde_json::Error> {
        let mut config = serde_json::from_str::<Config>(text)?;
        if let Ok(raw) = serde_json::from_str::<serde_json::Value>(text) {
            config.migrate(&raw);
        }
        Ok(config)
    }
}

impl Default for Config {
    fn default() -> Self {
        Self {
            version: 1,
            position: "bottom".into(),
            hide_windows_taskbar: false,
            minimize_to_dock: true,
            auto_update: true,
            // Store sürümü Windows'un kutucuklarını kapatamaz: açık gelirse her bildirim çift çıkardı.
            own_notifications: cfg!(not(feature = "store")),
            notify_position: NotifyPosition::default(),
            flyouts: FlyoutsConfig::default(),
            language: "auto".into(),
            onboarded: false,
            auto_hide: "never".into(),
            theme: Theme::default(),
            layout: Layout::default(),
            widgets: Widgets::default(),
            themes: Vec::new(),
            active_theme: String::new(),
        }
    }
}

/// Bildirim kartlarının yeri: köşe/kenar + o kenarlardan uzaklık (mantıksal piksel).
/// Alt kenarda uzaklık dock'un üstünden ölçülür; ortada yatay uzaklık yok sayılır.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct NotifyPosition {
    /// "topLeft" | "topCenter" | "topRight" | "bottomLeft" | "bottomCenter" | "bottomRight".
    pub anchor: String,
    pub x: f64,
    pub y: f64,
}

impl Default for NotifyPosition {
    fn default() -> Self {
        Self {
            anchor: "topRight".into(),
            x: 12.0,
            y: 12.0,
        }
    }
}

/// Ekran üstü kartlar (flyout). Yer: `NotifyPosition` ile aynı biçim; alt kenarda
/// `y` dock'un üstünden ölçülür.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutsConfig {
    pub enabled: bool,
    pub placement: NotifyPosition,
    /// "primary" | "cursor" | "focused": kartın çıkacağı ekran.
    pub monitor: String,
    /// Tam ekran oyun / sunum / meşgul modunda gösterme.
    pub hide_in_fullscreen: bool,
    /// Animasyon hızı çarpanı; 0 = animasyonsuz.
    pub animation_speed: f64,
    /// "spring" | "linear" | "sine" | "quad" | "cubic".
    pub easing: String,
    pub album_accent: bool,
    pub glass: bool,
    /// Kartların görünümü: hazır stil, ölçek, dolgu, animasyon.
    pub style: FlyoutStyle,
    pub app_filter: FlyoutAppFilter,
    pub media: FlyoutMedia,
    pub next_up: FlyoutNextUp,
    pub lock_keys: FlyoutLockKeys,
    pub volume: FlyoutVolume,
    pub brightness: FlyoutBrightness,
    /// Sistem olayları (mikrofon, şarj, ağ...): durum hapı kartları.
    pub system: FlyoutSystem,
    /// Dynamic Island kipi: tüm kartlar ekranın kenarındaki tek bir hapta.
    pub island: FlyoutIsland,
    /// Koşula göre devreye giren ayar kümeleri (`services/flyout_profiles.rs`).
    pub profiles: Vec<FlyoutProfile>,
}

impl Default for FlyoutsConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            placement: NotifyPosition {
                anchor: "bottomCenter".into(),
                x: 0.0,
                y: 12.0,
            },
            monitor: "primary".into(),
            hide_in_fullscreen: false,
            animation_speed: 1.0,
            easing: "spring".into(),
            album_accent: false,
            glass: true,
            style: FlyoutStyle::default(),
            app_filter: FlyoutAppFilter::default(),
            media: FlyoutMedia::default(),
            next_up: FlyoutNextUp::default(),
            lock_keys: FlyoutLockKeys::default(),
            volume: FlyoutVolume::default(),
            brightness: FlyoutBrightness::default(),
            system: FlyoutSystem::default(),
            island: FlyoutIsland::default(),
            profiles: FlyoutProfile::suggested(),
        }
    }
}

/// Dynamic Island kipi (`flyouts.island`): açıkken kartlar ayrı pencereler gibi
/// belirmez; ekranın üst kenarında (ya da dock'un üstünde) duran bir hap olay
/// gelince kartın boyutuna genişler, süre bitince geri küçülür. Cam yok, hap opak.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutIsland {
    pub enabled: bool,
    /// "pill" (boşta küçük hap görünür) | "hidden" (boşta görünmez, olayda belirir).
    pub idle: String,
    /// "top" (ekranın üst ortası) | "aboveDock" (alt ortada, dock'un üstü).
    pub position: String,
    /// Boşta hapta çalan müziğin küçük kapağı ve dalgası görünsün.
    pub idle_media: bool,
    /// Claude Code çalışırken hapta yengeç görünsün (canlı etkinlik).
    pub live_claude: bool,
    /// Zamanlayıcı ve pomodoro hapta canlı etkinlik olarak görünsün.
    pub live_timer: bool,
    /// Kronometre hapta canlı etkinlik olarak görünsün.
    pub live_stopwatch: bool,
    /// Mikrofon / kamera kullanılırken hapın kenarında turuncu / yeşil nokta.
    pub live_privacy: bool,
    /// Ekran yakalanırken (kayıt / paylaşım) kırmızı nokta ve süre.
    pub live_capture: bool,
    /// Şarj takılınca yeşil dolum animasyonu ve yüzde.
    pub live_charging: bool,
    /// İndirilenler klasöründeki indirmeler: ilerleme, hız ve "İndirildi".
    pub live_downloads: bool,
    /// Yaklaşan takvim etkinliği: başlamadan önce geri sayım, "Şimdi" ve "Katıl" düğmesi.
    pub live_calendar: bool,
    /// Sürükle-bırak rafı: adaya bırakılan dosyalar geçici rafta durur, geri sürüklenir.
    pub live_shelf: bool,
    /// Raf uygulama yeniden başlayınca da korunsun (yalnızca dosya yolları saklanır).
    pub shelf_keep: bool,
    /// Pano geçmişi: son 20 pano öğesi bellekte tutulur, adada listelenir (gizlilik: varsayılan kapalı).
    pub live_clipboard: bool,
    /// Pano geçmişi diske de yazılsın (varsayılan kapalı; büyük resimler yazılmaz).
    pub clipboard_keep: bool,
    /// Adayı doğrudan pano listesine açan genel kısayol ("Ctrl+Shift+V" gibi); boş = kapalı.
    pub clipboard_hotkey: String,
    /// Yağmur uyarısı: yağış 15–60 dk içinde başlayacaksa hapta bulut ve geri sayım
    /// (Open-Meteo; hava durumu aracıyla aynı konum ve aynı sunucu).
    pub live_rain: bool,
    /// Canlı şarkı sözleri: çalan şarkının zaman damgalı sözü LRCLIB'den (lrclib.net) çekilir,
    /// hapta o anki satır akar. Üçüncü tarafa ağ isteği yaptığı için varsayılan kapalı.
    pub live_lyrics: bool,
    /// Geri sayım başlamadan kaç dakika önce görünsün.
    pub calendar_lead_min: u32,
    /// Pomodoro odak ve mola süreleri (dakika).
    pub pomodoro_focus_min: u32,
    pub pomodoro_break_min: u32,
    /// Ada açıkken uygulama bildirimleri nereye: "card" (bildirim kartları, bugünkü davranış)
    /// | "island" (adadan damla) | "both".
    pub notify_target: String,
    /// Oyun modu: tam ekran uygulamada ada gizliyken bildirimi yine de kısa gösterilecek
    /// uygulamalar (AUMID, büyük/küçük harf duyarsız). Boşsa tam ekranda hiçbiri görünmez.
    pub game_notify_apps: Vec<String>,
}

impl Default for FlyoutIsland {
    fn default() -> Self {
        Self {
            enabled: false,
            idle: "pill".into(),
            position: "top".into(),
            idle_media: true,
            live_claude: true,
            live_timer: true,
            live_stopwatch: true,
            live_privacy: true,
            live_capture: true,
            live_charging: true,
            live_downloads: true,
            live_calendar: true,
            live_shelf: true,
            shelf_keep: false,
            live_clipboard: false,
            clipboard_keep: false,
            clipboard_hotkey: String::new(),
            live_rain: true,
            live_lyrics: false,
            calendar_lead_min: 5,
            pomodoro_focus_min: 25,
            pomodoro_break_min: 5,
            notify_target: "card".into(),
            game_notify_apps: Vec::new(),
        }
    }
}

/// Bir profilin ne zaman etkin olacağı. `kind`: "fullscreen" (oyun / tam ekran)
/// | "presentation" (sunum / odak) | "time" (`start`–`end`, gece yarısını aşabilir)
/// | "apps" (ön plandaki exe `apps` listesinde).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutRule {
    pub kind: String,
    /// "HH:MM" (yalnızca `time`).
    pub start: String,
    pub end: String,
    /// Exe adları, büyük/küçük harf duyarsız (yalnızca `apps`).
    pub apps: Vec<String>,
}

impl Default for FlyoutRule {
    fn default() -> Self {
        Self {
            kind: "fullscreen".into(),
            start: "22:00".into(),
            end: "07:00".into(),
            apps: Vec::new(),
        }
    }
}

/// Koşul sağlanınca `flyouts` üstüne binen kısmi ayar. `overrides`: `flyouts`'un
/// kısmi JSON kopyası (yalnızca verilen alanlar geçer; `profiles` yok sayılır).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutProfile {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub rule: FlyoutRule,
    pub overrides: serde_json::Value,
    /// Profilin uyguladığı temanın kimliği (yalnızca ayarlarda gösterilir; ayarın kendisi
    /// `overrides` ve `dock_overrides` içinde durur).
    pub theme_id: String,
    /// Dock tarafı bindirmesi: `theme`, `layout` ve `widgets`'ın kısmi JSON kopyası
    /// (`services/flyout_profiles.rs::merge_dock`). Boş nesne: dock'a dokunmaz.
    pub dock_overrides: serde_json::Value,
}

impl Default for FlyoutProfile {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            enabled: false,
            rule: FlyoutRule::default(),
            overrides: serde_json::json!({}),
            theme_id: String::new(),
            dock_overrides: serde_json::json!({}),
        }
    }
}

/// Kullanıcının kaydettiği tema. `data` sayfanın şemasıyla doğrulanan yarı yapılı JSON'dur
/// (`src/windows/dock/themes.ts`); Rust yalnızca saklar.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct UserTheme {
    pub id: String,
    pub name: String,
    pub data: serde_json::Value,
}

impl FlyoutProfile {
    /// Hazır öneriler (kapalı gelir, silinebilir): "Oyun" ve "Gece".
    pub fn suggested() -> Vec<Self> {
        vec![
            Self {
                id: "game".into(),
                name: "Oyun".into(),
                rule: FlyoutRule::default(),
                overrides: serde_json::json!({
                    "style": { "preset": "minimal" },
                    "media": { "enabled": false },
                    "nextUp": { "enabled": false },
                    "brightness": { "enabled": false },
                    "system": {
                        "mic": false, "camera": false, "power": false, "bluetooth": false,
                        "network": false, "keyboardLayout": false, "screenshot": false,
                        "usb": false
                    }
                }),
                ..Self::default()
            },
            Self {
                id: "night".into(),
                name: "Gece".into(),
                rule: FlyoutRule {
                    kind: "time".into(),
                    ..FlyoutRule::default()
                },
                overrides: serde_json::json!({
                    "style": { "glassOpacity": 0.5 },
                    "media": { "durationMs": 2000 },
                    "nextUp": { "durationMs": 2000 },
                    "lockKeys": { "durationMs": 1200 },
                    "volume": { "durationMs": 1200 },
                    "brightness": { "durationMs": 1200 },
                    "system": { "durationMs": 1500 }
                }),
                ..Self::default()
            },
        ]
    }
}

/// Kartların görünümü (`flyouts.style`). Varsayılanlar bugünkü "apple" görünümüdür.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutStyle {
    /// "apple" | "fluent" | "minimal" | "segmented" | "ring" | "vertical".
    pub preset: String,
    /// Kart ölçeği, 0.8–1.4.
    pub scale: f64,
    /// Köşe yuvarlaklığı, 0–1 (1 = hazır stilin kendi yuvarlaklığı / tam hap).
    pub radius: f64,
    /// Cam örtü yoğunluğu çarpanı, 0.2–1.
    pub glass_opacity: f64,
    /// "white" | "accent" | "album" | "custom" | "gradient".
    pub fill: String,
    /// "#rrggbb": `custom` ve `gradient` (başlangıç).
    pub fill_color: String,
    /// "#rrggbb": `gradient` (bitiş).
    pub fill_color2: String,
    pub show_icon: bool,
    pub show_value: bool,
    /// "rise" | "side" | "grow" | "fade": giriş yönü (çıkış aynı yoldan geri).
    pub enter: String,
    /// Yay esnekliği, 0–1 (yalnızca "spring" eğrisinde).
    pub bounce: f64,
    /// Fare kartın üstündeyken kapanma.
    pub hold_on_hover: bool,
    /// Kart penceresine eklenen özel CSS (en çok 8 KB; `@import` / `url(` içeren kurallar sayfada atılır).
    pub custom_css: String,
}

impl Default for FlyoutStyle {
    fn default() -> Self {
        Self {
            preset: "apple".into(),
            scale: 1.0,
            radius: 1.0,
            glass_opacity: 1.0,
            fill: "white".into(),
            fill_color: "#ffffff".into(),
            fill_color2: "#6aa8ff".into(),
            show_icon: true,
            show_value: true,
            enter: "rise".into(),
            bounce: 0.36,
            hold_on_hover: true,
            custom_css: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutAppFilter {
    /// "off" | "allow" (yalnızca listedekiler) | "block" (listedekiler hariç).
    pub mode: String,
    /// Oynatıcı kimlikleri (medya oturumunun `SourceAppUserModelId`'si).
    pub apps: Vec<String>,
}

impl Default for FlyoutAppFilter {
    fn default() -> Self {
        Self {
            mode: "off".into(),
            apps: Vec::new(),
        }
    }
}

impl FlyoutAppFilter {
    /// Bu oynatıcı için kart gösterilebilir mi (büyük/küçük harf duyarsız).
    pub fn allows(&self, app_id: &str) -> bool {
        let listed = self.apps.iter().any(|a| a.eq_ignore_ascii_case(app_id));
        match self.mode.as_str() {
            "allow" => listed,
            "block" => !listed,
            _ => true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutMedia {
    /// Bu kart için ayrı konum; yoksa `flyouts.placement`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub placement: Option<NotifyPosition>,
    pub enabled: bool,
    pub duration_ms: u32,
    pub always_show: bool,
    pub compact: bool,
    pub center_text: bool,
    pub show_player: bool,
    pub show_repeat: bool,
    pub show_shuffle: bool,
    pub show_seekbar: bool,
    /// "none" | "coverGlow" | "risingGlow" | "blur".
    pub background: String,
    /// Ses tuşları medya kartını açmasın (ses kartı çıkar).
    pub exclude_volume_keys: bool,
    /// Bir oturum çalmaya başlayınca diğerlerini duraklat.
    pub pause_others: bool,
}

impl Default for FlyoutMedia {
    fn default() -> Self {
        Self {
            placement: None,
            enabled: true,
            duration_ms: 3000,
            always_show: false,
            compact: false,
            center_text: false,
            show_player: true,
            show_repeat: true,
            show_shuffle: true,
            show_seekbar: true,
            background: "coverGlow".into(),
            exclude_volume_keys: false,
            pause_others: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutNextUp {
    pub enabled: bool,
    pub duration_ms: u32,
}

impl Default for FlyoutNextUp {
    fn default() -> Self {
        Self {
            enabled: true,
            duration_ms: 2000,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutLockKeys {
    /// Bu kart için ayrı konum; yoksa `flyouts.placement`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub placement: Option<NotifyPosition>,
    pub enabled: bool,
    pub duration_ms: u32,
    pub caps: bool,
    pub num: bool,
    pub scroll: bool,
    pub insert: bool,
    /// Dokunmatik yüzey açıldı / kapandı.
    pub touchpad: bool,
    pub bold: bool,
    pub animated: bool,
}

impl Default for FlyoutLockKeys {
    fn default() -> Self {
        Self {
            placement: None,
            enabled: true,
            duration_ms: 2000,
            caps: true,
            num: true,
            scroll: true,
            insert: false,
            touchpad: true,
            bold: true,
            animated: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutVolume {
    /// Bu kart için ayrı konum; yoksa `flyouts.placement`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub placement: Option<NotifyPosition>,
    pub enabled: bool,
    pub duration_ms: u32,
    pub above_media: bool,
    pub mixer: bool,
    pub highlight_active: bool,
}

impl Default for FlyoutVolume {
    fn default() -> Self {
        Self {
            placement: None,
            enabled: true,
            duration_ms: 3000,
            above_media: false,
            mixer: true,
            highlight_active: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutBrightness {
    /// Bu kart için ayrı konum; yoksa `flyouts.placement`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub placement: Option<NotifyPosition>,
    pub enabled: bool,
    pub duration_ms: u32,
}

impl Default for FlyoutBrightness {
    fn default() -> Self {
        Self {
            placement: None,
            // Windows'un kendi parlaklık göstergesi gizlenemiyor; ikisi birden
            // çıkmasın diye varsayılan kapalı.
            enabled: false,
            duration_ms: 2000,
        }
    }
}

/// Sistem olayları (`services/sys_events`): her tür kendi anahtarıyla açılır.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct FlyoutSystem {
    /// Bu kartlar için ayrı konum; yoksa `flyouts.placement`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub placement: Option<NotifyPosition>,
    pub duration_ms: u32,
    /// Varsayılanı açık: mikrofon sessize alındı / açıldı.
    pub mic: bool,
    pub camera: bool,
    /// Varsayılanı açık: şarj takıldı / çıkarıldı, pil azaldı.
    pub power: bool,
    /// Varsayılanı açık: Bluetooth ses aygıtı bağlandı / ayrıldı.
    pub bluetooth: bool,
    /// Varsayılanı açık: internet koptu / geri geldi.
    pub network: bool,
    pub keyboard_layout: bool,
    pub screenshot: bool,
    pub usb: bool,
}

impl Default for FlyoutSystem {
    fn default() -> Self {
        Self {
            placement: None,
            duration_ms: 2500,
            mic: true,
            camera: false,
            power: true,
            bluetooth: true,
            network: true,
            keyboard_layout: false,
            screenshot: false,
            usb: false,
        }
    }
}

impl FlyoutSystem {
    /// Türün (`mic`, `camera`, `power`, `bluetooth`, `network`, `keyboardLayout`,
    /// `screenshot`, `usb`) anahtarı; bilinmeyen tür kapalı sayılır.
    pub fn enabled(&self, kind: &str) -> bool {
        match kind {
            "mic" => self.mic,
            "camera" => self.camera,
            "power" => self.power,
            "bluetooth" => self.bluetooth,
            "network" => self.network,
            "keyboardLayout" => self.keyboard_layout,
            "screenshot" => self.screenshot,
            "usb" => self.usb,
            _ => false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Theme {
    /// "#rrggbb", "auto" (Windows vurgu rengi, 7.9) ya da "wallpaper" (duvar kâğıdının baskın rengi).
    pub accent: String,
    pub opacity: f64,
    pub radius: f64,
    /// "wallpaper" (bulanık duvar kâğıdı camı) | "flat" (düz yarı saydam).
    pub glass: String,
    /// Tüm ölçüleri çarpar (0.85–1.25); ayrılan şerit de büyür.
    pub scale: f64,
    /// "inter" | "system" (Segoe UI).
    pub font: String,
    /// "system" (Windows'un animasyon ayarı) | "reduce" | "full".
    pub reduce_motion: String,
    /// Renk takımı: "dark" (varsayılan) | "light" | "auto" (Windows uygulama
    /// ayarını izler) | "schedule" (`light_from`–`light_to` arası açık).
    pub mode: String,
    /// "schedule" kipinde açık temanın başladığı / bittiği saat ("SS:DD").
    pub light_from: String,
    pub light_to: String,
    /// Dock'un geometrisi ve görünümü (PLAN-DOCK.md).
    pub dock: DockConfig,
}

/// Ölçek ayarının sınırları (ayarlar kaydırıcısıyla aynı).
pub const SCALE_MIN: f64 = 0.85;
pub const SCALE_MAX: f64 = 1.25;

impl Theme {
    pub fn ui_scale(&self) -> f64 {
        if self.scale.is_finite() {
            self.scale.clamp(SCALE_MIN, SCALE_MAX)
        } else {
            1.0
        }
    }
}

impl Default for Theme {
    fn default() -> Self {
        Self {
            // --accent, --glass-opacity (cam katmanlarının opaklığı; ayarlarda
            // "saydamlık" olarak tersi gösterilir), --r-bar
            accent: "#3b9eff".into(),
            opacity: 0.85,
            radius: 16.0,
            glass: "wallpaper".into(),
            scale: 1.0,
            font: "inter".into(),
            reduce_motion: "system".into(),
            mode: "dark".into(),
            light_from: "07:00".into(),
            light_to: "19:00".into(),
            dock: DockConfig::default(),
        }
    }
}

/// Dock genişliği: "full" (ekranın tamamı) | "content" (araçlar kadar, ortalı)
/// | 40–100 (ekranın yüzdesi, ortalı). Bilinmeyen yazı "full" sayılır.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(untagged)]
pub enum DockWidth {
    Percent(f64),
    Mode(String),
}

impl Default for DockWidth {
    fn default() -> Self {
        Self::Mode("full".into())
    }
}

pub const DOCK_HEIGHT: (f64, f64) = (40.0, 88.0);
pub const DOCK_EDGE_GAP: (f64, f64) = (0.0, 32.0);
pub const DOCK_PERCENT: (f64, f64) = (40.0, 100.0);
pub const DOCK_MAGNIFY: (f64, f64) = (1.0, 2.2);
pub const DOCK_ICON_SIZE: (f64, f64) = (28.0, 64.0);

/// `theme.dock`: geometri (Rust yerleşimi okur) ve görünüm (sayfa okur).
/// Varsayılanlar bugünkü dock'tur (preset "strip").
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct DockConfig {
    /// "strip" | "floating" | "island" | "minimal" | "macos".
    pub preset: String,
    /// Çubuğun yüksekliği (mantıksal px), 40–88. Ayrılan şerit = üst pay + çubuk + kenar boşluğu.
    pub height: f64,
    /// Kenardan ayrık: pencere bölgesi yalnızca görünen şekli kapsar.
    pub floating: bool,
    /// Ekran kenarına uzaklık (mantıksal px), 0–32.
    pub edge_gap: f64,
    pub width: DockWidth,
    /// Uygulama simgeleri (px), 28–64.
    pub icon_size: f64,
    /// Simgeler arası (px), 0–16.
    pub icon_gap: f64,
    /// Büyütme çarpanı, 1.0–2.2; eski `widgets.apps.magnify` ile eşit tutulur.
    pub magnify: f64,
    /// İş alanından yer ayır (false: pencerelerin üstünde yüzer).
    pub reserve: bool,
    /// Çubuğun köşe yuvarlaklığı (px); yoksa `theme.radius`.
    pub radius: Option<f64>,
    /// "none" | "hairline" | "glow".
    pub border: String,
    /// Gölge yoğunluğu, 0–1 (0.35 = bugünkü gölge).
    pub shadow: f64,
    /// "glass" | "solid" | "gradient" | "tinted" | "transparent" (zemin, kenarlık ve gölge çizilmez).
    pub background: String,
    /// "#rrggbb": `solid` ve `gradient` (başlangıç).
    pub bg_color: String,
    /// "#rrggbb": `gradient` (bitiş).
    pub bg_color2: String,
    /// Bölümler arasında ince ayırıcı çizgiler.
    pub separators: bool,
    /// Dock penceresine eklenen özel CSS (en çok 8 KB).
    pub custom_css: String,
}

impl Default for DockConfig {
    fn default() -> Self {
        Self {
            preset: "strip".into(),
            height: 52.0,
            floating: false,
            edge_gap: 8.0,
            width: DockWidth::default(),
            icon_size: 40.0,
            icon_gap: 6.0,
            magnify: 1.8,
            reserve: true,
            radius: None,
            border: "hairline".into(),
            shadow: 0.35,
            background: "glass".into(),
            bg_color: "#12141c".into(),
            bg_color2: "#2a2f45".into(),
            separators: false,
            custom_css: String::new(),
        }
    }
}

fn clamp_or(v: f64, (lo, hi): (f64, f64), fallback: f64) -> f64 {
    if v.is_finite() {
        v.clamp(lo, hi)
    } else {
        fallback
    }
}

impl DockConfig {
    pub fn height_px(&self) -> f64 {
        clamp_or(self.height, DOCK_HEIGHT, 52.0)
    }
    pub fn edge_gap_px(&self) -> f64 {
        clamp_or(self.edge_gap, DOCK_EDGE_GAP, 8.0)
    }
    pub fn magnify_value(&self) -> f64 {
        clamp_or(self.magnify, DOCK_MAGNIFY, 1.8)
    }
    pub fn icon_size_px(&self) -> f64 {
        clamp_or(self.icon_size, DOCK_ICON_SIZE, 40.0)
    }

    /// Gölgenin / parıltının çubuğun dışına taştığı mesafe (mantıksal px).
    /// Sayfadaki `--shadow-bar` bulanıklığıyla (lib/theme.ts) aynı formül; `transparent`
    /// zeminde gölge çizilmediği için 0.
    pub fn halo_px(&self) -> f64 {
        if self.background == "transparent" {
            return 0.0;
        }
        let s = clamp_or(self.shadow, (0.0, 1.0), 0.35);
        let shadow = if s < 0.005 {
            0.0
        } else {
            (8.0 + (s - 0.35) * 40.0).round().max(2.0)
        };
        let glow = if self.border == "glow" { 14.0 } else { 0.0 };
        shadow.max(glow)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WidgetRef {
    pub id: String,
}

fn refs(ids: &[&str]) -> Vec<WidgetRef> {
    ids.iter()
        .map(|id| WidgetRef { id: id.to_string() })
        .collect()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Layout {
    pub left: Vec<WidgetRef>,
    pub center: Vec<WidgetRef>,
    pub right: Vec<WidgetRef>,
}

impl Layout {
    /// Widget üç bölümden birinde mi.
    pub fn contains(&self, id: &str) -> bool {
        [&self.left, &self.center, &self.right]
            .into_iter()
            .flatten()
            .any(|w| w.id == id)
    }
}

impl Default for Layout {
    fn default() -> Self {
        Self {
            left: refs(&["start", "apps"]),
            center: refs(&["media", "weather", "clock"]),
            right: refs(&["radios", "volume", "battery", "system"]),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Widgets {
    pub apps: AppsConfig,
    pub weather: WeatherConfig,
    pub calendar: CalendarConfig,
    pub clock: ClockConfig,
    pub system: SystemConfig,
    pub sysmon: SysmonConfig,
    pub world_clock: WorldClockConfig,
    pub battery: BatteryConfig,
    pub ai_usage: AiUsageConfig,
    /// Araç başına ortak görünüm (anahtar: araç kimliği).
    pub look: BTreeMap<String, WidgetLook>,
}

/// Araç başına ortak görünüm; verilmeyen alan aracın kendi varsayılanıdır.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct WidgetLook {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub show_icon: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub show_label: Option<bool>,
    /// "#rrggbb".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// "s" | "m" | "l".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<String>,
    /// Hap biçimli zemin.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pill: Option<bool>,
    /// Sıkışık kip.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub compact: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct BatteryConfig {
    pub show_percent: bool,
    /// Pilde kalan süre de yazılsın.
    pub show_time_left: bool,
}

impl Default for BatteryConfig {
    fn default() -> Self {
        Self {
            show_percent: true,
            show_time_left: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AiUsageConfig {
    /// Yengeç duruma göre kılık değiştirir (müzik, çalışma, uyku...).
    pub moods: bool,
}

impl Default for AiUsageConfig {
    fn default() -> Self {
        Self { moods: true }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct WorldClockConfig {
    /// Gösterilen şehirler (8.8); saat dilimi IANA adı ("Europe/London").
    pub cities: Vec<WorldCity>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorldCity {
    pub label: String,
    pub tz: String,
}

impl Default for WorldClockConfig {
    fn default() -> Self {
        let city = |label: &str, tz: &str| WorldCity {
            label: label.into(),
            tz: tz.into(),
        };
        Self {
            cities: vec![
                city("Londra", "Europe/London"),
                city("New York", "America/New_York"),
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SysmonConfig {
    /// Çubuktaki görünüm: "compact", "bars" ya da "net" (8.4).
    pub view: String,
    /// Gösterilen göstergeler: "cpu" | "ram" | "net".
    pub metrics: Vec<String>,
}

impl Default for SysmonConfig {
    fn default() -> Self {
        Self {
            view: "compact".into(),
            metrics: vec!["cpu".into(), "ram".into()],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SystemConfig {
    /// Gösterilen sistem düğmeleri (8.2): "notifications", "quickSettings",
    /// "taskView", "search", "clipboard", "snip", "desktop", "tray".
    pub buttons: Vec<String>,
}

impl Default for SystemConfig {
    fn default() -> Self {
        Self {
            buttons: vec![
                "tray".into(),
                "notifications".into(),
                "quickSettings".into(),
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ClockConfig {
    /// Saatin yanında soluk saniye (açıksa widget saniyede bir çizilir).
    pub show_seconds: bool,
    /// Saatin altında tarih.
    pub show_date: bool,
    /// "auto" (bölgeye göre) | "12" | "24".
    pub hour_cycle: String,
    /// "short" (Sal 20 Eki) | "numeric" (20.10.2026) | "long" (20 Ekim Salı).
    pub date_format: String,
}

impl Default for ClockConfig {
    fn default() -> Self {
        Self {
            show_seconds: false,
            show_date: true,
            hour_cycle: "auto".into(),
            date_format: "short".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppsConfig {
    pub pinned: Vec<PinnedApp>,
    pub magnify: f64,
    /// İkonda bekleyince pencere önizlemesi (8.3).
    pub previews: bool,
    pub preview_delay_ms: u32,
}

impl Default for AppsConfig {
    fn default() -> Self {
        Self {
            pinned: Vec::new(),
            magnify: 1.8,
            previews: true,
            preview_delay_ms: 350,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PinnedApp {
    /// Gruplama anahtarı (AUMID ya da küçük harfli exe yolu).
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub exe: Option<String>,
    #[serde(default)]
    pub aumid: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct WeatherConfig {
    pub lat: f64,
    pub lon: f64,
    pub city: String,
    /// "C" ya da "F".
    pub unit: String,
    /// Çubukta ek ayrıntı: "humidity" | "wind".
    pub detail: Vec<String>,
}

impl Default for WeatherConfig {
    fn default() -> Self {
        Self {
            lat: 41.01,
            lon: 28.98,
            city: "İstanbul".into(),
            unit: "C".into(),
            detail: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct CalendarConfig {
    /// Gizli ICS adresleri: yalnızca yerel config'te durur, repoya girmez.
    pub ics_urls: Vec<String>,
    /// Gösterilecek yaklaşan etkinlik sayısı (1–10).
    pub event_count: u32,
}

impl Default for CalendarConfig {
    fn default() -> Self {
        Self {
            ics_urls: Vec::new(),
            event_count: 3,
        }
    }
}

pub struct ConfigStore {
    path: PathBuf,
    /// Açılışta config.json yoktu: bu bilgisayarda ilk çalıştırma.
    first_run: bool,
    current: Mutex<Config>,
    app: OnceLock<AppHandle>,
}

impl ConfigStore {
    pub fn load(dir: PathBuf) -> Self {
        let path = dir.join("config.json");
        let first_run = !path.exists();
        let config = match fs::read_to_string(&path) {
            Ok(text) => match Config::parse(&text) {
                Ok(config) => config,
                Err(e) => {
                    // Bozuk dosya: eskisini .bak olarak sakla, varsayılana dön.
                    eprintln!("config.json okunamadı ({e}); varsayılan kullanılıyor");
                    let _ = fs::copy(&path, path.with_extension("json.bak"));
                    Config {
                        onboarded: true,
                        ..Config::default()
                    }
                }
            },
            Err(_) => Config::default(),
        };
        Self {
            path,
            first_run,
            current: Mutex::new(config),
            app: OnceLock::new(),
        }
    }

    /// Değişiklik olaylarını yayınlayabilmek için uygulamaya bağla.
    pub fn attach(&self, app: AppHandle) {
        let _ = self.app.set(app);
    }

    pub fn is_first_run(&self) -> bool {
        self.first_run
    }

    /// Ayarı kopyalamadan okur (sık çağrılan yerler için); `read` içinde başka ayar
    /// çağrısı yapma (kilit tutulur).
    pub fn with<R>(&self, read: impl FnOnce(&Config) -> R) -> R {
        read(&self.current.lock().unwrap_or_else(|e| e.into_inner()))
    }

    pub fn get(&self) -> Config {
        self.current
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    /// Değiştir, diske atomik yaz (geçici dosya + yeniden adlandırma) ve yayınla.
    pub fn update(&self, change: impl FnOnce(&mut Config)) -> AppResult<()> {
        let next = {
            let mut config = self.current.lock().unwrap_or_else(|e| e.into_inner());
            let mut next = config.clone();
            change(&mut next);
            if next == *config {
                return Ok(());
            }
            if let Some(dir) = self.path.parent() {
                fs::create_dir_all(dir)?;
            }
            let tmp = self.path.with_extension("json.tmp");
            fs::write(&tmp, serde_json::to_vec_pretty(&next)?)?;
            fs::rename(&tmp, &self.path)?;
            *config = next.clone();
            next
        };
        if let Some(app) = self.app.get() {
            let _ = app.emit(CONFIG_CHANGED, &next);
            crate::services::sync_active(app, &next);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flyouts_defaults_and_camel_case() {
        let c: Config = serde_json::from_str("{}").unwrap();
        assert!(c.flyouts.enabled);
        assert_eq!(c.flyouts.placement.anchor, "bottomCenter");
        let v = serde_json::to_value(&c).unwrap();
        assert_eq!(v["flyouts"]["lockKeys"]["durationMs"], 2000);
        assert_eq!(v["flyouts"]["media"]["excludeVolumeKeys"], false);
        // Eksik alanlı eski dosya okunur.
        let c: Config = serde_json::from_str(r#"{"flyouts":{"volume":{"mixer":false}}}"#).unwrap();
        assert!(!c.flyouts.volume.mixer && c.flyouts.volume.enabled);
    }

    #[test]
    fn flyout_style_defaults_and_partial() {
        let c: Config = serde_json::from_str("{}").unwrap();
        assert_eq!(c.flyouts.style, FlyoutStyle::default());
        assert_eq!(c.flyouts.style.preset, "apple");
        assert!(c.flyouts.volume.placement.is_none());
        let v = serde_json::to_value(&c).unwrap();
        assert!(v["flyouts"]["volume"].get("placement").is_none());
        assert_eq!(v["flyouts"]["style"]["holdOnHover"], true);
        assert_eq!(v["flyouts"]["style"]["customCss"], "");
        let c: Config = serde_json::from_str(
            r#"{"flyouts":{"style":{"preset":"ring","scale":1.2},"volume":{"placement":{"anchor":"topLeft","x":3,"y":4}}}}"#,
        )
        .unwrap();
        assert_eq!(c.flyouts.style.preset, "ring");
        assert!(c.flyouts.style.show_icon && c.flyouts.style.bounce > 0.0);
        assert_eq!(c.flyouts.volume.placement.unwrap().x, 3.0);
        // Eski config'te `system` yok: varsayılanlar (mikrofon, şarj, Bluetooth, ağ açık).
        let c: Config = serde_json::from_str(r#"{"flyouts":{"volume":{"mixer":false}}}"#).unwrap();
        let sys = &c.flyouts.system;
        assert!(sys.enabled("mic") && sys.enabled("power"));
        assert!(sys.enabled("bluetooth") && sys.enabled("network"));
        assert!(!sys.enabled("camera") && !sys.enabled("usb") && !sys.enabled("nope"));
        assert!(!sys.enabled("keyboardLayout") && !sys.enabled("screenshot"));
        let c: Config =
            serde_json::from_str(r#"{"flyouts":{"system":{"camera":true,"mic":false}}}"#).unwrap();
        assert!(c.flyouts.system.enabled("camera") && !c.flyouts.system.enabled("mic"));
        assert!(
            c.flyouts.system.network,
            "yazılmayan alan varsayılanda kalır"
        );
        let v = serde_json::to_value(&c).unwrap();
        assert_eq!(v["flyouts"]["system"]["keyboardLayout"], false);
        assert!(v["flyouts"]["system"].get("placement").is_none());
    }

    #[test]
    fn island_defaults_off_and_reads_old_config() {
        let c: Config = serde_json::from_str(r#"{"flyouts":{"volume":{"mixer":false}}}"#).unwrap();
        assert_eq!(c.flyouts.island, FlyoutIsland::default());
        assert!(!c.flyouts.island.enabled && c.flyouts.island.idle_media);
        let c: Config =
            serde_json::from_str(r#"{"flyouts":{"island":{"enabled":true,"idle":"hidden"}}}"#)
                .unwrap();
        assert!(c.flyouts.island.enabled);
        assert_eq!(c.flyouts.island.idle, "hidden");
        assert_eq!(c.flyouts.island.position, "top");
        let v = serde_json::to_value(&c).unwrap();
        assert_eq!(v["flyouts"]["island"]["idleMedia"], true);
        assert_eq!(v["flyouts"]["island"]["liveClaude"], true);
        assert_eq!(v["flyouts"]["island"]["liveTimer"], true);
        assert_eq!(v["flyouts"]["island"]["liveStopwatch"], true);
        assert_eq!(v["flyouts"]["island"]["livePrivacy"], true);
        assert_eq!(v["flyouts"]["island"]["liveCapture"], true);
        assert_eq!(v["flyouts"]["island"]["liveCharging"], true);
        assert_eq!(v["flyouts"]["island"]["liveDownloads"], true);
        assert_eq!(v["flyouts"]["island"]["liveCalendar"], true);
        assert_eq!(v["flyouts"]["island"]["liveShelf"], true);
        assert_eq!(v["flyouts"]["island"]["shelfKeep"], false);
        assert_eq!(v["flyouts"]["island"]["liveClipboard"], false);
        assert_eq!(v["flyouts"]["island"]["clipboardKeep"], false);
        assert_eq!(v["flyouts"]["island"]["clipboardHotkey"], "");
        assert_eq!(v["flyouts"]["island"]["liveRain"], true);
        assert_eq!(v["flyouts"]["island"]["liveLyrics"], false);
        assert_eq!(v["flyouts"]["island"]["calendarLeadMin"], 5);
        assert_eq!(v["flyouts"]["island"]["pomodoroFocusMin"], 25);
        assert_eq!(v["flyouts"]["island"]["pomodoroBreakMin"], 5);
        assert_eq!(v["flyouts"]["island"]["notifyTarget"], "card");
        assert_eq!(
            v["flyouts"]["island"]["gameNotifyApps"],
            serde_json::json!([])
        );
    }

    #[test]
    fn onboarded_default_and_old_config() {
        // Yeni kurulum: rehber çıkar.
        assert!(!Config::default().onboarded);
        // Alanı olmayan eski dosya: rehber çıkmaz; açıkça false yazılmışsa çıkar.
        assert!(Config::parse(r#"{"language":"en"}"#).unwrap().onboarded);
        assert!(!Config::parse(r#"{"onboarded":false}"#).unwrap().onboarded);
        assert!(Config::parse(r#"{"onboarded":true}"#).unwrap().onboarded);
    }

    #[test]
    fn app_filter() {
        let mut f = FlyoutAppFilter::default();
        assert!(f.allows("Spotify.exe"));
        f.apps = vec!["spotify.exe".into()];
        f.mode = "allow".into();
        assert!(f.allows("Spotify.exe") && !f.allows("chrome.exe"));
        f.mode = "block".into();
        assert!(!f.allows("Spotify.exe") && f.allows("chrome.exe"));
    }

    #[test]
    fn dock_defaults_and_old_config() {
        let c: Config = serde_json::from_str("{}").unwrap();
        assert_eq!(c.theme.dock, DockConfig::default());
        assert_eq!(c.theme.dock.preset, "strip");
        assert_eq!(c.theme.dock.width, DockWidth::Mode("full".into()));
        let v = serde_json::to_value(&c).unwrap();
        assert_eq!(v["theme"]["dock"]["width"], "full");
        assert_eq!(v["theme"]["dock"]["edgeGap"], 8.0);
        assert!(v["widgets"]["look"].as_object().unwrap().is_empty());
        let c: Config =
            serde_json::from_str(r#"{"theme":{"dock":{"width":60,"floating":true}}}"#).unwrap();
        assert_eq!(c.theme.dock.width, DockWidth::Percent(60.0));
        assert!(c.theme.dock.floating && c.theme.dock.reserve);
        let c: Config = serde_json::from_str(r#"{"theme":{"dock":{"width":"content"}}}"#).unwrap();
        assert_eq!(c.theme.dock.width, DockWidth::Mode("content".into()));
    }

    #[test]
    fn widget_options_and_look() {
        let c: Config = serde_json::from_str(
            r#"{"widgets":{"clock":{"showSeconds":true},"look":{"clock":{"size":"l","pill":true}}}}"#,
        )
        .unwrap();
        assert!(c.widgets.clock.show_seconds && c.widgets.clock.show_date);
        assert_eq!(c.widgets.clock.hour_cycle, "auto");
        assert_eq!(c.widgets.calendar.event_count, 3);
        assert!(c.widgets.battery.show_percent && c.widgets.weather.detail.is_empty());
        assert!(c.widgets.ai_usage.moods);
        assert_eq!(c.widgets.sysmon.metrics, ["cpu", "ram"]);
        let look = &c.widgets.look["clock"];
        assert_eq!(look.size.as_deref(), Some("l"));
        let v = serde_json::to_value(&c).unwrap();
        assert!(v["widgets"]["look"]["clock"].get("color").is_none());
        assert_eq!(v["widgets"]["look"]["clock"]["pill"], true);
    }

    #[test]
    fn magnify_migrates_and_stays_equal() {
        let raw = serde_json::json!({"widgets":{"apps":{"magnify":1.4}}});
        let mut c: Config = serde_json::from_value(raw.clone()).unwrap();
        c.migrate(&raw);
        assert_eq!(c.theme.dock.magnify, 1.4);
        let raw = serde_json::json!({"theme":{"dock":{"magnify":2.0}},"widgets":{"apps":{"magnify":1.4}}});
        let mut c: Config = serde_json::from_value(raw.clone()).unwrap();
        c.migrate(&raw);
        assert_eq!(c.widgets.apps.magnify, 2.0);
        // Kaydederken hangisi değiştiyse öteki uyar.
        let before = c.clone();
        let mut next = before.clone();
        next.widgets.apps.magnify = 1.2;
        next.reconcile_magnify(&before);
        assert_eq!(next.theme.dock.magnify, 1.2);
        let mut next = before.clone();
        next.theme.dock.magnify = 1.6;
        next.reconcile_magnify(&before);
        assert_eq!(next.widgets.apps.magnify, 1.6);
    }

    #[test]
    fn theme_mode_defaults_and_old_files() {
        let c: Config = serde_json::from_str("{}").unwrap();
        assert_eq!(c.theme.mode, "dark");
        assert_eq!(
            (c.theme.light_from.as_str(), c.theme.light_to.as_str()),
            ("07:00", "19:00")
        );
        // Eski dosyada mod yok: koyu kalır; "wallpaper" vurgu olduğu gibi okunur.
        let c: Config = serde_json::from_str(r##"{"theme":{"accent":"wallpaper"}}"##).unwrap();
        assert_eq!(c.theme.mode, "dark");
        assert_eq!(c.theme.accent, "wallpaper");
        let v = serde_json::to_value(&c).unwrap();
        assert_eq!(v["theme"]["lightFrom"], "07:00");
    }
}
