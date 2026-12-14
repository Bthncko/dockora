//! Sistem olayı kartları ("durum hapı"): mikrofon, kamera, şarj, Bluetooth, ağ,
//! giriş dili, ekran görüntüsü, USB. Algılayıcı her tür için ayrı dosyada
//! (`mic.rs`, `power.rs`, ...); bu dosya ortak altyapıdır:
//!
//! - **Başlatma / durdurma**: `flyouts.system.<tür>` ve `flyouts.enabled` açıksa
//!   türün `start(app)` işlevi çağrılır, kapanınca `stop()`. `sync` her ayar
//!   değişiminde (`flyouts::sync` içinden), `spawn` açılışta uygulama tutamacını
//!   verir. Aynı tür için `start` iki kez üst üste çağrılmaz; `stop` yalnızca
//!   çalışan türe çağrılır. İkisi de hızlı dönmeli (kendi iş parçacığını açar,
//!   beklemez); ayar kilidi altında çağrılmazlar ama `sync` çağıranı bekler.
//! - **Kart**: algılayıcı `Card::new(Kind::X, on).detail(..).show(app)` der. Başlık
//!   varsayılan olarak `i18n::status_title`'dan gelir. Aynı türün aynı kartı kısa
//!   sürede yinelenirse (`Kind::debounce`) atılır; `on` değişince hemen gösterilir.
//!   Gösterme izni (`flyouts.system.<tür>`, tam ekran, vb.) `win::flyout::show`'da.
//! - **İlk değer tuzağı**: abonelik kurulunca ilk bildirim hemen gelir; algılayıcı
//!   başlangıç durumunu önce okumalı, kartı yalnızca geçişte göstermelidir.
//!
//! `on` anlamı: mic = mikrofon açık (kapalı = sessize alındı), camera = kullanımda,
//! power = şarj takılı, bluetooth = bağlandı, network = internet var, usb = takıldı;
//! keyboardLayout ve screenshot için hep `true`.

pub mod bluetooth;
pub mod camera;
pub mod keyboard_layout;
pub mod mic;
pub mod network;
pub mod power;
pub mod screenshot;
pub mod usb;

use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::config::FlyoutsConfig;
use crate::i18n;
use crate::win::flyout::{self, Show};

/// Sistem olayı türü. `id` ayarlardaki / sayfadaki ada karşılık gelir.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Mic,
    Camera,
    Power,
    Bluetooth,
    Network,
    KeyboardLayout,
    Screenshot,
    Usb,
}

impl Kind {
    pub const ALL: [Kind; 8] = [
        Kind::Mic,
        Kind::Camera,
        Kind::Power,
        Kind::Bluetooth,
        Kind::Network,
        Kind::KeyboardLayout,
        Kind::Screenshot,
        Kind::Usb,
    ];

    /// `mic`, `camera`, `power`, `bluetooth`, `network`, `keyboardLayout`,
    /// `screenshot`, `usb` (config alanı ve sayfadaki `sys` ile aynı).
    pub fn id(self) -> &'static str {
        match self {
            Kind::Mic => "mic",
            Kind::Camera => "camera",
            Kind::Power => "power",
            Kind::Bluetooth => "bluetooth",
            Kind::Network => "network",
            Kind::KeyboardLayout => "keyboardLayout",
            Kind::Screenshot => "screenshot",
            Kind::Usb => "usb",
        }
    }

    fn index(self) -> usize {
        Kind::ALL.iter().position(|k| *k == self).unwrap_or(0)
    }

    /// Aynı türün aynı kartının en sık yinelenme aralığı (titreyen olaylara karşı).
    pub fn debounce(self) -> Duration {
        Duration::from_millis(match self {
            Kind::Mic | Kind::KeyboardLayout => 400,
            Kind::Power | Kind::Camera | Kind::Screenshot => 1500,
            Kind::Bluetooth | Kind::Usb => 2000,
            Kind::Network => 3000,
        })
    }
}

/// Gösterilecek durum kartı; `new` ile başlar, istenenler zincirlenir.
#[derive(Clone, Debug, PartialEq)]
pub struct Card {
    kind: Kind,
    on: bool,
    title: String,
    detail: Option<String>,
    level: Option<u8>,
    image: Option<String>,
}

impl Card {
    /// Başlık `i18n::status_title(tür, on)` olur; `title` ile değiştirilebilir.
    pub fn new(kind: Kind, on: bool) -> Self {
        Self {
            kind,
            on,
            title: i18n::status_title(kind.id(), on).to_string(),
            detail: None,
            level: None,
            image: None,
        }
    }

    /// Pil azaldı kartı (`on = false`, seviye çubuklu, %10 ve altı "çok az").
    pub fn battery_low(level: u8) -> Self {
        Self::new(Kind::Power, false)
            .title(i18n::status_battery_low(level <= 10))
            .detail(format!("%{level}"))
            .level(level)
    }

    pub fn title(mut self, title: impl Into<String>) -> Self {
        self.title = title.into();
        self
    }

    /// İkinci satır (aygıt / uygulama adı, yüzde, sürücü harfi...). Boşsa eklenmez.
    pub fn detail(mut self, detail: impl Into<String>) -> Self {
        let d = detail.into();
        self.detail = (!d.trim().is_empty()).then_some(d);
        self
    }

    /// Küçük seviye çubuğu, 0–100 (üstü kırpılır). Yalnızca güvenilir okunuyorsa.
    pub fn level(mut self, level: u8) -> Self {
        self.level = Some(level.min(100));
        self
    }

    /// Küçük önizleme resmi: veri URL'si (`data:image/png;base64,...`).
    pub fn image(mut self, data_url: impl Into<String>) -> Self {
        self.image = Some(data_url.into());
        self
    }

    fn payload(self) -> Show {
        Show::Status {
            kind: self.kind.id(),
            on: self.on,
            title: self.title,
            detail: self.detail,
            level: self.level,
            image: self.image,
        }
    }

    /// Debounce'tan geçerse `flyout::show` ile gösterir. Dönüş: gösterildi mi
    /// (tür kapalı, tam ekran, debounce vb. durumlarda `false`).
    pub fn show(self, app: &AppHandle) -> bool {
        if !self.pass_debounce() {
            return false;
        }
        flyout::show(app, self.payload(), None)
    }

    /// Ayarlardaki "Ekranda dene" için: debounce'a takılmaz.
    pub fn show_now(self, app: &AppHandle) -> bool {
        flyout::show(app, self.payload(), None)
    }

    fn pass_debounce(&self) -> bool {
        let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
        let slot = &mut last[self.kind.index()];
        let sig = (self.on, self.title.clone(), self.detail.clone());
        if let Some((at, prev)) = slot
            && *prev == sig
            && at.elapsed() < self.kind.debounce()
        {
            return false;
        }
        *slot = Some((Instant::now(), sig));
        true
    }
}

type Signature = (bool, String, Option<String>);

/// Türün son gösterilen kartı ve zamanı (debounce).
static LAST: Mutex<[Option<(Instant, Signature)>; 8]> =
    Mutex::new([None, None, None, None, None, None, None, None]);

/// Ayardaki "Ekranda dene" için örnek kart; hiçbir gerçek durumu değiştirmez.
pub fn sample(kind: &str) -> Option<Card> {
    let kind = Kind::ALL.iter().copied().find(|k| k.id() == kind)?;
    let card = Card::new(kind, true);
    Some(match kind {
        Kind::Mic => Card::new(kind, false),
        Kind::Camera => card.detail("Microsoft Teams"),
        Kind::Power => card.detail("%64").level(64),
        Kind::Bluetooth => card.detail("AirPods Pro").level(80),
        Kind::Network => Card::new(kind, false),
        Kind::KeyboardLayout => card.detail("TR"),
        Kind::Screenshot => card.detail("Ekran görüntüsü 2026-12-14.png"),
        Kind::Usb => card.detail("E: Yedek"),
    })
}

struct Runtime {
    app: Option<AppHandle>,
    want: [bool; 8],
    running: [bool; 8],
}

static RUNTIME: Mutex<Runtime> = Mutex::new(Runtime {
    app: None,
    want: [false; 8],
    running: [false; 8],
});

/// Açılışta (`flyouts::spawn`): uygulama tutamacı verilir, açık türler başlar.
pub fn spawn(app: &AppHandle) {
    let mut rt = RUNTIME.lock().unwrap_or_else(|e| e.into_inner());
    rt.app = Some(app.clone());
    reconcile(&mut rt);
}

/// Ayar değişince (`flyouts::sync`): açılan türler başlar, kapananlar durur.
pub fn sync(f: &FlyoutsConfig) {
    let mut rt = RUNTIME.lock().unwrap_or_else(|e| e.into_inner());
    for kind in Kind::ALL {
        rt.want[kind.index()] = f.enabled && f.system.enabled(kind.id());
    }
    reconcile(&mut rt);
}

fn reconcile(rt: &mut Runtime) {
    let Some(app) = rt.app.clone() else {
        return;
    };
    for kind in Kind::ALL {
        let i = kind.index();
        match (rt.want[i], rt.running[i]) {
            (true, false) => {
                rt.running[i] = true;
                start(kind, &app);
            }
            (false, true) => {
                rt.running[i] = false;
                stop(kind);
            }
            _ => {}
        }
    }
}

fn start(kind: Kind, app: &AppHandle) {
    match kind {
        Kind::Mic => mic::start(app),
        Kind::Camera => camera::start(app),
        Kind::Power => power::start(app),
        Kind::Bluetooth => bluetooth::start(app),
        Kind::Network => network::start(app),
        Kind::KeyboardLayout => keyboard_layout::start(app),
        Kind::Screenshot => screenshot::start(app),
        Kind::Usb => usb::start(app),
    }
}

fn stop(kind: Kind) {
    match kind {
        Kind::Mic => mic::stop(),
        Kind::Camera => camera::stop(),
        Kind::Power => power::stop(),
        Kind::Bluetooth => bluetooth::stop(),
        Kind::Network => network::stop(),
        Kind::KeyboardLayout => keyboard_layout::stop(),
        Kind::Screenshot => screenshot::stop(),
        Kind::Usb => usb::stop(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_match_config_and_samples_exist() {
        let all_on = crate::config::FlyoutSystem {
            camera: true,
            keyboard_layout: true,
            screenshot: true,
            usb: true,
            ..Default::default()
        };
        for kind in Kind::ALL {
            assert_eq!(Kind::ALL[kind.index()], kind);
            assert!(sample(kind.id()).is_some(), "{}", kind.id());
            // Her tür config'te tanınır (bilinmeyen tür hep kapalı döner).
            assert!(all_on.enabled(kind.id()), "{}", kind.id());
        }
        assert!(sample("nope").is_none());
    }

    #[test]
    fn card_builder_and_payload() {
        let v = serde_json::to_value(
            Card::new(Kind::Power, true)
                .detail("  ")
                .level(180)
                .payload(),
        )
        .unwrap();
        assert_eq!(v["kind"], "status");
        assert_eq!(v["sys"], "power");
        assert_eq!(v["level"], 100);
        assert!(v.get("detail").is_none(), "boş ayrıntı eklenmez");
        assert!(v["title"].as_str().is_some_and(|t| !t.is_empty()));
        let low = Card::battery_low(10);
        assert_eq!((low.level, low.detail.as_deref()), (Some(10), Some("%10")));
    }

    #[test]
    fn debounce_drops_same_card_but_not_state_change() {
        // Başka testlerle çakışmasın diye yalnızca bu testin kullandığı tür.
        let on = Card::new(Kind::Usb, true).detail("debounce-testi");
        let off = Card::new(Kind::Usb, false).detail("debounce-testi");
        assert!(on.clone().pass_debounce());
        assert!(!on.pass_debounce(), "aynı kart kısa sürede yinelenmez");
        assert!(off.pass_debounce(), "durum değişince hemen geçer");
    }
}
