import type { WeatherKind } from "../icons";

/** Yengecin sahnesi (hareketi) ve üstündekiler. */
export type Scene = "ask" | "done" | "work" | "music" | "sleep" | "rain" | "idle";
export type Mood = {
  scene: Scene;
  phones: boolean;
  hat: "party" | "beanie" | null;
  scarf: boolean;
  /** Limit dolmak üzere: yorgun yüz ve ter. */
  tired: boolean;
  /** Yanındaki işaret: ünlem (Claude seni bekliyor) ya da onay (biten işi görmedin). */
  badge: "ask" | "done" | null;
};

/** Claude bu kadar çalıştıysa bitince sevinir (kısa cevaplarda her seferinde değil). */
export const CHEER_AFTER_MS = 8000;
export const CHEER_MS = 4400;

const COLD_C = 3;
const WEATHER_MAX_AGE_MS = 90 * 60_000;

/** Son hareketten bu kadar sonra uyur: gece çabuk, gündüz geç. */
export function sleepAfterMs(now: Date) {
  const h = now.getHours();
  return (h >= 23 || h < 7 ? 10 : 60) * 60_000;
}

/** Yılbaşı: 31 Aralık ve 1 Ocak. */
export function isParty(now: Date) {
  const [m, d] = [now.getMonth(), now.getDate()];
  return (m === 11 && d === 31) || (m === 0 && d === 1);
}

/** Yengecin umursadığı hava; eski veri sayılmaz. */
export function weatherMood(
  w: { temperature: number; fetchedAt: number } | null,
  kind: WeatherKind | null,
  unit: "C" | "F",
  now: number,
): "rain" | "cold" | null {
  if (!w || now - w.fetchedAt > WEATHER_MAX_AGE_MS) return null;
  if (kind === "rain" || kind === "drizzle" || kind === "thunder") return "rain";
  const c = unit === "F" ? ((w.temperature - 32) * 5) / 9 : w.temperature;
  return kind === "snow" || c <= COLD_C ? "cold" : null;
}

/** Aynı anda birkaç durum: seni bekliyor > iş bitti > çalışma > müzik > uyku > yağmur. Kulaklık şapkayı çıkarır. */
export function pickMood(s: {
  waiting: boolean;
  /** Biten iş henüz görülmedi. */
  unseen: boolean;
  cheer: boolean;
  working: boolean;
  playing: boolean;
  asleep: boolean;
  tired: boolean;
  party: boolean;
  weather: "rain" | "cold" | null;
}): Mood {
  const scene: Scene = s.waiting
    ? "ask"
    : s.cheer
      ? "done"
      : s.working
        ? "work"
        : s.playing
          ? "music"
          : s.asleep
            ? "sleep"
            : s.weather === "rain" && !s.party
              ? "rain"
              : "idle";
  const cold = s.weather === "cold";
  return {
    scene,
    phones: s.playing,
    hat: s.playing || scene === "rain" ? null : s.party ? "party" : cold ? "beanie" : null,
    // Laptop atkının önünü kapatır.
    scarf: cold && scene !== "work",
    tired: s.tired && scene !== "sleep" && scene !== "done",
    badge: scene === "ask" ? "ask" : s.unseen && scene !== "done" ? "done" : null,
  };
}

// --- kareler ------------------------------------------------------------------------

/** Sahne başına çizim aralığı (lib/frames.ts karesi; 2'nin katları). Boşta sürekli çizim yok. */
export const SCENE_EVERY: Record<Scene, number> = {
  ask: 2,
  done: 2,
  work: 2,
  music: 4,
  sleep: 8,
  rain: 4,
  idle: 8,
};

/** Parça adı → [x, y] kayması (ızgara karesi) ya da görünürlük. */
export type Frame = Record<string, [number, number] | boolean>;

const mod = (n: number, m: number) => ((n % m) + m) % m;
const DROPS = 4;
const BITS = 6;

/** Süzülen nota: yükselir, baştan başlar. */
const note = (n: number): [number, number] => [0, -0.5 * mod(n, 4)];

export function sceneFrame(scene: Scene, n: number): Frame {
  switch (scene) {
    case "ask": {
      // Birkaç kez el sallar, biraz durur.
      const k = mod(n, 16);
      return { armR: k < 8 ? [k % 2, -1] : [0, 0], bob: [0, k < 8 && k % 2 === 1 ? -0.5 : 0] };
    }
    case "work": {
      const pause = mod(n, 24) >= 20;
      return {
        armL: [0, !pause && n % 2 === 0 ? -0.5 : 0],
        armR: [0, !pause && n % 2 === 1 ? -0.5 : 0],
        look: [[0, 0.5, 0, -0.5][mod(Math.floor(n / 6), 4)]!, 0],
        note: note(Math.floor(n / 2)),
      };
    }
    case "music":
      return { bob: [0, n % 2 === 1 ? -0.5 : 0], note: note(n) };
    case "sleep": {
      const k = mod(n, 4);
      return { bob: [0, k < 2 ? 1 : 0.5], z1: k === 1 || k === 2, z2: k === 2 || k === 3 };
    }
    case "rain":
      return Object.fromEntries(
        Array.from({ length: DROPS }, (_, i) => [`drop${i}`, [0, 2.5 * mod(n + i * 3, 5)]]),
      );
    case "done": {
      const up = n % 2 === 1 ? -1 : 0;
      return {
        bob: [0, up / 2],
        armL: [0, up],
        armR: [0, up],
        ...Object.fromEntries(
          Array.from({ length: BITS }, (_, i) => [`bit${i}`, [0, mod(n + i * 3, 9)]]),
        ),
      };
    }
    case "idle":
      return {};
  }
}
