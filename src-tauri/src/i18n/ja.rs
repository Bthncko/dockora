//! Japonca çevirileri: Türkçe kaynak metin → Japonca. Eksik metin önce İngilizceye, o da
//! yoksa Türkçeye düşer (`../i18n.rs`).

/// Türkçe kaynak metin → çeviri. Sıra önemsiz; yeni satırlar sona eklenir.
const TABLE: &[(&str, &str)] = &[
    ("Bildirimler böyle görünür", "通知はこのように表示されます"),
    (
        "Uygulamaların bildirimleri bu kartlarla gelir. Tıklayınca uygulama açılır.",
        "アプリの通知は、このようなカードで届きます。クリックするとアプリが開きます。",
    ),
    ("Ayarlar…", "設定…"),
    (
        "Windows görev çubuğunu gizle",
        "Windows のタスク バーを隠す",
    ),
    ("Çıkış", "終了"),
    ("Dock'tan kaldır", "Dock から削除"),
    ("Dock'a sabitle", "Dock にピン留め"),
    ("Pencereyi kapat", "ウィンドウを閉じる"),
    (
        "Tüm pencereleri kapat ({n})",
        "すべてのウィンドウを閉じる ({n})",
    ),
    ("Ses aygıtı", "オーディオ デバイス"),
    ("Sistem sesleri", "システム サウンド"),
    ("Sık kullanılanlar", "よく使う項目"),
    ("Son kullanılanlar", "最近使った項目"),
    ("Görevler", "タスク"),
    (
        "{app} Spotify'a bağlandı. Bu sekmeyi kapatabilirsin.",
        "{app} が Spotify に接続されました。このタブは閉じてかまいません。",
    ),
    (
        "Spotify bağlantısı tamamlanmadı. {app} ayarlarından yeniden deneyebilirsin.",
        "Spotify に接続できませんでした。{app} の設定からもう一度お試しください。",
    ),
    ("Zamanlayıcı", "タイマー"),
    ("Süre doldu", "時間です"),
    ("{len} tamamlandı.", "{len}が経過しました。"),
    (
        "Odak bitti. {len} mola başladı.",
        "集中が終了しました。{len}の休憩を開始しました。",
    ),
    (
        "Mola bitti. {round}. tur, {len} odak başladı.",
        "休憩が終了しました。{round} ラウンド目、{len}の集中を開始しました。",
    ),
    ("Mola zamanı", "休憩の時間"),
    ("Odak zamanı", "集中の時間"),
    ("{s} sn", "{s} 秒"),
    ("{m} dakika", "{m} 分"),
    ("{m} dk {s} sn", "{m} 分 {s} 秒"),
    ("Ayarlar", "設定"),
    ("Mikrofon açık", "マイクがオン"),
    ("Mikrofon kapalı", "マイクがミュート"),
    ("Kamera kullanımda", "カメラを使用中"),
    ("Kamera kapandı", "カメラがオフ"),
    ("Şarj takıldı", "充電器を接続しました"),
    ("Şarj çıkarıldı", "充電器を取り外しました"),
    ("Bluetooth bağlandı", "Bluetooth を接続しました"),
    ("Bluetooth ayrıldı", "Bluetooth を切断しました"),
    ("İnternet geri geldi", "インターネットが復旧しました"),
    ("İnternet koptu", "インターネットが切断されました"),
    ("Giriş dili değişti", "入力言語を変更しました"),
    (
        "Ekran görüntüsü kaydedildi",
        "スクリーンショットを保存しました",
    ),
    (
        "Depolama aygıtı takıldı",
        "ストレージ デバイスを接続しました",
    ),
    (
        "Depolama aygıtı çıkarıldı",
        "ストレージ デバイスを取り外しました",
    ),
    ("Sistem olayı", "システム イベント"),
    ("Pil çok az kaldı", "バッテリー残量がごくわずか"),
    ("Pil azaldı", "バッテリー残量が低下"),
    ("Açılışta başlat", "サインイン時に開始"),
    (
        "Açılışta başlat (yalnızca kurulu sürüm)",
        "サインイン時に開始 (インストール済みのバージョンのみ)",
    ),
];

pub fn lookup(tr: &str) -> Option<&'static str> {
    TABLE.iter().find(|(key, _)| *key == tr).map(|(_, v)| *v)
}
