import { useId, useRef, type CSSProperties } from "react";
import { FRAME_MS, useFrames } from "../../lib/frames";
import { t } from "../../lib/i18n";
import type { IslandLive, LiveSource } from "../../lib/ipc";
import { useTick } from "./env";
import { COLOR, act, formatElapsed } from "./activityUtil";
import { pulse } from "./livePoses";
import styles from "./Flyout.module.css";

/** Hapın kenarındaki küçük nokta (turuncu mikrofon, yeşil kamera, kırmızı ekran yakalama). */
export type Dot = { key: string; color: string };

function drawPulse(el: HTMLElement, n: number | null) {
  el.style.opacity = n === null ? "" : pulse(n * FRAME_MS).toFixed(2);
}

function LiveDot({ style }: { style?: CSSProperties }) {
  const ref = useRef<HTMLElement>(null);
  useFrames(ref, drawPulse);
  return <i ref={ref} className={styles.liveDot} style={style} />;
}

/** Kenar noktaları: hapın sağ ucunda, kompakt etkinliklerden bağımsız. */
export function EdgeDots({ dots }: { dots: readonly Dot[] }) {
  if (dots.length === 0) return null;
  return (
    <span className={styles.liveDots} aria-hidden>
      {dots.map((d) => (
        <LiveDot key={d.key} style={act(d.color)} />
      ))}
    </span>
  );
}

const who = (s: LiveSource) => s.name.trim() || t("Bir uygulama");

function Row({
  color,
  title,
  sub,
  right,
}: {
  color: string;
  title: string;
  sub: string;
  right?: string;
}) {
  return (
    <div className={styles.liveRow} style={act(color)}>
      <LiveDot />
      <div className={styles.islandClaudeText}>
        <span className={styles.islandClaudeTitle}>{title}</span>
        <span className={styles.islandClaudeSub}>{sub}</span>
      </div>
      {right && <span className={styles.liveTime}>{right}</span>}
    </div>
  );
}

/** Geniş görünümde: hangi uygulama mikrofonu / kamerayı kullanıyor. */
export function PrivacySection({ live }: { live: IslandLive }) {
  return (
    <div className={styles.liveBlock}>
      {live.mic && <Row color={COLOR.mic} title={t("Mikrofon kullanımda")} sub={who(live.mic)} />}
      {live.camera && (
        <Row color={COLOR.camera} title={t("Kamera kullanımda")} sub={who(live.camera)} />
      )}
    </div>
  );
}

/** Geniş görünümde: ekran yakalayan uygulama ve ne zamandır. */
export function CaptureSection({ source }: { source: LiveSource }) {
  const now = useTick(true, 1000);
  return (
    <div className={styles.liveBlock}>
      <Row
        color={COLOR.capture}
        title={t("Ekran yakalanıyor")}
        sub={who(source)}
        right={formatElapsed(Math.max(0, now - source.since))}
      />
    </div>
  );
}

// --- şarj ---------------------------------------------------------------------------

const FILL_W = 15;

/** Pil simgesi: yeşil dolgu soldan dolar, üstünden parıltı geçer. */
export function BatteryGlyph({ percent, size = 24 }: { percent: number; size?: number }) {
  const clip = useId();
  const w = Math.max(1.5, (FILL_W * Math.min(100, Math.max(0, percent))) / 100);
  return (
    <svg
      width={size}
      height={size * 0.6}
      viewBox="0 0 24 14"
      className={styles.chgGlyph}
      aria-hidden
    >
      <rect x={0.75} y={0.75} width={20} height={12.5} rx={3} className={styles.chgBody} />
      <rect x={21.5} y={4.5} width={2} height={5} rx={1} className={styles.chgCap} />
      <clipPath id={clip}>
        <rect x={3} y={3} width={w} height={8} rx={1.5} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect x={3} y={3} width={w} height={8} className={styles.chgFill} />
        <rect x={3} y={3} width={6} height={8} className={styles.chgShine} />
      </g>
    </svg>
  );
}

export function ChargingLeft({ percent }: { percent: number }) {
  return <BatteryGlyph percent={percent} size={24} />;
}

export function ChargingRight({ percent }: { percent: number }) {
  return (
    <span className={styles.chgPct} style={{ minWidth: 30 }}>
      {percent}%
    </span>
  );
}

export function ChargingSection({ percent, charging }: { percent: number; charging: boolean }) {
  return (
    <div className={styles.liveRow} style={act(COLOR.charge)}>
      <BatteryGlyph percent={percent} size={34} />
      <div className={styles.islandClaudeText}>
        <span className={styles.islandClaudeTitle}>
          {charging ? t("Şarj oluyor") : t("Prize takılı")}
        </span>
        <span className={styles.islandClaudeSub}>{t("Pil")}</span>
      </div>
      <span className={styles.liveTime}>{percent}%</span>
    </div>
  );
}
