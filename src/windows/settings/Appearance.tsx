import { useState } from "react";
import { type Config, type DockConfig, type DockPreset } from "../../lib/ipc";
import { updateConfig } from "../../lib/store";
import { DEFAULT_DOCK, FALLBACK_ACCENT } from "../../lib/theme";
import { useAccentSource } from "../../lib/themeEnv";
import { CSS_MAX, GRADIENT_PRESETS, applyPreset, applyPresetLook, dockCss } from "../dock/style";
import { Card, Row, Section, Segmented, Slider, Toggle } from "./controls";
import { DockEditorCard, DockShare } from "./DockEditor";
import { useDockEdit, type DockEdit } from "./dockEdit";
import styles from "./Settings.module.css";
import { pct, t } from "../../lib/i18n";

type Theme = Config["theme"];

// src-tauri/src/config.rs → Theme::default ve tokens.css ile aynı. Dock ayrı
// ayarlanır (`theme.dock`): "Varsayılana dön" ona dokunmaz.
const DEFAULT_THEME: Omit<Theme, "dock"> = {
  accent: "#3b9eff",
  opacity: 0.85,
  radius: 16,
  glass: "wallpaper",
  scale: 1,
  font: "inter",
  reduceMotion: "system",
  mode: "dark",
  lightFrom: "07:00",
  lightTo: "19:00",
};

const SWATCHES = [
  "#3b9eff",
  "#6aa8ff",
  "#8b7cff",
  "#ff7ab6",
  "#ff8f5a",
  "#f5c451",
  "#5fd38d",
  "#4fd1c5",
  "#e6e6e6",
];

/** Kaydırıcılar diske her harekette yazmasın; dock yine de akıcı güncellenir. */
const DRAG_DELAY_MS = 120;
/** Boyut ekranda ayrılan şeridi değiştirir (büyütülmüş pencereler yeniden boyutlanır):
 *  sürükleme durunca uygula. */
const SCALE_DELAY_MS = 500;

const setTheme = (patch: Partial<Theme>, delay = 0) =>
  updateConfig((c) => ({ ...c, theme: { ...c.theme, ...patch } }), delay);

const CSS_EXAMPLE = `[data-dock-bar] { outline: 2px solid #ff4d6d; }`;

function ColorPick({
  value,
  label,
  onChange,
}: {
  value: string;
  label: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className={styles.customColor} style={{ background: value }} title={label}>
      <input
        type="color"
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </label>
  );
}

/** Ayarlar → Görünüm → Dock: hazır stil ve ayrıntılar (`theme.dock`); taslak kipinde taslağa yazar. */
function DockLook({ ed }: { ed: DockEdit }) {
  const theme = ed.config.theme;
  const dock = { ...DEFAULT_DOCK, ...theme.dock };
  const setDock = (patch: Partial<DockConfig>, delay = 0) =>
    ed.change((d) => ({ ...d, dock: { ...d.dock, ...patch } }), delay);
  const percent = (v: number) => pct(Math.round(v * 100));
  const widthMode = typeof dock.width === "number" ? "percent" : dock.width;
  const cleanCss = dockCss(dock.customCss);
  const dropped = dock.customCss.trim() !== "" && cleanCss.length === 0;
  const geo = (patch: Partial<DockConfig>) => setDock(patch, SCALE_DELAY_MS);
  return (
    <>
      <h3 className={styles.subTitle}>{t("Dock")}</h3>
      <Card>
        <Row
          label={t("Hazır stil")}
          hint={t(
            "Seçince aşağıdaki ayrıntılar doldurulur; sonra istediğini değiştirebilirsin. Renkler ve özel CSS korunur.",
          )}
        >
          <Segmented<DockPreset>
            label={t("Hazır stil")}
            value={dock.preset}
            options={[
              { value: "strip", label: t("Şerit") },
              { value: "floating", label: t("Yüzen") },
              { value: "island", label: t("Ada") },
              { value: "minimal", label: "Minimal" },
              { value: "macos", label: t("Klasik Dock") },
            ]}
            onChange={(preset) =>
              ed.change(
                (d) => ({
                  ...d,
                  dock: applyPreset(d.dock, preset),
                  // Minimal: yalnızca simgeler (araç görünümleri); çıkınca geri alınır.
                  look: applyPresetLook(d.look, d.dock.preset, preset),
                }),
                SCALE_DELAY_MS,
              )
            }
          />
        </Row>
        <Row label={t("Yükseklik")} hint={t("Çubuğun kalınlığı.")}>
          <Slider
            label={t("Yükseklik")}
            min={40}
            max={88}
            value={dock.height}
            format={(v) => `${v} px`}
            onChange={(height) => geo({ height })}
          />
        </Row>
        <Row
          label={t("Kenardan ayrık")}
          hint={t("Çubuk ekran kenarından uzakta, köşeli ve gölgeli durur.")}
        >
          <Toggle
            label={t("Kenardan ayrık")}
            checked={dock.floating}
            onChange={(floating) => geo({ floating })}
          />
        </Row>
        <Row label={t("Kenar boşluğu")} hint={t("Çubuğun ekran kenarına uzaklığı.")}>
          <Slider
            label={t("Kenar boşluğu")}
            min={0}
            max={32}
            value={dock.edgeGap}
            format={(v) => `${v} px`}
            onChange={(edgeGap) => geo({ edgeGap })}
          />
        </Row>
        <Row
          label={t("Genişlik")}
          hint={t("İçerik: yalnızca araçlar kadar, ortalı. Yüzde: ekran genişliğinin oranı.")}
        >
          <Segmented<"full" | "content" | "percent">
            label={t("Genişlik")}
            value={widthMode}
            options={[
              { value: "full", label: t("Tam") },
              { value: "content", label: t("İçerik") },
              { value: "percent", label: t("Yüzde") },
            ]}
            onChange={(mode) => geo({ width: mode === "percent" ? 80 : mode })}
          />
          {typeof dock.width === "number" && (
            <Slider
              label={t("Genişlik")}
              min={40}
              max={100}
              value={dock.width}
              format={(v) => pct(v)}
              onChange={(width) => geo({ width })}
            />
          )}
        </Row>
        <Row label={t("Simge boyutu")} hint={t("Uygulama simgeleri.")}>
          <Slider
            label={t("Simge boyutu")}
            min={28}
            max={64}
            value={dock.iconSize}
            format={(v) => `${v} px`}
            onChange={(iconSize) => geo({ iconSize })}
          />
        </Row>
        <Row label={t("Simge aralığı")}>
          <Slider
            label={t("Simge aralığı")}
            min={0}
            max={16}
            value={dock.iconGap}
            format={(v) => `${v} px`}
            onChange={(iconGap) => setDock({ iconGap }, DRAG_DELAY_MS)}
          />
        </Row>
        <Row label={t("Büyütme")} hint={t("Fare üstündeki simgenin büyüme oranı; 1 = kapalı.")}>
          <Slider
            label={t("Büyütme")}
            min={1}
            max={2.2}
            step={0.1}
            value={dock.magnify}
            format={(v) => `${v.toFixed(1)}x`}
            onChange={(magnify) => geo({ magnify })}
          />
        </Row>
        <Row
          label={t("İş alanından yer ayır")}
          hint={t("Kapalıyken dock pencerelerin üstünde yüzer, pencereler küçülmez.")}
        >
          <Toggle
            label={t("İş alanından yer ayır")}
            checked={dock.reserve}
            onChange={(reserve) => geo({ reserve })}
          />
        </Row>
      </Card>

      <Card>
        <Row
          label={t("Dock köşesi")}
          hint={t("Tema: yukarıdaki köşe yuvarlaklığı. Özel: yalnızca dock için.")}
        >
          <Segmented<"theme" | "custom">
            label={t("Dock köşesi")}
            value={dock.radius === null ? "theme" : "custom"}
            options={[
              { value: "theme", label: t("Tema") },
              { value: "custom", label: t("Özel") },
            ]}
            onChange={(mode) => setDock({ radius: mode === "theme" ? null : theme.radius })}
          />
          {dock.radius !== null && (
            <Slider
              label={t("Dock köşesi")}
              min={0}
              max={40}
              value={dock.radius}
              format={(v) => `${v} px`}
              onChange={(radius) => setDock({ radius }, DRAG_DELAY_MS)}
            />
          )}
        </Row>
        <Row label={t("Kenarlık")}>
          <Segmented<DockConfig["border"]>
            label={t("Kenarlık")}
            value={dock.border}
            options={[
              { value: "none", label: t("Yok") },
              { value: "hairline", label: t("İnce") },
              { value: "glow", label: t("Parıltı") },
            ]}
            onChange={(border) => setDock({ border })}
          />
        </Row>
        <Row label={t("Gölge")}>
          <Slider
            label={t("Gölge")}
            min={0}
            max={1}
            step={0.05}
            value={dock.shadow}
            format={percent}
            onChange={(shadow) => setDock({ shadow }, DRAG_DELAY_MS)}
          />
        </Row>
        <Row
          label={t("Dock zemini")}
          hint={t(
            "Cam: duvar kâğıdı bulanık. Düz renk ve Geçiş opaktır (saydamlık kullanılmaz). Duvar kâğıdı rengi: ortalama renkle boyanmış cam. Zeminsiz: zemin, kenarlık ve gölge yok, yalnızca araçlar.",
          )}
        >
          <Segmented<DockConfig["background"]>
            label={t("Dock zemini")}
            value={dock.background}
            options={[
              { value: "glass", label: t("Cam") },
              { value: "solid", label: t("Düz renk") },
              { value: "gradient", label: t("Geçiş") },
              { value: "tinted", label: t("Duvar kâğıdı rengi") },
              { value: "transparent", label: t("Zeminsiz") },
            ]}
            onChange={(background) => setDock({ background })}
          />
          {(dock.background === "solid" || dock.background === "gradient") && (
            <ColorPick
              value={dock.bgColor}
              label={t("Renk")}
              onChange={(bgColor) => setDock({ bgColor }, DRAG_DELAY_MS)}
            />
          )}
          {dock.background === "gradient" && (
            <ColorPick
              value={dock.bgColor2}
              label={t("İkinci renk")}
              onChange={(bgColor2) => setDock({ bgColor2 }, DRAG_DELAY_MS)}
            />
          )}
        </Row>
        {dock.background === "gradient" && (
          <Row
            label={t("Hazır geçişler")}
            hint={t("Açık renkli zeminde yazılar otomatik koyulaşır.")}
          >
            <div className={styles.swatches}>
              {GRADIENT_PRESETS.map((g) => {
                const on =
                  dock.bgColor.toLowerCase() === g.from && dock.bgColor2.toLowerCase() === g.to;
                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`${styles.swatch} ${styles.gradientChip}`}
                    style={{ background: `linear-gradient(to right, ${g.from}, ${g.to})` }}
                    aria-label={t(g.name)}
                    title={t(g.name)}
                    aria-pressed={on}
                    onClick={() => setDock({ bgColor: g.from, bgColor2: g.to })}
                  />
                );
              })}
            </div>
          </Row>
        )}
        <Row label={t("Ayırıcılar")} hint={t("Araçlar arasında ince çizgi.")}>
          <Toggle
            label={t("Ayırıcılar")}
            checked={dock.separators}
            onChange={(separators) => setDock({ separators })}
          />
        </Row>
      </Card>

      <Card>
        <Row
          label={t("Dock'a eklenen stil")}
          hint={t(
            "Dock [data-dock-bar], bölümler [data-section] (left, center, right), araçlar [data-widget] ile seçilir; --accent gibi değişkenler kullanılabilir. En çok 8 KB; @import, url( ve kaçış (\\) içeren kurallar atılır.",
          )}
        />
        <div className={styles.codeWrap}>
          <textarea
            className={styles.codeBox}
            value={dock.customCss}
            maxLength={CSS_MAX}
            spellCheck={false}
            aria-label={t("Dock'a eklenen stil")}
            placeholder={CSS_EXAMPLE}
            onChange={(e) => setDock({ customCss: e.currentTarget.value }, 400)}
          />
          <span className={styles.rowHint}>
            {t("Örnek")}: <code>{CSS_EXAMPLE}</code>
            {dropped && ` — ${t("Hiçbir kural uygulanmadı (yasak içerik).")}`}
          </span>
        </div>
      </Card>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.button}
          onClick={() =>
            ed.change(
              (d) => ({
                ...d,
                dock: { ...DEFAULT_DOCK },
                look: applyPresetLook(d.look, d.dock.preset, "strip"),
              }),
              SCALE_DELAY_MS,
            )
          }
        >
          {t("Dock'u varsayılana döndür")}
        </button>
      </div>
    </>
  );
}

export function Appearance({ config }: { config: Config }) {
  const { theme } = config;
  const accent = theme.accent.toLowerCase();
  // Windows vurgusu; duvar kâğıdından okunamazsa o da buna düşer.
  const systemAccent = useAccentSource({ ...theme, accent: "auto" }) ?? null;
  const wallAccent = useAccentSource({ ...theme, accent: "wallpaper" }) ?? null;
  const ed = useDockEdit(config);
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <Section title={t("Görünüm")} intro={t("Değişiklikler dock'ta hemen görünür.")}>
      <DockEditorCard ed={ed} selected={selected} onSelect={setSelected} />

      <Card>
        <Row
          label={t("Vurgu rengi")}
          hint={t(
            "İlk daire Windows'un vurgu rengi (Ayarlar → Kişiselleştirme → Renkler); orada değişince dock da değişir. İkincisi duvar kâğıdının baskın rengi; duvar kâğıdı değişince o da değişir.",
          )}
        >
          <div className={styles.swatches}>
            <button
              type="button"
              className={`${styles.swatch} ${styles.swatchAuto}`}
              style={{ background: systemAccent ?? FALLBACK_ACCENT }}
              aria-label={t("Windows vurgu rengi")}
              title={t("Windows vurgu rengi")}
              aria-pressed={accent === "auto"}
              onClick={() => setTheme({ accent: "auto" })}
            />
            <button
              type="button"
              className={`${styles.swatch} ${styles.swatchWall}`}
              style={{ background: wallAccent ?? FALLBACK_ACCENT }}
              aria-label={t("Duvar kâğıdından")}
              title={t("Duvar kâğıdından")}
              aria-pressed={accent === "wallpaper"}
              onClick={() => setTheme({ accent: "wallpaper" })}
            />
            <span className={styles.swatchDivider} aria-hidden />
            {SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                className={styles.swatch}
                style={{ background: color }}
                aria-label={color}
                aria-pressed={accent === color}
                onClick={() => setTheme({ accent: color })}
              />
            ))}
            <label className={styles.customColor} title={t("Başka bir renk")}>
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/.test(accent) ? accent : "#6aa8ff"}
                onChange={(e) => setTheme({ accent: e.currentTarget.value }, DRAG_DELAY_MS)}
              />
            </label>
          </div>
        </Row>
        <Row
          label={t("Renk takımı")}
          hint={t(
            "Dock, göstergeler ve paneller aynı takımı kullanır. Otomatik: Windows'un uygulama açık / koyu ayarını izler. Zamanlı: seçtiğin saatler arasında açık. Zemin rengi açıksa yazılar her zaman okunacak şekilde koyulaşır.",
          )}
        >
          <Segmented<Theme["mode"]>
            label={t("Renk takımı")}
            value={theme.mode}
            options={[
              { value: "dark", label: t("Koyu tema") },
              { value: "light", label: t("Açık tema") },
              { value: "auto", label: t("Otomatik") },
              { value: "schedule", label: t("Zamanlı") },
            ]}
            onChange={(mode) => setTheme({ mode })}
          />
          {theme.mode === "schedule" && (
            <>
              <input
                type="time"
                className={`${styles.input} ${styles.timeInput}`}
                value={theme.lightFrom}
                aria-label={t("Açık temanın başlangıç saati")}
                onChange={(e) =>
                  e.currentTarget.value && setTheme({ lightFrom: e.currentTarget.value })
                }
              />
              <span className={styles.rowHint}>–</span>
              <input
                type="time"
                className={`${styles.input} ${styles.timeInput}`}
                value={theme.lightTo}
                aria-label={t("Açık temanın bitiş saati")}
                onChange={(e) =>
                  e.currentTarget.value && setTheme({ lightTo: e.currentTarget.value })
                }
              />
            </>
          )}
        </Row>
        <Row
          label={t("Zemin")}
          hint={t(
            "Cam: arkadaki duvar kâğıdı bulanık görünür (hareketli duvar kâğıdında çubuk yarı saydam olur). Düz: mat, opak koyu zemin.",
          )}
        >
          <Segmented
            label={t("Zemin")}
            value={theme.glass}
            options={[
              { value: "wallpaper", label: t("Cam") },
              { value: "flat", label: t("Düz") },
            ]}
            onChange={(glass) => setTheme({ glass })}
          />
        </Row>
        <Row
          label={t("Saydamlık")}
          hint={
            theme.glass === "flat"
              ? t("Düz zeminde kullanılmaz.")
              : t(
                  "Arttıkça çubuğun arkası daha çok görünür. Açık renkli duvar kâğıdında yüksek değer yazıları zorlaştırabilir.",
                )
          }
        >
          {/* config'te opaklık saklanır (1 = tam cam); burada tersi gösterilir. */}
          <Slider
            label={t("Saydamlık")}
            min={0}
            max={90}
            value={Math.round((1 - theme.opacity) * 100)}
            format={(v) => pct(v)}
            disabled={theme.glass === "flat"}
            onChange={(v) => setTheme({ opacity: 1 - v / 100 }, DRAG_DELAY_MS)}
          />
        </Row>
        <Row label={t("Köşe yuvarlaklığı")}>
          <Slider
            label={t("Köşe yuvarlaklığı")}
            min={0}
            max={24}
            value={theme.radius}
            format={(v) => `${v} px`}
            onChange={(v) => setTheme({ radius: v }, DRAG_DELAY_MS)}
          />
        </Row>
      </Card>

      <Card>
        <Row
          label={t("Boyut")}
          hint={t("Dock ve panellerin tüm ölçüleri. Ekranda ayrılan yer de büyür ya da küçülür.")}
        >
          <Slider
            label={t("Boyut")}
            min={85}
            max={125}
            step={5}
            value={Math.round(theme.scale * 100)}
            format={(v) => pct(v)}
            onChange={(v) => setTheme({ scale: v / 100 }, SCALE_DELAY_MS)}
          />
        </Row>
        <Row label={t("Yazı tipi")}>
          <Segmented
            label={t("Yazı tipi")}
            value={theme.font}
            options={[
              { value: "inter", label: "Inter" },
              { value: "system", label: t("Sistem (Segoe UI)") },
            ]}
            onChange={(font) => setTheme({ font })}
          />
        </Row>
        <Row
          label={t("Hareket")}
          hint={t(
            "Sistem: Windows'taki “Animasyon efektleri” ayarına uyar. Azalt: animasyonlar ve ikon büyütme kapalı.",
          )}
        >
          <Segmented
            label={t("Hareket")}
            value={theme.reduceMotion}
            options={[
              { value: "system", label: t("Sistem") },
              { value: "reduce", label: t("Azalt") },
              { value: "full", label: t("Tam") },
            ]}
            onChange={(reduceMotion) => setTheme({ reduceMotion })}
          />
        </Row>
      </Card>

      <DockLook ed={ed} />
      <DockShare ed={ed} />

      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={() => setTheme(DEFAULT_THEME)}>
          {t("Varsayılana dön")}
        </button>
      </div>
    </Section>
  );
}
