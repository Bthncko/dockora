import type { CalEvent } from "../../widgets/calendar/ics";

/** "Şimdi" haberinin başlangıçtan sonra hapta kalma süresi (ms). */
export const NOW_MS = 60_000;
/** Başlamasına bu kadar kala (ms) ya da başlamışken öncelik toplantı sayacını geçer. */
const URGENT_MS = 2 * 60_000;

/**
 * Geri sayımı gösterilecek toplantı: günlük olmayan, başlamasına `leadMin` dakika ya da daha az
 * kalmış (veya yeni başlamış: `NOW_MS` içinde) en erken etkinlik; yoksa null.
 */
export function pickCountdown(
  events: readonly CalEvent[],
  now: number,
  leadMin: number,
): CalEvent | null {
  let best: CalEvent | null = null;
  for (const e of events) {
    if (e.allDay) continue;
    const toStart = e.start.getTime() - now;
    if (toStart > leadMin * 60_000 || toStart <= -NOW_MS) continue;
    if (!best || e.start < best.start) best = e;
  }
  return best;
}

/** Son dakikalarda ve başlayınca 110 (zamanlayıcıyı geçer), daha önce 75 (indirmenin altı). */
export const calendarPriority = (toStartMs: number): number => (toStartMs <= URGENT_MS ? 110 : 75);
