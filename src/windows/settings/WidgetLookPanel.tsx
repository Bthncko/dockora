import type { ReactNode } from "react";
import type { Config, WidgetLook } from "../../lib/ipc";
import { updateConfig } from "../../lib/store";
import { hasLook, LOOK_CAPS, setWidgetLook } from "../../widgets/look";
import { registry } from "../../widgets/registry";
import { Row, Segmented, Toggle } from "./controls";
import settings from "./Settings.module.css";
import styles from "./WidgetLookPanel.module.css";
import { t } from "../../lib/i18n";

const DRAG_DELAY_MS = 200;

type Size = "s" | "m" | "l";

function Group({ children }: { children: ReactNode }) {
  return <h5 className={styles.group}>{children}</h5>;
}

/** Bir aracın "Görünüm" paneli: ortak seçenekler + araca özel satırlar. */
/** Görünümü başka bir yere yazmak için (ör. dock düzenleyicisinin taslağı); yoksa config'e. */
export type LookEdit = {
  change: (id: string, change: Partial<WidgetLook>, delayMs?: number) => void;
  reset: (id: string) => void;
  /** Araca özel seçenekler; yoksa config'e hemen yazılır. */
  options?: (id: string, next: unknown) => void;
};

export function WidgetLookPanel({
  id,
  config,
  open,
  onToggle,
  edit,
}: {
  id: string;
  config: Config;
  open: boolean;
  onToggle: () => void;
  edit?: LookEdit;
}) {
  const def = registry[id];
  const caps = LOOK_CAPS[id];
  const look = config.widgets.look?.[id] ?? {};
  const { Options } = def;
  const common = caps !== null; // apps: ortak seçenek yok
  const widgetConfig = config.widgets[id] ?? def.defaultConfig;
  const set = (change: Partial<WidgetLook>, delay?: number) =>
    edit ? edit.change(id, change, delay) : setWidgetLook(id, change, delay);
  const size: Size = look.size ?? "m";
  const changed = hasLook(config, id);

  return (
    <div className={styles.box} id={`look-${id}`}>
      <button type="button" className={styles.head} aria-expanded={open} onClick={onToggle}>
        <span className={styles.name}>{def.name}</span>
        {changed && <span className={styles.state}>{t("Özelleştirildi")}</span>}
        <svg
          className={styles.chevron}
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className={styles.body}>
          {common && (
            <>
              <Group>{t("Görünüm")}</Group>
              {caps.icon && (
                <Row label={t("Simge")}>
                  <Toggle
                    label={t("Simge")}
                    checked={look.showIcon ?? true}
                    disabled={caps.label && look.showLabel === false}
                    onChange={(showIcon) => set({ showIcon })}
                  />
                </Row>
              )}
              {caps.label && (
                <Row label={t("Yazı")} hint={t("Karodaki ana yazı ya da sayı.")}>
                  <Toggle
                    label={t("Yazı")}
                    checked={look.showLabel ?? true}
                    onChange={(showLabel) => set({ showLabel })}
                  />
                </Row>
              )}
              {caps.compact && (
                <Row label={t("Sıkışık")} hint={t("İkincil bilgiyi gizler, karo daralır.")}>
                  <Toggle
                    label={t("Sıkışık")}
                    checked={look.compact ?? false}
                    onChange={(compact) => set({ compact })}
                  />
                </Row>
              )}
              <Row label={t("Boyut")}>
                <Segmented<Size>
                  label={t("Boyut")}
                  value={size}
                  options={[
                    { value: "s", label: t("Küçük") },
                    { value: "m", label: t("Orta") },
                    { value: "l", label: t("Büyük") },
                  ]}
                  onChange={(v) => set({ size: v })}
                />
              </Row>
              <Row
                label={t("Hap zemin")}
                hint={t("Tamamen yuvarlak köşe; zeminsiz karolara zemin verir.")}
              >
                <Toggle
                  label={t("Hap zemin")}
                  checked={look.pill ?? false}
                  onChange={(pill) => set({ pill })}
                />
              </Row>
              <Row label={t("Renk")} hint={t("Karonun rengi ya da vurgusu; boşken tema rengi.")}>
                <div className={styles.colorBox}>
                  <label
                    className={styles.colorSwatch}
                    style={look.color ? { background: look.color } : undefined}
                    data-empty={look.color ? undefined : true}
                    title={t("Renk seç")}
                  >
                    <input
                      type="color"
                      value={look.color ?? "#6aa8ff"}
                      aria-label={t("Renk seç")}
                      onChange={(e) => set({ color: e.currentTarget.value }, DRAG_DELAY_MS)}
                    />
                  </label>
                  {look.color && (
                    <button
                      type="button"
                      className={settings.button}
                      onClick={() => set({ color: undefined })}
                    >
                      {t("Sıfırla")}
                    </button>
                  )}
                </div>
              </Row>
            </>
          )}
          {!common && (
            <Row
              label={t("Simge boyutu ve aralığı")}
              hint={t("Ayarlar → Görünüm → Dock bölümünde.")}
            />
          )}
          {Options && (
            <>
              <Group>{def.name}</Group>
              <Options
                config={widgetConfig}
                onChange={(next: unknown) =>
                  edit?.options
                    ? edit.options(id, next)
                    : updateConfig((c) => ({ ...c, widgets: { ...c.widgets, [id]: next } }))
                }
              />
            </>
          )}
          {changed && (
            <div className={styles.footer}>
              <button
                type="button"
                className={settings.button}
                onClick={() =>
                  edit
                    ? edit.reset(id)
                    : updateConfig((c) => {
                        const look = { ...c.widgets.look };
                        delete look[id];
                        return { ...c, widgets: { ...c.widgets, look } };
                      })
                }
              >
                {t("Görünümü sıfırla")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
