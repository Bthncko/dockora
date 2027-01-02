# Dockora

🇹🇷 Türkçe · [🇬🇧 English](README.en.md)

**Dockora**, Windows 11 görev çubuğunun yerine
geçen, cam görünümlü bir dock. Açık uygulamalar, saat ve takvim, müzik (Spotify
sıradakiler dahil), hava durumu, ses, pil, Wi-Fi ve Bluetooth tek çubukta. Üstte
isteğe bağlı bir ada, Apple tarzı ses ve parlaklık göstergeleri var;
dock'un, araçların ve göstergelerin görünümü baştan sona değiştirilebilir.

<p>
  <a href="https://apps.microsoft.com/detail/9N5QV4MRV0H0"><img src="https://get.microsoft.com/images/tr%20dark.svg" alt="Dockora'yı Microsoft Store'dan indir" height="52"></a>
</p>

![Dockora tanıtım](docs/screenshots/demo.gif)

![Dockora dock](docs/screenshots/dock.png)

<p align="center">
  <img src="docs/screenshots/weather.png" alt="Hava durumu" width="32%">
  <img src="docs/screenshots/ai-usage.png" alt="Yapay zekâ kullanımı" width="32%">
  <img src="docs/screenshots/battery.png" alt="Pil ve güç" width="32%">
</p>
<p align="center">
  <img src="docs/screenshots/calendar.png" alt="Takvim" width="58%">
  <img src="docs/screenshots/volume.png" alt="Ses" width="38%">
</p>

> Beğendiysen sağ üstten ⭐ vermeyi unutma; projenin daha çok kişiye ulaşmasına yardım ediyor.

## Ada

Ekranın üst ortasında duran küçük bir hap. Ses, parlaklık, Caps Lock ve Bluetooth
gibi göstergeler buradan açılır; imleci üzerine getirince büyür. Claude Code
çalışırken yengeç, müzik çalarken albüm kapağı görünür; ikisi aynı anda olursa yan
yana durur.

![Ada](docs/screenshots/island.gif)

Yengeç ne olduğuna göre hâl alır: müzik çalarken kulaklık takar, Claude Code çalışırken
laptopunda yazar, iş bitince sevinir, boşta kalınca uyur. Claude senden izin ya da cevap
bekliyorsa el sallar; sen başka penceredeyken biten işin yanında, bakana kadar yeşil bir
işaret kalır. Hem adada hem dock'taki yapay zekâ göstergesinde çıkar; istemezsen
göstergenin ayarlarından **Yengeç hâlleri**'ni kapat.

![Yengeç hâlleri](docs/screenshots/crab-tr.gif)

Canlı etkinlikler: zamanlayıcı, kronometre ve pomodoro; toplantıya geri sayım ve
**Katıl** düğmesi; tarayıcı indirmeleri; yağmur uyarısı; bildirim damlası;
mikrofon ve kamera kullanımda noktası; şarj animasyonu; dosyaları geçici olarak
bırakabileceğin bir raf ve pano geçmişi.

![Canlı etkinlikler](docs/screenshots/island-live.png)

**Şarkı sözleri** (isteğe bağlı): çalan şarkının o anki satırı hapta akar. Satır ne
kadar uzunsa ada o kadar genişler, söz hiç kesilmez.

![Şarkı sözleri](docs/screenshots/lyrics.gif)

Ada varsayılan olarak kapalıdır: **Ayarlar → Göstergeler → Ada**'dan
açılır. Kapalıyken göstergeler ayrı kartlarda çıkar.

## Göstergeler

Ses, parlaklık, kilit tuşları ve medya kartları için altı stil: Kapsül, Kaydırıcı,
Minimal, Dilimli, Halka ve Dikey. Boyut, köşe, cam, dolgu rengi ve giriş
animasyonu ayarlanabilir; her kart ayrı bir yere konabilir. Mikrofon, kamera,
şarj ve pil, Bluetooth, internet, klavye dili, ekran görüntüsü ve USB için de
göstergeler var, her biri ayrı açılıp kapanır.

![Gösterge stilleri](docs/screenshots/indicator-styles.png)

## Özelleştirme

- **Dock stilleri:** Şerit, Yüzen, Ada, Minimal ve Klasik Dock. Yükseklik, kenara
  uzaklık, genişlik, simge boyutu, büyütme efekti, zemin (cam, düz renk, renk
  geçişi, duvar kâğıdı rengi), kenarlık, gölge ve özel CSS.
- **Araçlar:** her aracın kendi görünümü (simge, yazı, renk, boyut) ve araca özel
  seçenekleri var; örneğin saatte saniye ve tarih, havada nem ve rüzgâr.
- **Canlı düzenleyici:** Ayarlar'da dock'un önizlemesi; araçlar sürükleyip
  taşınır, **Ekranda dene** değişikliği gerçek dock'ta 10 saniye gösterir.
- **Renk:** açık, koyu, Windows'u izleyen ya da saate göre değişen renk düzeni;
  duvar kâğıdından vurgu rengi.
- **Temalar ve profiller:** 6 hazır tema; kendi temanı kaydedip dosya olarak
  paylaşabilirsin. Profiller oyunda, sunumda, belirli saatlerde ya da belirli
  uygulamalar açıkken görünümü kendiliğinden değiştirir.

![Dock stilleri](docs/screenshots/dock-styles.png)

<p align="center">
  <img src="docs/screenshots/settings-appearance.png" alt="Görünüm ayarları" width="49%">
  <img src="docs/screenshots/settings-themes.png" alt="Temalar" width="49%">
</p>

## Kurulum

**Microsoft Store (önerilen):** [Dockora'yı Store'dan yükle](https://apps.microsoft.com/detail/9N5QV4MRV0H0).
Windows uyarısı çıkmaz, güncellemeler Store'dan gelir. Windows 11 gerekir. Yeni sürümler
Store'a, Microsoft'un incelemesi yüzünden GitHub'dan birkaç gün sonra gelebilir. Store
sürümünde bildirim sesi seçimi yoktur; bildirim kartları açılırsa Windows'un kendi
bildirimi de görünür.

**GitHub'dan:**

1. [Releases](https://github.com/Bthncko/dockora/releases/latest) sayfasından
   `Akilli.Dock_…_x64-setup.exe` dosyasını indir ve çalıştır. Yönetici izni istemez.
2. Windows "Bilgisayarınız korundu" (SmartScreen) uyarısı gösterirse
   **Ek bilgi → Yine de çalıştır**'a tıkla. Uygulama ücretli bir kod imzası
   taşımadığı için bu uyarı çıkıyor.
3. Kurulum bitince dock ekranın altında açılır ve bundan sonra Windows'la birlikte
   başlar.

## İlk ayarlar

- **İlk açılış rehberi:** yeni kurulumda dili, temayı, dock biçimini, adayı ve
  göstergeleri beş kısa adımda seçersin; seçimler dock'ta hemen görünür, istersen
  atlarsın. Sonradan **Ayarlar → Genel → Rehberi yeniden aç**.
- **Windows'un kendi çubuğunu gizlemek için:** dock'un boş bir yerine sağ tıkla →
  **Windows görev çubuğunu gizle**. Dock kapanınca Windows çubuğu geri gelir.
- **Ayarlar:** aynı menüden **Ayarlar…**. Dock'un görünümü, temalar, widget'ların
  yeri, göstergeler ve ada, hava durumu şehri, takvim abonelikleri ve
  dil burada.
- **Takvim:** Ayarlar → Saat ve takvim → Google Takvim'in "gizli iCal adresi"ni
  yapıştır. Adres gizlidir, kimseyle paylaşma.

## Diller

Dockora 8 dilde kullanılabilir: Türkçe, English, 中文 (basitleştirilmiş), 日本語,
Русский, 한국어, Español ve Deutsch. Türkçe ve İngilizce dışındaki çevirileri o dili
anadili olarak konuşan biri henüz gözden geçirmedi; bir hata görürsen issue aç.

Dil varsayılan olarak Windows'un görüntüleme dilini izler; o dil listede yoksa
İngilizce kullanılır. **Ayarlar → Genel → Dil** bölümünden istediğin zaman
değiştirebilirsin; dock, panelleri, tepsi menüsü ve bildirimler hemen yeni dile geçer.

Bir çeviriyi düzeltmek istersen arayüz metinleri iki yerde: dock ve ayarlar için
[`src/locales/`](src/locales/) (kaynak metin Türkçe, her satır bir çeviriye eşlenir),
tepsi menüsü / sağ tık menüleri / bildirimler için
[`src-tauri/src/i18n/`](src-tauri/src/i18n/). `npm run i18n:missing all` eksik metinleri
listeler. Katkılar açık.

## Güncellemeler

Store sürümünü Microsoft Store günceller. GitHub sürümünde yeni sürüm çıkınca dock bunu birkaç saat içinde kendisi fark eder, indirir ve kurar:
küçük bir ilerleme penceresi açılır, dock birkaç saniyeliğine kapanıp yeniden açılır.
Ayarlar → Genel → Güncellemeler'den kapatılabilir ya da **Şimdi denetle** ile hemen
denetlenebilir.

## Spotify sıradakiler

Müzik karosuna tıklayınca açılan panelde Spotify'ın sıradaki şarkıları görünür.
Bunun için Spotify Premium ve bir Spotify geliştirici uygulaması gerekir; adımlar
Ayarlar → Müzik sayfasında. İki yol var:

- **Kendi uygulamanı aç** (önerilen): sayfadaki 4 adımı izle, kendi Client ID'ni yapıştır.
- **Arkadaşının uygulamasını kullan:** uygulamanın sahibi seni developer.spotify.com
  → uygulama → **User Management**'a Spotify e-postanla ekler, sen de onun Client
  ID'sini yapıştırırsın. Geliştirme modunda bir uygulamayı en çok 5 kişi kullanabilir.

## Sorun olursa

- **Görev çubuğu kayboldu, geri gelmiyor:** Görev Yöneticisi'nde (Ctrl+Shift+Esc)
  "Dockora"yı kapat; çubuk geri gelir. Gelmezse
  [restore-taskbar.ps1](scripts/restore-taskbar.ps1) dosyasını indirip sağ tıkla →
  **PowerShell ile çalıştır**.
- **Kaldırmak:** Windows Ayarlar → Uygulamalar → Yüklü uygulamalar → Dockora →
  Kaldır.

## Gizlilik

Dock hiçbir kullanım verisi ya da istatistik toplamaz, kendi sunucusu yoktur.
Ayarlar ve girişler yalnızca bu bilgisayarda, `%APPDATA%\com.proxd.akillidock`
klasöründe durur. Dışarıya yalnızca şu bağlantılar yapılır:

| Ne için                      | Nereye                                    | Ne gider                                      |
| ---------------------------- | ----------------------------------------- | --------------------------------------------- |
| Hava durumu, yağmur uyarısı  | `api.open-meteo.com`                      | Seçilen şehrin koordinatları                  |
| Şehir arama                  | `geocoding-api.open-meteo.com`            | Yazılan şehir adı                             |
| Takvim                       | Yapıştırdığın iCal adresleri              | Yalnızca adresin kendisi (indirme)            |
| Spotify (isteğe bağlı)       | `accounts.spotify.com`, `api.spotify.com` | Kendi Client ID'n ve Spotify girişin          |
| AI kullanımı (isteğe bağlı)  | `api.anthropic.com`                       | Claude Code'un oturum token'ı                 |
| Şarkı sözleri (isteğe bağlı) | `lrclib.net`                              | Çalan şarkının adı, sanatçısı, albümü, süresi |
| Güncellemeler                | `github.com` (bu depo)                    | Hiçbir şey; yalnızca sürüm dosyası indirilir  |

- **AI kullanımı widget'ı:** Claude Code kuruluysa `~/.claude/.credentials.json`
  dosyasındaki oturum token'ını **yalnızca okur** ve sadece Anthropic'e, limitlerini
  sormak için gönderir; token kaydedilmez, değiştirilmez, yenilenmez. Bilgisayardaki
  Claude Code kayıtlarından yalnızca sayılar (istek ve token adedi, model), proje klasörünün
  adı, cevabın bitip bitmediği ve Claude'un senden izin ya da cevap bekleyip beklemediği okunur;
  mesaj metinleri saklanmaz ve hiçbir yere gönderilmez. Widget'ı kaldırınca hiçbiri
  yapılmaz.
- **Bildirimler:** "Bildirimler dock tarzında" açıkken Windows bildirimleri dock'un
  kendi kartlarında gösterilir; içerikleri bilgisayardan çıkmaz. Windows'ta rahatsız
  etmeyin açıkken kart çıkmaz; gelen aramaları Windows'un kendi bildirimi gösterir.
- **Pano geçmişi ve raf** (adada, isteğe bağlı): yalnızca bu bilgisayarda tutulur,
  hiçbir yere gönderilmez. Parola yöneticilerinden kopyalananlar kaydedilmez.
- **Güncellemeler imzalıdır:** dock yalnızca bu deponun imza anahtarıyla imzalanmış
  sürümleri kurar.

Bir güvenlik açığı bulursan lütfen herkese açık bir issue yerine GitHub'daki
**Security → Report a vulnerability** ile özel olarak bildir.

## Lisans

[MIT](LICENSE)

---

## Geliştirme

Tauri 2 (Rust) + React + TypeScript + Vite. Plan: [PLAN.md](PLAN.md),
[PLAN-ASAMA-7.md](PLAN-ASAMA-7.md), [PLAN-ASAMA-8.md](PLAN-ASAMA-8.md).

```sh
npm install
npm run tauri dev      # geliştirme
npm run lint && npm run format:check
node --test scripts/*.test.mjs
cd src-tauri && cargo clippy && cargo test
```

### Yeni sürüm çıkarmak

```sh
npm run release 0.6.0
```

Sürüm numarasını her yerde değiştirir, commit'ler, `v0.6.0` etiketini gönderir.
GitHub Actions ([release.yml](.github/workflows/release.yml)) kurulum dosyasını
derleyip imzalar ve Releases'e koyar (~15 dk); kurulu dock'lar `latest.json`
üzerinden kendini günceller.

Güncelleme imzası için depo sırları gerekir (Settings → Secrets and variables →
Actions): `TAURI_SIGNING_PRIVATE_KEY` ve `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
Anahtar `%USERPROFILE%\.tauri\akilli-dock.key` dosyasında; **kaybolursa kurulu
dock'lara bir daha güncelleme gönderilemez**, yedeğini sakla.
