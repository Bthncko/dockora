import { useContext, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { PreviewCtx, SERVICE_SAMPLES } from "./preview";
import { withRetry } from "./retry";

/**
 * Servis deseni (bölüm 2): açılışta `get` ile ilk durumu al, sonra olayla güncelle.
 * Olay, ilk yanıttan önce gelirse olaydaki (daha yeni) değer korunur.
 */
export function useService<T>(get: () => Promise<T>, event: string): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  // Ayarlardaki dock önizlemesi: gerçek servise bağlanma, örnek değeri ver.
  const preview = useContext(PreviewCtx);

  useEffect(() => {
    if (preview) return;
    let alive = true;
    let gotEvent = false;
    const unlisten = listen<T>(event, (e) => {
      gotEvent = true;
      if (alive) setValue(e.payload);
    });
    // Açılışta Rust durumu henüz kaydetmemiş olabilir (lib/retry.ts).
    withRetry(get, () => alive && !gotEvent)
      .then((v) => {
        if (alive && !gotEvent) setValue(v);
      })
      .catch((e) => alive && !gotEvent && console.error(event, e));
    return () => {
      alive = false;
      unlisten.then((off) => off());
    };
    // get ve event sabit kabul edilir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return preview ? (SERVICE_SAMPLES[event] as T | undefined) : value;
}
