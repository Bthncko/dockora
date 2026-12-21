import { useRef, useState } from "react";
import { commands, events, type Config, type FlyoutProfileState } from "../../lib/ipc";
import { t } from "../../lib/i18n";
import { updateConfig } from "../../lib/store";
import { useService } from "../../lib/useService";
import {
  BUILTIN_THEMES,
  DEFAULT_COLORS,
  applyThemeData,
  exportTheme,
  findTheme,
  parseTheme,
  restoreUndo,
  themeFromConfig,
  undoOf,
  type ThemeData,
  type ThemePack,
  type ThemeUndo,
} from "../dock/themes";
import { Card, Row, Section } from "./controls";
import { ProfileList } from "./FlyoutProfiles";
import settings from "./Settings.module.css";
import styles from "./Themes.module.css";

const NAME_MAX = 40;

/** Kart önizlemesi: temanın dock zemini, köşesi ve vurgusu küçük bir çubukla. */
export function Mini({ data }: { data: ThemeData }) {
  const c = { ...DEFAULT_COLORS, ...data.colors };
  const d = data.dock;
  const light = c.mode === "light";
  const solid = d.background === "solid";
  const grad = d.background === "gradient";
  const bg = grad
    ? `linear-gradient(90deg, ${d.bgColor ?? "#12141c"}, ${d.bgColor2 ?? "#2a2f45"})`
    : solid
      ? (d.bgColor ?? "#12141c")
      : d.background === "transparent"
        ? "transparent"
        : light
          ? "rgba(255,255,255,0.6)"
          : "rgba(20,24,34,0.6)";
  const content = d.width === "content" || typeof d.width === "number";
  const radius = Math.min(d.radius ?? c.radius, 12);
  const accent = /^#/.test(c.accent) ? c.accent : "#3b9eff";
  // Açık zeminde (solid ya da gradient) simgeler koyu çizilir.
  const bgLight = solid && /^#[ef]/i.test(d.bgColor ?? "");
  const ink = light || bgLight ? "#2a2f3a" : "#f1f3f8";
  const glow = d.border === "glow" ? `0 0 8px ${accent}99` : undefined;
  return (
    <div className={styles.stage} data-light={light || undefined} aria-hidden>
      <div
        className={styles.bar}
        style={{
          background: bg,
          color: ink,
          borderRadius: radius,
          boxShadow: glow,
          border: d.border === "hairline" ? "1px solid rgba(128,128,128,0.35)" : undefined,
          left: content ? "20%" : 6,
          right: content ? "20%" : 6,
          bottom: d.floating ? 10 : 6,
        }}
      >
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`${styles.dot} ${i === 1 ? styles.accentDot : ""}`}
            style={i === 1 ? { background: accent } : undefined}
          />
        ))}
      </div>
    </div>
  );
}

const MODE_LABEL: Record<string, () => string> = {
  dark: () => t("Koyu tema"),
  light: () => t("Açık tema"),
  auto: () => t("Otomatik"),
  schedule: () => t("Zamanlı"),
};

/** Dosya olarak indir (diyalog eklentisi yok; WebView2 indirmesi). */
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\p{L}\p{N}_-]+/gu, "-") || "tema"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let idSeq = 0;
const newId = () => `u${Date.now().toString(36)}${(idSeq++).toString(36)}`;

/** Ayarlar → Temalar: hazır ve kendi temaların, paylaşım ve duruma göre tema (profiller). */
export function Themes({ config }: { config: Config }) {
  const profile = useService<FlyoutProfileState>(commands.flyoutProfileState, events.flyoutProfile);
  const [undo, setUndo] = useState<ThemeUndo | null>(null);
  const [withLayout, setWithLayout] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveLayout, setSaveLayout] = useState(false);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const user: ThemePack[] = config.themes.flatMap((u) => findTheme(u.id, config.themes) ?? []);
  const packs = [...BUILTIN_THEMES, ...user];
  const activeId = packs.some((p) => p.id === config.activeTheme) ? config.activeTheme : "";

  const apply = (p: ThemePack) => {
    setUndo(undoOf(config));
    updateConfig((c) => ({ ...applyThemeData(c, p.data, withLayout), activeTheme: p.id }));
    setMsg(t("“{name}” uygulandı.", { name: p.builtin ? t(p.name) : p.name }));
  };
  const revert = () => {
    if (!undo) return;
    updateConfig((c) => restoreUndo(c, undo));
    setUndo(null);
    setMsg(t("Önceki görünüm geri yüklendi."));
  };
  const addUser = (name: string, data: ThemeData) => {
    const id = newId();
    updateConfig((c) => ({
      ...c,
      themes: [...c.themes, { id, name: name.slice(0, NAME_MAX) || t("Yeni tema"), data }],
    }));
    return id;
  };
  const remove = (id: string) =>
    updateConfig((c) => ({
      ...c,
      themes: c.themes.filter((x) => x.id !== id),
      activeTheme: c.activeTheme === id ? "" : c.activeTheme,
      // Silinen temayı kullanan profil temasız kalır (kendi bindirmesi olduğu gibi durur).
      flyouts: {
        ...c.flyouts,
        profiles: c.flyouts.profiles.map((p) => (p.themeId === id ? { ...p, themeId: "" } : p)),
      },
    }));
  const copy = (name: string, data: ThemeData) =>
    navigator.clipboard
      .writeText(exportTheme(name, data))
      .then(() => setMsg(t("Tema panoya kopyalandı.")))
      .catch(() => setMsg(t("Panoya yazılamadı.")));
  const importText = (raw: string) => {
    const r = parseTheme(raw);
    if (!r.ok) {
      setMsg(t("Geçerli bir tema değil."));
      return false;
    }
    addUser(r.name || t("İçe aktarılan tema"), r.data);
    setMsg(t("Tema eklendi. Kartından uygulayabilirsin."));
    return true;
  };

  const modified = (p: ThemePack) =>
    JSON.stringify(themeFromConfig(config, false)) !==
    JSON.stringify(themeFromConfig(applyThemeData(config, p.data, false), false));

  return (
    <Section
      title={t("Temalar")}
      intro={t(
        "Tema; dock görünümünü, araç görünümlerini, gösterge stilini ve renk takımını tek seferde değiştirir. Boyut ve hareket ayarın kalır.",
      )}
    >
      <Card>
        <Row
          label={t("Yerleşimi de uygula")}
          hint={t(
            "Kapalıyken tema araçların yerine dokunmaz. Yalnızca yerleşimi kayıtlı temalarda etkisi olur.",
          )}
        >
          <input
            type="checkbox"
            checked={withLayout}
            aria-label={t("Yerleşimi de uygula")}
            onChange={(e) => setWithLayout(e.currentTarget.checked)}
          />
        </Row>
        <div className={styles.grid}>
          {packs.map((p) => (
            <div
              key={p.id}
              className={styles.themeCard}
              data-active={p.id === activeId || undefined}
            >
              <Mini data={p.data} />
              <div className={styles.nameRow}>
                <span>{p.builtin ? t(p.name) : p.name}</span>
                {p.id === activeId && (
                  <span className={settings.badge} data-active="">
                    {modified(p) ? t("Değiştirildi") : t("Etkin")}
                  </span>
                )}
              </div>
              <span className={styles.meta}>
                {MODE_LABEL[p.data.colors.mode ?? "dark"]()}
                {p.data.layout ? ` · ${t("yerleşimli")}` : ""}
              </span>
              <div className={styles.cardActions}>
                <button type="button" className={settings.button} onClick={() => apply(p)}>
                  {t("Uygula")}
                </button>
                <button
                  type="button"
                  className={settings.button}
                  onClick={() => copy(p.name, p.data)}
                >
                  {t("Kopyala")}
                </button>
                <button
                  type="button"
                  className={settings.button}
                  onClick={() => download(p.name, exportTheme(p.name, p.data))}
                >
                  {t("Dosya")}
                </button>
                {!p.builtin && (
                  <button type="button" className={settings.button} onClick={() => remove(p.id)}>
                    {t("Sil")}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className={settings.previewBar}>
          <button type="button" className={settings.button} disabled={!undo} onClick={revert}>
            {t("Geri al")}
          </button>
          {msg && (
            <span className={settings.rowHint} aria-live="polite">
              {msg}
            </span>
          )}
        </div>
      </Card>

      <h3 className={settings.subTitle}>{t("Geçerli ayarı tema yap")}</h3>
      <Card>
        <Row
          label={t("Kaydet")}
          hint={t("Şu anki dock, araç, gösterge ve renk ayarların yeni bir tema olarak saklanır.")}
        >
          <div className={styles.saveRow}>
            <input
              className={settings.input}
              value={saveName}
              maxLength={NAME_MAX}
              placeholder={t("Tema adı")}
              aria-label={t("Tema adı")}
              onChange={(e) => setSaveName(e.currentTarget.value)}
            />
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={saveLayout}
                onChange={(e) => setSaveLayout(e.currentTarget.checked)}
              />
              {t("Yerleşim dahil")}
            </label>
            <button
              type="button"
              className={settings.button}
              disabled={!saveName.trim()}
              onClick={() => {
                const id = addUser(saveName.trim(), themeFromConfig(config, saveLayout));
                updateConfig((c) => ({ ...c, activeTheme: id }));
                setSaveName("");
                setMsg(t("Tema kaydedildi."));
              }}
            >
              {t("Tema olarak kaydet")}
            </button>
          </div>
        </Row>
      </Card>

      <h3 className={settings.subTitle}>{t("Dışa / içe aktar")}</h3>
      <Card>
        <Row
          label={t("Temayı paylaş")}
          hint={t(
            "Geçerli ayar ya da bir tema tek JSON olarak panoya ya da dosyaya yazılır. İçe aktarılan tema listeye eklenir; uygulamak için kartındaki düğmeye bas.",
          )}
        >
          <div className={settings.codeRow}>
            <button
              type="button"
              className={settings.button}
              onClick={() => copy(t("Geçerli ayar"), themeFromConfig(config, false))}
            >
              {t("Geçerli ayarı kopyala")}
            </button>
            <button type="button" className={settings.button} onClick={() => setOpen((v) => !v)}>
              {t("Panodan içe aktar")}
            </button>
            <button type="button" className={settings.button} onClick={() => file.current?.click()}>
              {t("Dosyadan içe aktar")}
            </button>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (!f) return;
                if (f.size > 64 * 1024) return setMsg(t("Geçerli bir tema değil."));
                f.text()
                  .then(importText)
                  .catch(() => setMsg(t("Dosya okunamadı.")));
              }}
            />
          </div>
        </Row>
        {open && (
          <div className={settings.codeWrap}>
            <textarea
              className={settings.codeBox}
              value={text}
              spellCheck={false}
              aria-label={t("İçe aktarılacak JSON")}
              placeholder={t("Kopyaladığın temayı buraya yapıştır")}
              onChange={(e) => setText(e.currentTarget.value)}
            />
            <div className={settings.codeRow}>
              <button
                type="button"
                className={settings.button}
                disabled={!text.trim()}
                onClick={() => {
                  if (importText(text)) {
                    setText("");
                    setOpen(false);
                  }
                }}
              >
                {t("Ekle")}
              </button>
            </div>
          </div>
        )}
      </Card>

      <ProfileList
        config={config}
        active={profile?.active ?? null}
        editId={null}
        onEdit={() => {}}
        themes
      />
      <p className={settings.footnote}>
        {t(
          "Profiller: kural sağlanınca seçtiğin tema kendiliğinden devreye girer (ör. oyunda Minimal). Gösterge ayrıntılarını Göstergeler sayfasından da düzenleyebilirsin.",
        )}
      </p>
    </Section>
  );
}
