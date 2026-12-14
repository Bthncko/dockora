import { useState } from "react";
import type { Config } from "../../lib/ipc";
import { patchFlyouts } from "./flyoutEdit";
import { t } from "../../lib/i18n";
import { CSS_MAX, normStyle, sanitizeCss } from "../flyout/style";
import { applyShared, exportStyle, parseShared } from "../flyout/share";
import { Card, Row } from "./controls";
import styles from "./Settings.module.css";

const EXAMPLE = `[data-kind="volume"] { outline: 2px solid #ff4d6d; }`;

/** Ayarlar → Göstergeler → Özel CSS: kart penceresine eklenen stil. */
export function CustomCss({ config }: { config: Config }) {
  const st = normStyle(config.flyouts.style);
  const dropped = st.customCss.trim() !== "" && sanitizeCss(st.customCss).length === 0;
  return (
    <>
      <h3 className={styles.subTitle}>{t("Özel CSS")}</h3>
      <Card>
        <Row
          label={t("Kartlara eklenen stil")}
          hint={t(
            "Kartlar .fly-card, [data-kind] (volume, brightness, lockKey, media, status) ve [data-preset] ile seçilir; durum kartlarında [data-sys] (mic, power, ...) de var. En çok 8 KB; @import, url( ve kaçış (\\) içeren kurallar atılır.",
          )}
        />
        <div className={styles.codeWrap}>
          <textarea
            className={styles.codeBox}
            value={st.customCss}
            maxLength={CSS_MAX}
            spellCheck={false}
            aria-label={t("Özel CSS")}
            placeholder={EXAMPLE}
            disabled={!config.flyouts.enabled}
            onChange={(e) => {
              const customCss = e.currentTarget.value;
              patchFlyouts((f) => ({ ...f, style: { ...f.style, customCss } }), 400);
            }}
          />
          <span className={styles.rowHint}>
            {t("Örnek")}: <code>{EXAMPLE}</code>
            {dropped && ` — ${t("Hiçbir kural uygulanmadı (yasak içerik).")}`}
          </span>
        </div>
      </Card>
    </>
  );
}

/** Görünümü JSON olarak panoya kopyala / yapıştırarak içe aktar (dosya diyaloğu eklentisi yok). */
export function ShareStyle({ config }: { config: Config }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const off = !config.flyouts.enabled;

  const copy = () =>
    navigator.clipboard
      .writeText(exportStyle(config.flyouts))
      .then(() => setMsg(t("Görünüm panoya kopyalandı.")))
      .catch(() => setMsg(t("Panoya yazılamadı.")));

  const apply = () => {
    const r = parseShared(text);
    if (!r.ok) {
      setMsg(t("Geçerli bir gösterge görünümü değil."));
      return;
    }
    patchFlyouts((f) => applyShared(f, r.value));
    setText("");
    setOpen(false);
    setMsg(t("Görünüm içe aktarıldı."));
  };

  return (
    <>
      <h3 className={styles.subTitle}>{t("Dışa / içe aktar")}</h3>
      <Card>
        <Row
          label={t("Görünümü paylaş")}
          hint={t(
            "Stil, özel CSS ve kartların görünüm ayarları JSON olarak kopyalanır; açılan kutuya yapıştırarak başka bir yerden alabilirsin. Süreler ve açma / kapama ayarları dahil değildir.",
          )}
        >
          <div className={styles.codeRow}>
            <button type="button" className={styles.button} onClick={copy}>
              {t("Panoya kopyala")}
            </button>
            <button
              type="button"
              className={styles.button}
              disabled={off}
              onClick={() => setOpen((v) => !v)}
            >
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
              placeholder={t("Kopyaladığın görünümü buraya yapıştır")}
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
