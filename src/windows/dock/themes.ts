import type { Config, DockConfig, FlyoutStyle, WidgetLook } from "../../lib/ipc";
import { DEFAULT_DOCK } from "../../lib/theme";
import { normStyle } from "../flyout/style";
import { SHARE_FORMAT as FLY_FORMAT, parseShared } from "../flyout/share";
import { SHARE_FORMAT as DOCK_FORMAT, SHARE_MAX, parseDock } from "./share";
import { GRADIENT_PRESETS, applyPreset, minimalLook } from "./style";

// Tema paketi (PLAN-DOCK D5): dock görünümü + araç görünümleri + gösterge stili + renk takımı.
// Yerleşim isteğe bağlıdır (varsayılan: dahil değil). Hazır temalar burada, kullanıcınınkiler
// `config.themes` içinde; ikisi de aynı `ThemeData` şeklindedir.

/** Dosya / pano biçiminin işareti; başka bir JSON yanlışlıkla içe aktarılmasın. */
export const THEME_FORMAT = "dockora-theme";

type Theme = Config["theme"];
type Section = "left" | "center" | "right";

/** Temanın taşıdığı renk takımı: ölçek ve hareket kullanıcının kişisel tercihidir, dahil değil. */
export type ThemeColors = Pick<
  Theme,
  "accent" | "opacity" | "radius" | "glass" | "font" | "mode" | "lightFrom" | "lightTo"
>;

export const DEFAULT_COLORS: ThemeColors = {
  accent: "#3b9eff",
  opacity: 0.85,
  radius: 16,
  glass: "wallpaper",
  font: "inter",
  mode: "dark",
  lightFrom: "07:00",
  lightTo: "19:00",
};

export type ThemeData = {
  colors: Partial<ThemeColors>;
  /** `reserve` (iş alanından yer ayırma) tema değil davranıştır: temalar ona dokunmaz. */
  dock: Partial<Omit<DockConfig, "reserve">>;
  look: Record<string, WidgetLook>;
  flyouts: Partial<FlyoutStyle>;
  /** Bölüm başına araç kimlikleri; yoksa tema yerleşime dokunmaz. */
  layout?: Record<Section, string[]>;
};

export type ThemePack = { id: string; name: string; builtin?: boolean; data: ThemeData };

/** `reserve` temaya girmez (davranıştır); verilen ayarın kopyasından çıkarılır. */
function stripReserve<T extends Partial<DockConfig>>(dock: T): Omit<T, "reserve"> {
  const copy = { ...dock };
  delete copy.reserve;
  return copy;
}
const DOCK_BASE = stripReserve(DEFAULT_DOCK);
const gradient = (id: string) => GRADIENT_PRESETS.find((g) => g.id === id) ?? GRADIENT_PRESETS[0];

const dockOf = (preset: DockConfig["preset"], extra: Partial<DockConfig> = {}) =>
  stripReserve({ ...applyPreset(DEFAULT_DOCK, preset), ...extra });

const night = gradient("night");

/** Hazır temalar. "default" bugünkü görünümdür (tüm alanlar varsayılan). */
export const BUILTIN_THEMES: ThemePack[] = [
  {
    id: "default",
    name: "Varsayılan",
    builtin: true,
    data: { colors: {}, dock: {}, look: {}, flyouts: {} },
  },
  {
    id: "macos",
    name: "Klasik Dock",
    builtin: true,
    data: {
      colors: { accent: "#0a84ff", opacity: 0.7, radius: 18 },
      dock: dockOf("macos"),
      look: {},
      flyouts: { preset: "apple" },
    },
  },
  {
    id: "night",
    name: "Gece Mavisi",
    builtin: true,
    data: {
      colors: { accent: "#6aa8ff", radius: 18 },
      dock: dockOf("floating", {
        background: "gradient",
        bgColor: night.from,
        bgColor2: night.to,
        border: "glow",
      }),
      look: {},
      flyouts: { preset: "fluent", fill: "gradient", fillColor: "#6aa8ff", fillColor2: night.to },
    },
  },
  {
    id: "white",
    name: "Minimal Beyaz",
    builtin: true,
    data: {
      colors: { accent: "#4a5568", mode: "light", opacity: 0.8, radius: 10 },
      dock: dockOf("minimal"),
      look: minimalLook(),
      flyouts: { preset: "minimal", fill: "accent" },
    },
  },
  {
    id: "neon",
    name: "Neon",
    builtin: true,
    data: {
      colors: { accent: "#ff2bd6", radius: 20 },
      dock: dockOf("island", {
        background: "solid",
        bgColor: "#0b0614",
        border: "glow",
        shadow: 0.8,
      }),
      look: {},
      flyouts: { preset: "ring", fill: "custom", fillColor: "#ff2bd6", enter: "grow", bounce: 0.6 },
    },
  },
  {
    id: "paper",
    name: "Kâğıt",
    builtin: true,
    data: {
      colors: { accent: "#b5651d", mode: "light", opacity: 0.9, radius: 10, font: "system" },
      dock: dockOf("floating", {
        background: "solid",
        bgColor: "#f4efe6",
        border: "hairline",
        radius: 10,
        shadow: 0.25,
      }),
      look: {},
      flyouts: { preset: "segmented", fill: "custom", fillColor: "#8a5a2b", glassOpacity: 0.9 },
    },
  },
];

export const findTheme = (id: string, user: Config["themes"]): ThemePack | undefined =>
  BUILTIN_THEMES.find((t) => t.id === id) ??
  (() => {
    const u = user.find((x) => x.id === id);
    if (!u) return undefined;
    const r = parseData(u.data);
    return r ? { id: u.id, name: u.name, data: r } : undefined;
  })();

// --- uygulama ---------------------------------------------------------------------------

/** Temanın ayara etkisi. Varsayılanlar eksik alanları doldurur (tema her şeyi tanımlar). */
export function applyThemeData(c: Config, data: ThemeData, withLayout: boolean): Config {
  const next: Config = {
    ...c,
    theme: {
      ...c.theme,
      ...DEFAULT_COLORS,
      ...data.colors,
      dock: { ...DOCK_BASE, reserve: c.theme.dock?.reserve ?? true, ...data.dock } as DockConfig,
    },
    widgets: { ...c.widgets, look: data.look },
    flyouts: {
      ...c.flyouts,
      style: normStyle({ ...normStyle({} as FlyoutStyle), ...data.flyouts }),
    },
  };
  if (withLayout && data.layout) {
    next.layout = {
      left: data.layout.left.map((id) => ({ id })),
      center: data.layout.center.map((id) => ({ id })),
      right: data.layout.right.map((id) => ({ id })),
    };
  }
  return next;
}

/** Uygulanınca geri alınacak parçalar (renkler, dock, araç görünümleri, gösterge stili, yerleşim). */
export type ThemeUndo = Pick<Config, "layout" | "activeTheme"> & {
  theme: Config["theme"];
  look: Config["widgets"]["look"];
  style: FlyoutStyle;
};

export const undoOf = (c: Config): ThemeUndo => ({
  theme: c.theme,
  layout: c.layout,
  look: c.widgets.look,
  style: c.flyouts.style,
  activeTheme: c.activeTheme,
});

/** Yalnızca temanın dokunduğu parçaları geri yazar (aradan yapılan başka ayarlar kalır). */
export const restoreUndo = (c: Config, u: ThemeUndo): Config => ({
  ...c,
  theme: u.theme,
  layout: u.layout,
  widgets: { ...c.widgets, look: u.look },
  flyouts: { ...c.flyouts, style: u.style },
  activeTheme: u.activeTheme,
});

/** Şu anki ayardan tema (kullanıcı "geçerli ayarı tema olarak kaydet" dediğinde). */
export function themeFromConfig(c: Config, withLayout: boolean): ThemeData {
  const { theme } = c;
  const colors: ThemeColors = {
    accent: theme.accent,
    opacity: theme.opacity,
    radius: theme.radius,
    glass: theme.glass,
    font: theme.font,
    mode: theme.mode,
    lightFrom: theme.lightFrom,
    lightTo: theme.lightTo,
  };
  const data: ThemeData = {
    colors,
    dock: stripReserve({ ...DEFAULT_DOCK, ...theme.dock }),
    look: c.widgets.look ?? {},
    flyouts: { ...c.flyouts.style },
  };
  if (withLayout) {
    data.layout = {
      left: c.layout.left.map((r) => r.id),
      center: c.layout.center.map((r) => r.id),
      right: c.layout.right.map((r) => r.id),
    };
  }
  return data;
}

/**
 * Profil için bindirmeler: gösterge tarafı (`flyouts` kısmi JSON'u) ve dock tarafı
 * (`theme`, `widgets` kısmi JSON'u). Yerleşim profile girmez.
 */
export function profileOverrides(data: ThemeData) {
  return {
    flyouts: { style: normStyle({ ...normStyle({} as FlyoutStyle), ...data.flyouts }) },
    dock: {
      theme: { ...DEFAULT_COLORS, ...data.colors, dock: { ...DOCK_BASE, ...data.dock } },
      widgets: { look: data.look },
    },
  };
}

// --- paylaşım ---------------------------------------------------------------------------

export function exportTheme(name: string, data: ThemeData): string {
  return JSON.stringify({ format: THEME_FORMAT, version: 1, name, ...data }, null, 2);
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : undefined;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseColors(v: unknown): Partial<ThemeColors> {
  const out: Partial<ThemeColors> = {};
  if (!isObj(v)) return out;
  if (
    typeof v.accent === "string" &&
    (HEX.test(v.accent) || ["auto", "wallpaper"].includes(v.accent))
  )
    out.accent = v.accent.toLowerCase();
  const opacity = num(v.opacity, 0.1, 1);
  if (opacity !== undefined) out.opacity = opacity;
  const radius = num(v.radius, 0, 24);
  if (radius !== undefined) out.radius = radius;
  if (v.glass === "wallpaper" || v.glass === "flat") out.glass = v.glass;
  if (v.font === "inter" || v.font === "system") out.font = v.font;
  if (["dark", "light", "auto", "schedule"].includes(v.mode as string))
    out.mode = v.mode as ThemeColors["mode"];
  if (typeof v.lightFrom === "string" && TIME.test(v.lightFrom)) out.lightFrom = v.lightFrom;
  if (typeof v.lightTo === "string" && TIME.test(v.lightTo)) out.lightTo = v.lightTo;
  return out;
}

/**
 * Yarı yapılı `ThemeData`'yı doğrular (dosyadan gelen de, `config.themes`'ten gelen de):
 * dock / araç görünümü / yerleşim `dock/share.ts`, gösterge stili `flyout/share.ts` süzgecinden
 * geçer (bilinmeyen alan atılır, sayılar sınırlanır, renk ve CSS denetlenir).
 */
export function parseData(raw: unknown): ThemeData | null {
  if (!isObj(raw)) return null;
  const dockPart = parseDock(
    JSON.stringify({
      format: DOCK_FORMAT,
      dock: raw.dock,
      look: raw.look,
      layout: isObj(raw.layout) ? raw.layout : undefined,
    }),
  );
  if (!dockPart.ok) return null;
  const dock = stripReserve((dockPart.value.dock ?? {}) as Partial<DockConfig>);
  const fly = parseShared(JSON.stringify({ format: FLY_FORMAT, style: raw.flyouts ?? {} }));
  const data: ThemeData = {
    colors: parseColors(raw.colors),
    dock,
    look: dockPart.value.look ?? {},
    flyouts: fly.ok ? fly.value.style : {},
  };
  if (dockPart.value.layout) data.layout = dockPart.value.layout;
  return data;
}

/** Pano / dosya metnini doğrular. Ad en çok 40 karakter. */
export function parseTheme(
  text: string,
): { ok: true; name: string; data: ThemeData } | { ok: false } {
  if (text.length > SHARE_MAX) return { ok: false };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  if (!isObj(raw) || raw.format !== THEME_FORMAT) return { ok: false };
  const data = parseData(raw);
  if (!data) return { ok: false };
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 40) : "";
  return { ok: true, name, data };
}
