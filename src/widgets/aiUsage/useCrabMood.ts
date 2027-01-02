import { useEffect, useMemo, useRef, useState } from "react";
import type { ClaudeLive, Config } from "../../lib/ipc";
import { cachedCurrent } from "../weather/api";
import { describeWeather } from "../weather/wmo";
import { useMinute } from "./format";
import {
  CHEER_AFTER_MS,
  CHEER_MS,
  isParty,
  pickMood,
  sleepAfterMs,
  weatherMood,
  type Mood,
} from "./mood";

/** Claude uzunca bir işi bitirince birkaç saniye `true`. */
export function useCheer(live: ClaudeLive | undefined) {
  const [cheer, setCheer] = useState(false);
  const since = useRef<number | null>(null);
  const working = !!live?.working;
  const done = !!live?.done;
  useEffect(() => {
    if (working) since.current ??= Date.now();
  }, [working]);
  useEffect(() => {
    if (!done) return;
    const start = since.current;
    since.current = null;
    if (start === null || Date.now() - start < CHEER_AFTER_MS) return;
    setCheer(true);
    const id = window.setTimeout(() => setCheer(false), CHEER_MS);
    return () => {
      window.clearTimeout(id);
      setCheer(false);
    };
  }, [done]);
  return cheer;
}

/**
 * Yengecin şu anki hâli; ayar kapalıysa `null` (sade yengeç). Hava için ağa çıkmaz: dock'ta hava
 * durumu aracı varsa onun son verisine bakar.
 */
export function useCrabMood({
  config,
  live,
  cheer,
  playing,
  session,
}: {
  config: Config | null | undefined;
  live: ClaudeLive | undefined;
  cheer: boolean;
  playing: boolean;
  /** Oturum limiti: yüzde ve Claude'un uyarısı. */
  session: { percent: number; warning: boolean } | null;
}): Mood | null {
  const now = useMinute();
  const on = config?.widgets.aiUsage?.moods ?? true;
  const working = !!live?.working;
  const waiting = !!live?.waiting;
  const unseen = !!live?.unseen;

  // Son hareket: Claude ya da müzik başladı / durdu.
  const [activeAt, setActiveAt] = useState(() => Date.now());
  const [was, setWas] = useState({ working, playing });
  if (was.working !== working || was.playing !== playing) {
    setWas({ working, playing });
    setActiveAt(now);
  }

  const w = config?.widgets.weather;
  const inDock =
    !!config && Object.values(config.layout).some((s) => s.some((r) => r.id === "weather"));
  const weather = useMemo(() => {
    if (!on || !w || !inDock) return null;
    const data = cachedCurrent(w);
    return weatherMood(data, data && describeWeather(data.code).kind, w.unit, now);
  }, [on, w, inDock, now]);

  const date = new Date(now);
  const asleep = now - activeAt >= sleepAfterMs(date);
  const party = isParty(date);
  const tired = !!session && (session.warning || session.percent >= 80);
  return useMemo(
    () =>
      on
        ? pickMood({ waiting, unseen, cheer, working, playing, asleep, tired, party, weather })
        : null,
    [on, waiting, unseen, cheer, working, playing, asleep, tired, party, weather],
  );
}
