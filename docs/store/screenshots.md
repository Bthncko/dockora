# Dockora — Mağaza ekran görüntüleri

Hedef: Store için 4–8 (en çok 10) görüntü, itch.io için aynı set + `demo.gif`.
Boyut: Store masaüstü görüntüleri için en az 1366×768, PNG, 16:9 öneriliyor
("emin değil — Partner Center yükleme ekranında doğrula"). Başka bir marka logosu, kişisel
veri (gerçek e-posta, takvim başlığı, kullanıcı adı, dosya yolu) ve açık tarayıcı sekmeleri
görünmemeli. Hep örnek veriyle çek (mevcut mock yaklaşımı).

## Çekilen set (27 Aralık 2026, v0.6.0)

`screenshots/tr/` ve `screenshots/en/`: aynı 10 kare, 1920×1080 PNG. Arayüz, uygulamanın kendi
sayfaları örnek veriyle çizilerek alındı; masaüstü, uygulama simgeleri, şarkı ve kapak bizim
çizimimiz (başka marka ya da kişisel veri yok). Ayarlar penceresinin başlık çubuğu da çizim.

| Dosya                 | İçerik                                                        |
| --------------------- | ------------------------------------------------------------- |
| `01-overview`         | Masaüstü: dock, açık takvim paneli, üstte ada                 |
| `02-dock-styles`      | Beş dock stili                                                |
| `03-island`           | Ada: pomodoro, toplantı, indirme, yağmur, bildirim, boşta hap |
| `04-indicators`       | Altı gösterge stili                                           |
| `05-music-lyrics`     | Şarkı sözleri ve medya kartı                                  |
| `06-calendar-weather` | Takvim ve hava panelleri                                      |
| `07-settings`         | Görünüm ayarları                                              |
| `08-themes`           | Hazır temalar                                                 |
| `09-quick-panels`     | Pil, Wi-Fi ve ses panelleri                                   |
| `10-first-run-guide`  | İlk açılış rehberi                                            |

`04-indicators`, `06-calendar-weather` ve tr `10-first-run-guide` v0.6.0 sonrası düzeltmelerle
(gösterge stil adları, hava panelinde gün adı, "Otomatik") yeniden çekildi.

## Mevcut `docs/screenshots` içinden doğrudan kullanılabilecekler

Çoğu 1366×768'den küçük (GitHub README için çekilmiş); Store'da **tek başına** yüklenemez,
ama 1920×1080 bir duvar kâğıdı/zemin üzerine yerleştirilerek (kenarlık + gölge) kullanılabilir.

| Dosya                                                                      | Boyut     | Store'a uygun mu                                    |
| -------------------------------------------------------------------------- | --------- | --------------------------------------------------- |
| `dock.png`                                                                 | 1920×140  | Tek başına hayır (çok ince); 1080p zemine yerleştir |
| `dock-styles.png`                                                          | 1472×656  | Zemine yerleştirerek evet                           |
| `indicator-styles.png`                                                     | 1624×708  | Zemine yerleştirerek evet                           |
| `island-live.png`                                                          | 1984×928  | Evet (≥1366×768; 16:9'a kırp)                       |
| `settings-appearance.png`                                                  | 1466×1093 | Evet (4:3'e yakın; 1080p zemine yerleştir)          |
| `settings-themes.png`                                                      | 1466×1093 | Evet (aynı)                                         |
| `weather.png`, `calendar.png`, `battery.png`, `volume.png`, `ai-usage.png` | ≤1000×770 | Hayır (küçük; yeniden çek)                          |
| `demo.gif`, `island.gif`, `lyrics.gif`                                     | —         | Store'da gif yok (itch.io için kullan)              |

`ai-usage.png` Store setine **konmasın** (başka bir şirketin hizmetine bağlı özellik; Store
incelemesinde soru çıkarabilir, bkz. `research.md` notları).

## Önerilen set (8 görüntü, 1920×1080)

Hepsinde: koyu duvar kâğıdı, Türkçe ya da İngilizce arayüz (listing diline göre; diğer
diller M2 bitince aynı çekimin yerelleştirilmişi), örnek veri.

1. **Genel görünüm — dock + ada.** Alt kenarda yüzen/şerit dock (saat, hava, müzik, ses,
   pil), üstte açık ada; arka planda birkaç açık uygulama. Başlık: "Görev çubuğunun yerine cam dock".
2. **Dock stilleri.** Aynı masaüstünde beş stilin yan yana/ardışık karesi. Mevcut `dock-styles.png`
   mantığıyla. Başlık: "Beş dock stili".
3. **Ada canlı etkinlikler.** Zamanlayıcı + toplantı geri sayımı + indirme ilerlemesi
   (`island-live.png` kadrajı, 16:9). Ayar: Göstergeler → Ada açık; örnek veri.
4. **Göstergeler.** Ses/parlaklık için altı stilden ikisi–üçü ekranda (`indicator-styles.png`
   mantığı). Başlık: "Ses ve parlaklık göstergeleri, altı stil".
5. **Müzik + şarkı sözleri.** Müzik karosu açık paneli, ada hapında akan söz satırı. Ayar:
   Ayarlar → Müzik → Şarkı sözleri açık. Örnek: telifsiz/kamu malı bir parça.
6. **Saat, takvim, hava.** Takvim paneli (örnek etkinlikler: "Takım toplantısı") ve hava
   paneli aynı karede ya da iki yarım. Ayar: örnek ICS, şehir seç (kişisel şehir değil).
7. **Ayarlar — canlı düzenleyici.** Görünüm sayfası, dock önizlemesi üstte, sürükle-bırak
   araç listesi (`settings-appearance.png` kadrajı). Başlık: "Her şeyi kendine göre ayarla".
8. **Temalar ve profiller.** Temalar sayfası, 6 hazır tema (`settings-themes.png` kadrajı).

Yedek (olursa 9.–10.): pil/güç paneli; Wi-Fi/Bluetooth hızlı paneli.

## Çekim notları

- Önce M3 (ilk açılış rehberi) ve M2 (çeviri) bitsin; yerelleştirilmiş görüntüler için
  her dilde 1, 2, 7 numaralı kareler yeterli (öteki kareler dilden bağımsız sayılabilir).
- Uygulama simgeleri: yalnızca Windows'un kendi uygulamaları ve ücretsiz/örnek uygulamalar;
  başka markaların logoları (tarayıcı, sohbet uygulamaları vb.) mümkünse kadrajda olmasın ya
  da küçük kalsın ("emin değil": Store incelemesi bunu genelde sorun etmez ama güvenli olan temiz kare).
- Fare imleci, kişisel duvar kâğıdı, bildirimlerde gerçek içerik görünmesin.
- Store ayrıca: uygulama logosu (1:1, 300×300 ve 150×150 — `msix.mjs` simgelerden üretir),
  isteğe bağlı 16:9 tanıtım görseli 1920×1080 ("emin değil").
