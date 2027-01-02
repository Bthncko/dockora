import { useRef, type ReactNode } from "react";
import {
  commands,
  report,
  type ClaudeLive,
  type FlyoutIsland,
  type StopwatchState,
  type TimerState,
} from "../../lib/ipc";
import { FRAME_MS, useFrames } from "../../lib/frames";
import { t } from "../../lib/i18n";
import { Crab } from "../../widgets/aiUsage/Crab";
import type { Mood } from "../../widgets/aiUsage/mood";
import { claudeStatus } from "../../widgets/aiUsage/status";
import { format, remainingMs } from "../../widgets/timer/clock";
import { useTick } from "./env";
import { EdgeDots, type Dot } from "./activityLive";
import { COLOR, act, elapsedOf, formatElapsed, timerColor, type Compact } from "./activityUtil";
import { dotPose, waveScale } from "./livePoses";
import styles from "./Flyout.module.css";

/** Çalan müziğin küçük kapağı ve dalgası. */
export function MusicLeft({ art }: { art: string | null }) {
  return art ? (
    <img className={styles.islandArt} src={art} alt="" draggable={false} />
  ) : (
    <span className={styles.islandArt} data-fallback />
  );
}

function drawWave(el: HTMLElement, n: number | null) {
  Array.from(el.children as HTMLCollectionOf<HTMLElement>).forEach((bar, i) => {
    bar.style.transform = n === null ? "" : `scaleY(${waveScale(n * FRAME_MS, i).toFixed(2)})`;
  });
}

export function MusicRight() {
  const ref = useRef<HTMLSpanElement>(null);
  useFrames(ref, drawWave);
  return (
    <span ref={ref} className={styles.islandWave} aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/** Hap alçak: şapka, atkı ve işaret yalnız açık görünümde (işaret hapın sağında). */
export function ClaudeLeft({ mood }: { mood: Mood | null }) {
  const slim = mood && { ...mood, hat: null, scarf: false, badge: null };
  return <Crab className={styles.islandCrab} working mood={slim} />;
}

function drawDots(el: HTMLElement, n: number | null) {
  Array.from(el.children as HTMLCollectionOf<HTMLElement>).forEach((dot, i) => {
    const pose = n === null ? null : dotPose(n * FRAME_MS, i);
    dot.style.opacity = pose ? pose.opacity.toFixed(2) : "";
    dot.style.transform = pose ? `translateY(${pose.y.toFixed(2)}px)` : "";
  });
}

export function ClaudeRight({ live }: { live: ClaudeLive | undefined }) {
  if (live?.waiting) return <span className={styles.islandAsk}>!</span>;
  if (live?.unseen && !live.working) return <span className={styles.islandSeen}>✓</span>;
  return <WorkDots />;
}

function WorkDots() {
  const ref = useRef<HTMLSpanElement>(null);
  useFrames(ref, drawDots);
  return (
    <span ref={ref} className={styles.islandDots} aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}

/** Açık hapta Claude bölümü: ne çalışıyor + oturum kullanımı. */
export function ClaudeSection({
  live,
  session,
  mood,
}: {
  live: ClaudeLive | undefined;
  session: number | null;
  mood: Mood | null;
}) {
  const pct = session === null ? null : Math.max(0, Math.min(100, Math.round(session)));
  return (
    <div className={styles.islandClaude}>
      <Crab className={styles.islandClaudeCrab} size={30} working mood={mood} />
      <div className={styles.islandClaudeText}>
        <span className={styles.islandClaudeTitle}>
          {claudeStatus(live) ??
            (mood?.scene === "done" ? t("Claude işini bitirdi") : t("Claude Code çalışıyor"))}
        </span>
        <span className={styles.islandClaudeSub}>{live?.project ?? t("Etkin oturum")}</span>
      </div>
      {pct !== null && (
        <div className={styles.islandClaudeUse} title={t("Oturum kullanımı")}>
          <span>{pct}%</span>
          <span className={styles.islandClaudeBar}>
            <i style={{ width: `${pct}%` }} data-warn={pct >= 80 || undefined} />
          </span>
        </div>
      )}
    </div>
  );
}

// --- zamanlayıcı / pomodoro ---------------------------------------------------------

/** Sayaçta geçen oran (0–1) ve saniyede birkaç kez yenilenen kalan süre. */
function useTimerView(timer: TimerState) {
  const running = timer.endsAt != null;
  const now = useTick(running);
  const left = remainingMs(timer, now);
  const done = timer.total > 0 ? 1 - left / (timer.total * 1000) : 0;
  return { left, done: Math.min(Math.max(done, 0), 1), running };
}

const RING_R = 9;
const RING_C = 2 * Math.PI * RING_R;

/** İlerleme halkası; ortasında isteğe bağlı küçük yazı (pomodoro turu). */
export function Ring({
  progress,
  size,
  spin,
  children,
}: {
  progress: number;
  size: number;
  /** Toplam bilinmiyor: dönen yay (belirsiz ilerleme); `progress` yok sayılır. */
  spin?: boolean;
  children?: ReactNode;
}) {
  return (
    <span
      className={styles.actRing}
      data-spin={spin || undefined}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <circle cx={12} cy={12} r={RING_R} className={styles.actRingTrack} />
        <circle
          cx={12}
          cy={12}
          r={RING_R}
          className={styles.actRingBar}
          strokeDasharray={RING_C}
          strokeDashoffset={RING_C * (1 - (spin ? 0.28 : progress))}
        />
      </svg>
      {children !== undefined && <b>{children}</b>}
    </span>
  );
}

export function TimerLeft({ timer }: { timer: TimerState }) {
  const { done } = useTimerView(timer);
  return (
    <Ring progress={done} size={22}>
      {timer.mode === "pomodoro" ? timer.round : undefined}
    </Ring>
  );
}

export function TimerRight({ timer }: { timer: TimerState }) {
  const { left, running } = useTimerView(timer);
  return (
    <span
      className={styles.actClock}
      data-paused={(!running && !timer.finished) || undefined}
      data-done={timer.finished || undefined}
      style={{ minWidth: timer.total >= 3600 ? 52 : 38 }}
    >
      {timer.finished ? t("Bitti") : format(left)}
    </span>
  );
}

const timerCtl = (action: "pause" | "resume" | "reset" | "skip") =>
  commands.timerControl(action).catch(report("timer_control"));

export function Btn({
  children,
  onClick,
  primary,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      className={styles.actBtn}
      data-primary={primary || undefined}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function TimerSection({ timer }: { timer: TimerState }) {
  const { left, done, running } = useTimerView(timer);
  const pomo = timer.mode === "pomodoro";
  const brk = timer.phase === "break";
  const title = pomo ? (brk ? t("Pomodoro · mola") : t("Pomodoro · odak")) : t("Zamanlayıcı");
  const sub = timer.finished
    ? t("Süre doldu")
    : pomo
      ? t("{n}. tur", { n: timer.round })
      : running
        ? t("Kalan")
        : t("Duraklatıldı");
  return (
    <div className={styles.actRow} style={act(timerColor(timer))}>
      <div className={styles.actHead}>
        <Ring progress={done} size={34}>
          {pomo ? timer.round : undefined}
        </Ring>
        <div className={styles.islandClaudeText}>
          <span className={styles.islandClaudeTitle}>{title}</span>
          <span className={styles.islandClaudeSub}>{sub}</span>
        </div>
        <span className={styles.actBig} data-paused={(!running && !timer.finished) || undefined}>
          {timer.finished ? t("Bitti") : format(left)}
        </span>
      </div>
      <div className={styles.actBtns}>
        {running ? (
          <Btn primary onClick={() => timerCtl("pause")}>
            {t("Duraklat")}
          </Btn>
        ) : !timer.finished ? (
          <Btn primary onClick={() => timerCtl("resume")}>
            {t("Devam et")}
          </Btn>
        ) : null}
        {!pomo || !timer.finished ? (
          <Btn onClick={() => commands.timerAdd(60).catch(report("timer_add"))}>{t("+1 dk")}</Btn>
        ) : null}
        {pomo && (
          <Btn onClick={() => timerCtl("skip")}>{brk ? t("Molayı atla") : t("Molaya geç")}</Btn>
        )}
        <Btn onClick={() => timerCtl("reset")}>{timer.finished ? t("Kapat") : t("Sıfırla")}</Btn>
      </div>
    </div>
  );
}

// --- kronometre ---------------------------------------------------------------------

function useElapsed(sw: StopwatchState) {
  const running = sw.startedAt !== null;
  const now = useTick(running);
  return { ms: elapsedOf(sw, now), running };
}

export function StopwatchGlyph() {
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" className={styles.actGlyph} aria-hidden>
      <circle cx={12} cy={14} r={7} fill="none" stroke="currentColor" strokeWidth={2} />
      <path
        d="M12 14V10M9.5 3h5M12 3v4"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function StopwatchRight({ sw }: { sw: StopwatchState }) {
  const { ms, running } = useElapsed(sw);
  return (
    <span
      className={styles.actClock}
      data-paused={!running || undefined}
      style={{ minWidth: ms >= 3_600_000 ? 52 : 38 }}
    >
      {formatElapsed(ms)}
    </span>
  );
}

const swCtl = (action: "start" | "pause" | "reset") =>
  commands.stopwatchControl(action).catch(report("stopwatch_control"));

export function StopwatchSection({ sw }: { sw: StopwatchState }) {
  const { ms, running } = useElapsed(sw);
  return (
    <div className={styles.actRow} style={act(COLOR.stopwatch)}>
      <div className={styles.actHead}>
        <StopwatchGlyph />
        <div className={styles.islandClaudeText}>
          <span className={styles.islandClaudeTitle}>{t("Kronometre")}</span>
          <span className={styles.islandClaudeSub}>
            {running ? t("Çalışıyor") : t("Duraklatıldı")}
          </span>
        </div>
        <span className={styles.actBig} data-paused={!running || undefined}>
          {formatElapsed(ms)}
        </span>
      </div>
      <div className={styles.actBtns}>
        {running ? (
          <Btn primary onClick={() => swCtl("pause")}>
            {t("Duraklat")}
          </Btn>
        ) : (
          <Btn primary onClick={() => swCtl("start")}>
            {t("Devam et")}
          </Btn>
        )}
        <Btn onClick={() => swCtl("reset")}>{t("Sıfırla")}</Btn>
      </div>
    </div>
  );
}

// --- başlatma satırı ----------------------------------------------------------------

/** Geniş görünümün altındaki "Başlat" satırı: çalışmayan sayaçların hızlı başlatıcıları. */
export function Starters({
  timer,
  stopwatch,
  isl,
}: {
  timer: boolean;
  stopwatch: boolean;
  isl: FlyoutIsland;
}) {
  return (
    <div className={styles.actStart}>
      <span className={styles.actStartLabel}>{t("Başlat")}</span>
      <div className={styles.actChips}>
        {timer &&
          [5, 15, 25].map((m) => (
            <button
              key={m}
              type="button"
              className={styles.actChip}
              onClick={() => commands.timerControl("start", m * 60).catch(report("timer_control"))}
            >
              {m} {t("dk")}
            </button>
          ))}
        {timer && (
          <button
            type="button"
            className={styles.actChip}
            title={`${isl.pomodoroFocusMin} / ${isl.pomodoroBreakMin} ${t("dk")}`}
            onClick={() =>
              commands
                .timerStartPomodoro(isl.pomodoroFocusMin, isl.pomodoroBreakMin)
                .catch(report("timer_start_pomodoro"))
            }
          >
            {t("Pomodoro")}
          </button>
        )}
        {stopwatch && (
          <button type="button" className={styles.actChip} onClick={() => swCtl("start")}>
            {t("Kronometre")}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Boşta hapın içi: tek etkinlikte sol içerik solda, sağ içerik sağda; ikisinde iki yarı.
 * Kenar noktaları (`dots`) kompakt etkinliklerden bağımsız, hapın sağ ucunda durur;
 * `gutter` onlara ayrılan boşluktur.
 */
export function IslandIdleLive({
  compact,
  dots = [],
  gutter = 0,
}: {
  compact: readonly Compact[];
  dots?: readonly Dot[];
  gutter?: number;
}) {
  return (
    <>
      <div className={styles.islandIdleRow} style={{ padding: `0 ${gutter}px` }}>
        {compact.length === 1 ? (
          <>
            {compact[0].left}
            {compact[0].right}
          </>
        ) : (
          compact.map((a) => (
            <span key={a.id} className={styles.islandGroup}>
              {a.left}
              {a.right}
            </span>
          ))
        )}
      </div>
      <EdgeDots dots={dots} />
    </>
  );
}
