# Dockora — Microsoft Store (MSIX) paketi

## Paketi üretmek

```
npm run msix                  # derle + paketle
node scripts/msix.mjs --skip-build   # önceki store derlemesini yeniden paketle
```

Betik sırasıyla:

1. `tauri build --no-bundle --features store --config src-tauri/tauri.store.conf.json -- --no-default-features`
   çalıştırır. Çıktı ayrı klasöre gider (`src-tauri/target/store`), normal derleme bozulmaz.
   `store` derlemesinde **otomatik güncelleme eklentisi ve açılışta başlatma eklentisi
   hiç derlenmez** (`direct` özelliği kapalı); `tauri.store.conf.json` güncelleme ayarlarını
   da yapılandırmadan çıkarır. Ayarlarda "Güncellemeler Microsoft Store'dan gelir" yazar.
2. `src-tauri/msix/AppxManifest.xml` şablonunu doldurur.
3. Simgeleri `src-tauri/icons/icon.png`'den üretir (44, 71, 150, 310, StoreLogo 50).
4. `makeappx pack` ile **imzasız** `src-tauri/target/msix/Dockora_<sürüm>_x64.msix` üretir.
   Store paketi kendisi imzalar. Yerel kurulum imza ister; bu betik kurmaz.

Gerekli: Windows SDK 10.0.26100 (`makeappx.exe`; başka yerdeyse `MAKEAPPX` ortam
değişkeni). Paket sürümü `tauri.conf.json`'dan türetilir: ilk basamağa 1, sona `.0` eklenir
(0.6.0 → 1.6.0.0). Store ilk basamakta 0'ı kabul etmez ve son basamağı 0 ister; uygulamanın
kendi sürümü değişmez. Bu kaydırma kalıcıdır, kaldırılırsa paket sürümü geriye gider.

Normal (GitHub/NSIS) derleme `cargo build`/`tauri build` ile aynen kalır (`default = ["direct"]`).

## Partner Center'dan gelecek değerler

`src-tauri/msix/store.config.json` (2026-12-29'da gerçek değerlerle dolduruldu, Store ID 9N5QV4MRV0H0):

| Alan                   | Partner Center'da nerede                               |
| ---------------------- | ------------------------------------------------------ |
| `identityName`         | Ürün yönetimi → Ürün kimliği → `Package/Identity/Name` |
| `publisher`            | aynı yer → `Package/Identity/Publisher` (`CN=…`)       |
| `publisherDisplayName` | aynı yer → `Package/Properties/PublisherDisplayName`   |

Başka dosya kullanmak için: `node scripts/msix.mjs --config yol/store.config.json`.

Partner Center'da doldurulacak diğer alanlar (içerik M4 çıktısı `docs/store/listing.*.md`):
fiyat (ücretsiz), yaş derecelendirmesi anketi, gizlilik politikası URL'si, mağaza metni +
ekran görüntüleri, "Kısıtlı yetenekler" gerekçeleri (aşağıda), sertifikasyon notları
("Dock görev çubuğunun yerini alan bir masaüstü uygulamasıdır; ilk açılışta hiçbir giriş
gerekmez").

## Paketli uygulamada değişen davranışlar ve çözümler

| Konu                    | Sorun                                                                                  | Çözüm                                                                                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Açılışta başlat         | `HKCU\…\Run` paketli uygulamada işe yaramaz                                            | Manifestte `windows.startupTask` (`TaskId=DockoraStartup`), kodda `win/startup_task.rs` (`StartupTask` API'si). Kullanıcı Windows Ayarları → Başlangıç'tan kapatırsa uygulama yeniden açamaz (Windows kuralı); hata mesajı bunu söyler. |
| Otomatik güncelleme     | Store güncelleyecek; kendi güncelleyicimiz kurulum dizinine yazamaz                    | Store derlemesinde eklenti yok, denetim yok, ayarlarda bölüm gizli.                                                                                                                                                                     |
| Kayıt defteri yazmaları | MSIX, HKCU yazmalarını paketin özel kopyasına yönlendirir; Explorer görmez             | `desktop6:RegistryWriteVirtualization = disabled` + `unvirtualizedResources` (aşağıda).                                                                                                                                                 |
| Dosya yazmaları         | `%APPDATA%`/`%LOCALAPPDATA%` yazmaları yönlendirilir; kabuk görmez, kaldırınca silinir | `desktop6:FileSystemWriteVirtualization = disabled`. Ayar dosyası NSIS sürümüyle aynı yerde (`%APPDATA%\com.proxd.akillidock`) kalır.                                                                                                   |
| Kendi exe yolu          | —                                                                                      | Kod `current_exe` kullanmıyor; yalnız eski Run eklentisi kullanıyordu (store'da yok).                                                                                                                                                   |
| Kurulum klasörüne yazma | Paket klasörü salt okunur                                                              | Kod oraya yazmıyor (ayarlar/günlükler AppData'da).                                                                                                                                                                                      |
| Yönetici izni           | —                                                                                      | Hiçbir yerde istenmiyor (`asInvoker`).                                                                                                                                                                                                  |

### Dock'un yazdığı kayıt defteri / dosya yolları (hepsi gerçek konumda olmalı)

- `HKCU\Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\<AUMID>`
  (`ShowBanner`, `SoundFile`): "Bildirimler dock tarzında" Windows'un kutucuklarını bu
  anahtarla kapatır; Windows (kabuk) okur. `services/notifications.rs`
- `HKCU\AppEvents\Schemes\Apps\.Default\Notification.*\.Current` + wav dosyaları
  `%LOCALAPPDATA%\AkilliDock\Sounds`: bildirim sesi, Windows sesi çalarken okur.
  `services/notify_sound.rs`
- `%APPDATA%\Microsoft\Windows\Recent\CustomDestinations\*.customDestinations-ms`: jump list
  (okuma). `services/jumplist.rs`
- `%APPDATA%\com.proxd.akillidock\` (ayarlar, `taskbar-state.json`, `flyout.log`, panolar):
  çökmeden sonra görev çubuğunu geri getiren durum dosyası `scripts/restore-taskbar.ps1` ile
  de okunur → yönlendirilmemeli.
- Görev çubuğunu gizleme kayıt defteri kullanmaz (pencere mesajları + `SHAppBarMessage`).

Sanallaştırma yüzünden Explorer'ın görmeyeceği yazmalar olduğu için iki sanallaştırma da
kapatıldı. Bu, `unvirtualizedResources` kısıtlı yeteneğini gerektirir.

## Yetenekler ve Store inceleme gerekçeleri

| Yetenek                            | Neden                                                                                                                                                                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runFullTrust` (kısıtlı)           | Masaüstü (Win32/Tauri) uygulaması; AppBar (görev çubuğu yerine geçme), `SetWinEventHook`, diğer pencerelerin listesi/önizlemesi, Win32 ses/pil/ağ API'leri. UWP kutusunda yapılamaz.                                               |
| `unvirtualizedResources` (kısıtlı) | Windows'un kendi bildirim kutucuğu ve bildirim sesi ayarlarını (HKCU) ve kabuğun okuduğu dosyaları değiştirir (yukarıdaki liste); yönlendirilirse özellik çalışmaz. Kullanıcı kapatınca (ya da çıkışta) ayarlar eski haline döner. |
| `internetClient`                   | Hava durumu (open-meteo), şarkı sözleri, takvim ICS aboneliği, Spotify.                                                                                                                                                            |
| `userNotificationListener`         | Bildirim kartları Windows bildirimlerini okur (ilk kullanımda Windows izin ister).                                                                                                                                                 |

Gerekmeyenler: cihaz yetenekleri (bluetooth, radios, wiFiControl…) — uygulama tam güvenle
çalıştığından Win32/WinRT API'leri paket kimliğiyle kısıtlanmaz (Wi-Fi, Bluetooth ve ses araçları paketli
çalışırken görünür; düğmeleri tek tek denenmedi). `allowElevation` kullanılmıyor.

## Doğrulananlar / doğrulanmayanlar

- `makeappx pack` hatasız bitiyor ve manifest şemasını geçiriyor (makeappx şemayı denetler).
- 2026-12-29, bu makinede (geliştirici modu, `Add-AppxPackage -Register`): kurulum ve açılış,
  paket kimliği, ortak ayar dosyası, bildirim dinleyici izni ve kart, `StartupTask` açma/kapama,
  yazmaların sanallaştırılmaması, çalışırken kaldırınca görev çubuğunun ve bildirim
  ayarlarının geri gelmesi doğrulandı. Denenmedi: başka bilgisayar, temiz kullanıcı,
  Store'dan inen imzalı paket.
- Windows App Certification Kit (`appcert.exe`) makinede var, ama paketi kurarak çalıştırdığı
  için çalıştırılmadı. Yükleme öncesi test makinesinde `appcert.exe test -appxpackagepath …`.
- WebView2 çalışma zamanı pakette yok (Windows 11'de hazır gelir). Paket yalnız Windows 11'e kurulur
  (`MinVersion` 10.0.22000.0; Windows 10'da hiç denenmedi).
- Store sürümü ile NSIS sürümü aynı bilgisayarda birlikte kurulursa aynı ayar dosyasını
  paylaşır ve iki dock birden açılabilir; birlikte kurulması önerilmez.
