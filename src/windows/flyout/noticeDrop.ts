import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { events, type IslandNotice } from "../../lib/ipc";

/** Damla bu kadar sonra kendiliğinden kapanır (üstündeyken durur). */
export const DROP_MS = 5000;
/** Damlanın genişliği: önizleme (simge + başlık) ve üzerine gelince tam metin (CSS px). */
export const DROP_W = 288;
export const DROP_W_OPEN = 344;

/** Ada damlası: gelen bildirim ve damla açıkken gelen toplam sayısı. */
export type Drop = IslandNotice & { count: number };

/**
 * Rust'ın adaya yolladığı bildirim damlası (`island://notice`). Yeni bildirim eskisinin
 * yerine geçer (sayaç artar); bildirim merkezinden silinince damla da kalkar.
 */
export function useNoticeDrop() {
  const [drop, setDrop] = useState<Drop | null>(null);
  useEffect(() => {
    const un = [
      listen<IslandNotice>(events.islandNotice, (e) =>
        setDrop((prev) => ({
          ...e.payload,
          count: prev && prev.id !== e.payload.id ? prev.count + 1 : (prev?.count ?? 1),
        })),
      ),
      listen<number>(events.notifyGone, (e) =>
        setDrop((prev) => (prev && prev.id === e.payload ? null : prev)),
      ),
    ];
    return () => un.forEach((p) => p.then((off) => off()));
  }, []);
  return { drop, dismiss: () => setDrop(null) };
}

/** Damlanın süresi: `paused` iken (üzerine gelindi / görünmüyor) işlemez, yeni bildirimde baştan. */
export function useDropExpiry(drop: Drop | null, paused: boolean, expire: () => void) {
  const id = drop?.id;
  const count = drop?.count;
  useEffect(() => {
    if (id === undefined || paused) return;
    const timer = window.setTimeout(expire, DROP_MS);
    return () => window.clearTimeout(timer);
    // expire her çizimde yeni işlev: süreyi yalnızca bildirim / duraklatma sıfırlar.
  }, [id, count, paused]); // eslint-disable-line react-hooks/exhaustive-deps
}
