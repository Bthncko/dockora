import type { FlyoutStyle, FlyoutsConfig, NotifyAnchor, NotifyPosition } from "../../lib/ipc";
import { normStyle, sanitizeCss } from "./style";

/** Dışa aktarılan JSON'un işareti; başka bir JSON yanlışlıkla içe aktarılmasın. */
export const SHARE_FORMAT = "dockora-flyout-style";

type CardKey = "media" | "lockKeys" | "volume" | "brightness";
const CARDS: CardKey[] = ["media", "lockKeys", "volume", "brightness"];

/** Kart başına dışa / içe aktarılan görünüm alanları: "b" = bool, dizi = seçenekler. */
const SPEC: Record<CardKey, Record<string, "b" | string[]>> = {
  media: {
    compact: "b",
    centerText: "b",
    showPlayer: "b",
    showRepeat: "b",
    showShuffle: "b",
    showSeekbar: "b",
    background: ["none", "coverGlow", "risingGlow", "blur"],
  },
  lockKeys: { bold: "b", animated: "b" },
  volume: { aboveMedia: "b", mixer: "b", highlightActive: "b" },
  brightness: {},
};

const STYLE_KEYS: (keyof FlyoutStyle)[] = [
  "preset",
  "scale",
  "radius",
  "glassOpacity",
  "fill",
  "fillColor",
  "fillColor2",
  "showIcon",
  "showValue",
  "enter",
  "bounce",
  "holdOnHover",
  "customCss",
];

const ANCHORS: NotifyAnchor[] = [
  "topLeft",
  "topCenter",
  "topRight",
  "bottomLeft",
  "bottomCenter",
  "bottomRight",
];

type Card = Record<string, unknown>;
export type Shared = { style: Partial<FlyoutStyle>; cards: Partial<Record<CardKey, Card>> };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Görünüm ayarlarını (stil + kart başına alanlar) taşınabilir JSON metnine çevirir. */
export function exportStyle(f: FlyoutsConfig): string {
  const cards: Record<string, Card> = {};
  for (const k of CARDS) {
    const out: Card = {};
    for (const field of Object.keys(SPEC[k])) out[field] = (f[k] as unknown as Card)[field];
    const placement = f[k].placement;
    if (placement) out.placement = placement;
    cards[k] = out;
  }
  const style = Object.fromEntries(STYLE_KEYS.map((k) => [k, f.style[k]]));
  return JSON.stringify({ format: SHARE_FORMAT, version: 1, style, cards }, null, 2);
}

function placementOf(v: unknown): NotifyPosition | null {
  if (!isObj(v) || !ANCHORS.includes(v.anchor as NotifyAnchor)) return null;
  const n = (x: unknown) =>
    typeof x === "number" && Number.isFinite(x) ? Math.min(Math.max(x, -10000), 10000) : 0;
  return { anchor: v.anchor as NotifyAnchor, x: n(v.x), y: n(v.y) };
}

/** Metni şemaya göre doğrular; bilinmeyen alanları ve geçersiz değerleri atar. */
export function parseShared(text: string): { ok: true; value: Shared } | { ok: false } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  if (!isObj(raw) || raw.format !== SHARE_FORMAT || !isObj(raw.style)) return { ok: false };
  // Eksik / geçersiz alanlar normStyle'da varsayılana düşer; yalnızca bilinenler alınır.
  const style: Partial<FlyoutStyle> = {};
  for (const k of STYLE_KEYS) if (k in raw.style) (style as Card)[k] = raw.style[k];
  const clean = normStyle({ ...(normStyle({} as FlyoutStyle) as FlyoutStyle), ...style });
  const picked: Partial<FlyoutStyle> = {};
  for (const k of STYLE_KEYS) if (k in style) (picked as Card)[k] = clean[k];
  if (picked.customCss !== undefined) picked.customCss = sanitizeCss(picked.customCss);

  const cards: Shared["cards"] = {};
  const src = isObj(raw.cards) ? raw.cards : {};
  for (const k of CARDS) {
    const c = src[k];
    if (!isObj(c)) continue;
    const out: Card = {};
    for (const [field, kind] of Object.entries(SPEC[k])) {
      const v = c[field];
      if (kind === "b" ? typeof v === "boolean" : kind.includes(v as string)) out[field] = v;
    }
    const placement = placementOf(c.placement);
    if (placement) out.placement = placement;
    cards[k] = out;
  }
  return { ok: true, value: { style: picked, cards } };
}

/** Doğrulanmış içeriği ayara uygular (verilmeyen alanlar olduğu gibi kalır). */
export function applyShared(f: FlyoutsConfig, s: Shared): FlyoutsConfig {
  const next: FlyoutsConfig = { ...f, style: normStyle({ ...f.style, ...s.style }) };
  for (const k of CARDS) {
    const c = s.cards[k];
    if (!c) continue;
    const merged = { ...f[k], ...c } as FlyoutsConfig[typeof k];
    // Dışa aktarılan dosyada konum yoksa karttaki ayrı konum kalkar (dosya neyse o).
    if (!("placement" in c)) delete merged.placement;
    (next as unknown as Record<string, unknown>)[k] = merged;
  }
  return next;
}
