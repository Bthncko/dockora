import { useState } from "react";
import { t } from "../../lib/i18n";
import type { LyricView } from "./lyricsLogic";
import { MusicRight } from "./activityParts";
import { lyricSlotWidth } from "./lyricsWidth";
import styles from "./Flyout.module.css";

/**
 * Hapta müzik etkinliğinin sağ yuvası: geçerli söz satırının tamamı; ara satırda dalga.
 * Satır değişince eskisi bir anda silinmez, yukarı kayarak solar.
 */
export function LyricsRight({ view, idx }: { view: LyricView; idx: number }) {
  const [line, setLine] = useState({ idx, text: view.cur, old: "" });
  if (line.idx !== idx || line.text !== view.cur) setLine({ idx, text: view.cur, old: line.text });
  return (
    <span
      className={styles.lyricSlot}
      style={{ width: lyricSlotWidth(view.cur) }}
      title={view.cur || undefined}
    >
      {line.old && (
        <span key={`old-${line.idx}`} className={styles.lyricOld} aria-hidden="true">
          {line.old}
        </span>
      )}
      {view.cur ? (
        <span key={idx} className={styles.lyricLine}>
          {view.cur}
        </span>
      ) : (
        <MusicRight />
      )}
    </span>
  );
}

/** Geniş görünümde müzik kartının altında: önceki / geçerli (vurgulu) / sonraki satır. */
export function LyricsSection({ view, idx }: { view: LyricView; idx: number }) {
  return (
    <div className={styles.lyricBox} role="group" aria-label={t("Şarkı sözleri")}>
      <div key={idx} className={styles.lyricStack}>
        <span className={styles.lyricPrev}>{view.prev}</span>
        <span className={styles.lyricCur}>{view.cur || (idx >= 0 ? "···" : "")}</span>
        <span className={styles.lyricNext}>{view.next}</span>
      </div>
    </div>
  );
}
