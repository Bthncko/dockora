//! Çince (zh-CN) çevirileri: Türkçe kaynak metin → Çince (zh-CN). Eksik metin önce İngilizceye, o da
//! yoksa Türkçeye düşer (`../i18n.rs`).

/// Türkçe kaynak metin → çeviri. Sıra önemsiz; yeni satırlar sona eklenir.
const TABLE: &[(&str, &str)] = &[
    ("Bildirimler böyle görünür", "通知就是这样显示的"),
    (
        "Uygulamaların bildirimleri bu kartlarla gelir. Tıklayınca uygulama açılır.",
        "应用的通知会以这样的卡片显示。单击即可打开应用。",
    ),
    ("Ayarlar…", "设置…"),
    ("Windows görev çubuğunu gizle", "隐藏 Windows 任务栏"),
    ("Çıkış", "退出"),
    ("Dock'tan kaldır", "从 Dock 中移除"),
    ("Dock'a sabitle", "固定到 Dock"),
    ("Pencereyi kapat", "关闭窗口"),
    ("Tüm pencereleri kapat ({n})", "关闭所有窗口 ({n})"),
    ("Ses aygıtı", "音频设备"),
    ("Sistem sesleri", "系统声音"),
    ("Sık kullanılanlar", "常用"),
    ("Son kullanılanlar", "最近"),
    ("Görevler", "任务"),
    (
        "{app} Spotify'a bağlandı. Bu sekmeyi kapatabilirsin.",
        "{app} 已连接到 Spotify。你可以关闭此标签页。",
    ),
    (
        "Spotify bağlantısı tamamlanmadı. {app} ayarlarından yeniden deneyebilirsin.",
        "Spotify 未能连接。你可以在 {app} 的设置中重试。",
    ),
    ("Zamanlayıcı", "计时器"),
    ("Süre doldu", "时间到"),
    ("{len} tamamlandı.", "{len}已结束。"),
    (
        "Odak bitti. {len} mola başladı.",
        "专注结束。已开始 {len}的休息。",
    ),
    (
        "Mola bitti. {round}. tur, {len} odak başladı.",
        "休息结束。第 {round} 轮，已开始 {len}的专注。",
    ),
    ("Mola zamanı", "休息时间"),
    ("Odak zamanı", "专注时间"),
    ("{s} sn", "{s} 秒"),
    ("{m} dakika", "{m} 分钟"),
    ("{m} dk {s} sn", "{m} 分 {s} 秒"),
    ("Ayarlar", "设置"),
    ("Mikrofon açık", "麦克风已开启"),
    ("Mikrofon kapalı", "麦克风已静音"),
    ("Kamera kullanımda", "摄像头使用中"),
    ("Kamera kapandı", "摄像头已关闭"),
    ("Şarj takıldı", "已连接充电器"),
    ("Şarj çıkarıldı", "已拔出充电器"),
    ("Bluetooth bağlandı", "蓝牙已连接"),
    ("Bluetooth ayrıldı", "蓝牙已断开"),
    ("İnternet geri geldi", "网络已恢复"),
    ("İnternet koptu", "网络已断开"),
    ("Giriş dili değişti", "输入语言已更改"),
    ("Ekran görüntüsü kaydedildi", "截图已保存"),
    ("Depolama aygıtı takıldı", "已连接存储设备"),
    ("Depolama aygıtı çıkarıldı", "已移除存储设备"),
    ("Sistem olayı", "系统事件"),
    ("Pil çok az kaldı", "电量极低"),
    ("Pil azaldı", "电量不足"),
    ("Açılışta başlat", "开机时启动"),
    (
        "Açılışta başlat (yalnızca kurulu sürüm)",
        "开机时启动（仅限已安装的版本）",
    ),
];

pub fn lookup(tr: &str) -> Option<&'static str> {
    TABLE.iter().find(|(key, _)| *key == tr).map(|(_, v)| *v)
}
