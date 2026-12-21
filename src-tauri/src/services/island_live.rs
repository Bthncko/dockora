//! Ada (A2): gizlilik noktaları, ekran yakalama ve şarj için canlı durum.
//!
//! Tek servis, `island-live://changed` olayı: mikrofon / kamera / ekran yakalama için
//! Windows'un `CapabilityAccessManager\ConsentStore` kayıtları (salt okunur; kamera
//! algılayıcısıyla aynı tarama, `sys_events::camera::scan`) ve pil durumu
//! (`sys_events::power::read_battery`). Servis kapalı başlar (`services::sync_active`):
//! ada ve ilgili etkinlik açıkken çalışır, yoksa hiç yoklama yapmaz.
//!
//! Ekran yakalama: `graphicsCaptureProgrammatic` / `graphicsCaptureWithoutBorder`
//! (Windows 11, Graphics Capture API'sini kullanan uygulamalar: Snipping Tool, Discord
//! ekran paylaşımı, WGC kullanan OBS kaynakları). Ekran görüntüsü bir saniyenin altında
//! yakalama açıp kapattığı için yakalama en az `MIN_CAPTURE_MS` sürmeden sayılmaz.
//! DXGI ile kayıt yapan araçlar (ör. OBS "Ekran yakalama (DXGI)") kayıt bırakmaz.

use std::time::Duration;

use serde::Serialize;

use super::runner;
use super::sys_events::camera::{self, Use};
use super::sys_events::power;

pub const ISLAND_LIVE_CHANGED: &str = "island-live://changed";
/// Yedek yoklama; kayıt defteri taraması ucuzdur (birkaç yüz anahtar okuması).
const POLL: Duration = Duration::from_secs(2);
/// Bundan kısa süren yakalama (ekran görüntüsü) kayıt sayılmaz.
const MIN_CAPTURE_MS: u64 = 2_000;

/// Bir izni kullanan uygulama ve ne zamandır (Unix ms).
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    pub name: String,
    pub since: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BatteryLive {
    pub plugged: bool,
    pub charging: bool,
    pub percent: u8,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IslandLive {
    pub mic: Option<Source>,
    pub camera: Option<Source>,
    pub capture: Option<Source>,
    /// Pil yoksa `None`.
    pub battery: Option<BatteryLive>,
}

pub type IslandLiveService = runner::ServiceHandle<IslandLive, ()>;

fn source(u: Use) -> Source {
    Source {
        name: u.name,
        since: camera::filetime_to_unix_ms(u.start),
    }
}

/// İki yakalama kaynağından daha yeni başlayanı; çok yeniyse hiçbiri.
fn pick_capture(a: Option<Source>, b: Option<Source>, now: u64) -> Option<Source> {
    let best = match (a, b) {
        (Some(a), Some(b)) => Some(if b.since > a.since { b } else { a }),
        (a, b) => a.or(b),
    }?;
    (now.saturating_sub(best.since) >= MIN_CAPTURE_MS).then_some(best)
}

fn read() -> IslandLive {
    let now = camera::now_ms();
    IslandLive {
        mic: camera::scan("microphone").map(source),
        // Kayıt defteri bazı uygulamalarda/sürümlerde boş kalır; Frame Server izleyicisi yedek.
        camera: camera::scan("webcam").map(source).or_else(|| {
            super::sensor_activity::camera_user().map(|(name, since)| Source { name, since })
        }),
        capture: pick_capture(
            camera::scan("graphicsCaptureProgrammatic").map(source),
            camera::scan("graphicsCaptureWithoutBorder").map(source),
            now,
        ),
        battery: power::read_battery().map(|b| BatteryLive {
            plugged: b.plugged,
            charging: b.charging,
            percent: b.percent,
        }),
    }
}

/// Servis kapalı başlar; `services::sync_active` açar / kapatır.
pub fn spawn(app: &tauri::AppHandle) {
    runner::spawn(
        app,
        "island-live",
        ISLAND_LIVE_CHANGED,
        POLL,
        IslandLive::default(),
        |_| |_cmd: Option<()>| read(),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    fn src(name: &str, since: u64) -> Source {
        Source {
            name: name.into(),
            since,
        }
    }

    #[test]
    fn capture_needs_minimum_duration_and_picks_newest() {
        assert_eq!(pick_capture(None, None, 10_000), None);
        assert_eq!(
            pick_capture(Some(src("a", 9_500)), None, 10_000),
            None,
            "yarım saniyelik ekran görüntüsü"
        );
        assert_eq!(
            pick_capture(Some(src("a", 5_000)), Some(src("b", 7_000)), 10_000),
            Some(src("b", 7_000))
        );
        assert_eq!(
            pick_capture(None, Some(src("b", 7_000)), 10_000),
            Some(src("b", 7_000))
        );
    }

    #[test]
    fn state_serializes_camel_case() {
        let v = serde_json::to_value(IslandLive {
            mic: Some(src("Zoom", 1)),
            battery: Some(BatteryLive {
                plugged: true,
                charging: true,
                percent: 80,
            }),
            ..Default::default()
        })
        .unwrap();
        assert_eq!(v["mic"]["name"], "Zoom");
        assert_eq!(v["battery"]["percent"], 80);
        assert!(v["camera"].is_null());
    }
}
