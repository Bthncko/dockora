import { useEffect, useState, type ReactNode } from "react";
import {
  commands,
  events,
  type Config,
  type FlyoutEasing,
  type FlyoutEnter,
  type FlyoutFill,
  type FlyoutMediaBackground,
  type FlyoutMonitor,
  type FlyoutPreset,
  type FlyoutProfileState,
  type FlyoutStyle,
  type FlyoutSysKind,
  type FlyoutsConfig,
  type NotifyPosition,
} from "../../lib/ipc";
import { useService } from "../../lib/useService";
import { Card, Row, Section, Segmented, Slider, Toggle } from "./controls";
import { ACTIVITY_TOGGLES, type ActivityId } from "../flyout/activities";
import { normStyle } from "../flyout/style";
import { IslandClipboard } from "./IslandClipboard";
import { IslandNotify } from "./IslandNotify";
import { NotifyPlacement } from "./NotifyPlacement";
import { FlyoutPreview } from "./FlyoutPreview";
import { EditingBar, ProfileList } from "./FlyoutProfiles";
import { patchFlyouts, setEditTarget, viewConfig } from "./flyoutEdit";
import { CustomCss, ShareStyle } from "./FlyoutShare";
import styles from "./Settings.module.css";
import { pct, t } from "../../lib/i18n";

type Flyouts = FlyoutsConfig;
type SectionKey = "media" | "nextUp" | "lockKeys" | "volume" | "brightness";
/** Kendi konumu olabilen kartlar. */
type PlacedKey = "media" | "lockKeys" | "volume" | "brightness" | "system";
/** Ekranda kalma süresi ayarlanabilen bölümler. */
type TimedKey = SectionKey | "system";

const patch = patchFlyouts;

/** Canlı etkinliğin ayardaki adı ve açıklaması. */
function activityTexts(id: ActivityId): { label: string; hint: string } {
  switch (id) {
    case "timer":
      return {
        label: t("Zamanlayıcı ve pomodoro"),
        hint: t(
          "Kalan süre hapta akar; bitince hap kısa süre titreyip büyür. Üzerine gelince duraklat, +1 dk ve sıfırla düğmeleri açılır; pomodoro molasında hap yeşile döner.",
        ),
      };
    case "stopwatch":
      return {
        label: t("Kronometre"),
        hint: t("Geçen süre hapta akar; üzerine gelince duraklat ve sıfırla düğmeleri açılır."),
      };
    case "claude":
      return {
        label: t("Claude çalışırken yengeci göster"),
        hint: t(
          "Claude Code bu bilgisayarda çalışırken (kayıt dosyası son birkaç saniyede yazılmışsa) hapta yengeç oynar. Üzerine gelince ne üzerinde çalıştığı ve oturum kullanımı açılır.",
        ),
      };
    case "music":
      return {
        label: t("Çalan müziği hapta göster"),
        hint: t(
          "Boştayken küçük kapak ve dalga görünür. Üzerine gelince ya da tıklayınca medya kontrolleri açılır. Birden çok etkinlik varsa en çok ikisi hapın iki yarısında, kalanlar açılınca görünür.",
        ),
      };
    case "privacy":
      return {
        label: t("Mikrofon ve kamera noktaları"),
        hint: t(
          "Bir uygulama mikrofonu ya da kamerayı kullanırken hapın kenarında turuncu (mikrofon) ya da yeşil (kamera) nokta yanar; üzerine gelince hangi uygulama olduğu görünür. Windows'un izin kayıtlarından salt okunur algılanır.",
        ),
      };
    case "capture":
      return {
        label: t("Ekran yakalama noktası"),
        hint: t(
          "Bir uygulama ekranı yakalarken (Ekran Alıntısı Aracı kaydı, Discord ekran paylaşımı gibi) hapın kenarında kırmızı nokta yanar; üzerine gelince uygulama ve süre görünür. Her kayıt aracı algılanamaz.",
        ),
      };
    case "charging":
      return {
        label: t("Şarj animasyonu"),
        hint: t(
          "Şarj takılınca hapta birkaç saniye yeşil dolum animasyonu ve pil yüzdesi görünür; şarj olurken üzerine gelince de pil satırı açılır.",
        ),
      };
    case "downloads":
      return {
        label: t("İndirme ilerlemesi"),
        hint: t(
          'İndirilenler klasörüne inen dosyalar (Firefox, Chrome, Edge) sürerken hapta halka ve hız görünür; bitince "İndirildi" ve dosya adı belirir, üzerine gelince Aç ve Klasörde göster düğmeleri açılır. Tarayıcılar toplam boyutu dosyada yazmadığı için ilerleme çoğu zaman belirsizdir.',
        ),
      };
    case "calendar":
      return {
        label: t("Yaklaşan toplantı"),
        hint: t(
          'Saat aracına eklediğin takvim (ICS) abonelikleri okunur. Toplantıya birkaç dakika kala hapta geri sayım akar, başlayınca kısa süre "Şimdi" yazar; açıklamada ya da konumda Meet, Zoom veya Teams bağlantısı varsa üzerine gelince "Katıl" düğmesi çıkar. Tüm gün etkinlikleri sayılmaz.',
        ),
      };
    case "shelf":
      return {
        label: t("Sürükle-bırak rafı"),
        hint: t(
          "Adaya sürüklediğin dosyalar geçici rafta durur (yalnızca yolları saklanır; dosyalar kopyalanmaz, taşınmaz). Küçük resimden Gezgin'e ya da başka bir uygulamaya sürükleyerek kopyalayabilir, Kopyala ile panoya alabilir, Klasörde göster ya da Rafı temizle diyebilirsin. Raf doluyken hapta öğe sayısı görünür. Yalnızca dosyalar eklenir (metin ve resim sürüklemesi desteklenmez); Telefona gönder henüz yok.",
        ),
      };
    case "clipboard":
      return {
        label: t("Pano geçmişi"),
        hint: t(
          "Kopyaladığın son 20 öğe (metin, resim, dosya listesi) bellekte tutulur; hapın üzerine gelince listelenir, tıklayınca panoya geri konur. Parola yöneticilerinin işaretlediği içerik asla kaydedilmez. Gizlilik için varsayılan kapalıdır; kapatınca geçmiş silinir.",
        ),
      };
    case "rain":
      return {
        label: t("Yağmur uyarısı"),
        hint: t(
          'Yağış önümüzdeki 15–60 dakika içinde başlayacaksa hapta bulut ve "15 dk sonra yağmur" görünür; üzerine gelince başlangıç saati, şiddet ve 2 saatlik yağış çubukları açılır. Hava durumu aracının konumu ve sunucusu (Open-Meteo) kullanılır; yaklaşık 10 dakikada bir tahmin çekilir. Zaten yağıyorsa uyarılmaz; aynı yağış günde bir kez bildirilir.',
        ),
      };
    case "lyrics":
      return {
        label: t("Canlı şarkı sözleri"),
        hint: t(
          "Müzik çalarken şarkının zaman damgalı sözü LRCLIB'den (lrclib.net) çekilir; hapta o anki satır akar, üzerine gelince önceki ve sonraki satırlar görünür. Şarkı adı, sanatçı, albüm ve süre üçüncü taraf sunucuya gönderilir; bu yüzden varsayılan kapalıdır. Söz bulunamazsa hiçbir şey gösterilmez. Sözler bellekte tutulur, diske yazılmaz.",
        ),
      };
  }
}

/** Dynamic Island kipi: kartlar ekran kenarındaki tek bir hapta. */
function IslandCard({ f }: { f: Flyouts }) {
  const isl = f.island;
  const off = !f.enabled || !isl.enabled;
  const set = (change: Partial<Flyouts["island"]>) =>
    patch((x) => ({ ...x, island: { ...x.island, ...change } }));
  return (
    <>
      <h3 className={styles.subTitle}>{t("Dynamic Island")}</h3>
      <Card>
        <Row
          label={t("Island kipini aç")}
          hint={t(
            "Kartlar ekran kenarındaki tek bir hapta gösterilir: boşta küçük durur, olay gelince ya da üzerine gelince kartın boyuna genişler. Hap opaktır (cam efekti kullanılmaz); tam ekran uygulamada gizlenir.",
          )}
        >
          <Toggle
            label={t("Island kipini aç")}
            checked={isl.enabled}
            disabled={!f.enabled}
            onChange={(enabled) => set({ enabled })}
          />
        </Row>
        <Row
          label={t("Boşta görünüm")}
          hint={t("Boşta hap hep görünür ya da olay gelene dek saklanır.")}
        >
          <Segmented<Flyouts["island"]["idle"]>
            label={t("Boşta görünüm")}
            value={isl.idle}
            options={[
              { value: "pill", label: t("Küçük hap") },
              { value: "hidden", label: t("Görünmez") },
            ]}
            onChange={(idle) => set({ idle })}
          />
        </Row>
        <Row label={t("Hapın yeri")} hint={t("Hap her zaman ana ekranda durur.")}>
          <Segmented<Flyouts["island"]["position"]>
            label={t("Hapın yeri")}
            value={isl.position}
            options={[
              { value: "top", label: t("Ekranın üstü") },
              { value: "aboveDock", label: t("Dock'un üstü") },
            ]}
            onChange={(position) => set({ position })}
          />
        </Row>
      </Card>
      <h3 className={styles.subTitle}>{t("Canlı etkinlikler")}</h3>
      <Card>
        {ACTIVITY_TOGGLES.map(({ id, key }) => {
          const { label, hint } = activityTexts(id);
          return (
            <Row key={id} label={label} hint={hint}>
              <Toggle
                label={label}
                checked={isl[key] as boolean}
                disabled={off || isl.idle === "hidden"}
                onChange={(v) => set({ [key]: v })}
              />
            </Row>
          );
        })}
        <Row
          label={t("Rafı yeniden başlatınca koru")}
          hint={t(
            "Açıksa raftaki dosya yolları uygulama yeniden başlayınca da durur (yalnızca yollar, ayar klasöründeki ayrı bir dosyada). Kapalıyken raf uygulama kapanınca boşalır.",
          )}
        >
          <Toggle
            label={t("Rafı yeniden başlatınca koru")}
            checked={isl.shelfKeep}
            disabled={off || isl.idle === "hidden" || !isl.liveShelf}
            onChange={(shelfKeep) => set({ shelfKeep })}
          />
        </Row>
        <IslandClipboard isl={isl} off={off} set={set} />
        <Row
          label={t("Pomodoro odak süresi")}
          hint={t("Odak bitince mola, mola bitince yeni tur kendiliğinden başlar.")}
        >
          <Slider
            label={t("Pomodoro odak süresi")}
            min={5}
            max={90}
            step={5}
            value={isl.pomodoroFocusMin}
            format={(v) => `${v} ${t("dk")}`}
            disabled={off || !isl.liveTimer}
            onChange={(pomodoroFocusMin) => set({ pomodoroFocusMin })}
          />
        </Row>
        <Row label={t("Pomodoro mola süresi")}>
          <Slider
            label={t("Pomodoro mola süresi")}
            min={1}
            max={30}
            value={isl.pomodoroBreakMin}
            format={(v) => `${v} ${t("dk")}`}
            disabled={off || !isl.liveTimer}
            onChange={(pomodoroBreakMin) => set({ pomodoroBreakMin })}
          />
        </Row>
        <Row
          label={t("Toplantı geri sayımı")}
          hint={t("Toplantı başlamadan bu kadar önce hapta geri sayım görünür.")}
        >
          <Slider
            label={t("Toplantı geri sayımı")}
            min={1}
            max={15}
            value={isl.calendarLeadMin}
            format={(v) => `${v} ${t("dk")}`}
            disabled={off || !isl.liveCalendar}
            onChange={(calendarLeadMin) => set({ calendarLeadMin })}
          />
        </Row>
      </Card>
      <h3 className={styles.subTitle}>{t("Bildirimler ve oyun modu")}</h3>
      <Card>
        <IslandNotify isl={isl} off={off} set={set} />
      </Card>
    </>
  );
}

/** Bir bölümün tek anahtarı. */
function Opt<S extends SectionKey>({
  f,
  section,
  field,
  label,
  hint,
  off,
}: {
  f: Flyouts;
  section: S;
  field: {
    [K in keyof Flyouts[S]]: Flyouts[S][K] extends boolean ? K : never;
  }[keyof Flyouts[S]];
  label: string;
  hint?: string;
  off: boolean;
}) {
  const value = f[section][field] as boolean;
  return (
    <Row label={label} hint={hint}>
      <Toggle
        label={label}
        checked={value}
        disabled={off}
        onChange={(v) => patch((x) => ({ ...x, [section]: { ...x[section], [field]: v } }))}
      />
    </Row>
  );
}

const seconds = (ms: number) => `${Math.round(ms / 10) / 100} ${t("sn")}`;

function Duration({
  f,
  section,
  off,
  disabled,
}: {
  f: Flyouts;
  section: TimedKey;
  off: boolean;
  disabled?: boolean;
}) {
  const label = t("Ekranda kalma süresi");
  return (
    <Row label={label} hint={t("Son etkileşimden sonra kart bu kadar açık kalır.")}>
      <Slider
        label={label}
        min={500}
        max={10000}
        step={250}
        value={f[section].durationMs}
        format={seconds}
        disabled={off || disabled}
        onChange={(durationMs) =>
          patch((x) => ({ ...x, [section]: { ...x[section], durationMs } }), 120)
        }
      />
    </Row>
  );
}

function SectionCard({
  title,
  enabledLabel,
  enabledHint,
  f,
  section,
  children,
}: {
  title: string;
  enabledLabel: string;
  enabledHint: string;
  f: Flyouts;
  section: SectionKey;
  children: (off: boolean) => ReactNode;
}) {
  const on = f[section].enabled;
  const off = !f.enabled || !on;
  return (
    <>
      <h3 className={styles.subTitle}>{title}</h3>
      <Card>
        <Row label={enabledLabel} hint={enabledHint}>
          <Toggle
            label={enabledLabel}
            checked={on}
            disabled={!f.enabled}
            onChange={(v) => patch((x) => ({ ...x, [section]: { ...x[section], enabled: v } }))}
          />
        </Row>
        {children(off)}
      </Card>
    </>
  );
}

const setStyle = (change: Partial<FlyoutStyle>, delay = 0) =>
  patch((x) => ({ ...x, style: { ...x.style, ...change } }), delay);

function ColorPick({
  value,
  label,
  disabled,
  onChange,
}: {
  value: string;
  label: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label
      className={styles.customColor}
      style={{ background: value, opacity: disabled ? 0.4 : 1 }}
      title={label}
    >
      <input
        type="color"
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </label>
  );
}

/** Ayarlar → Göstergeler → Görünüm: hazır stil, ölçek, dolgu, animasyon. */
function Look({ f }: { f: Flyouts }) {
  const st = normStyle(f.style);
  const dis = !f.enabled;
  const percent = (v: number) => pct(Math.round(v * 100));
  const fillLabel = t("Çubuk dolgusu");
  return (
    <>
      <h3 className={styles.subTitle}>{t("Görünüm")}</h3>
      <Card>
        <Row
          label={t("Stil")}
          hint={t(
            "Ses, parlaklık ve kilit kartlarının biçimi. Dikey stil, ayrı konum seçmedikçe bu kartları ekranın sağ kenarının ortasına koyar.",
          )}
        >
          <Segmented<FlyoutPreset>
            label={t("Stil")}
            value={st.preset}
            options={[
              { value: "apple", label: "Apple" },
              { value: "fluent", label: "Fluent" },
              { value: "minimal", label: "Minimal" },
              { value: "segmented", label: t("Dilimli") },
              { value: "ring", label: t("Halka") },
              { value: "vertical", label: t("Dikey") },
            ]}
            onChange={(preset) => setStyle({ preset })}
          />
        </Row>
        <Row label={t("Kart boyutu")} hint={t("Kartların ölçeği.")}>
          <Slider
            label={t("Kart boyutu")}
            min={0.8}
            max={1.4}
            step={0.05}
            value={st.scale}
            format={(v) => `${v.toFixed(2)}x`}
            disabled={dis}
            onChange={(scale) => setStyle({ scale }, 120)}
          />
        </Row>
        <Row label={t("Köşe yuvarlaklığı")} hint={t("Sağdaki uçta tam hap, solda keskin köşe.")}>
          <Slider
            label={t("Köşe yuvarlaklığı")}
            min={0}
            max={1}
            step={0.05}
            value={st.radius}
            format={percent}
            disabled={dis}
            onChange={(radius) => setStyle({ radius }, 120)}
          />
        </Row>
        <Row label={t("Cam yoğunluğu")} hint={t("Kart zemininin ne kadar belirgin olacağı.")}>
          <Slider
            label={t("Cam yoğunluğu")}
            min={0.2}
            max={1}
            step={0.05}
            value={st.glassOpacity}
            format={percent}
            disabled={dis}
            onChange={(glassOpacity) => setStyle({ glassOpacity }, 120)}
          />
        </Row>
        <Row label={fillLabel} hint={t("Dolu kısmın rengi.")}>
          <Segmented<FlyoutFill>
            label={fillLabel}
            value={st.fill}
            options={[
              { value: "white", label: t("Beyaz") },
              { value: "accent", label: t("Vurgu") },
              { value: "album", label: t("Albüm") },
              { value: "custom", label: t("Renk") },
              { value: "gradient", label: t("Geçiş") },
            ]}
            onChange={(fill) => setStyle({ fill })}
          />
          {(st.fill === "custom" || st.fill === "gradient") && (
            <ColorPick
              value={st.fillColor}
              label={t("Renk")}
              disabled={dis}
              onChange={(fillColor) => setStyle({ fillColor }, 120)}
            />
          )}
          {st.fill === "gradient" && (
            <ColorPick
              value={st.fillColor2}
              label={t("İkinci renk")}
              disabled={dis}
              onChange={(fillColor2) => setStyle({ fillColor2 }, 120)}
            />
          )}
        </Row>
        <Row label={t("Simgeyi göster")} hint={t("Çubuktaki ve kilit kartındaki simge.")}>
          <Toggle
            label={t("Simgeyi göster")}
            checked={st.showIcon}
            disabled={dis}
            onChange={(showIcon) => setStyle({ showIcon })}
          />
        </Row>
        <Row label={t("Değeri göster")} hint={t("Yüzde ya da tuşun durumu.")}>
          <Toggle
            label={t("Değeri göster")}
            checked={st.showValue}
            disabled={dis}
            onChange={(showValue) => setStyle({ showValue })}
          />
        </Row>
        <Row label={t("Giriş yönü")} hint={t("Kapanırken aynı yoldan geri döner.")}>
          <Segmented<FlyoutEnter>
            label={t("Giriş yönü")}
            value={st.enter}
            options={[
              { value: "rise", label: t("Kayarak") },
              { value: "side", label: t("Yandan") },
              { value: "grow", label: t("Büyüyerek") },
              { value: "fade", label: t("Solarak") },
            ]}
            onChange={(enter) => setStyle({ enter })}
          />
        </Row>
        <Row
          label={t("Yay esnekliği")}
          hint={t("Yaylı eğride kartın oturmadan önce ne kadar taşacağı.")}
        >
          <Slider
            label={t("Yay esnekliği")}
            min={0}
            max={1}
            step={0.05}
            value={st.bounce}
            format={percent}
            disabled={dis || f.easing !== "spring"}
            onChange={(bounce) => setStyle({ bounce }, 120)}
          />
        </Row>
        <Row
          label={t("Fare üstündeyken açık kalsın")}
          hint={t("İmleç kartın üstündeyken süre işlemez.")}
        >
          <Toggle
            label={t("Fare üstündeyken açık kalsın")}
            checked={st.holdOnHover}
            disabled={dis}
            onChange={(holdOnHover) => setStyle({ holdOnHover })}
          />
        </Row>
      </Card>
    </>
  );
}

/** Kartın kendi konumu: açılınca genel konumdan başlar, kapanınca silinir. */
function OwnPlacementToggle({ f, section, off }: { f: Flyouts; section: PlacedKey; off: boolean }) {
  const label = t("Konumu ayrı ayarla");
  return (
    <Row label={label} hint={t("Kapalıyken genel gösterge konumu kullanılır.")}>
      <Toggle
        label={label}
        checked={!!f[section].placement}
        disabled={off}
        onChange={(on) =>
          patch((x) => {
            const next = { ...x[section] };
            if (on) next.placement = { ...x.placement };
            else delete next.placement;
            return { ...x, [section]: next };
          })
        }
      />
    </Row>
  );
}

function OwnPlacement({
  config,
  section,
  name,
  card,
}: {
  config: Config;
  section: PlacedKey;
  name: string;
  card: { w: number; h: number };
}) {
  const f = config.flyouts;
  const value: NotifyPosition | undefined = f[section].placement;
  if (!value) return null;
  return (
    <NotifyPlacement
      config={config}
      value={value}
      onChange={(placement, delay) =>
        patch((x) => ({ ...x, [section]: { ...x[section], placement } }), delay)
      }
      disabled={!f.enabled || (section !== "system" && !f[section].enabled)}
      title={t("Konum: {name}", { name })}
      card={card}
      cardLabel={name}
      hint={t(
        "Kartı sürükle ya da ekranda bir yere tıkla: en yakın köşeye ya da kenarın ortasına oturur.",
      )}
    />
  );
}

function AppFilter({ f }: { f: Flyouts }) {
  const { mode, apps } = f.appFilter;
  const [text, setText] = useState("");
  const media = useService(commands.getMedia, events.media);
  const current = media?.sourceApp;
  const suggestion = current && !apps.includes(current) ? current : null;
  const off = !f.enabled;

  const setFilter = (change: (a: Flyouts["appFilter"]) => Flyouts["appFilter"]) =>
    patch((x) => ({ ...x, appFilter: change(x.appFilter) }));
  const add = (id: string) => {
    const v = id.trim();
    if (!v || apps.some((a) => a.toLowerCase() === v.toLowerCase())) return;
    setFilter((a) => ({ ...a, apps: [...a.apps, v] }));
    setText("");
  };

  return (
    <>
      <Row
        label={t("Uygulama süzgeci")}
        hint={t(
          "Medya kartı yalnızca seçtiğin oynatıcılar için (izin ver) ya da onlar dışında (engelle) görünür.",
        )}
      >
        <Segmented<Flyouts["appFilter"]["mode"]>
          label={t("Uygulama süzgeci")}
          value={mode}
          options={[
            { value: "off", label: t("Kapalı") },
            { value: "allow", label: t("İzin ver") },
            { value: "block", label: t("Engelle") },
          ]}
          onChange={(m) => setFilter((a) => ({ ...a, mode: m }))}
        />
      </Row>
      {mode !== "off" && (
        <>
          <div className={styles.urlList}>
            {apps.length === 0 && <p className={styles.listEmpty}>{t("Liste boş.")}</p>}
            {apps.map((a) => (
              <div key={a} className={styles.urlItem}>
                <span className={styles.urlText}>{a}</span>
                <button
                  type="button"
                  className={styles.button}
                  disabled={off}
                  onClick={() => setFilter((x) => ({ ...x, apps: x.apps.filter((v) => v !== a) }))}
                >
                  {t("Kaldır")}
                </button>
              </div>
            ))}
          </div>
          <div className={styles.addRow}>
            <input
              className={styles.input}
              value={text}
              disabled={off}
              placeholder={t("Oynatıcı kimliği (ör. Spotify.exe)")}
              aria-label={t("Oynatıcı kimliği (ör. Spotify.exe)")}
              onChange={(e) => setText(e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && add(text)}
            />
            <button
              type="button"
              className={styles.button}
              disabled={off || !text.trim()}
              onClick={() => add(text)}
            >
              {t("Ekle")}
            </button>
          </div>
          {suggestion && (
            <Row label={suggestion} hint={t("Şu an çalan oynatıcı")}>
              <button
                type="button"
                className={styles.button}
                disabled={off}
                onClick={() => add(suggestion)}
              >
                {t("Ekle")}
              </button>
            </Row>
          )}
        </>
      )}
    </>
  );
}

/** Sistem olayı kartları: tür başına açma anahtarı; algılayıcı yalnızca açıkken çalışır. */
function sysRows(): { kind: FlyoutSysKind; label: string; hint: string }[] {
  return [
    {
      kind: "mic",
      label: t("Mikrofon"),
      hint: t("Varsayılan mikrofon sessize alınınca ya da açılınca."),
    },
    {
      kind: "power",
      label: t("Şarj ve pil"),
      hint: t("Şarj takılınca ya da çıkarılınca; pil %20 ve %10'a düşünce."),
    },
    {
      kind: "bluetooth",
      label: t("Bluetooth ses aygıtı"),
      hint: t("Kulaklık gibi bir ses aygıtı bağlanınca ya da ayrılınca."),
    },
    {
      kind: "network",
      label: t("İnternet bağlantısı"),
      hint: t("İnternet koptuğunda ve geri geldiğinde."),
    },
    {
      kind: "camera",
      label: t("Kamera kullanımı"),
      hint: t("Bir uygulama kamerayı kullanmaya başlayınca ya da bırakınca."),
    },
    {
      kind: "keyboardLayout",
      label: t("Giriş dili"),
      hint: t("Klavye dili (TR / EN) değişince."),
    },
    {
      kind: "screenshot",
      label: t("Ekran görüntüsü"),
      hint: t("Ekran Görüntüleri klasörüne yeni bir dosya kaydedilince."),
    },
    {
      kind: "usb",
      label: t("USB depolama"),
      hint: t("Flash bellek ya da harici disk takılınca ya da çıkarılınca."),
    },
  ];
}

function SystemEvents({ f }: { f: Flyouts }) {
  const off = !f.enabled;
  return (
    <>
      <h3 className={styles.subTitle}>{t("Sistem olayları")}</h3>
      <Card>
        <OwnPlacementToggle f={f} section="system" off={off} />
        <Duration f={f} section="system" off={off} />
        {sysRows().map(({ kind, label, hint }) => (
          <Row key={kind} label={label} hint={hint}>
            <Toggle
              label={label}
              checked={f.system[kind]}
              disabled={off}
              onChange={(v) => patch((x) => ({ ...x, system: { ...x.system, [kind]: v } }))}
            />
          </Row>
        ))}
      </Card>
    </>
  );
}

export function Flyouts({ config: base }: { config: Config }) {
  const [editId, setEditId] = useState<string | null>(null);
  const profile = useService<FlyoutProfileState>(commands.flyoutProfileState, events.flyoutProfile);
  // Profil düzenlenirken ekranda "Varsayılan + bindirme" görünür; yazılan yalnızca bindirmedir.
  const edit = base.flyouts.profiles.some((p) => p.id === editId) ? editId : null;
  setEditTarget(edit);
  const onEdit = (id: string | null) => {
    setEditTarget(id);
    setEditId(id);
  };
  useEffect(() => () => setEditTarget(null), []);
  const config = viewConfig(base, edit);
  const f = config.flyouts;
  const master = f.enabled;
  const dis = !master;

  return (
    <Section
      title={t("Göstergeler")}
      intro={t(
        "Medya, ses, parlaklık, tuş ve sistem durumu değişince ekranda beliren kartlar. FluentFlyout gibi benzer bir uygulama aynı anda çalışıyorsa her ikisi de kart gösterir; birini kapat.",
      )}
    >
      <EditingBar config={base} active={profile?.active ?? null} editId={edit} onEdit={onEdit} />
      <FlyoutPreview config={config} />

      <Card>
        <Row label={t("Göstergeleri aç")} hint={t("Kapalıyken aşağıdaki hiçbir kart görünmez.")}>
          <Toggle
            label={t("Göstergeleri aç")}
            checked={master}
            onChange={(enabled) => patch((x) => ({ ...x, enabled }))}
          />
        </Row>
        <Row label={t("Gösterilecek ekran")} hint={t("Kartların çıkacağı monitör.")}>
          <Segmented<FlyoutMonitor>
            label={t("Gösterilecek ekran")}
            value={f.monitor}
            options={[
              { value: "primary", label: t("Ana ekran") },
              { value: "cursor", label: t("İmlecin olduğu ekran") },
              { value: "focused", label: t("Odaktaki pencerenin ekranı") },
            ]}
            onChange={(monitor) => patch((x) => ({ ...x, monitor }))}
          />
        </Row>
        <Row
          label={t("Tam ekran oyunda/videoda gösterme")}
          hint={t("Tam ekran uygulama açıkken kartlar bastırılır.")}
        >
          <Toggle
            label={t("Tam ekran oyunda/videoda gösterme")}
            checked={f.hideInFullscreen}
            disabled={dis}
            onChange={(hideInFullscreen) => patch((x) => ({ ...x, hideInFullscreen }))}
          />
        </Row>
        <Row label={t("Animasyon hızı")} hint={t("Kartların açılış ve kapanış hızı.")}>
          <Segmented<string>
            label={t("Animasyon hızı")}
            value={String(f.animationSpeed)}
            options={[
              { value: "0", label: t("Kapalı") },
              { value: "0.5", label: "0.5x" },
              { value: "1", label: "1x" },
              { value: "1.5", label: "1.5x" },
              { value: "2", label: "2x" },
              { value: "3", label: "3x" },
            ]}
            onChange={(v) => patch((x) => ({ ...x, animationSpeed: Number(v) }))}
          />
        </Row>
        <Row label={t("Animasyon eğrisi")} hint={t("Hareketin hızlanıp yavaşlama biçimi.")}>
          <Segmented<FlyoutEasing>
            label={t("Animasyon eğrisi")}
            value={f.easing}
            options={[
              { value: "spring", label: t("Yaylı") },
              { value: "linear", label: t("Doğrusal") },
              { value: "sine", label: t("Sinüs") },
              { value: "quad", label: t("Karesel") },
              { value: "cubic", label: t("Kübik") },
            ]}
            onChange={(easing) => patch((x) => ({ ...x, easing }))}
          />
        </Row>
        <Row
          label={t("Albüm kapağının rengini kullan")}
          hint={t("Vurgu rengi çalan parçanın kapağından alınır.")}
        >
          <Toggle
            label={t("Albüm kapağının rengini kullan")}
            checked={f.albumAccent}
            disabled={dis}
            onChange={(albumAccent) => patch((x) => ({ ...x, albumAccent }))}
          />
        </Row>
        <Row label={t("Cam efekti")} hint={t("Kart arka planı yarı saydam, bulanık cam olur.")}>
          <Toggle
            label={t("Cam efekti")}
            checked={f.glass}
            disabled={dis}
            onChange={(glass) => patch((x) => ({ ...x, glass }))}
          />
        </Row>
        <AppFilter f={f} />
      </Card>

      <IslandCard f={f} />

      <ProfileList config={base} active={profile?.active ?? null} editId={edit} onEdit={onEdit} />

      <Look f={f} />
      <CustomCss config={config} />
      <ShareStyle config={config} />

      <NotifyPlacement
        config={config}
        value={f.placement}
        onChange={(placement, delay) => patch((x) => ({ ...x, placement }), delay)}
        disabled={dis}
        title={t("Göstergelerin konumu")}
        card={{ w: 380, h: 120 }}
        cardLabel={t("Gösterge kartı")}
        hint={
          dis
            ? t("Göstergeleri yukarıdan açınca buradan yerini seçebilirsin.")
            : t(
                "Kartı sürükle ya da ekranda bir yere tıkla: en yakın köşeye ya da kenarın ortasına oturur. Altta olunca uzaklık dock'un üstünden ölçülür.",
              )
        }
      />

      <SectionCard
        title={t("Medya kartı")}
        enabledLabel={t("Medya kartını göster")}
        enabledHint={t("Parça değişince ya da medya tuşuna basınca çalan parçayı gösterir.")}
        f={f}
        section="media"
      >
        {(off) => (
          <>
            <OwnPlacementToggle f={f} section="media" off={off} />
            <Opt
              f={f}
              off={off}
              section="media"
              field="alwaysShow"
              label={t("Kapatana kadar açık kalsın")}
              hint={t("Süre dolunca kapanmaz; kartı sen kapatırsın.")}
            />
            <Duration f={f} section="media" off={off} disabled={f.media.alwaysShow} />
            <Opt
              f={f}
              off={off}
              section="media"
              field="compact"
              label={t("Kompakt görünüm")}
              hint={t("Daha küçük, tek satırlık kart.")}
            />
            <Opt f={f} off={off} section="media" field="centerText" label={t("Metni ortala")} />
            <Opt
              f={f}
              off={off}
              section="media"
              field="showPlayer"
              label={t("Oynatıcı düğmeleri")}
              hint={t("Önceki, oynat/duraklat ve sonraki.")}
            />
            <Opt f={f} off={off} section="media" field="showRepeat" label={t("Tekrar düğmesi")} />
            <Opt
              f={f}
              off={off}
              section="media"
              field="showShuffle"
              label={t("Karıştır düğmesi")}
            />
            <Opt f={f} off={off} section="media" field="showSeekbar" label={t("İlerleme çubuğu")} />
            <Row label={t("Arka plan")} hint={t("Kartın arkasındaki albüm kapağı efekti.")}>
              <Segmented<FlyoutMediaBackground>
                label={t("Arka plan")}
                value={f.media.background}
                options={[
                  { value: "none", label: t("Yok") },
                  { value: "coverGlow", label: t("Kapak parıltısı") },
                  { value: "risingGlow", label: t("Yükselen parıltı") },
                  { value: "blur", label: t("Bulanık") },
                ]}
                onChange={(background) =>
                  patch((x) => ({ ...x, media: { ...x.media, background } }))
                }
              />
            </Row>
            <Opt
              f={f}
              off={off}
              section="media"
              field="excludeVolumeKeys"
              label={t("Ses tuşlarında gösterme")}
              hint={t("Ses tuşları medya kartını açmaz.")}
            />
            <Opt
              f={f}
              off={off}
              section="media"
              field="pauseOthers"
              label={t("Yeni medya başlayınca diğerlerini duraklat")}
              hint={t("Bir oynatıcı çalmaya başlayınca diğerleri duraklatılır.")}
            />
          </>
        )}
      </SectionCard>
      <OwnPlacement
        config={config}
        section="media"
        name={t("Medya kartı")}
        card={{ w: 348, h: 150 }}
      />

      <SectionCard
        title={t("Sıradaki parça")}
        enabledLabel={t("Sıradaki parçayı göster")}
        enabledHint={t("Parça bitmeden önce sıradaki parçayı haber verir.")}
        f={f}
        section="nextUp"
      >
        {(off) => <Duration f={f} section="nextUp" off={off} />}
      </SectionCard>

      <SectionCard
        title={t("Kilit tuşları")}
        enabledLabel={t("Kilit tuşlarını göster")}
        enabledHint={t("Caps Lock gibi tuşlar açılıp kapanınca durumu gösterir.")}
        f={f}
        section="lockKeys"
      >
        {(off) => (
          <>
            <OwnPlacementToggle f={f} section="lockKeys" off={off} />
            <Duration f={f} section="lockKeys" off={off} />
            <Opt f={f} off={off} section="lockKeys" field="caps" label="Caps Lock" />
            <Opt f={f} off={off} section="lockKeys" field="num" label="Num Lock" />
            <Opt f={f} off={off} section="lockKeys" field="scroll" label="Scroll Lock" />
            <Opt f={f} off={off} section="lockKeys" field="insert" label="Insert" />
            <Opt
              f={f}
              off={off}
              section="lockKeys"
              field="touchpad"
              label={t("Dokunmatik yüzey")}
            />
            <Opt
              f={f}
              off={off}
              section="lockKeys"
              field="bold"
              label={t("Kalın yazı")}
              hint={t("Kart metni kalın yazılır.")}
            />
            <Opt
              f={f}
              off={off}
              section="lockKeys"
              field="animated"
              label={t("Animasyonlu simge")}
            />
          </>
        )}
      </SectionCard>
      <OwnPlacement
        config={config}
        section="lockKeys"
        name={t("Kilit tuşları")}
        card={{ w: 180, h: 50 }}
      />

      <SectionCard
        title={t("Ses")}
        enabledLabel={t("Windows ses göstergesinin yerine geçsin")}
        enabledHint={t("Ses tuşlarında Windows'un kendi göstergesi yerine bu kart çıkar.")}
        f={f}
        section="volume"
      >
        {(off) => (
          <>
            <OwnPlacementToggle f={f} section="volume" off={off} />
            <Duration f={f} section="volume" off={off} />
            <Opt
              f={f}
              off={off}
              section="volume"
              field="aboveMedia"
              label={t("Medya kartının üstünde")}
              hint={t("İkisi birlikte açıksa ses kartı medya kartının üstüne gelir.")}
            />
            <Opt
              f={f}
              off={off}
              section="volume"
              field="mixer"
              label={t("Uygulama ses karıştırıcısı")}
              hint={t("Uygulamaların ses düzeyleri de listelenir.")}
            />
            <Opt
              f={f}
              off={off}
              section="volume"
              field="highlightActive"
              label={t("Etkin uygulamayı vurgula")}
            />
          </>
        )}
      </SectionCard>
      <OwnPlacement config={config} section="volume" name={t("Ses")} card={{ w: 300, h: 50 }} />

      <SectionCard
        title={t("Parlaklık")}
        enabledLabel={t("Parlaklık kartını göster")}
        enabledHint={t("Ekran parlaklığı değişince düzeyi gösterir.")}
        f={f}
        section="brightness"
      >
        {(off) => (
          <>
            <OwnPlacementToggle f={f} section="brightness" off={off} />
            <Duration f={f} section="brightness" off={off} />
          </>
        )}
      </SectionCard>
      <OwnPlacement
        config={config}
        section="brightness"
        name={t("Parlaklık")}
        card={{ w: 300, h: 50 }}
      />

      <SystemEvents f={f} />
      <OwnPlacement
        config={config}
        section="system"
        name={t("Sistem olayları")}
        card={{ w: 260, h: 50 }}
      />
    </Section>
  );
}
