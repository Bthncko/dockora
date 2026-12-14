import type { Config, DockConfig, DockPreset, WidgetLook } from "../../lib/ipc";
import { LOOK_CAPS, cleanLook } from "../../widgets/look";
import { registry } from "../../widgets/registry";
import { DOCK_PRESET_IDS } from "./style";
import { CSS_MAX, sanitizeCss } from "../flyout/style";

/** Dışa aktarılan JSON'un işareti; başka bir JSON yanlışlıkla içe aktarılmasın. */
export const SHARE_FORMAT = "dockora-dock-style";
/** Yapıştırılan metnin en büyük uzunluğu (özel CSS 8 KB + gerisi için bol). */
export const SHARE_MAX = 64 * 1024;

type Layout = Config["layout"];
const SECTIONS = ["left", "center", "right"] as const;

/** Doğrulanmış içe aktarma: yalnızca dosyada olan parçalar dolu. */
export type Shared = {
  dock?: Partial<DockConfig>;
  /** Bölüm başına araç kimlikleri (bilinen, yinelenmeyen). */
  layout?: Record<(typeof SECTIONS)[number], string[]>;
  look?: Record<string, WidgetLook>;
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const HEX = /^#[0-9a-f]{6}$/i;
const BORDERS: DockConfig["border"][] = ["none", "hairline", "glow"];
const BACKGROUNDS: DockConfig["background"][] = [
  "glass",
  "solid",
  "gradient",
  "tinted",
  "transparent",
];
const SIZES = ["s", "m", "l"];

/** Dock alanları ve sınırları (Rust `config.rs` sabitleriyle aynı). */
const NUMBERS: Record<string, [number, number]> = {
  height: [40, 88],
  edgeGap: [0, 32],
  iconSize: [28, 64],
  iconGap: [0, 16],
  magnify: [1, 2.2],
  shadow: [0, 1],
};
const BOOLS = ["floating", "reserve", "separators"] as const;

const num = (v: unknown, [lo, hi]: [number, number]) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : undefined;

/** Dock ayarını (yerleşim ve araç görünümleriyle) taşınabilir JSON metnine çevirir. */
export function exportDock(dock: DockConfig, layout: Layout, look: Record<string, WidgetLook>) {
  const ids = (s: (typeof SECTIONS)[number]) =>
    layout[s].map((r) => r.id).filter((id) => registry[id]);
  return JSON.stringify(
    {
      format: SHARE_FORMAT,
      version: 1,
      dock,
      layout: { left: ids("left"), center: ids("center"), right: ids("right") },
      look,
    },
    null,
    2,
  );
}

/** Metni şemaya göre doğrular; bilinmeyen alanları atar, değerleri sınırlar, CSS'i süzer. */
export function parseDock(text: string): { ok: true; value: Shared } | { ok: false } {
  if (text.length > SHARE_MAX) return { ok: false };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  if (!isObj(raw) || raw.format !== SHARE_FORMAT) return { ok: false };
  const value: Shared = {};

  if (isObj(raw.dock)) {
    const d = raw.dock;
    const dock: Record<string, unknown> = {};
    if (DOCK_PRESET_IDS.includes(d.preset as DockPreset)) dock.preset = d.preset;
    for (const [k, range] of Object.entries(NUMBERS)) {
      const n = num(d[k], range);
      if (n !== undefined) dock[k] = n;
    }
    for (const k of BOOLS) if (typeof d[k] === "boolean") dock[k] = d[k];
    if (d.radius === null) dock.radius = null;
    else {
      const r = num(d.radius, [0, 60]);
      if (r !== undefined) dock.radius = r;
    }
    if (d.width === "full" || d.width === "content") dock.width = d.width;
    else {
      const w = num(d.width, [40, 100]);
      if (w !== undefined) dock.width = w;
    }
    if (BORDERS.includes(d.border as DockConfig["border"])) dock.border = d.border;
    if (BACKGROUNDS.includes(d.background as DockConfig["background"]))
      dock.background = d.background;
    for (const k of ["bgColor", "bgColor2"]) {
      if (typeof d[k] === "string" && HEX.test(d[k])) dock[k] = d[k].toLowerCase();
    }
    if (typeof d.customCss === "string")
      dock.customCss = sanitizeCss(d.customCss.slice(0, CSS_MAX));
    value.dock = dock as Partial<DockConfig>;
  }

  if (isObj(raw.layout)) {
    const seen = new Set<string>();
    const layout = { left: [], center: [], right: [] } as unknown as NonNullable<Shared["layout"]>;
    for (const s of SECTIONS) {
      const list = Array.isArray(raw.layout[s]) ? (raw.layout[s] as unknown[]) : [];
      for (const id of list) {
        if (typeof id !== "string" || !registry[id] || seen.has(id)) continue;
        seen.add(id);
        layout[s].push(id);
      }
    }
    value.layout = layout;
  }

  if (isObj(raw.look)) {
    const look: Record<string, WidgetLook> = {};
    for (const [id, l] of Object.entries(raw.look)) {
      // Ortak görünümü olmayan araçlar (apps) ve bilinmeyenler atılır.
      if (!registry[id] || LOOK_CAPS[id] === null || !isObj(l)) continue;
      const out: WidgetLook = {};
      if (typeof l.showIcon === "boolean") out.showIcon = l.showIcon;
      if (typeof l.showLabel === "boolean") out.showLabel = l.showLabel;
      if (typeof l.pill === "boolean") out.pill = l.pill;
      if (typeof l.compact === "boolean") out.compact = l.compact;
      if (typeof l.color === "string" && HEX.test(l.color)) out.color = l.color.toLowerCase();
      if (typeof l.size === "string" && SIZES.includes(l.size))
        out.size = l.size as "s" | "m" | "l";
      const clean = cleanLook(out);
      if (Object.keys(clean).length > 0) look[id] = clean;
    }
    value.look = look;
  }

  return { ok: true, value };
}
