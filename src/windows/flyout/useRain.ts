import { useEffect, useRef, useState } from "react";
import { useConfig } from "../../lib/store";
import { fetchRainRaw } from "../../widgets/weather/api";
import {
  detectRain,
  initRain,
  parseSlots,
  stepRain,
  type RainEvent,
  type RainSlot,
  type RainState,
} from "./rainLogic";

/** Tahmin bu aralıkla yenilenir (Open-Meteo'ya hafif; günde ~140 istek). */
const POLL_MS = 10 * 60_000;
/** Olay durumu (başladı mı, kalktı mı) bu aralıkla yeniden hesaplanır. */
const TICK_MS = 15_000;
/** Bu süredir yenilenemeyen tahmin güvenilmez sayılır: etkinlik kalkar. */
const STALE_MS = 25 * 60_000;

type Forecast = { slots: RainSlot[]; at: number };

/**
 * Yağmur uyarısı: `enabled` iken tahmini kendisi çeker (hava durumu aracıyla aynı konum),
 * önümüzdeki 15–60 dk içinde başlayacak ilk yağışı döndürür; yoksa null. Ağ hatası sessiz,
 * sonraki turda yeniden denenir. Durum yalnızca bellekte (günde bir uyarı).
 */
export function useRain(enabled: boolean): RainEvent | null {
  const config = useConfig();
  const lat = config?.widgets.weather.lat;
  const lon = config?.widgets.weather.lon;
  const [state, setState] = useState<RainState>(() => initRain(Date.now()));
  const forecast = useRef<Forecast | null>(null);
  // Uyarıldı kaydı konum değişse de kalsın (aynı gün); yalnız tahmin atılır.
  const evaluate = useRef(() => {});
  useEffect(() => {
    evaluate.current = () => {
      const now = Date.now();
      const f = forecast.current;
      const ev = f && now - f.at < STALE_MS ? detectRain(f.slots, now) : null;
      setState((prev) => stepRain(prev, ev, now));
    };
  });

  useEffect(() => {
    if (!enabled || lat === undefined || lon === undefined) return;
    let dead = false;
    forecast.current = null;
    const pull = () => {
      fetchRainRaw({ lat, lon })
        .then((json) => {
          const slots = parseSlots(json);
          if (dead || !slots) return;
          forecast.current = { slots, at: Date.now() };
          evaluate.current();
        })
        .catch(() => {});
    };
    const first = window.setTimeout(pull, 0);
    const poll = window.setInterval(pull, POLL_MS);
    const tick = window.setInterval(() => evaluate.current(), TICK_MS);
    return () => {
      dead = true;
      forecast.current = null;
      window.clearTimeout(first);
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [enabled, lat, lon]);

  return enabled ? state.current : null;
}
