# Dockora — Mağaza ve imzalama araştırması (2026-12-21)

Her madde: **kesin** = resmî sayfada okundu; **emin değil** = dolaylı kaynak, eski/çelişkili
bilgi ya da doğrulanamadı. Hiçbir hesap açılmadı, form gönderilmedi.

## Kısa sonuç

| Soru                                       | Cevap                                                                                                                                                                                              | Güven                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Microsoft Store bireysel hesap ücreti      | 0 $ (eski 19 $ kaldırıldı; yalnız `storedeveloper.microsoft.com` girişinden)                                                                                                                       | kesin                                                                  |
| Türkiye'den bireysel hesap açılabilir mi   | Büyük olasılıkla evet ("yaklaşık 200 pazar"), Türkiye'nin adı geçen bir kayıt listesi bulunamadı                                                                                                   | emin değil                                                             |
| Store ödemesi Türkiye'ye gelir mi          | Evet: Microsoft'un ödeme tablosunda "Türkiye" için Microsoft Store = Yes, PayPal = No (ACH/SEPA/havale); eşik 50 $                                                                                 | kesin (tablo), banka ayrıntısı emin değil                              |
| itch.io → Türkiye ödemesi                  | PayPal ve Stripe çalışmıyor; Payoneer resmî seçenek ve Türkiye'den kullanıldığı bildirilmiş; banka havalesi yok                                                                                    | Payoneer'in resmî olması kesin; Türkiye'de fiilen çalışması emin değil |
| SignPath Foundation                        | Ücretsiz; MIT (OSI) uygun; ama "doğrulanabilir itibar" şartı var, kabul garanti değil                                                                                                              | kesin (şartlar), kabul sonucu emin değil                               |
| Gumroad / Lemon Squeezy / Paddle → Türkiye | Lemon Squeezy: banka ödemesi listesinde Türkiye var **ama yeni kayıt kapalı, 31 Mart 2027'de kapanıyor**; Paddle: Türkiye yasaklı ülkede değil, ödeme yöntemi doğrulanmadı; Gumroad: doğrulanamadı | Lemon Squeezy kesin; ötekiler emin değil                               |

## 1. Microsoft Store — bireysel geliştirici hesabı

- **Ücret: 0 $.** Microsoft Learn: "no registration fees for either account type" (Individual ve
  Company), "individual developers … without any onboarding fees … nearly 200 markets".
  Yalnızca <https://storedeveloper.microsoft.com> girişi ücretsiz akışı verir; başka girişler
  (Partner Center doğrudan, Visual Studio, Xbox) eski ücretli akışı gösterebilir — **kesin**.
  Eski sayfalar (developer.microsoft.com/store/register) hâlâ 19 $ yazıyor; bunlar eski.
  - <https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer>
  - <https://learn.microsoft.com/en-us/windows/apps/publish/partner-center/open-a-developer-account>
  - <https://blogs.windows.com/windowsdeveloper/2025/09/10/free-developer-registration-for-individual-developers-on-microsoft-store/>
- **Adımlar (kesin):** "Get started for free" → Individual developer → kişisel Microsoft hesabı
  (iş/okul hesabı olmaz) → **resmî kimlik + selfie ile doğrulama** (telefondan, orijinal belge)
  → profil → Partner Center. Bireysel hesap "işle/ticaretle ilgisiz bağımsız geliştiriciler,
  hobi/küçük ölçek" için tanımlanıyor; iş/ticaret/meslekle ilgiliyse Company öneriliyor ve
  Individual→Company dönüşümü **desteklenmiyor**. Ücretli satış planlanıyorsa hangisinin
  uygun olduğu **emin değil** (Microsoft'a sorulmalı; ücretsiz dağıtım için Individual sorunsuz).
- **Türkiye'den açılış: emin değil.** "Nearly 200 markets" deniyor ama ülke listesini
  (account-types-locations-and-fees sayfası) çekemedim; ödeme tablosunda Türkiye var (aşağıda),
  bu da Türkiye'nin desteklenen bir bölge olduğunu güçlü şekilde düşündürüyor. Kesin cevap:
  `storedeveloper.microsoft.com`'da akışın ülke seçiminde görülür.
- **Vergi/ödeme:** Ücretsiz uygulama için ödeme hesabı gerekmez ("emin değil" — ücretsiz yayında
  Partner Center vergi/ödeme profilini zorunlu kılmıyor olması beklenir). Ücretli satış için
  ödeme + vergi profili (ABD dışı bireyler için W-8BEN türü form) gerekir — **emin değil**;
  bu sayfa çekilemedi:
  <https://learn.microsoft.com/en-us/partner-center/account-settings/set-up-your-payout-account>

## 2. Microsoft Store — ödeme (Türkiye) ve ücretli uygulama

- **Ödeme tablosu (kesin):** "Payout details by region" tablosunda satır:
  `Türkiye | Microsoft Marketplace: Yes | Microsoft Store, Minecraft, Flight Simulator: Yes | PayPal: No`.
  Ödeme ACH/SEPA ya da **havale (wire)** ile; eşik **50 $** her ülkede; süre: ACH/SEPA 2–3 iş
  günü, wire 7–10 iş günü. Banka hesabı hesabın kayıtlı olduğu ülkede olmalı (Türkiye hesabı →
  Türk bankası IBAN'ı; para birimi/kesinti ayrıntısı **emin değil**).
  - <https://learn.microsoft.com/en-us/partner-center/marketplace-offers/payment-thresholds-methods-timeframes> (güncelleme 2026-05-27)
- **Ücretli uygulama / uygulama içi satın alma:** Store'da Win32/MSIX uygulama ücretli
  yapılabilir ve uygulama içi satın alma (eklenti) desteklenir — genel bilgi, bu oturumda
  resmî sayfadan doğrulanmadı (**emin değil**).
- **Gelir payı: emin değil.** Bulduklarım: 2019 App Developer Agreement duyurusu — Microsoft'un
  getirdiği müşteride %85 geliştirici, başka yollarla (arama/derin bağlantı) %95; oyun dışı
  uygulamalarda **kendi ödeme sistemini getirirsen %100** (Windows 11 duyurusu; oyunlar %88/12).
  Güncel (Store Policies 10.8, yürürlük 22 Ekim 2026) metni doğrulanamadı; üçüncü taraf ödeme
  kullanılacaksa Partner Center'da işaretleme gerekiyor (policy 10.8.x değişiklik geçmişinde).
  - <https://blogs.windows.com/windowsdeveloper/2019/03/06/updated-microsoft-store-app-developer-agreement-new-revenue-share/>
  - <https://learn.microsoft.com/en-us/windows/apps/publish/store-policies>
  - <https://learn.microsoft.com/en-us/windows/apps/publish/store-policies-change-history>
- **Çıkarım:** Dockora ücretsiz ve MIT. Store'da ücretsiz yayın hesabı ücretsiz; para kazanmak
  istenirse (a) Store'da ücretli sürüm, (b) itch.io "ne istersen öde"/bağış, (c) GitHub Sponsors
  gibi seçenekler ayrı değerlendirilmeli. MIT kaynak açık olduğundan "ücretli" satış yalnızca
  hazır derleme/destek/kolaylık satışı olur.

## 3. itch.io

- **Ödeme yöntemleri (kesin, resmî doküman):** "Collected by itch.io" modunda ödeme **PayPal veya
  Payoneer** ile; "Direct to you" modunda alıcıdan ödeme doğrudan sağlayıcı bakiyene (PayPal ya da
  Stripe) düşer ve sen satıcı/Merchant of Record olursun. Banka havalesi seçeneği yazılı değil.
  Stripe ülkeleri: ABD, Kanada, İrlanda, Birleşik Krallık (Türkiye yok). Varsayılan itch.io payı
  %10 (0–%100 ayarlanabilir). Minimum ödeme 5 $, gelir 7 güne kadar bekler, ödeme 10–14 günde,
  bir yıldan eski sahipsiz bakiyede bakım ücreti olabilir.
  - <https://itch.io/docs/creators/payments>
- **Türkiye (forum raporları → emin değil):** Türk geliştiriciler PayPal'ın Türkiye'de
  çalışmadığını, Stripe'ın çalışmadığını bildiriyor (eski başlıklar). Payoneer "tüm hesaplara
  açıldı" duyurusu var (resmî duyuru, kesin) ve bir Türk kullanıcı Payoneer'ın Türkiye'den kabul
  edildiğini yazmış; başka forumlarda Payoneer ücret/kur şikâyetleri var. Banka havalesi talepleri
  yanıtsız.
  - <https://itch.io/t/654159/payoneer-payout-destination-now-available-for-all-accounts>
  - <https://itch.io/t/168653/payout-problems-from-turkey>
  - <https://itch.io/t/10800/are-there-alternatives-to-paypal-for-payouts>
  - <https://itch.io/t/1130326/cant-receive-payments>
- **"Ne istersen öde":** Doküman sayfasında bu ifade geçmiyor (**emin değil**). itch.io'da
  fiyat "$0 ya da bağış" ile "minimum fiyat" arası seçilebilen, "No payments / $0 or donate"
  modları bilinir (genel bilgi); ücretsiz indirme için ödeme hesabı gerekmez. Ücretsiz uygulama
  yayınlamak için ödeme hesabı **gerekmez** (genel bilgi, **emin değil**).
- **Çıkarım:** itch.io'da ücretsiz yayın sorunsuz; para toplamak istenirse Payoneer hesabı açmak
  (Türkiye'den kabul bildirilmiş) gerekir ve itch.io %10 + Payoneer kesintileri düşer.

## 4. SignPath Foundation (ücretsiz açık kaynak kod imzalama)

- **Koşullar (kesin, <https://signpath.org/terms>):** OSI onaylı lisans, **ticari çift lisans yok**
  (tüm bileşenlerde), tescilli/kapalı kod yok (sistem kitaplıkları serbest), **aktif bakım**,
  imzalanacak biçimiyle **zaten yayımlanmış** olmalı, işlevi indirme sayfasında/Store girişinde
  anlatılmalı, kötü amaçlı/PUA/güvenlik-hack aracı olmamalı. Vakıf sertifikası ek şartları: yalnız
  kendi kaynağından derlenen kendi ikili dosyalarını imzala; ekip MFA kullansın; yazar/inceleyen/
  onaylayıcı rolleri tanımlı olsun, her imza isteği güvenilir bir üyece onaylansın; gizliliğe saygı,
  kaldırma (uninstall) imkânı; dosya meta verisi (ürün adı, sürüm) ayarlı; proje ana sayfasında ve
  indirme sayfasında **"Code signing policy"** bölümü: "Free code signing provided by SignPath.io,
  certificate by SignPath Foundation", ekip rolleri ve gizlilik politikası bağlantısı.
- **MIT + Tauri uyar mı? Evet, lisans açısından** (MIT OSI onaylı; Dockora'da çift lisans yok).
  Ek şart: "executable programs" için **"belirli bir doğrulanabilir itibar"** isteniyor (GitHub
  yıldızı, indirme sayısı, yaş vb. — ölçüt yazılı değil), kabul garanti değil → **emin değil**
  (kabul sonucu). Yayımlanmış sürüm var (v0.5.0), CI (GitHub Actions) var — iyi.
- **Önemli:** Sertifika SignPath Foundation adına çıkar; "Yayıncı" SignPath Foundation görünür.
  GitHub/NSIS kurulumunun SmartScreen uyarısını azaltır (itibar zamanla oluşur). **Store sürümüne
  gerek yok** (Microsoft imzalar). Başvuru adımları terms sayfasında listelenmiyor; "Apply"
  sayfasından yapılıyor: <https://signpath.org/> (içeriği çekilemedi → adımlar **emin değil**).
  Başvuru için hazırlık: README'de "Code signing policy" bölümü, SECURITY/ekip rolleri,
  release.yml'in SignPath eylemiyle imza adımı.
- Kaynaklar: <https://signpath.org/terms>, <https://signpath.io/product/open-source>.

## 5. Gumroad / Lemon Squeezy / Paddle → Türkiye (kısa)

- **Lemon Squeezy:** Banka ödemesi ülke listesinde **Türkiye var** (kesin). **Ama:** resmî
  sayfada banner: "no longer accepting new sign-ups and will shut down on March 31, 2027" ve
  Stripe Managed Payments öneriliyor (kesin). → Seçenek olarak **eleyin**.
  <https://docs.lemonsqueezy.com/help/getting-started/supported-countries>
- **Paddle:** "Çalışmadığı ülkeler" listesinde Türkiye **yok** (kesin: "works with software
  businesses anywhere … except the unsupported countries"). Satıcıya ödeme yöntemleri ve
  Türkiye'ye ödemenin kurallar/ücretleri doğrulanamadı; Paddle genelde şirket/doğrulama ister
  ve bireysel küçük satıcıyı kabul etmeyebilir → **emin değil**.
  <https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle>
- **Gumroad:** Banka ödemesi desteklenmiyorsa PayPal'a düşüyor (arama özeti); Türkiye'nin banka
  listesinde olup olmadığı doğrulanamadı, PayPal Türkiye'de kullanılamıyor → büyük olasılıkla
  sorunlu; Payoneer entegrasyonu için yardım makalesi var → **emin değil**.
  <https://gumroad.com/help/article/13-getting-paid> (içerik çekilemedi),
  <https://gumroad.com/help/article/223-payoneer-and-gumroad>

## Öneri (özet)

1. Önce **Microsoft Store (ücretsiz bireysel hesap)** — imzayı Microsoft atar, ücret yok, ödeme
   gerekirse Türkiye'ye havale var.
2. **itch.io** ücretsiz yayın; para toplanacaksa Payoneer.
3. GitHub/NSIS sürümü için **SignPath Foundation** başvurusunu dene (ücretsiz; kabul garanti değil).
4. Lemon Squeezy ele; Gumroad/Paddle ancak gerçekten ücretli satış kararı gelirse yeniden bak.

## Mağaza metni notları

- **Başka markalar yok (gerekçe):** Listeleme metinlerinde Apple, macOS, Dynamic Island, Spotify,
  Claude, Google gibi adlar **kullanılmadı**. Gerekçe: Store politikaları (Policy 10.1 "Distinctiveness
  and Accuracy of Metadata" ve fikrî mülkiyet maddeleri) başlıkta/metinde başkasının markasını
  yanıltıcı ya da izinsiz kullanmayı yasaklıyor (**emin değil**: madde numarası/ayrıntı çekilmedi;
  <https://learn.microsoft.com/en-us/windows/apps/publish/store-policies>); "Dynamic Island" Apple'ın
  tescilli adıdır, kendi terimimiz "ada" / "island". Windows, Wi-Fi, Bluetooth tanımlayıcı olarak
  kaçınılmaz ve serbestçe kullanıldı. Müzik servisi ve yapay zekâ kullanımı özellikleri adsız,
  genel ifadeyle ("desteklenen müzik hizmeti") anlatıldı; ürün adı yalnızca gizlilik politikasında
  (gerekli, bağlanılan hizmetin adı) geçiyor. README'de adlar var; mağazada istenirse "uyumlu hizmetler"
  satırı marka kurallarına bakılarak eklenebilir.
- **Store incelemesi riskleri (emin değil):** (1) görev çubuğunu değiştirme + `runFullTrust` gerekçe
  ister (`MSIX.md`'de yazılı); (2) "Yapay zekâ kullanımı" aracı başka bir uygulamanın kimlik
  dosyasını (`~/.claude/.credentials.json`) okuyor — Store incelemesi bunu sorabilir; gerekirse
  Store derlemesinde bu aracı kapatmak ya da açıkça isteğe bağlı/ayrı açıklamak düşünülmeli;
  (3) bildirim dinleme yeteneği gerekçe ister.
- Listeleme dil sınırları (Partner Center): kısa tanım ≤100, açıklama ≤10000, ≤20 özellik (≤200),
  ≤7 anahtar kelime — bunlar genel bilgi, **emin değil**; yüklerken doğrulanmalı.
- Diller: tr/en şu an arayüzde tam; zh/ja/ru/ko/es/de listeleri hazır ama ilgili çeviri (M2) bitmeden
  o dilde mağaza sayfası yayımlanmamalı (Store, listeleme dili ile uygulama dili tutarsızsa
  sorun çıkarabilir — **emin değil**).
