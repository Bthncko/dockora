import { createContext, useContext, useEffect, useState } from "react";
import { commands, events, type AudioState, type MediaState } from "../../lib/ipc";
import { useService } from "../../lib/useService";

/** Kartların konuştuğu dünya: gerçek komutlar / olaylar ya da ayarlardaki önizleme. */
export type CardEnv = {
  preview: boolean;
  cmd: typeof commands;
  media?: MediaState;
  audio?: AudioState;
};

export const CardEnvCtx = createContext<CardEnv>({ preview: false, cmd: commands });
export const useEnv = () => useContext(CardEnvCtx);

/** Önizleme komutları: hiçbiri bir şeyi değiştirmez; yalnızca örnek okumalar döner. */
export function previewCmd(sample: Partial<Record<keyof typeof commands, unknown>>) {
  return new Proxy({} as typeof commands, {
    get: (_, k: string) => () => Promise.resolve(sample[k as keyof typeof commands] ?? null),
  });
}

/** `useService`; önizlemede gerçek servis yerine örnek değer (dinleyici de gerçek olaya bağlanmaz). */
export function useMedia() {
  const env = useEnv();
  const live = useService<MediaState>(
    env.preview ? () => Promise.resolve(null) : commands.getMedia,
    env.preview ? "preview:none" : events.media,
  );
  return env.preview ? env.media : live;
}

export function useAudio() {
  const env = useEnv();
  const live = useService(
    env.preview ? () => Promise.resolve(null) : commands.getAudio,
    env.preview ? "preview:none" : events.audio,
  );
  return env.preview ? env.audio : live;
}

/**
 * Hapın görünmeyen içeriği (kapalı hapta bekleyen panel): `true` iken içerikteki sayaçlar ve
 * yoklamalar durur, açılırken hemen yenilenir. Yalnız hapın iç katmanını sarar (boşta görünen
 * kompakt içerik her zaman canlıdır); ayarlardaki önizlemede varsayılan `false`.
 */
export const DormantCtx = createContext(false);

/**
 * Çalışırken `ms` aralıkla yenilenen "şimdi" (ms). Görünmeyen içerikte (`DormantCtx`) durur,
 * yeniden görününce ilk tik beklenmeden güncellenir.
 */
export function useTick(running: boolean, ms = 250) {
  const dormant = useContext(DormantCtx);
  const [now, setNow] = useState(() => Date.now());
  const on = running && !dormant;
  useEffect(() => {
    if (!on) return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, ms);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [on, ms]);
  return now;
}
