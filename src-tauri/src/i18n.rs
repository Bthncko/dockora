//! Dock'un kendi Windows arayüzü için çok dilli metinler: Türkçe (kaynak metin),
//! İngilizce, Çince, Japonca, Rusça, Korece, İspanyolca, Almanca. Tepsi menüsü,
//! sağ tık menüleri, bildirim kartları, pencere başlıkları gibi sayfada (React)
//! çizilmeyenler buradan geçer; sayfa metinleri `src/lib/i18n.ts` + `src/locales/`'te.
//!
//! `Config.language`: "auto" (Windows'un görüntüleme dili desteklenenlerden biriyse o,
//! değilse İngilizce) | "tr" | "en" | "zh" | "ja" | "ru" | "ko" | "es" | "de".
//! Çeviri tabloları dil başına ayrı dosyada (`i18n/<dil>.rs`). Düşme sırası:
//! seçili dil → İngilizce → Türkçe (kaynak metin).

mod de;
mod en;
mod es;
mod ja;
mod ko;
mod ru;
mod zh;

use std::sync::atomic::{AtomicU8, Ordering};

use windows::Win32::Globalization::GetUserDefaultUILanguage;

/// Desteklenen arayüz dilleri.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum Lang {
    Tr,
    En,
    Zh,
    Ja,
    Ru,
    Ko,
    Es,
    De,
}

impl Lang {
    /// Ayardaki kod ("tr", "en", …); "auto" ve bilinmeyenler için `None`.
    fn from_code(code: &str) -> Option<Lang> {
        Some(match code {
            "tr" => Lang::Tr,
            "en" => Lang::En,
            "zh" => Lang::Zh,
            "ja" => Lang::Ja,
            "ru" => Lang::Ru,
            "ko" => Lang::Ko,
            "es" => Lang::Es,
            "de" => Lang::De,
            _ => return None,
        })
    }

    /// Windows'un birincil dil kimliği (LANGID'in alt 10 biti) → dil.
    fn from_primary_id(id: u16) -> Lang {
        match id {
            0x1F => Lang::Tr,
            0x04 => Lang::Zh,
            0x11 => Lang::Ja,
            0x19 => Lang::Ru,
            0x12 => Lang::Ko,
            0x0A => Lang::Es,
            0x07 => Lang::De,
            _ => Lang::En,
        }
    }

    fn from_u8(n: u8) -> Lang {
        match n {
            0 => Lang::Tr,
            2 => Lang::Zh,
            3 => Lang::Ja,
            4 => Lang::Ru,
            5 => Lang::Ko,
            6 => Lang::Es,
            7 => Lang::De,
            _ => Lang::En,
        }
    }

    /// Bu dilin tablosunda metnin karşılığı (yoksa `None`).
    fn lookup(self, tr: &str) -> Option<&'static str> {
        match self {
            Lang::Tr => None,
            Lang::En => en::lookup(tr),
            Lang::Zh => zh::lookup(tr),
            Lang::Ja => ja::lookup(tr),
            Lang::Ru => ru::lookup(tr),
            Lang::Ko => ko::lookup(tr),
            Lang::Es => es::lookup(tr),
            Lang::De => de::lookup(tr),
        }
    }
}

static LANG: AtomicU8 = AtomicU8::new(Lang::En as u8);

/// Ayardaki dili uygular. Dönüş: dil değişti mi.
pub fn set(language: &str) -> bool {
    let next = Lang::from_code(language)
        .unwrap_or_else(|| Lang::from_primary_id(system_primary_language()));
    LANG.swap(next as u8, Ordering::SeqCst) != next as u8
}

/// Windows'un görüntüleme dili (birincil dil kimliği).
fn system_primary_language() -> u16 {
    // SAFETY: parametresiz sistem çağrısı.
    unsafe { GetUserDefaultUILanguage() & 0x3FF }
}

pub fn lang() -> Lang {
    Lang::from_u8(LANG.load(Ordering::SeqCst))
}

/// Uygulamanın görünen adı (her dilde aynı).
pub fn app_name() -> &'static str {
    "Dockora"
}

/// Türkçe kaynak metin → seçili dildeki karşılığı.
pub fn t(tr: &'static str) -> &'static str {
    let l = lang();
    if l == Lang::Tr {
        return tr;
    }
    l.lookup(tr).or_else(|| Lang::En.lookup(tr)).unwrap_or(tr)
}

/// Sistem olayı kartının başlığı (`services/sys_events`). `on`: mikrofon açık,
/// kamera kullanımda, şarj takılı, aygıt bağlı, internet var, depolama takılı.
pub fn status_title(kind: &str, on: bool) -> &'static str {
    t(match (kind, on) {
        ("mic", true) => "Mikrofon açık",
        ("mic", false) => "Mikrofon kapalı",
        ("camera", true) => "Kamera kullanımda",
        ("camera", false) => "Kamera kapandı",
        ("power", true) => "Şarj takıldı",
        ("power", false) => "Şarj çıkarıldı",
        ("bluetooth", true) => "Bluetooth bağlandı",
        ("bluetooth", false) => "Bluetooth ayrıldı",
        ("network", true) => "İnternet geri geldi",
        ("network", false) => "İnternet koptu",
        ("keyboardLayout", _) => "Giriş dili değişti",
        ("screenshot", _) => "Ekran görüntüsü kaydedildi",
        ("usb", true) => "Depolama aygıtı takıldı",
        ("usb", false) => "Depolama aygıtı çıkarıldı",
        _ => "Sistem olayı",
    })
}

/// Pil azaldı kartının başlığı (`critical`: %10 ve altı).
pub fn status_battery_low(critical: bool) -> &'static str {
    t(if critical {
        "Pil çok az kaldı"
    } else {
        "Pil azaldı"
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switches_language() {
        set("en");
        assert_eq!(t("Çıkış"), "Quit");
        assert_eq!(app_name(), "Dockora");
        assert!(!set("en"), "aynı dil: değişmedi");
        assert!(set("tr"), "dil değişti");
        assert_eq!(t("Çıkış"), "Çıkış");
        // Tablosu boş dil İngilizceye düşer.
        set("de");
        assert_eq!(lang(), Lang::De);
        assert_eq!(t("Çıkış"), de::lookup("Çıkış").unwrap_or("Quit"));
        assert_eq!(app_name(), "Dockora");
        // Çevirisi olmayan metin olduğu gibi döner.
        set("en");
        assert_eq!(t("Başka bir şey"), "Başka bir şey");
        assert_eq!(status_title("network", false), "Internet disconnected");
        assert_eq!(status_battery_low(true), "Battery critically low");
        set("tr");
        assert_eq!(status_title("mic", false), "Mikrofon kapalı");
    }
}
