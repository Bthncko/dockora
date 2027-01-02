pub mod accent;
pub mod app_events;
pub mod apps;
pub mod audio;
pub mod audio_devices;
pub mod audio_sessions;
pub mod backdrop;
pub mod battery_settings;
pub mod claude_sessions;
pub mod clipboard;
pub mod dock_trial;
pub mod downloads;
pub mod file_drop;
pub mod flylog;
pub mod flyout_profiles;
pub mod flyouts;
pub mod http;
pub mod icons;
pub mod island_live;
pub mod ics;
pub mod jumplist;
pub mod ai_usage;
pub mod keyboard;
pub mod launcher;
pub mod lyrics;
pub mod media;
pub mod meeting;
pub mod notifications;
pub mod notify_sound;
pub mod power;
pub mod power_mode;
pub mod radios;
pub mod recycle;
pub mod shelf;
pub mod runner;
pub mod sensor_activity;
pub mod spotify;
pub mod stopwatch;
pub mod sys_events;
pub mod sysmon;
pub mod timer;
pub mod updater;
pub mod windows_list;
pub mod wireless;

use tauri::{AppHandle, Manager};

use crate::config::Config;

/// Hangi servisin çalışacağına yerleşime ve temaya göre karar verir (8.1).
/// Yerleşimde olmayan widget'ın servisi durur, eklenince yeniden başlar.
/// Açılışta ve config her değiştiğinde (`ConfigStore::update`) çağrılır.
pub fn sync_active(app: &AppHandle, config: &Config) {
    // Dock bindirmesi olan etkin profilin yerleşimi de sayılır.
    let eff = flyout_profiles::effective_config(config);
    let config = &eff;
    let on = |id: &str| config.layout.contains(id);
    // Ekran üstü kartlar da bu servislerin durumunu okur (medya, ses kartı).
    // Profiller açıp kapatabildiği için temel ayar ya da herhangi bir profil yeter.
    let fly_media = flyout_profiles::any(&config.flyouts, |f| {
        f.enabled && (f.media.enabled || f.next_up.enabled || f.media.pause_others)
    });
    let fly_audio = flyout_profiles::any(&config.flyouts, |f| f.enabled && f.volume.enabled);
    // Dock'taki yengeç müziği ve Claude Code'u da izler.
    let crab = on("aiUsage") && config.widgets.ai_usage.moods;
    if let Some(s) = app.try_state::<media::MediaService>() {
        s.set_active(on("media") || fly_media || crab);
    }
    if let Some(s) = app.try_state::<audio::AudioService>() {
        s.set_active(on("volume") || on("mic") || fly_audio);
    }
    flyouts::sync(config);
    if let Some(s) = app.try_state::<power::PowerService>() {
        s.set_active(on("battery"));
    }
    if let Some(s) = app.try_state::<radios::RadiosService>() {
        s.set_active(on("radios"));
    }
    if let Some(s) = app.try_state::<sysmon::SysmonService>() {
        s.set_active(on("sysmon"));
    }
    if let Some(s) = app.try_state::<recycle::RecycleService>() {
        s.set_active(on("recycleBin"));
    }
    if let Some(s) = app.try_state::<keyboard::KeyboardService>() {
        s.set_active(on("keyboard"));
    }
    // Ada: Claude Code çalışırken yengeç ve (oturum yüzdesi için) kullanım servisi.
    let island_claude = flyout_profiles::any(&config.flyouts, |f| {
        f.enabled && f.island.enabled && f.island.live_claude
    });
    if let Some(s) = app.try_state::<ai_usage::AiUsageService>() {
        s.set_active(on("aiUsage") || island_claude);
    }
    if let Some(s) = app.try_state::<ai_usage::ClaudeLiveService>() {
        s.set_active(island_claude || crab);
    }
    // Ada: gizlilik noktaları, ekran yakalama ve şarj animasyonu (A2).
    let island_live = flyout_profiles::any(&config.flyouts, |f| {
        f.enabled
            && f.island.enabled
            && (f.island.live_privacy || f.island.live_capture || f.island.live_charging)
    });
    if let Some(s) = app.try_state::<island_live::IslandLiveService>() {
        s.set_active(island_live);
    }
    // Ada: İndirilenler klasörü izleme (A3).
    let island_downloads = flyout_profiles::any(&config.flyouts, |f| {
        f.enabled && f.island.enabled && f.island.live_downloads
    });
    if let Some(s) = app.try_state::<downloads::DownloadsService>() {
        s.set_active(island_downloads);
    }
    // Ada: raf kalıcılığı (A6).
    shelf::set_keep(flyout_profiles::any(&config.flyouts, |f| {
        f.enabled && f.island.enabled && f.island.shelf_keep
    }));
    // Ada: pano geçmişi dinleyicisi ve kısayolu (A7).
    clipboard::sync(config);
    // Düz zeminde duvar kâğıdı şeridi kullanılmaz.
    if let Some(s) = app.try_state::<backdrop::BackdropService>() {
        s.set_active(config.theme.glass != "flat");
    }
    // Vurgu rengi ayarlar penceresinde de gösterilir; olay güdümlü ve ucuz.
    if let Some(s) = app.try_state::<accent::AccentService>() {
        s.set_active(true);
    }
}
