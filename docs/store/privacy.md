# Dockora — Gizlilik Politikası / Privacy Policy

Bu belge GitHub'da herkese açık bir sayfa olarak yayımlanabilir (Store "Gizlilik politikası
URL'si" alanı için örneğin `https://github.com/Bthncko/dockora/blob/main/docs/store/privacy.md`).
This document can be published as a public GitHub page and used as the Store "privacy
policy URL".

Son güncelleme / Last updated: 2026-12-29 · Sürüm / Version: 0.6.x

- [Türkçe](#türkçe)
- [English](#english)

---

## Türkçe

### Kısaca

Dockora bir kullanıcı hesabı istemez, **kullanım verisi, istatistik ya da reklam
kimliği toplamaz** ve kendine ait bir sunucusu yoktur. Ayarların ve girdilerin tamamı
yalnızca bu bilgisayarda durur. Uygulama dışarıya yalnızca aşağıdaki tabloda yazılan
bağlantıları, yalnızca ilgili özelliği kullandığında yapar. Kaynak kodu
[açıktır (MIT)](https://github.com/Bthncko/dockora); aşağıdakilerin hepsi koddan
doğrulanabilir.

### Dışarıya yapılan bağlantılar

| Ne için                       | Nereye                                       | Ne gider                                                                                  | Ne zaman                                                                                                                                               |
| ----------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hava durumu ve yağmur uyarısı | `api.open-meteo.com`                         | Seçtiğin şehrin enlem/boylamı (konum izni ya da GPS **kullanılmaz**)                      | Hava durumu aracı ya da yağmur uyarısı açıkken                                                                                                         |
| Şehir arama                   | `geocoding-api.open-meteo.com`               | Yazdığın şehir adı ve arayüz dili                                                         | Ayarlarda şehir ararken                                                                                                                                |
| Takvim aboneliği              | Senin yapıştırdığın iCal (ICS) adresi        | Yalnızca adresin kendisi (dosya indirilir); adres günlüğe yazılmaz                        | Takvim adresi eklediysen                                                                                                                               |
| Şarkı sözleri                 | `lrclib.net`                                 | Çalan şarkının adı, sanatçısı, albümü ve süresi                                           | Yalnızca "Şarkı sözleri" ayarı açıksa (varsayılan **kapalı**)                                                                                          |
| Spotify sıradakiler           | `accounts.spotify.com`, `api.spotify.com`    | Senin girdiğin Client ID ve Spotify girişin (PKCE; istemci sırrı yok)                     | Yalnızca Müzik ayarlarından Spotify'a bağlanırsan                                                                                                      |
| Yapay zekâ kullanımı          | `api.anthropic.com`                          | Bu bilgisayardaki Claude Code'un oturum token'ı, hesabın kullanım limitlerini sormak için | Yalnızca "Yapay zekâ kullanımı" aracı eklenirse ve Claude Code kuruluysa                                                                               |
| Güncelleme denetimi           | `github.com` (bu deponun sürüm dosyası)      | Hiçbir kişisel veri; yalnızca sürüm dosyası indirilir                                     | Yalnızca GitHub (kurulum dosyası) sürümünde, birkaç saatte bir. **Microsoft Store sürümünde güncelleme denetimi yoktur**, güncellemeleri Store getirir |
| Wi-Fi giriş sayfası           | Varsayılan tarayıcında `msftconnecttest.com` | Dockora hiçbir şey göndermez; yalnızca sen "Giriş yap" düğmesine basınca tarayıcı açılır  | Kullanıcı isteğiyle                                                                                                                                    |

Bu hizmetlerin hepsi, her internet bağlantısında olduğu gibi IP adresini görür. Her hizmetin
kendi gizlilik politikası geçerlidir (Open-Meteo, LRCLIB, Spotify, Anthropic, GitHub).
Dockora bu hizmetlere kimlik, e-posta ya da cihaz tanımlayıcı göndermez.

### Yalnızca cihazda kalanlar

- **Ayarlar, temalar, profiller:** `%APPDATA%\com.proxd.akillidock` klasöründe (Store
  sürümünde Windows bu dosyaları uygulamanın kendi paket klasöründe tutar).
- **Pano geçmişi** (ekranın üstündeki "ada"da, isteğe bağlı, varsayılan **kapalı**):
  son 20 öğe bellekte tutulur; hiçbir yere gönderilmez, günlüğe yazılmaz. Parola
  yöneticilerinin "kaydetme" diye işaretlediği içerik hiç alınmaz. "Diske kaydet" ayrıca
  açılırsa yerel ayar klasörüne yazılır. Özelliği kapatınca bellekteki geçmiş silinir.
- **Raf** (ada, isteğe bağlı): bırakılan dosyaların yalnızca **yolları** tutulur; dosyalar
  kopyalanmaz, taşınmaz, değiştirilmez, hiçbir yere gönderilmez. Kalıcı olması ayrı bir
  ayardır (varsayılan kapalı).
- **Bildirimler:** "Bildirimler dock tarzında" açıkken Windows bildirimleri dock'un
  kendi kartlarında gösterilir. Bildirim içeriği bilgisayardan çıkmaz, saklanmaz.
- **Spotify yenileme anahtarı:** diskte Windows DPAPI ile şifreli; yalnızca bu Windows
  kullanıcısı açabilir. Erişim anahtarları ve yetki kodu günlüğe yazılmaz.
- **Yapay zekâ kullanımı:** token yalnızca okunur; kaydedilmez, değiştirilmez,
  yenilenmez. Claude Code kayıtlarından yalnızca sayılar (istek ve token adedi, model adı), proje
  klasörünün adı, cevabın bitip bitmediği ve Claude'un senden izin ya da cevap bekleyip
  beklemediği okunur; mesaj metinleri saklanmaz ve gönderilmez.
- **Hava durumu önbelleği:** son yanıt, çevrimdışıyken göstermek için uygulamanın yerel
  depolamasında durur.
- **Mikrofon / kamera göstergesi:** yalnızca Windows'un "kullanımda" durumunu (ve hangi uygulamanın kullandığını, yalnızca ekranda göstermek için) okur; ses ya da
  görüntü kaydetmez ve erişmez. Pano, ekran içeriği, tuş vuruşları kaydedilmez.

### Windows izinleri (Store sürümü)

Paket `runFullTrust` ile masaüstü uygulaması olarak çalışır (görev çubuğunun yerini almak
için gerekli), ayrıca `internetClient` (yukarıdaki bağlantılar) ve bildirim dinleme
(yalnızca "Bildirimler dock tarzında" açıkken, bildirimleri dock'ta göstermek için). Ayrıntı:
[MSIX.md](MSIX.md). Microsoft Store'un kendi veri toplaması (indirme sayıları, hata
raporları) Microsoft'un gizlilik bildirimine tabidir; Dockora bunlara erişmez.

### Çocuklar, satış, paylaşım

Dockora kişisel veri toplamadığı için 13 yaş altı çocuklara ilişkin ayrı bir veri
işlemi yoktur. Verini satmaz, kimseyle paylaşmaz, reklam göstermez.

### Silme

Dockora'yı kaldırdığında program silinir. Ayarlar klasörünü (`%APPDATA%\com.proxd.akillidock`)
elle silersen tüm yerel veri gider. Store sürümünde bu dosyaları kaldırma sırasında Windows siler. Sunucuda tutulan senin verin olmadığı için silinecek
uzak veri yoktur.

### Değişiklikler ve iletişim

Politika değişirse bu dosya güncellenir; geçmişi GitHub'daki commit geçmişinde görünür.
Sorular için: <https://github.com/Bthncko/dockora/issues>. Güvenlik açığı için GitHub'da
**Security → Report a vulnerability**.

---

## English

### In short

Dockora requires no account, **collects no usage data, analytics or advertising ID**, and
has no server of its own. All settings and inputs stay on this computer. The app makes the
network connections listed below, and only when you use the related feature. The source
code is [open (MIT)](https://github.com/Bthncko/dockora), so everything below can be
verified.

### Network connections

| Purpose                | Where                                         | What is sent                                                                              | When                                                                                                                                 |
| ---------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Weather and rain alert | `api.open-meteo.com`                          | Latitude/longitude of the city you chose (no location permission or GPS is used)          | While the weather widget or rain alert is on                                                                                         |
| City search            | `geocoding-api.open-meteo.com`                | The city name you type and the UI language                                                | When searching for a city in Settings                                                                                                |
| Calendar subscription  | The iCal (ICS) address you paste              | Only the request for that address (a file is downloaded); the address is never logged     | Only if you add a calendar address                                                                                                   |
| Lyrics                 | `lrclib.net`                                  | Title, artist, album and duration of the playing track                                    | Only if "Lyrics" is on (default **off**)                                                                                             |
| Spotify queue          | `accounts.spotify.com`, `api.spotify.com`     | The Client ID you enter and your Spotify sign-in (PKCE; no client secret)                 | Only if you connect Spotify in Music settings                                                                                        |
| AI usage               | `api.anthropic.com`                           | The session token of Claude Code on this computer, to ask for your account's usage limits | Only if the "AI usage" widget is added and Claude Code is installed                                                                  |
| Update check           | `github.com` (this repository's release file) | No personal data; only the release file is downloaded                                     | Only in the GitHub (installer) build, every few hours. **The Microsoft Store build has no update check**; the Store delivers updates |
| Wi-Fi sign-in page     | `msftconnecttest.com` in your default browser | Dockora sends nothing; the browser only opens when you press "Sign in"                    | On your request                                                                                                                      |

Like any internet connection, these services see your IP address. Each service's own
privacy policy applies (Open-Meteo, LRCLIB, Spotify, Anthropic, GitHub). Dockora sends no
identity, e-mail address or device identifier to them.

### What stays on the device

- **Settings, themes, profiles:** in `%APPDATA%\com.proxd.akillidock` (in the Store build
  Windows keeps these files in the app's own package folder).
- **Clipboard history** (in the top "island", optional, default **off**): the last 20 items
  are kept in memory; never sent anywhere or logged. Content flagged by password managers
  as "do not record" is never captured. If you separately enable "keep on disk" it is
  written to the local settings folder. Turning the feature off clears the in-memory history.
- **Shelf** (island, optional): only the **paths** of dropped files are kept; files are not
  copied, moved, changed or sent anywhere. Keeping the shelf across restarts is a separate
  setting (default off).
- **Notifications:** with "Dock-style notifications" on, Windows notifications are shown in
  the dock's own cards. Notification content never leaves the computer and is not stored.
- **Spotify refresh token:** stored on disk encrypted with Windows DPAPI; only this Windows
  user can decrypt it. Access tokens and the authorization code are never logged.
- **AI usage:** the token is only read; it is not saved, modified or refreshed. From Claude
  Code logs only counts (requests, tokens, model name), the project folder name, whether the
  answer has finished and whether Claude is waiting for your permission or answer are read; message text is neither
  stored nor sent.
- **Weather cache:** the last response is kept in the app's local storage to show it offline.
- **Microphone / camera indicator:** only reads Windows' "in use" state (and which app uses it, shown on screen only); it does not record
  or access audio or video. The clipboard (unless the history is on), screen contents and
  keystrokes are not recorded.

### Windows capabilities (Store build)

The package runs as a desktop app via `runFullTrust` (needed to replace the taskbar), plus
`internetClient` (the connections above) and notification listening (only when
"Dock-style notifications" is on, to show notifications in the dock). Details:
[MSIX.md](MSIX.md). Data collected by the Microsoft Store itself (download counts, crash
reports) is covered by Microsoft's privacy statement; Dockora has no access to it.

### Children, sale, sharing

Dockora collects no personal data, so there is no separate processing of data about children
under 13. Your data is not sold or shared, and there are no ads.

### Deletion

Uninstalling removes the program. Deleting the settings folder
(`%APPDATA%\com.proxd.akillidock`) removes all local data. For the Store build Windows
removes these files during uninstall. There is no remote data of yours
to delete.

### Changes and contact

If this policy changes, this file is updated; history is visible in the GitHub commit
history. Questions: <https://github.com/Bthncko/dockora/issues>. Security issues: GitHub
**Security → Report a vulnerability**.
