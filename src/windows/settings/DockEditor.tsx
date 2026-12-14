import { useState } from "react";
import { t } from "../../lib/i18n";
import { exportDock, parseDock } from "../dock/share";
import { DockPreview } from "./DockPreview";
import { WidgetLookPanel } from "./WidgetLookPanel";
import { Card, Row, Segmented } from "./controls";
import { applyShared, toLayout, type DockEdit } from "./dockEdit";
import styles from "./Settings.module.css";

/**
 * Ayarlar → Görünüm'ün başı: canlı dock önizlemesi (sürükle-bırak, tıklayınca araç görünümü),
 * düzenleme kipi (hemen kaydet / taslak) ve "Ekranda dene".
 */
export function DockEditorCard({
  ed,
  selected,
  onSelect,
}: {
  ed: DockEdit;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { config } = ed;
  const trying = ed.secondsLeft !== null;
  return (
    <>
      <h3 className={styles.subTitle}>{t("Dock önizleme")}</h3>
      <div className={styles.card}>
        <div className={styles.previewBar}>
          <Segmented<"live" | "draft">
            label={t("Düzenleme kipi")}
            value={ed.drafting ? "draft" : "live"}
            options={[
              { value: "live", label: t("Hemen kaydet") },
              { value: "draft", label: t("Taslak") },
            ]}
            onChange={(mode) => (mode === "draft" ? ed.startDraft() : ed.discard())}
          />
          {ed.drafting && (
            <>
              <button
                type="button"
                className={styles.button}
                disabled={!ed.dirty}
                onClick={trying ? ed.stopTrial : ed.tryOnScreen}
              >
                {trying ? t("Geri al ({n} sn)", { n: ed.secondsLeft ?? 0 }) : t("Ekranda dene")}
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={!ed.dirty}
                onClick={ed.save}
              >
                {t("Kaydet")}
              </button>
              <button type="button" className={styles.button} onClick={ed.discard}>
                {t("Vazgeç")}
              </button>
            </>
          )}
        </div>
        <DockPreview
          config={config}
          selected={selected}
          onSelect={onSelect}
          onLayout={(next) => ed.change((d) => ({ ...d, layout: toLayout(next) }))}
        />
        <p className={styles.previewNote} aria-live="polite">
          {ed.drafting
            ? t(
                "Taslak: değişiklikler yalnızca burada. “Ekranda dene” 10 sn gerçek dock'a uygular, “Kaydet” kalıcı yapar.",
              )
            : t(
                "Örnek veriyle çizilir, dock'tan ayrıdır; değişiklikler hemen kaydedilir. Araçları sürükleyip bölümler arasında taşı, tıklayınca görünümünü düzenle.",
              )}
        </p>
        {selected && (
          <div className={styles.previewLook}>
            <WidgetLookPanel
              id={selected}
              config={config}
              open
              onToggle={() => onSelect(null)}
              edit={{ change: ed.setLook, reset: ed.resetLook, options: ed.setOptions }}
            />
          </div>
        )}
      </div>
    </>
  );
}

/** Dock görünümü + yerleşim + araç görünümlerini JSON olarak panoya kopyala / yapıştırarak içe aktar. */
export function DockShare({ ed }: { ed: DockEdit }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const { config } = ed;

  const copy = () =>
    navigator.clipboard
      .writeText(exportDock({ ...config.theme.dock }, config.layout, config.widgets.look ?? {}))
      .then(() => setMsg(t("Dock panoya kopyalandı.")))
      .catch(() => setMsg(t("Panoya yazılamadı.")));

  const apply = () => {
    const r = parseDock(text);
    if (!r.ok) {
      setMsg(t("Geçerli bir dock stili değil."));
      return;
    }
    // İçe aktarılan her zaman önce taslağa girer: ekranda denenip kaydedilebilir.
    ed.importShared((d) => applyShared(d, r.value));
    setText("");
    setOpen(false);
    setMsg(t("Taslağa uygulandı. Önizlemeye bak, “Ekranda dene” ile dene ya da “Kaydet”."));
  };

  return (
    <>
      <h3 className={styles.subTitle}>{t("Dock'u paylaş")}</h3>
      <Card>
        <Row
          label={t("Dışa / içe aktar")}
          hint={t(
            "Dock görünümü, araç yerleşimi ve araç görünümleri JSON olarak kopyalanır. İçe aktarılan önce taslağa girer.",
          )}
        >
          <div className={styles.codeRow}>
            <button type="button" className={styles.button} onClick={copy}>
              {t("Panoya kopyala")}
            </button>
            <button type="button" className={styles.button} onClick={() => setOpen((v) => !v)}>
              {t("İçe aktar")}
            </button>
          </div>
        </Row>
        {open && (
          <div className={styles.codeWrap}>
            <textarea
              className={styles.codeBox}
              value={text}
              spellCheck={false}
              aria-label={t("İçe aktarılacak JSON")}
              placeholder={t("Kopyaladığın dock stilini buraya yapıştır")}
              onChange={(e) => setText(e.currentTarget.value)}
            />
            <div className={styles.codeRow}>
              <button
                type="button"
                className={styles.button}
                disabled={!text.trim()}
                onClick={apply}
              >
                {t("Uygula")}
              </button>
            </div>
          </div>
        )}
        {msg && (
          <p className={styles.previewNote} aria-live="polite">
            {msg}
          </p>
        )}
      </Card>
    </>
  );
}
