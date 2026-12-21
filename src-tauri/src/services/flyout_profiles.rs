//! Gösterge profilleri: koşul sağlanınca `flyouts` üstüne kısmi ayar biner.
//!
//! Etkin ayar (`effective`) burada hesaplanır; `flyout::show`, `layout`, tuş
//! işleyicisi ve sayfa aynı birleşmiş ayarı kullanır. Birleştirme: profilin
//! `overrides` JSON'u `flyouts`'un JSON'una alan alan bindirilir (yalnızca verilen
//! alanlar; nesneler içe doğru birleşir, diziler ve sayılar yerine konur).
//!
//! Kurallar: tam ekran (QUNS_BUSY / D3D), sunum modu, saat aralığı (gece yarısını
//! aşabilir), ön plandaki exe listesi. Listedeki ilk eşleşen etkin profil kazanır.
//!
//! Yeniden değerlendirme: ön plan değişince (`app_events` kancası `poke` der) ve
//! hafif 2 sn'lik bir tıkla (saat kuralı, sunum modu); ayar değişince `flyouts::sync`
//! da dürter. Etkin profil ya da birleşmiş ayar değişince sayfalara `flyout://profile`
//! olayı gider; profil değişince kanca / algılayıcılar yeniden kurulur.
//!
//! Dock tarafı (PLAN-DOCK D5): profilin `dock_overrides`'ı (`theme`, `layout`, `widgets`
//! kısmi JSON'u) aynı yolla `Config`'e bindirilir (`merge_dock`); `effective_config` dock
//! yerleşiminin (AppBar şeridi, ölçek) okuduğu birleşmiş ayardır. Sayfalar aynı bindirmeyi
//! `flyout://profile` olayındaki `dock` alanından kendileri yapar (`src/lib/store.ts`).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::System::SystemInformation::GetLocalTime;

use crate::config::{Config, ConfigStore, FlyoutProfile, FlyoutRule, FlyoutsConfig};
use crate::win::flyout;

pub const PROFILE_CHANGED: &str = "flyout://profile";
const TICK: Duration = Duration::from_secs(2);

/// Etkin profil (`null`: hiçbiri) ve onunla birleşmiş ayar. `flyouts.profiles` temel
/// ayardaki gibi kalır.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct State {
    pub active: Option<String>,
    pub flyouts: FlyoutsConfig,
    /// Etkin profilin dock bindirmesi (`null`: yok ya da boş).
    pub dock: Value,
}

/// Kuralların baktığı anlık durum.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Context {
    pub fullscreen: bool,
    pub presentation: bool,
    /// Günün dakikası, 0–1439 (yerel saat).
    pub minute: u32,
    /// Öndeki pencerenin exe adı (küçük harf).
    pub exe: String,
}

impl Context {
    fn now() -> Self {
        let (fullscreen, presentation) = flyout::quns_flags();
        let t = unsafe { GetLocalTime() };
        Self {
            fullscreen,
            presentation,
            minute: u32::from(t.wHour) * 60 + u32::from(t.wMinute),
            exe: flyout::foreground_exe().unwrap_or_default(),
        }
    }
}

/// "HH:MM" → günün dakikası.
fn parse_minute(s: &str) -> Option<u32> {
    let (h, m) = s.trim().split_once(':')?;
    let (h, m) = (h.trim().parse::<u32>().ok()?, m.trim().parse::<u32>().ok()?);
    (h < 24 && m < 60).then_some(h * 60 + m)
}

/// Saat aralığı `[start, end)`; `start > end` gece yarısını aşar, eşitse boş.
fn in_window(minute: u32, start: u32, end: u32) -> bool {
    match start.cmp(&end) {
        std::cmp::Ordering::Less => (start..end).contains(&minute),
        std::cmp::Ordering::Greater => minute >= start || minute < end,
        std::cmp::Ordering::Equal => false,
    }
}

pub fn rule_matches(rule: &FlyoutRule, ctx: &Context) -> bool {
    match rule.kind.as_str() {
        "fullscreen" => ctx.fullscreen,
        "presentation" => ctx.presentation,
        "time" => match (parse_minute(&rule.start), parse_minute(&rule.end)) {
            (Some(s), Some(e)) => in_window(ctx.minute, s, e),
            _ => false,
        },
        "apps" => {
            let exe = ctx.exe.to_lowercase();
            !exe.is_empty()
                && rule.apps.iter().any(|a| {
                    let a = a.trim().to_lowercase();
                    !a.is_empty() && (a == exe || format!("{a}.exe") == exe)
                })
        }
        _ => false,
    }
}

/// Listedeki ilk etkin ve kuralı sağlanan profil.
pub fn pick<'a>(profiles: &'a [FlyoutProfile], ctx: &Context) -> Option<&'a FlyoutProfile> {
    profiles
        .iter()
        .find(|p| p.enabled && rule_matches(&p.rule, ctx))
}

fn overlay(base: &mut Value, over: &Value) {
    match (base, over) {
        (Value::Object(b), Value::Object(o)) => {
            for (k, v) in o {
                // null "alanı sil" anlamına gelmez; yok sayılır.
                if v.is_null() {
                    continue;
                }
                match b.get_mut(k) {
                    Some(slot) => overlay(slot, v),
                    None => {
                        b.insert(k.clone(), v.clone());
                    }
                }
            }
        }
        (slot, v) => *slot = v.clone(),
    }
}

/// `base` üstüne `overrides` bindirilmiş ayar. `profiles` bindirilmez; şemaya
/// uymayan bir bindirme (yanlış tür) tümüyle atılır, `base` döner.
pub fn merge(base: &FlyoutsConfig, overrides: &Value) -> FlyoutsConfig {
    let Ok(mut merged) = serde_json::to_value(base) else {
        return base.clone();
    };
    let mut over = overrides.clone();
    if let Value::Object(o) = &mut over {
        o.remove("profiles");
    }
    overlay(&mut merged, &over);
    serde_json::from_value(merged).unwrap_or_else(|_| base.clone())
}

pub fn resolve(base: &FlyoutsConfig, ctx: &Context) -> State {
    match pick(&base.profiles, ctx) {
        Some(p) => State {
            active: Some(p.id.clone()),
            flyouts: merge(base, &p.overrides),
            dock: dock_part(&p.dock_overrides),
        },
        None => State {
            active: None,
            flyouts: base.clone(),
            dock: Value::Null,
        },
    }
}

/// Boş / nesne olmayan bindirme `null` sayılır; yalnızca dock alanları kalır.
fn dock_part(over: &Value) -> Value {
    let Value::Object(o) = over else {
        return Value::Null;
    };
    let kept: serde_json::Map<String, Value> = o
        .iter()
        .filter(|(k, v)| matches!(k.as_str(), "theme" | "layout" | "widgets") && !v.is_null())
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    if kept.is_empty() {
        Value::Null
    } else {
        Value::Object(kept)
    }
}

/// `base` üstüne dock bindirmesi (`theme`, `layout`, `widgets`) binmiş ayar. Şemaya uymayan
/// bindirme tümüyle atılır, `base` döner.
pub fn merge_dock(base: &Config, over: &Value) -> Config {
    if over.is_null() {
        return base.clone();
    }
    let Ok(mut merged) = serde_json::to_value(base) else {
        return base.clone();
    };
    overlay(&mut merged, over);
    serde_json::from_value(merged).unwrap_or_else(|_| base.clone())
}

/// Dock yerleşiminin ve ölçeğin okuduğu ayar: etkin profilin dock bindirmesi uygulanmış.
/// Etkin profil yoksa `cfg`'in kendisi.
pub fn effective_config(cfg: &Config) -> Config {
    let state = resolve_now(&cfg.flyouts);
    merge_dock(cfg, &state.dock)
}

/// Dock yerleşimini birleşmiş ayara getirir (ölçek ve geometri); profil ya da ayar değişince.
pub fn sync_dock(app: &AppHandle) {
    let Some(store) = app.try_state::<ConfigStore>() else {
        return;
    };
    let eff = effective_config(&store.get());
    let scale = eff.theme.ui_scale();
    let scale_changed = (crate::win::placement::ui_scale() - scale).abs() > f64::EPSILON;
    if scale_changed {
        crate::win::placement::set_ui_scale(scale);
    }
    super::dock_trial::apply_dock(app, &eff);
    if scale_changed
        && let Some(dock) = app.get_webview_window("dock")
        && let Ok(hwnd) = dock.hwnd()
    {
        crate::win::appbar::post_reposition(hwnd);
    }
}

/// Şu anki duruma göre; etkin profil yoksa (ya da hiç etkin profil yoksa) sistem
/// sorgulanmaz.
pub fn resolve_now(base: &FlyoutsConfig) -> State {
    if base.profiles.iter().any(|p| p.enabled) {
        resolve(base, &Context::now())
    } else {
        State {
            active: None,
            flyouts: base.clone(),
            dock: Value::Null,
        }
    }
}

/// Birleşmiş ayar (kart göstermek, yerleştirmek, tuş işlemek için).
pub fn effective(app: &AppHandle) -> FlyoutsConfig {
    current(app).flyouts
}

pub fn current(app: &AppHandle) -> State {
    let base = app
        .try_state::<ConfigStore>()
        .map(|c| c.get().flyouts)
        .unwrap_or_default();
    resolve_now(&base)
}

/// Temel ayar ya da herhangi bir etkin profilin birleşmiş hâli `pred`'i sağlıyor mu
/// (profillerin açabileceği servisleri ayakta tutmak için).
pub fn any(base: &FlyoutsConfig, pred: impl Fn(&FlyoutsConfig) -> bool) -> bool {
    pred(base)
        || base
            .profiles
            .iter()
            .filter(|p| p.enabled)
            .any(|p| pred(&merge(base, &p.overrides)))
}

static POKE: OnceLock<Sender<()>> = OnceLock::new();
static LAST: Mutex<Option<State>> = Mutex::new(None);
/// `LAST` dolu (ilk değerlendirme yapıldı).
static LAST_SET: AtomicBool = AtomicBool::new(false);

fn any_profile_enabled(app: &AppHandle) -> bool {
    app.try_state::<ConfigStore>()
        .is_some_and(|c| c.with(|c| c.flyouts.profiles.iter().any(|p| p.enabled)))
}

/// Hemen yeniden değerlendir (ön plan / ayar değişti). Hızlı; iş ayrı iş parçacığında.
pub fn poke() {
    if let Some(tx) = POKE.get() {
        let _ = tx.send(());
    }
}

pub fn spawn(app: &AppHandle) {
    let (tx, rx) = mpsc::channel();
    if POKE.set(tx).is_err() {
        return;
    }
    let app = app.clone();
    let spawned = std::thread::Builder::new()
        .name("flyout-profiles".into())
        .spawn(move || {
            // Zaman aşımı da tık sayılır; kanal kapanırsa (uygulama bitiyor) çık.
            loop {
                let ticked = match rx.recv_timeout(TICK) {
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    Err(mpsc::RecvTimeoutError::Timeout) => true,
                    Ok(()) => false,
                };
                // Art arda dürtmeleri tek değerlendirmede birleştir.
                while rx.try_recv().is_ok() {}
                // Etkin profil yokken saat / ön plan kuralı yok: yalnızca tık için tüm ayarı
                // kopyalayıp karşılaştırmaya gerek yok (ayar değişince `poke` gelir).
                if ticked && !any_profile_enabled(&app) && LAST_SET.load(Ordering::Relaxed) {
                    continue;
                }
                refresh(&app);
            }
        });
    if let Err(e) = spawned {
        eprintln!("[flyout] profil iş parçacığı başlatılamadı: {e}");
    }
}

fn refresh(app: &AppHandle) {
    let state = current(app);
    let (active_changed, dock_changed) = {
        let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
        if last.as_ref() == Some(&state) {
            return;
        }
        let active = last.as_ref().map(|s| &s.active) != Some(&state.active);
        let dock = last.as_ref().map_or(&Value::Null, |s| &s.dock) != &state.dock;
        *last = Some(state.clone());
        LAST_SET.store(true, Ordering::Relaxed);
        (active, dock)
    };
    if active_changed {
        crate::services::flylog::log(&format!("flyout profili: {:?}", state.active));
        super::flyouts::apply(&state.flyouts);
    }
    if dock_changed {
        sync_dock(app);
        if let Some(store) = app.try_state::<ConfigStore>() {
            super::sync_active(app, &store.get());
        }
    }
    let _ = app.emit(PROFILE_CHANGED, &state);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn rule(kind: &str) -> FlyoutRule {
        FlyoutRule {
            kind: kind.into(),
            ..FlyoutRule::default()
        }
    }

    fn profile(id: &str, rule: FlyoutRule, overrides: Value) -> FlyoutProfile {
        FlyoutProfile {
            id: id.into(),
            name: id.into(),
            enabled: true,
            rule,
            overrides,
            ..FlyoutProfile::default()
        }
    }

    #[test]
    fn merge_overlays_only_given_fields() {
        let base = FlyoutsConfig::default();
        let m = merge(
            &base,
            &json!({"style": {"preset": "minimal"}, "volume": {"durationMs": 700}}),
        );
        assert_eq!(m.style.preset, "minimal");
        assert_eq!(m.volume.duration_ms, 700);
        // Verilmeyen alanlar temelden gelir.
        assert_eq!(m.style.scale, base.style.scale);
        assert_eq!(m.volume.mixer, base.volume.mixer);
        assert_eq!(m.placement, base.placement);
        assert_eq!(m.profiles, base.profiles);
    }

    #[test]
    fn merge_overrides_island_fields() {
        let mut base = FlyoutsConfig::default();
        base.island.enabled = true;
        // Profil adayı kapatabilir ve yalnızca verilen alanı değiştirir.
        let m = merge(&base, &json!({"island": {"enabled": false}}));
        assert!(!m.island.enabled);
        assert_eq!(m.island.position, base.island.position);
        let m = merge(
            &base,
            &json!({"island": {"idle": "hidden", "idleMedia": false}}),
        );
        assert!(m.island.enabled && m.island.idle == "hidden" && !m.island.idle_media);
    }

    #[test]
    fn merge_ignores_profiles_nulls_and_bad_types() {
        let base = FlyoutsConfig::default();
        let m = merge(&base, &json!({"profiles": [], "style": {"scale": null}}));
        assert_eq!(m, base);
        // Yanlış türde değer: tüm bindirme atılır.
        let m = merge(&base, &json!({"style": {"scale": "büyük"}}));
        assert_eq!(m, base);
        // Nesne olmayan bindirme de zararsız.
        assert_eq!(merge(&base, &Value::Null), base);
        // Dizi yerine konur, birleşmez.
        let m = merge(&base, &json!({"appFilter": {"apps": ["a.exe"]}}));
        assert_eq!(m.app_filter.apps, vec!["a.exe".to_string()]);
        // Kart başına konum gibi isteğe bağlı alan eklenir.
        let m = merge(
            &base,
            &json!({"volume": {"placement": {"anchor": "topLeft", "x": 3, "y": 4}}}),
        );
        assert_eq!(m.volume.placement.unwrap().anchor, "topLeft");
    }

    #[test]
    fn time_window_crossing_midnight() {
        let at = |m: &str| parse_minute(m).unwrap();
        let (s, e) = (at("22:00"), at("07:00"));
        assert!(in_window(at("23:30"), s, e));
        assert!(in_window(at("00:00"), s, e));
        assert!(in_window(at("06:59"), s, e));
        assert!(!in_window(at("07:00"), s, e));
        assert!(!in_window(at("12:00"), s, e));
        assert!(in_window(at("22:00"), s, e));
        // Gün içi aralık.
        assert!(in_window(at("09:00"), at("08:00"), at("17:00")));
        assert!(!in_window(at("17:00"), at("08:00"), at("17:00")));
        // Boş aralık hiç eşleşmez.
        assert!(!in_window(at("10:00"), at("10:00"), at("10:00")));
        assert_eq!(parse_minute("7:05"), Some(425));
        assert_eq!(parse_minute("24:00"), None);
        assert_eq!(parse_minute("bozuk"), None);
    }

    #[test]
    fn rules_match_context() {
        let ctx = Context {
            fullscreen: true,
            presentation: false,
            minute: 23 * 60,
            exe: "game.exe".into(),
        };
        assert!(rule_matches(&rule("fullscreen"), &ctx));
        assert!(!rule_matches(&rule("presentation"), &ctx));
        assert!(!rule_matches(&rule("nope"), &ctx));
        assert!(rule_matches(&rule("time"), &ctx)); // 22:00–07:00 varsayılanı
        let apps = |l: &[&str]| FlyoutRule {
            kind: "apps".into(),
            apps: l.iter().map(|s| (*s).into()).collect(),
            ..FlyoutRule::default()
        };
        assert!(rule_matches(&apps(&["GAME.EXE"]), &ctx));
        assert!(rule_matches(&apps(&[" Game "]), &ctx));
        assert!(!rule_matches(&apps(&["other.exe", ""]), &ctx));
        assert!(!rule_matches(&apps(&[]), &Context::default()));
        let bad = FlyoutRule {
            kind: "time".into(),
            start: "xx".into(),
            ..FlyoutRule::default()
        };
        assert!(!rule_matches(&bad, &ctx));
    }

    #[test]
    fn first_enabled_matching_profile_wins() {
        let ctx = Context {
            fullscreen: true,
            presentation: true,
            minute: 600,
            exe: String::new(),
        };
        let mut off = profile("off", rule("fullscreen"), json!({}));
        off.enabled = false;
        let mut base = FlyoutsConfig {
            profiles: vec![
                off,
                profile("none", rule("time"), json!({})),
                profile(
                    "a",
                    rule("fullscreen"),
                    json!({"style": {"preset": "ring"}}),
                ),
                profile(
                    "b",
                    rule("presentation"),
                    json!({"style": {"preset": "fluent"}}),
                ),
            ],
            ..FlyoutsConfig::default()
        };
        let s = resolve(&base, &ctx);
        assert_eq!(s.active.as_deref(), Some("a"));
        assert_eq!(s.flyouts.style.preset, "ring");
        // Sıra değişince kazanan değişir.
        base.profiles.swap(2, 3);
        assert_eq!(resolve(&base, &ctx).active.as_deref(), Some("b"));
        // Hiçbiri uymazsa temel ayar.
        let noon = Context {
            minute: 720,
            ..Context::default()
        };
        let none = resolve(&base, &noon);
        assert_eq!((none.active, none.flyouts), (None, base.clone()));
    }

    #[test]
    fn dock_overrides_merge_only_dock_parts() {
        let base = Config::default();
        let over = json!({
            "theme": { "accent": "#ff00aa", "dock": { "preset": "macos", "height": 64.0 } },
            "widgets": { "look": { "clock": { "pill": true } } },
            "flyouts": { "enabled": false }
        });
        let part = dock_part(&over);
        assert!(part.get("flyouts").is_none());
        let m = merge_dock(&base, &part);
        assert_eq!(m.theme.accent, "#ff00aa");
        assert_eq!(m.theme.dock.preset, "macos");
        assert_eq!(m.theme.dock.height, 64.0);
        // Verilmeyen alanlar temelden gelir.
        assert_eq!(m.theme.dock.icon_size, base.theme.dock.icon_size);
        assert_eq!(m.theme.opacity, base.theme.opacity);
        assert_eq!(m.widgets.look["clock"].pill, Some(true));
        assert_eq!(m.flyouts, base.flyouts);
        // Boş / geçersiz bindirme temeli bozmaz.
        assert_eq!(dock_part(&json!({})), Value::Null);
        assert_eq!(dock_part(&Value::Null), Value::Null);
        assert_eq!(merge_dock(&base, &Value::Null), base);
        let bad = json!({"theme": {"opacity": "çok"}});
        assert_eq!(merge_dock(&base, &bad), base);
        // Yerleşim dizisi yerine konur.
        let m = merge_dock(&base, &json!({"layout": {"left": [{"id": "clock"}]}}));
        assert_eq!(m.layout.left.len(), 1);
    }

    #[test]
    fn profile_carries_dock_state_and_old_configs_load() {
        let mut p = profile("a", rule("fullscreen"), json!({}));
        p.dock_overrides = json!({"theme": {"accent": "#112233"}});
        let base = FlyoutsConfig {
            profiles: vec![p],
            ..FlyoutsConfig::default()
        };
        let s = resolve(
            &base,
            &Context {
                fullscreen: true,
                ..Context::default()
            },
        );
        assert_eq!(s.dock["theme"]["accent"], "#112233");
        let s = resolve(&base, &Context::default());
        assert_eq!(s.dock, Value::Null);
        // Dock alanı olmayan eski profil okunur.
        let c: Config = serde_json::from_str(
            r#"{"flyouts":{"profiles":[{"id":"x","name":"X","enabled":true}]}}"#,
        )
        .unwrap();
        assert_eq!(c.flyouts.profiles[0].dock_overrides, json!({}));
        assert!(c.flyouts.profiles[0].theme_id.is_empty());
        assert!(c.themes.is_empty() && c.active_theme.is_empty());
    }

    #[test]
    fn suggested_profiles_are_off_and_apply_cleanly() {
        let base = FlyoutsConfig::default();
        assert_eq!(base.profiles.len(), 2);
        assert!(base.profiles.iter().all(|p| !p.enabled));
        let game = merge(&base, &base.profiles[0].overrides);
        assert_eq!(game.style.preset, "minimal");
        assert!(game.volume.enabled && game.lock_keys.enabled);
        assert!(!game.media.enabled && !game.system.mic);
        let night = merge(&base, &base.profiles[1].overrides);
        assert_eq!(night.volume.duration_ms, 1200);
        assert!(night.style.glass_opacity < 1.0);
        // Eski dosya: profiller yok → önerilerle gelir, kapalı.
        let c: crate::config::Config = serde_json::from_str(r#"{"flyouts":{}}"#).unwrap();
        assert_eq!(c.flyouts.profiles.len(), 2);
        // Elle boşaltılmışsa boş kalır.
        let c: crate::config::Config =
            serde_json::from_str(r#"{"flyouts":{"profiles":[]}}"#).unwrap();
        assert!(c.flyouts.profiles.is_empty());
    }
}
