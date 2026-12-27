// Haptaki küçük canlı hareketlerin `ms` anındaki duruşu (lib/frames.ts çizdirir).

/** 0 → 1 → 0: `peak` oranında tepe yapan düz iniş çıkış. */
function swing(ms: number, period: number, peak: number) {
  const p = (((ms % period) + period) % period) / period;
  return p < peak ? p / peak : (1 - p) / (1 - peak);
}

const WAVE_SHIFT = [0, 300, 600, 150];

/** Müzik çubuğu: 0,3–1 arası boy. */
export function waveScale(ms: number, bar: number) {
  return 0.3 + 0.7 * swing(ms + (WAVE_SHIFT[bar] ?? 0), 900, 0.5);
}

/** Claude'un üç noktası: sırayla parlayıp hafif kalkar. */
export function dotPose(ms: number, dot: number) {
  const k = swing(ms - 160 * dot, 1000, 0.4);
  return { opacity: 0.35 + 0.65 * k, y: -1.5 * k };
}

/** Kullanımda noktası (mikrofon, kamera): 1–0,45 arası nefes. */
export function pulse(ms: number) {
  return 1 - 0.55 * swing(ms, 1800, 0.5);
}
