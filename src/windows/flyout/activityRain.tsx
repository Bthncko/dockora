import { dtf, t } from "../../lib/i18n";
import { useNow } from "../../widgets/timer/clock";
import { act, COLOR } from "./activityUtil";
import { minutesLabel, type Intensity, type RainEvent } from "./rainLogic";
import styles from "./Flyout.module.css";

const intensityText = (i: Intensity) =>
  i === "heavy" ? t("şiddetli") : i === "moderate" ? t("orta") : t("hafif");

/** "15 dk sonra yağmur"; 15 dakikadan yakınsa "Birazdan yağmur". */
function rainText(start: number, now: number) {
  const n = minutesLabel(start, now);
  return n === 0 ? t("Birazdan yağmur") : t("{n} dk sonra yağmur", { n });
}

/** Küçük bulut + yağmur damlaları. */
function RainIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      className={styles.actGlyph}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M7 15a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.9 7.2 4 4 0 0 1 17 15" />
      <path d="M8.5 18.5l-1 2M12.5 18.5l-1 2M16.5 18.5l-1 2" />
    </svg>
  );
}

/** Kompakt sol: bulut simgesi. */
export function RainLeft() {
  return <RainIcon size={18} />;
}

/** Kompakt sağ: "15 dk sonra yağmur". */
export function RainRight({ ev }: { ev: RainEvent }) {
  const now = useNow(true);
  return (
    <span className={styles.rainText} data-compact>
      {rainText(ev.start, now)}
    </span>
  );
}

/** Geniş görünümde: başlangıç saati, şiddet ve 2 saatlik yağış çubukları. */
export function RainSection({ ev }: { ev: RainEvent }) {
  const now = useNow(true);
  const time = dtf({ hour: "2-digit", minute: "2-digit" }).format(ev.start);
  const top = Math.max(ev.peakMm, ...ev.strip, 0.5);
  const sub = [
    `${t("Başlangıç")} ${time}`,
    `${t("Şiddet")}: ${intensityText(ev.intensity)}`,
    ev.prob === null ? null : t("Olasılık %{p}", { p: Math.round(ev.prob) }),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className={styles.actRow} style={act(COLOR.rain)}>
      <div className={styles.actHead}>
        <RainIcon size={30} />
        <div className={styles.islandClaudeText}>
          <span className={styles.dlName}>{rainText(ev.start, now)}</span>
          <span className={styles.islandClaudeSub}>{sub}</span>
        </div>
      </div>
      <div className={styles.rainStrip} aria-hidden>
        {ev.strip.map((mm, i) => (
          <i
            key={i}
            data-wet={mm >= 0.1 || undefined}
            style={{ height: `${Math.max(8, Math.round((Math.min(mm, top) / top) * 100))}%` }}
          />
        ))}
      </div>
      <div className={styles.rainAxis} aria-hidden>
        <span>{t("Şimdi")}</span>
        <span>{t("+2 sa")}</span>
      </div>
    </div>
  );
}
