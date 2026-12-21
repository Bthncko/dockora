//! İngilizce çevirileri: Türkçe kaynak metin → İngilizce. Düşme sırası: seçili dil →
//! İngilizce → Türkçe (`../i18n.rs`).

pub fn lookup(tr: &str) -> Option<&'static str> {
    Some(match tr {
        // Tepsi menüsü
        "Ayarlar…" => "Settings…",
        "Windows görev çubuğunu gizle" => "Hide the Windows taskbar",
        "Açılışta başlat" => "Start at login",
        "Açılışta başlat (yalnızca kurulu sürüm)" => {
            "Start at login (installed version only)"
        }
        "Çıkış" => "Quit",
        // Uygulama simgesine sağ tık
        "Dock'tan kaldır" => "Remove from Dock",
        "Dock'a sabitle" => "Pin to Dock",
        "Pencereyi kapat" => "Close window",
        "Sık kullanılanlar" => "Frequent",
        "Son kullanılanlar" => "Recent",
        "Görevler" => "Tasks",
        // Bildirimler
        "Zamanlayıcı" => "Timer",
        "Süre doldu" => "Time's up",
        "Bildirimler böyle görünür" => "Notifications look like this",
        "Uygulamaların bildirimleri bu kartlarla gelir. Tıklayınca uygulama açılır." => {
            "App notifications arrive as cards like this. Click one to open the app."
        }
        // Diğer
        "Ayarlar" => "Settings",
        "Ses aygıtı" => "Audio device",
        "Sistem sesleri" => "System sounds",
        // Sistem olayı kartları
        "Mikrofon açık" => "Microphone on",
        "Mikrofon kapalı" => "Microphone muted",
        "Kamera kullanımda" => "Camera in use",
        "Kamera kapandı" => "Camera off",
        "Şarj takıldı" => "Charger connected",
        "Şarj çıkarıldı" => "Charger disconnected",
        "Bluetooth bağlandı" => "Bluetooth connected",
        "Bluetooth ayrıldı" => "Bluetooth disconnected",
        "İnternet geri geldi" => "Internet is back",
        "İnternet koptu" => "Internet disconnected",
        "Giriş dili değişti" => "Input language changed",
        "Ekran görüntüsü kaydedildi" => "Screenshot saved",
        "Depolama aygıtı takıldı" => "Storage device connected",
        "Depolama aygıtı çıkarıldı" => "Storage device removed",
        "Sistem olayı" => "System event",
        "Pil çok az kaldı" => "Battery critically low",
        "Pil azaldı" => "Battery low",
        // Zamanlayıcı, pencere menüsü, Spotify yetkilendirme sayfası
        "{len} tamamlandı." => "{len} finished.",
        "Odak bitti. {len} mola başladı." => "Focus is over. {len} break started.",
        "Mola bitti. {round}. tur, {len} odak başladı." => {
            "Break is over. Round {round}, {len} focus started."
        }
        "Mola zamanı" => "Break time",
        "Odak zamanı" => "Focus time",
        "{s} sn" => "{s} sec",
        "{m} dakika" => "{m} min",
        "{m} dk {s} sn" => "{m} min {s} sec",
        "Tüm pencereleri kapat ({n})" => "Close all windows ({n})",
        "{app} Spotify'a bağlandı. Bu sekmeyi kapatabilirsin." => {
            "{app} is now connected to Spotify. You can close this tab."
        }
        "Spotify bağlantısı tamamlanmadı. {app} ayarlarından yeniden deneyebilirsin." => {
            "Spotify wasn't connected. You can try again from the {app} settings."
        }
        _ => return None,
    })
}
