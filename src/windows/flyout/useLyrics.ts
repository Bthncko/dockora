import { useEffect, useMemo, useRef, useState } from "react";
import { commands, type MediaState } from "../../lib/ipc";
import {
  hasText,
  lineAt,
  nextStart,
  parseLrc,
  posNow,
  syncClock,
  trackKey,
  viewAt,
  type LyricLine,
  type LyricView,
  type PosClock,
} from "./lyricsLogic";

/** Şarkı değişince söz bu kadar bekledikten sonra istenir (art arda atlamada istek yağmasın). */
const DEBOUNCE_MS = 1500;
/** Oynatıcının konumu bu aralıkla yeniden okunur (arada yerel saat ilerletir; sarma burada yakalanır). */
const POLL_MS = 2500;
/** Başarısız (ağ hatası) şarkı bu süre dolmadan yeniden istenmez. */
const RETRY_MS = 60_000;
/** İki satır arası en uzun bekleme (ms): saat sapmasına karşı bu sürede bir yeniden bakılır. */
const MAX_WAIT_MS = 5000;

type Loaded = { key: string; lines: LyricLine[] };

/**
 * Canlı şarkı sözleri: `enabled` iken (ayar açık + müzik çalıyor) şarkı değişince söz Rust
 * üzerinden (`lyrics_get`, LRCLIB) bir kez istenir; aynı şarkı çaldıkça yeniden sorulmaz. Söz yok
 * ya da ağ hatası sessizce null. Konum oynatıcıdan düzenli okunur, arada yerel saatle ilerletilir;
 * satır değişim anında tek zamanlayıcıyla güncellenir (saniyede bir yoklama yok).
 */
export function useLyrics(
  enabled: boolean,
  media: MediaState | undefined,
): { view: LyricView; idx: number } | null {
  const key = media ? trackKey(media) : "";
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Geçerli satır dizini hangi söz listesine ait olduğuyla birlikte tutulur (şarkı değişince -1 sayılır).
  const [at, setAt] = useState<{ lines: LyricLine[]; idx: number } | null>(null);
  // Güncel şarkı (gecikmiş yanıt başka şarkıya yazılmasın) ve deneme kaydı.
  const keyRef = useRef(key);
  const tried = useRef<{ key: string; failedAt: number | null } | null>(null);
  const metaRef = useRef(media);
  useEffect(() => {
    keyRef.current = key;
    metaRef.current = media;
  });

  // Şarkı değişimi: kısa bekleme, sonra süre (konum saatinden) + söz isteği.
  useEffect(() => {
    if (!enabled || !key) return;
    const t = tried.current;
    if (loaded?.key === key) return;
    if (t?.key === key && (t.failedAt === null || Date.now() - t.failedAt < RETRY_MS)) return;
    const id = window.setTimeout(async () => {
      const m = metaRef.current;
      if (!m || keyRef.current !== key) return;
      const mine = { key, failedAt: null as number | null };
      tried.current = mine;
      try {
        const tl = await commands.mediaTimeline().catch(() => null);
        const secs = tl ? Math.round(tl.durationMs / 1000) : 0;
        const text = await commands.lyricsGet(m.title, m.artist, m.album ?? "", secs);
        const lines = text ? parseLrc(text) : [];
        if (keyRef.current === key) setLoaded({ key, lines: hasText(lines) ? lines : [] });
      } catch {
        mine.failedAt = Date.now();
      }
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [enabled, key, loaded?.key]);

  const lines = enabled && loaded?.key === key && loaded.lines.length > 0 ? loaded.lines : null;

  // Konum saati ve satır zamanlayıcısı.
  useEffect(() => {
    if (!lines) return;
    let alive = true;
    let timer = 0;
    let clock: PosClock | null = null;
    const step = () => {
      window.clearTimeout(timer);
      if (!alive || !clock) return;
      const pos = posNow(clock, performance.now());
      const i = lineAt(lines, pos);
      setAt({ lines, idx: i });
      const next = nextStart(lines, i);
      if (clock.playing && next !== null) {
        timer = window.setTimeout(step, Math.min(Math.max(next - pos, 30), MAX_WAIT_MS));
      }
    };
    const poll = () =>
      commands
        .mediaTimeline()
        .then((tl) => {
          if (!alive || !tl) return;
          clock = syncClock(clock, tl.positionMs, tl.playing, performance.now());
          step();
        })
        .catch(() => {});
    poll();
    const id = window.setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.clearInterval(id);
    };
  }, [lines]);

  const idx = at && at.lines === lines ? at.idx : -1;
  const view = useMemo(() => (lines ? viewAt(lines, idx) : null), [lines, idx]);
  return view ? { view, idx } : null;
}
