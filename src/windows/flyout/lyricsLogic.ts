/**
 * Canlı şarkı sözleri (A9): saf mantık. LRC ayrıştırma, konuma göre satır bulma ve çalma
 * konumunun yerel saatle ilerletilmesi. Ağ ve React burada yok (testler: scripts/lyrics-logic.test.mjs).
 */

export type LyricLine = {
  /** Satırın başladığı an (ms). */
  t: number;
  /** Boş satır = ara (enstrümantal), hapta bir şey gösterilmez. */
  text: string;
};

/** [mm:ss], [mm:ss.x], [mm:ss.xx], [mm:ss.xxx] ve [mm:ss:xx] (bazı dosyalar iki noktalı). */
const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
/** Satırın başında dizilen tüm zaman damgaları. */
const LEAD = /^(?:\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\])+/;
/** [offset:+500] gibi etiket (ms). Yalnızca bu etiket işlenir, öteki üst veriler atılır. */
const OFFSET = /^\s*\[offset:\s*([+-]?\d+)\s*\]\s*$/i;
/** Gelişmiş LRC'deki sözcük damgaları: <00:12.34>. */
const WORD_STAMP = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

/** Kesir basamaklarını ms'ye çevirir: "5" -> 500, "50" -> 500, "500" -> 500, "05" -> 50. */
const fracMs = (f: string | undefined) => (f ? Math.round(Number(`0.${f}`) * 1000) : 0);

/**
 * LRC metnini zamana göre sıralı satırlara çevirir. Bir satırda birden çok zaman damgası olabilir
 * ("[00:10.00][01:20.00]nakarat"): her biri ayrı satır olur. Üst veri etiketleri ([ar:], [ti:]…)
 * ve damgasız satırlar atılır; boş metinli damgalar ara satırı olarak kalır.
 */
export function parseLrc(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  let offset = 0;
  for (const raw of text.split(/\r?\n/)) {
    const off = OFFSET.exec(raw);
    if (off) {
      offset = Number(off[1]);
      continue;
    }
    const lead = LEAD.exec(raw);
    if (!lead) continue;
    const body = raw.slice(lead[0].length).replace(WORD_STAMP, "").trim();
    for (const m of lead[0].matchAll(STAMP)) {
      const t = Number(m[1]) * 60_000 + Number(m[2]) * 1000 + fracMs(m[3]);
      out.push({ t: Math.max(0, t - offset), text: body });
    }
  }
  // Kararlı sıralama: aynı anda başlayanlar dosyadaki sırasını korur.
  return out
    .map((l, i) => ({ l, i }))
    .sort((a, b) => a.l.t - b.l.t || a.i - b.i)
    .map((x) => x.l);
}

/** En az bir gerçek (boş olmayan) satırı var mı: hapta gösterilecek söz sayılır mı. */
export const hasText = (lines: readonly LyricLine[]) => lines.some((l) => l.text !== "");

/** `pos` anında geçerli satırın dizini (başlamış son satır); ilk satırdan önceyse -1. */
export function lineAt(lines: readonly LyricLine[], pos: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= pos) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Önceki / geçerli / sonraki satır metni (yok ya da ara satırı = ""). */
export type LyricView = { prev: string; cur: string; next: string };

export function viewAt(lines: readonly LyricLine[], idx: number): LyricView {
  const at = (i: number) => (i >= 0 && i < lines.length ? lines[i].text : "");
  return { prev: at(idx - 1), cur: at(idx), next: at(idx + 1) };
}

/** Geçerli satırdan sonraki satırın başlama anı (ms); son satırdaysa null. */
export function nextStart(lines: readonly LyricLine[], idx: number): number | null {
  return idx + 1 < lines.length ? lines[idx + 1].t : null;
}

// --- çalma konumu --------------------------------------------------------------------

/** Konum saati: `pos` ms, `at` anında (yerel saat) ölçüldü; çalıyorsa ilerler, duraklatılmışsa donar. */
export type PosClock = { pos: number; at: number; playing: boolean };

/** Bundan küçük sapmalar yerel saatle yumuşatılır (bildirim gecikmesi satırı titretmesin). */
export const SMOOTH_MS = 400;

/** `now` anındaki konum (ms). */
export const posNow = (c: PosClock, now: number): number =>
  c.playing ? c.pos + Math.max(0, now - c.at) : c.pos;

/**
 * Yeni bir konum bildirimi (`reported`, `playing`) geldiğinde saati günceller: küçük sapmada yerel
 * saat korunur (titreme yok); `SMOOTH_MS`'den büyük sapma (sarma, atlama) doğrudan bildirimi alır.
 * Duraklatma / sürdürme durumu her zaman bildirimden gelir.
 */
export function syncClock(prev: PosClock | null, reported: number, playing: boolean, now: number) {
  if (!prev || prev.playing !== playing) return { pos: reported, at: now, playing };
  const local = posNow(prev, now);
  if (Math.abs(local - reported) <= SMOOTH_MS)
    return prev.playing ? { ...prev } : { ...prev, pos: reported };
  return { pos: reported, at: now, playing };
}

/** Şarkı kimliği: kaynak uygulama + ad + sanatçı + albüm (küçük harf, kırpılmış). */
export const trackKey = (m: { title: string; artist: string; album: string; sourceApp: string }) =>
  [m.sourceApp, m.title, m.artist, m.album].map((s) => s.trim().toLowerCase()).join("\u0001");
