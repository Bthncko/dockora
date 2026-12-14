import { useState } from "react";
import type { Config, FlyoutProfile, FlyoutRuleKind } from "../../lib/ipc";
import { updateConfig } from "../../lib/store";
import { t } from "../../lib/i18n";
import { BUILTIN_THEMES, findTheme, profileOverrides } from "../dock/themes";
import { Card, Row, Segmented, Toggle } from "./controls";
import { nameField, profileName } from "./flyoutEdit";
import styles from "./Settings.module.css";

const setProfiles = (change: (list: FlyoutProfile[]) => FlyoutProfile[]) =>
  updateConfig((c) => ({ ...c, flyouts: { ...c.flyouts, profiles: change(c.flyouts.profiles) } }));

const setProfile = (id: string, change: (p: FlyoutProfile) => FlyoutProfile) =>
  setProfiles((list) => list.map((p) => (p.id === id ? change(p) : p)));

/** Üstteki çubuk: "Düzenlenen: Varsayılan / profil" ve şu an etkin olan profil. */
export function EditingBar({
  config,
  active,
  editId,
  onEdit,
}: {
  config: Config;
  active: string | null;
  editId: string | null;
  onEdit: (id: string | null) => void;
}) {
  const profiles = config.flyouts.profiles;
  const current = profiles.find((p) => p.id === active);
  return (
    <Card>
      <Row
        label={t("Düzenlenen")}
        hint={
          editId
            ? t("Aşağıdaki ayarlar yalnızca bu profil etkinken Varsayılan'ın üstüne biner.")
            : t("Profiller bu ayarın üstüne biner; bir profili düzenlemek için seç.")
        }
      >
        <Segmented<string>
          label={t("Düzenlenen")}
          value={editId ?? ""}
          options={[
            { value: "", label: t("Varsayılan") },
            ...profiles.map((p) => ({ value: p.id, label: profileName(p) })),
          ]}
          onChange={(v) => onEdit(v || null)}
        />
      </Row>
      <Row label={t("Şu an etkin")} hint={t("Kartlar şu an hangi profille çiziliyor.")}>
        <span className={styles.badge} data-active={current ? "" : undefined}>
          {current ? profileName(current) : t("Varsayılan")}
        </span>
      </Row>
    </Card>
  );
}

const KINDS: { value: FlyoutRuleKind; label: () => string }[] = [
  { value: "fullscreen", label: () => t("Tam ekran") },
  { value: "presentation", label: () => t("Sunum") },
  { value: "time", label: () => t("Zaman") },
  { value: "apps", label: () => t("Uygulama") },
];

/** Exe listesi: virgülle ayrılmış metin; yazarken ham metin korunur. */
function AppsInput({ apps, onChange }: { apps: string[]; onChange: (apps: string[]) => void }) {
  const [text, setText] = useState(apps.join(", "));
  const label = t("Exe adları, virgülle ayır (ör. game.exe, vlc.exe)");
  return (
    <input
      className={styles.input}
      value={text}
      placeholder={label}
      aria-label={label}
      onChange={(e) => {
        const v = e.currentTarget.value;
        setText(v);
        onChange(
          v
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean),
        );
      }}
    />
  );
}

function RuleEditor({ p }: { p: FlyoutProfile }) {
  const { rule } = p;
  const setRule = (change: Partial<FlyoutProfile["rule"]>) =>
    setProfile(p.id, (x) => ({ ...x, rule: { ...x.rule, ...change } }));
  return (
    <div className={styles.profileRule}>
      <Segmented<FlyoutRuleKind>
        label={t("Kural")}
        value={rule.kind}
        options={KINDS.map((k) => ({ value: k.value, label: k.label() }))}
        onChange={(kind) => setRule({ kind })}
      />
      {rule.kind === "time" && (
        <>
          <input
            type="time"
            className={`${styles.input} ${styles.timeInput}`}
            value={rule.start}
            aria-label={t("Başlangıç saati")}
            onChange={(e) => e.currentTarget.value && setRule({ start: e.currentTarget.value })}
          />
          <span className={styles.rowHint}>–</span>
          <input
            type="time"
            className={`${styles.input} ${styles.timeInput}`}
            value={rule.end}
            aria-label={t("Bitiş saati")}
            onChange={(e) => e.currentTarget.value && setRule({ end: e.currentTarget.value })}
          />
        </>
      )}
      {rule.kind === "apps" && (
        <AppsInput key={p.id} apps={rule.apps} onChange={(apps) => setRule({ apps })} />
      )}
    </div>
  );
}

const RULE_HINT: Record<FlyoutRuleKind, () => string> = {
  fullscreen: () => t("Tam ekran bir uygulama ya da oyun önde olunca."),
  presentation: () => t("Windows sunum modu açıkken."),
  time: () => t("Bu saat aralığında (gece yarısını aşabilir)."),
  apps: () => t("Önde bu uygulamalardan biri olunca."),
};

/** Profile tema ata: temanın gösterge stili `overrides.style`'a, dock tarafı `dockOverrides`'a yazılır. */
function applyProfileTheme(p: FlyoutProfile, themeId: string, config: Config): FlyoutProfile {
  const overrides = { ...p.overrides };
  const pack = themeId ? findTheme(themeId, config.themes) : undefined;
  if (!pack) {
    if (p.themeId) delete overrides.style;
    return { ...p, themeId: "", overrides, dockOverrides: {} };
  }
  const o = profileOverrides(pack.data);
  return {
    ...p,
    themeId,
    overrides: { ...overrides, style: o.flyouts.style },
    dockOverrides: o.dock,
  };
}

function ThemePicker({ p, config }: { p: FlyoutProfile; config: Config }) {
  const packs = [
    ...BUILTIN_THEMES,
    ...config.themes.flatMap((u) => findTheme(u.id, config.themes) ?? []),
  ];
  const label = t("Tema");
  return (
    <div className={styles.profileRule}>
      <span className={styles.rowHint}>{label}</span>
      <select
        className={styles.input}
        value={packs.some((x) => x.id === p.themeId) ? p.themeId : ""}
        aria-label={label}
        onChange={(e) => {
          const id = e.currentTarget.value;
          setProfile(p.id, (x) => applyProfileTheme(x, id, config));
        }}
      >
        <option value="">{t("Tema yok")}</option>
        {packs.map((x) => (
          <option key={x.id} value={x.id}>
            {x.builtin ? t(x.name) : x.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Profil listesi: ekle, adlandır, aç / kapat, sırala, sil, kuralı düzenle.
 * `themes`: Temalar sayfası; tema seçici gösterilir, gösterge düzenleyicisine bağlanan düğme gizlenir.
 */
export function ProfileList({
  config,
  active,
  editId,
  onEdit,
  themes = false,
}: {
  config: Config;
  active: string | null;
  editId: string | null;
  onEdit: (id: string | null) => void;
  themes?: boolean;
}) {
  const profiles = config.flyouts.profiles;
  const dis = !themes && !config.flyouts.enabled;

  const add = () => {
    const id = `p${Date.now().toString(36)}`;
    setProfiles((l) => [
      ...l,
      {
        id,
        name: t("Yeni profil"),
        enabled: true,
        rule: { kind: "fullscreen", start: "22:00", end: "07:00", apps: [] },
        overrides: {},
        themeId: "",
        dockOverrides: {},
      },
    ]);
    onEdit(id);
  };
  const move = (i: number, by: number) =>
    setProfiles((l) => {
      const j = i + by;
      if (j < 0 || j >= l.length) return l;
      const next = [...l];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const remove = (id: string) => {
    if (editId === id) onEdit(null);
    setProfiles((l) => l.filter((p) => p.id !== id));
  };

  return (
    <>
      <h3 className={styles.subTitle}>{t("Profiller")}</h3>
      <Card>
        <Row
          label={t("Duruma göre ayar")}
          hint={t(
            "Koşul sağlanınca profilin ayarları Varsayılan'ın üstüne biner. Birden çoğu uyarsa listedeki ilki geçerli olur.",
          )}
        >
          <button type="button" className={styles.button} disabled={dis} onClick={add}>
            {t("Profil ekle")}
          </button>
        </Row>
        {profiles.length === 0 && <p className={styles.listEmpty}>{t("Profil yok.")}</p>}
        {profiles.map((p, i) => (
          <div
            key={p.id}
            className={styles.profileItem}
            data-editing={editId === p.id ? "" : undefined}
          >
            <div className={styles.profileHead}>
              <input
                className={styles.input}
                value={nameField(p)}
                aria-label={t("Profil adı")}
                maxLength={40}
                onChange={(e) => {
                  const name = e.currentTarget.value;
                  setProfile(p.id, (x) => ({ ...x, name }));
                }}
              />
              {active === p.id && (
                <span className={styles.badge} data-active="">
                  {t("Etkin")}
                </span>
              )}
              <Toggle
                label={t("Profili aç")}
                checked={p.enabled}
                disabled={dis}
                onChange={(enabled) => setProfile(p.id, (x) => ({ ...x, enabled }))}
              />
            </div>
            <RuleEditor p={p} />
            <span className={styles.rowHint}>{RULE_HINT[p.rule.kind]()}</span>
            {themes && <ThemePicker p={p} config={config} />}
            <div className={styles.profileRule}>
              {!themes && (
                <button
                  type="button"
                  className={styles.button}
                  disabled={editId === p.id}
                  onClick={() => onEdit(p.id)}
                >
                  {editId === p.id ? t("Düzenleniyor") : t("Görünümünü düzenle")}
                </button>
              )}
              <button
                type="button"
                className={styles.button}
                disabled={
                  Object.keys(p.overrides).length === 0 &&
                  Object.keys(p.dockOverrides ?? {}).length === 0
                }
                onClick={() =>
                  setProfile(p.id, (x) => ({ ...x, overrides: {}, themeId: "", dockOverrides: {} }))
                }
              >
                {t("Değişiklikleri sıfırla")}
              </button>
              <button
                type="button"
                className={styles.button}
                aria-label={t("Yukarı taşı")}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className={styles.button}
                aria-label={t("Aşağı taşı")}
                disabled={i === profiles.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button type="button" className={styles.button} onClick={() => remove(p.id)}>
                {t("Kaldır")}
              </button>
            </div>
          </div>
        ))}
      </Card>
    </>
  );
}
