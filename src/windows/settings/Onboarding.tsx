import { useState } from "react";
import type { Config, DockPreset } from "../../lib/ipc";
import { LANGUAGES, appName, t } from "../../lib/i18n";
import { updateConfig } from "../../lib/store";
import { BUILTIN_THEMES, applyThemeData } from "../dock/themes";
import { applyPreset, applyPresetLook } from "../dock/style";
import { Toggle } from "./controls";
import { Mini } from "./Themes";
import settings from "./Settings.module.css";
import styles from "./Onboarding.module.css";

const STEPS = ["lang", "theme", "dock", "island", "indicators", "done"] as const;
type Step = (typeof STEPS)[number];

const DOCK_STYLES: { id: DockPreset; label: () => string }[] = [
  { id: "strip", label: () => t("Şerit") },
  { id: "floating", label: () => t("Yüzen") },
  { id: "island", label: () => t("Ada") },
];

/** Her adımın değişikliği hemen config'e yazılır; dock canlı güncellenir. */
const set = (change: (c: Config) => Config) => updateConfig(change);

function Choice({
  checked,
  onClick,
  children,
  className,
}: {
  checked: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      className={`${styles.choice} ${className ?? ""}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function LangStep({ config }: { config: Config }) {
  const options: { value: Config["language"]; label: string }[] = [
    { value: "auto", label: "Auto" },
    ...LANGUAGES,
  ];
  return (
    <>
      <p className={styles.lead}>
        {t("Dock hangi dilde konuşsun? Sonradan Ayarlar → Genel'den değiştirebilirsin.")}
      </p>
      <div className={styles.grid} role="radiogroup" aria-label={t("Dil · Language")}>
        {options.map((o) => (
          <Choice
            key={o.value}
            className={styles.lang}
            checked={config.language === o.value}
            onClick={() => set((c) => ({ ...c, language: o.value }))}
          >
            <span>{o.label}</span>
          </Choice>
        ))}
      </div>
    </>
  );
}

function ThemeStep({ config }: { config: Config }) {
  return (
    <>
      <p className={styles.lead}>
        {t("Bir tema dock'un rengini, zeminini ve kart stilini birlikte değiştirir.")}
      </p>
      <div className={styles.grid} role="radiogroup" aria-label={t("Temalar")}>
        {BUILTIN_THEMES.map((p) => (
          <Choice
            key={p.id}
            checked={config.activeTheme === p.id}
            onClick={() => set((c) => ({ ...applyThemeData(c, p.data, false), activeTheme: p.id }))}
          >
            <Mini data={p.data} />
            <span>{t(p.name)}</span>
          </Choice>
        ))}
      </div>
    </>
  );
}

function DockStep({ config }: { config: Config }) {
  const top = config.position === "top";
  return (
    <>
      <p className={styles.lead}>
        {t(
          "Dock ekranın kenarına yaslı bir şerit, kenardan ayrık bir çubuk ya da ortada bir ada olabilir.",
        )}
      </p>
      <div className={styles.grid} role="radiogroup" aria-label={t("Hazır stil")}>
        {DOCK_STYLES.map((s) => (
          <Choice
            key={s.id}
            checked={config.theme.dock.preset === s.id}
            onClick={() =>
              set((c) => ({
                ...c,
                theme: { ...c.theme, dock: applyPreset(c.theme.dock, s.id) },
                widgets: {
                  ...c.widgets,
                  look: applyPresetLook(c.widgets.look, c.theme.dock.preset, s.id),
                },
              }))
            }
          >
            <div className={styles.screen} aria-hidden>
              <div className={styles.screenDock} data-style={s.id} data-top={top || undefined} />
            </div>
            <span>{s.label()}</span>
          </Choice>
        ))}
      </div>
      <div className={styles.grid} role="radiogroup" aria-label={t("Dock'un yeri")}>
        <Choice checked={!top} onClick={() => set((c) => ({ ...c, position: "bottom" }))}>
          <span>{t("Ekranın altı")}</span>
        </Choice>
        <Choice checked={top} onClick={() => set((c) => ({ ...c, position: "top" }))}>
          <span>{t("Ekranın üstü")}</span>
        </Choice>
      </div>
    </>
  );
}

function IslandStep({ config }: { config: Config }) {
  const on = config.flyouts.enabled && config.flyouts.island.enabled;
  return (
    <>
      <p className={styles.lead}>
        {t(
          "Dynamic Island açıkken müzik, zamanlayıcı, indirme ve bildirimler ekranın üstünde tek bir hapta toplanır.",
        )}
      </p>
      <div className={styles.islandDemo} aria-hidden>
        <div className={styles.pill} data-on={on || undefined}>
          <span className={styles.pillArt} />
          <span>{t("Çalan parça")}</span>
          <span className={styles.pillBars}>
            <i />
            <i />
            <i />
          </span>
        </div>
      </div>
      <div className={styles.row}>
        <span className={styles.rowText}>
          {t("Dynamic Island")}
          <span className={styles.rowHint}>{t("Kapalıyken kartlar ayrı ayrı çıkar.")}</span>
        </span>
        <Toggle
          label={t("Dynamic Island")}
          checked={on}
          onChange={(enabled) =>
            set((c) => ({
              ...c,
              flyouts: {
                ...c.flyouts,
                enabled: enabled || c.flyouts.enabled,
                island: { ...c.flyouts.island, enabled },
              },
            }))
          }
        />
      </div>
    </>
  );
}

function IndicatorsStep({ config }: { config: Config }) {
  const f = config.flyouts;
  const on = f.enabled && f.volume.enabled && f.brightness.enabled;
  return (
    <>
      <p className={styles.lead}>
        {t(
          "Ses ve parlaklık tuşlarına basınca Windows'un kendi göstergesi yerine dock'un kartı çıksın mı?",
        )}
      </p>
      <div className={styles.row}>
        <span className={styles.rowText}>
          {t("Ses ve parlaklık göstergesini değiştir")}
          <span className={styles.rowHint}>
            {t("Kapalıyken Windows'un göstergesi görünür; istediğin an açabilirsin.")}
          </span>
        </span>
        <Toggle
          label={t("Ses ve parlaklık göstergesini değiştir")}
          checked={on}
          onChange={(v) =>
            set((c) => ({
              ...c,
              flyouts: {
                ...c.flyouts,
                enabled: v || c.flyouts.enabled,
                volume: { ...c.flyouts.volume, enabled: v },
                brightness: { ...c.flyouts.brightness, enabled: v },
              },
            }))
          }
        />
      </div>
    </>
  );
}

const TITLES: Record<Step, () => string> = {
  lang: () => t("Dil"),
  theme: () => t("Tema"),
  dock: () => t("Dock görünümü"),
  island: () => t("Dynamic Island"),
  indicators: () => t("Göstergeler"),
  done: () => t("Hazırsın"),
};

/**
 * İlk açılış rehberi (M3): ayarlar penceresinin üstünde, atlanabilir adımlar.
 * Bitince ya da atlanınca `onboarded` true olur; Ayarlar → Genel'den yeniden açılır.
 */
export function Onboarding({ config }: { config: Config }) {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const finish = () => set((c) => ({ ...c, onboarded: true }));

  return (
    <div className={styles.root} role="dialog" aria-label={t("İlk açılış rehberi")}>
      <div className={styles.body}>
        <p className={styles.kicker}>
          {last ? "" : t("Adım {n} / {m}", { n: i + 1, m: STEPS.length - 1 })}
        </p>
        <h2 className={styles.title}>
          {i === 0 ? t("{ad} uygulamasına hoş geldin", { ad: appName() }) : TITLES[step]()}
        </h2>
        {step === "lang" && <LangStep config={config} />}
        {step === "theme" && <ThemeStep config={config} />}
        {step === "dock" && <DockStep config={config} />}
        {step === "island" && <IslandStep config={config} />}
        {step === "indicators" && <IndicatorsStep config={config} />}
        {step === "done" && (
          <p className={styles.lead}>{t("Ayarları istediğin zaman buradan değiştirebilirsin.")}</p>
        )}
        {step === "lang" && (
          <p className={styles.hint}>{t("Her değişiklik dock'ta hemen görünür.")}</p>
        )}
      </div>
      <div className={styles.footer}>
        <div className={styles.dots} aria-hidden>
          {STEPS.map((s, n) => (
            <i key={s} data-on={n === i || undefined} />
          ))}
        </div>
        <div className={styles.actions}>
          {!last && (
            <button type="button" className={settings.button} onClick={finish}>
              {t("Atla")}
            </button>
          )}
          {i > 0 && (
            <button type="button" className={settings.button} onClick={() => setI(i - 1)}>
              {t("Geri")}
            </button>
          )}
          <button
            type="button"
            className={`${settings.button} ${settings.primary}`}
            onClick={last ? finish : () => setI(i + 1)}
          >
            {last ? t("Bitir") : t("İleri")}
          </button>
        </div>
      </div>
    </div>
  );
}
