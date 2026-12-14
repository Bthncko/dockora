import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { commands, events, type ClipItem, type ClipboardState } from "../../lib/ipc";
import { useService } from "../../lib/useService";

/** Kısayolla açılan panelin (imleç hapa gelmese de) açık kalma süresi (ms). */
const FOCUS_MS = 9000;

export type ClipboardView = {
  items: ClipItem[];
  /** Kısayola basıldı: panel pano listesine açılır ve bir süre açık kalır. */
  focus: boolean;
  /** Odağı bırak (öğe seçildi). */
  release: () => void;
};

const NONE: ClipItem[] = [];

/** Pano geçmişi: Rust'taki liste + kısayol olayı. Özellik kapalıyken hiçbir şey dinlenmez. */
export function useClipboard(on: boolean): ClipboardView {
  const state = useService<ClipboardState>(commands.clipboardGet, events.clipboard);
  const [focus, setFocus] = useState(false);
  const timer = useRef(0);
  const release = useCallback(() => {
    window.clearTimeout(timer.current);
    setFocus(false);
  }, []);
  useEffect(() => {
    if (!on) return;
    const un = listen(events.clipboardOpen, () => {
      setFocus(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setFocus(false), FOCUS_MS);
    });
    return () => {
      window.clearTimeout(timer.current);
      setFocus(false);
      un.then((off) => off());
    };
  }, [on]);
  const items = on ? (state?.items ?? NONE) : NONE;
  const f = on && focus;
  return useMemo(() => ({ items, focus: f, release }), [items, f, release]);
}
