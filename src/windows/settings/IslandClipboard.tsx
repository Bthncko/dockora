import { useEffect, useState } from "react";
import { commands, events, report, type ClipboardState, type FlyoutsConfig } from "../../lib/ipc";
import { useService } from "../../lib/useService";
import { Row, Toggle } from "./controls";
import styles from "./Settings.module.css";
import { t } from "../../lib/i18n";

type Island = FlyoutsConfig["island"];

/** Tuş olayı → Rust'un okuduğu kısayol dizesi ("Ctrl+Shift+V"); geçersizse `null`. */
function hotkeyOf(e: Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">) {
  let key: string | null = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code)) key = e.code;
  else if (e.code === "Space") key = "Space";
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Win"];
  const held = mods.filter(Boolean) as string[];
  // Tek tuş yazmayı bozar: en az bir değiştirici şart.
  return key && held.length > 0 ? [...held, key].join("+") : null;
}

/** Kısayol seçici: düğmeye bas, tuşlara bas; Esc vazgeç, Backspace kapat. */
function HotkeyPicker({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  const [rec, setRec] = useState(false);
  useEffect(() => {
    if (!rec) return;
    const down = (e: KeyboardEvent) => {
      if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRec(false);
      if (e.key === "Backspace" || e.key === "Delete") {
        onChange("");
        return setRec(false);
      }
      const hk = hotkeyOf(e);
      if (hk) {
        onChange(hk);
        setRec(false);
      }
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [rec, onChange]);
  return (
    <button
      type="button"
      className={styles.button}
      disabled={disabled}
      aria-label={t("Pano kısayolu")}
      onClick={() => setRec((r) => !r)}
      onBlur={() => setRec(false)}
    >
      {rec ? t("Tuşlara bas… (Esc: vazgeç, Geri: kapat)") : value || t("Kapalı")}
    </button>
  );
}

/**
 * Ada pano geçmişi: diske kaydetme, genel kısayol ve geçmişi temizleme. Etkinlik anahtarı
 * ortak listede; bu satırlar "Canlı etkinlikler" kartının içinde durur.
 */
export function IslandClipboard({
  isl,
  off,
  set,
}: {
  isl: Island;
  off: boolean;
  set: (change: Partial<Island>) => void;
}) {
  const state = useService<ClipboardState>(commands.clipboardGet, events.clipboard);
  const dis = off || isl.idle === "hidden" || !isl.liveClipboard;
  return (
    <>
      <Row
        label={t("Pano geçmişini diske kaydet")}
        hint={t(
          "Açıksa pano geçmişi uygulama yeniden başlayınca da durur (ayar klasöründe ayrı bir dosyada, şifrelenmeden; çok büyük resimler yazılmaz). Kapalıyken geçmiş yalnızca bellekte tutulur ve uygulama kapanınca silinir.",
        )}
      >
        <Toggle
          label={t("Pano geçmişini diske kaydet")}
          checked={isl.clipboardKeep}
          disabled={dis}
          onChange={(clipboardKeep) => set({ clipboardKeep })}
        />
      </Row>
      <Row
        label={t("Pano kısayolu")}
        hint={
          state?.hotkeyFailed
            ? t("Bu kısayol kullanılamıyor (başka bir uygulama kullanıyor olabilir).")
            : t(
                "Basınca ada doğrudan pano listesine açılır. Bir değiştirici (Ctrl, Alt, Shift, Win) ve bir tuş seç; kapatmak için Geri tuşu.",
              )
        }
      >
        <HotkeyPicker
          value={isl.clipboardHotkey}
          disabled={dis}
          onChange={(clipboardHotkey) => set({ clipboardHotkey })}
        />
      </Row>
      <Row label={t("Pano geçmişini temizle")}>
        <button
          type="button"
          className={styles.button}
          disabled={!state || state.items.length === 0}
          onClick={() => commands.clipboardClear().catch(report("clipboard_clear"))}
        >
          {t("Geçmişi temizle")}
        </button>
      </Row>
    </>
  );
}
