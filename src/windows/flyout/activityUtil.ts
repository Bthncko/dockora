import type { CSSProperties, ReactNode } from "react";
import type { StopwatchState, TimerState } from "../../lib/ipc";

export const COLOR = {
  timer: "#ffb340",
  focus: "#ff6a5c",
  break: "#34d17a",
  stopwatch: "#5ac8fa",
  mic: "#ff9f0a",
  camera: "#30d158",
  capture: "#ff453a",
  charge: "#30d158",
  download: "#0a84ff",
  downloaded: "#30d158",
  calendar: "#bf5af2",
  shelf: "#7d7aff",
  clipboard: "#ff6482",
  rain: "#64b5ff",
};

/** Boşta hapta görünen kısım: sol ve sağ içerik. */
export type Compact = { id: string; left: ReactNode; right: ReactNode };

/** Etkinliğin rengi (`--act`). */
export const act = (color: string) => ({ "--act": color }) as CSSProperties;

/** Sayacın rengi: pomodoro odakta kırmızı, molada yeşil; düz zamanlayıcı kehribar. */
export const timerColor = (s: TimerState) =>
  s.mode === "pomodoro" ? (s.phase === "break" ? COLOR.break : COLOR.focus) : COLOR.timer;

export const elapsedOf = (s: StopwatchState, now: number) =>
  s.startedAt === null ? s.elapsedMs : Math.max(0, now - s.startedAt);

/** 83000 → "01:23"; bir saati geçerse "1:01:23" (kalan süredeki `format` yukarı yuvarlar, bu aşağı). */
export function formatElapsed(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(total % 60)}` : `${pad(m)}:${pad(total % 60)}`;
}
