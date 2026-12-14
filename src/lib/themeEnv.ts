import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { commands, events, type Backdrop, type Config } from "./ipc";
import { dominantAccent, resolveScheme, type Scheme } from "./theme";
import { useService } from "./useService";

const DARK_QUERY = "(prefers-color-scheme: dark)";
/** Zamanlı kipte saat kontrolü: dakikada iki kez yeter. */
const TICK_MS = 30_000;

/**
 * Etkin renk takımı (`theme.mode`): "auto" Windows'un uygulama açık / koyu ayarını canlı izler
 * (WebView2 `prefers-color-scheme`), "schedule" saati izler. Her pencere kendi başına hesaplar.
 */
export function useScheme(theme: Config["theme"] | undefined): Scheme {
  const mode = theme?.mode ?? "dark";
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(DARK_QUERY).matches);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (mode !== "auto") return;
    const mq = window.matchMedia(DARK_QUERY);
    const on = () => setSystemDark(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [mode]);

  useEffect(() => {
    if (mode !== "schedule") return;
    setNow(new Date()); // eslint-disable-line react-hooks/set-state-in-effect
    const id = window.setInterval(() => setNow(new Date()), TICK_MS);
    return () => window.clearInterval(id);
  }, [mode]);

  return theme ? resolveScheme(theme, systemDark, now) : "dark";
}

/**
 * Duvar kâğıdı şeridinin baskın rengi (`theme.accent: "wallpaper"`); duvar kâğıdı değişince
 * (`events.backdrop`) yeniden hesaplanır. Kapalıyken servise bağlanmaz; renksiz görüntüde `null`.
 */
function useWallpaperAccent(enabled: boolean) {
  const [image, setImage] = useState<string | null>(null);
  const [result, setResult] = useState<{ image: string; accent: string | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let gotEvent = false;
    const unlisten = listen<Backdrop>(events.backdrop, (e) => {
      gotEvent = true;
      if (alive) setImage(e.payload?.image ?? null);
    });
    commands
      .getBackdrop()
      .then((b) => alive && !gotEvent && setImage(b?.image ?? null))
      .catch((e) => console.error("get_backdrop", e));
    return () => {
      alive = false;
      unlisten.then((off) => off());
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !image) return;
    let live = true;
    const done = (accent: string | null) => live && setResult({ image, accent });
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 32;
        c.height = 8;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return done(null);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        done(dominantAccent(ctx.getImageData(0, 0, c.width, c.height).data));
      } catch {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.src = image;
    return () => {
      live = false;
    };
  }, [enabled, image]);

  return enabled && image && result?.image === image ? result.accent : null;
}

/**
 * `resolveAccent`'a verilecek "otomatik" renk: Windows vurgusu; vurgu "wallpaper" ise duvar
 * kâğıdının baskın rengi (okunamazsa Windows'unki).
 */
export function useAccentSource(theme: Config["theme"] | undefined) {
  const system = useService(commands.getSystemAccent, events.accent);
  const wallpaper = useWallpaperAccent(theme?.accent === "wallpaper");
  return theme?.accent === "wallpaper" ? (wallpaper ?? system) : system;
}
