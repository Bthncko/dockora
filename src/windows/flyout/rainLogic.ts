/**
 * Yağmur uyarısı mantığı (A8): saf işlevler, ağ ve arayüz yok. Open-Meteo `minutely_15`
 * verisinden "yağış kaç dakika sonra başlıyor" bulunur; aynı olay günde bir kez uyarılır.
 * Testler: `scripts/rain-logic.test.mjs` (`node --test scripts/`).
 */

export const SLOT_MS = 15 * 60_000;
/** Bir 15 dakikalık dilimde bu kadar (mm) ya da fazlası "yağış" sayılır. */
export const RAIN_MM = 0.1;
/** Yağış en çok bu kadar sonra başlıyorsa uyarılır. */
export const LEAD_MAX_MS = 60 * 60_000;
/** Aynı olayın tahmini bu kadar (ms) kaysa hâlâ aynı olay sayılır (bir dilim). */
const SAME_MS = SLOT_MS;
/** Hapta ve geniş görünümde çizilen dilim sayısı (2 saat). */
export const STRIP_SLOTS = 8;

/** Bir dilim: `start` dilimin başı (Unix ms), `mm` o 15 dakikadaki yağış. */
export type RainSlot = { start: number; mm: number; prob: number | null };

export type Intensity = "light" | "moderate" | "heavy";

export type RainEvent = {
  /** Yağışın başlayacağı an (dilim başı, Unix ms). */
  start: number;
  /** Başlangıçtan itibaren ardışık yağışlı dilimlerdeki en yüksek yağış (mm / 15 dk). */
  peakMm: number;
  intensity: Intensity;
  /** Yağış olasılığı (%, olay diliminde); veri yoksa null. */
  prob: number | null;
  /** Şimdiki diliminden başlayan 2 saatlik yağış çubukları (mm / 15 dk). */
  strip: number[];
};

/**
 * Open-Meteo yanıtından dilimler. `minutely_15` zamanları dilimin SONUNU işaretler
 * (önceki 15 dakikanın toplamı) ve istek `timezone=GMT` ile yapılır; bu yüzden başlangıç
 * = zaman − 15 dk. Beklenmeyen biçimde null.
 */
export function parseSlots(json: unknown): RainSlot[] | null {
  const m = (json as { minutely_15?: Record<string, unknown> } | null)?.minutely_15;
  const time = m?.time;
  const mm = m?.precipitation;
  if (!Array.isArray(time) || !Array.isArray(mm) || time.length === 0) return null;
  const prob = Array.isArray(m?.precipitation_probability) ? m.precipitation_probability : [];
  const out: RainSlot[] = [];
  for (let i = 0; i < time.length; i++) {
    const end = Date.parse(`${String(time[i])}:00Z`);
    const v = mm[i];
    if (Number.isNaN(end) || typeof v !== "number") continue;
    const p = prob[i];
    out.push({ start: end - SLOT_MS, mm: v, prob: typeof p === "number" ? p : null });
  }
  return out.length > 0 ? out : null;
}

/** Hafif / orta / şiddetli: WMO saatlik eşikleri (2,5 ve 7,6 mm/sa) 15 dakikaya bölünmüş. */
export function intensityOf(mmPer15: number): Intensity {
  if (mmPer15 < 0.625) return "light";
  if (mmPer15 < 1.9) return "moderate";
  return "heavy";
}

const rainy = (s: RainSlot, thr: number) => s.mm >= thr;

/**
 * Şu an yağıyor mu: şimdiyi kapsayan dilim yağışlıysa. (Dilim hem şimdiyi hem sonrasını
 * kapsar; yağış zaten başlamış sayılır ve uyarı verilmez.)
 */
export function isRaining(slots: readonly RainSlot[], now: number, thr = RAIN_MM): boolean {
  return slots.some((s) => s.start <= now && now < s.start + SLOT_MS && rainy(s, thr));
}

/**
 * Önümüzdeki `LEAD_MAX_MS` içinde başlayacak ilk yağış olayı; şu an yağıyorsa ya da
 * yağış yoksa null. Başlangıcı geçmişte kalan dilimler yok sayılır.
 */
export function detectRain(
  slots: readonly RainSlot[],
  now: number,
  thr = RAIN_MM,
): RainEvent | null {
  if (isRaining(slots, now, thr)) return null;
  const sorted = [...slots].sort((a, b) => a.start - b.start);
  const i = sorted.findIndex((s) => s.start > now && rainy(s, thr));
  const first = sorted[i];
  if (!first || first.start - now > LEAD_MAX_MS) return null;
  let peak = 0;
  for (let k = i; k < sorted.length; k++) {
    const s = sorted[k]!;
    // Ardışık yağışlı dilimler: aralık ya da kuru dilim olayı bitirir.
    if (!rainy(s, thr) || s.start !== first.start + (k - i) * SLOT_MS) break;
    peak = Math.max(peak, s.mm);
  }
  const strip = sorted
    .filter((s) => s.start + SLOT_MS > now)
    .slice(0, STRIP_SLOTS)
    .map((s) => s.mm);
  return {
    start: first.start,
    peakMm: peak,
    intensity: intensityOf(peak),
    prob: first.prob,
    strip,
  };
}

/** Ada gösterilecek dakika: dilime (15 dk) yuvarlanır; 0 = "birazdan". */
export function minutesLabel(start: number, now: number): number {
  return Math.round(Math.max(0, start - now) / SLOT_MS) * 15;
}

/** Uyarı durumu: bugün uyarılmış olaylar ve şu an gösterilen olay. Yalnızca bellekte. */
export type RainState = { day: string; done: number[]; current: RainEvent | null };

const dayKey = (now: number) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

export const initRain = (now: number): RainState => ({ day: dayKey(now), done: [], current: null });

/**
 * Bir yoklama / tik adımı: gün değişince sıfırlanır; gösterilen olayın başlangıcı geçtiyse
 * "uyarıldı" yazılır ve etkinlik biter; yeni olay bugün zaten uyarılmışsa (başlangıcı en çok
 * bir dilim kaymış olsa da) gösterilmez. `ev` null ise (yağış yok / yağıyor / veri eski)
 * gösterilen olay kalkar ama uyarıldı sayılmaz.
 */
export function stepRain(prev: RainState, ev: RainEvent | null, now: number): RainState {
  const day = dayKey(now);
  const sameDay = day === prev.day;
  let done = sameDay ? prev.done : [];
  const shown = sameDay ? prev.current : null;
  if (shown && now >= shown.start) done = [...done, shown.start];
  if (!ev || done.some((d) => Math.abs(d - ev.start) <= SAME_MS))
    return { day, done, current: null };
  return { day, done, current: ev };
}
