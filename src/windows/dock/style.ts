import { useEffect, useState } from "react";
import type { DockConfig, DockPreset, WidgetLook } from "../../lib/ipc";
import { DEFAULT_DOCK } from "../../lib/theme";
import { LOOK_CAPS, cleanLook } from "../../widgets/look";
import { CSS_MAX, sanitizeCss } from "../flyout/style";

export { CSS_MAX, sanitizeCss };

/**
 * Hazır dock stilleri: preset seçilince yalnızca bu alanlar doldurulur
 * (renkler, özel CSS ve `reserve` kullanıcının kalır). `strip` bugünkü dock'tur.
 */
type PresetFields = Pick<
  DockConfig,
  | "height"
  | "floating"
  | "edgeGap"
  | "width"
  | "iconSize"
  | "iconGap"
  | "magnify"
  | "radius"
  | "border"
  | "shadow"
  | "background"
  | "separators"
>;

const STRIP: PresetFields = {
  height: DEFAULT_DOCK.height,
  floating: DEFAULT_DOCK.floating,
  edgeGap: DEFAULT_DOCK.edgeGap,
  width: DEFAULT_DOCK.width,
  iconSize: DEFAULT_DOCK.iconSize,
  iconGap: DEFAULT_DOCK.iconGap,
  magnify: DEFAULT_DOCK.magnify,
  radius: DEFAULT_DOCK.radius,
  border: DEFAULT_DOCK.border,
  shadow: DEFAULT_DOCK.shadow,
  background: DEFAULT_DOCK.background,
  separators: DEFAULT_DOCK.separators,
};

export const DOCK_PRESETS: Record<DockPreset, PresetFields> = {
  strip: STRIP,
  // Kenardan ayrık, yuvarlak köşeli, belirgin gölgeli.
  floating: { ...STRIP, floating: true, edgeGap: 12, width: 92, radius: 20, shadow: 0.6 },
  // Ortada, içerik genişliğinde, kalın ve tam yuvarlak.
  island: {
    ...STRIP,
    height: 60,
    floating: true,
    edgeGap: 12,
    width: "content",
    radius: 30,
    shadow: 0.5,
    iconGap: 8,
  },
  // İnce şerit: zemin çok silik, kenarlık ve gölge yok, küçük simgeler.
  minimal: {
    ...STRIP,
    height: 44,
    edgeGap: 0,
    iconSize: 32,
    iconGap: 4,
    magnify: 1.3,
    radius: 0,
    border: "none",
    shadow: 0,
  },
  // Alt ortada, içerik genişliğinde, güçlü büyütme.
  macos: {
    ...STRIP,
    height: 64,
    floating: true,
    edgeGap: 8,
    width: "content",
    iconSize: 44,
    iconGap: 8,
    magnify: 2,
    radius: 22,
    shadow: 0.45,
  },
};

export const DOCK_PRESET_IDS = Object.keys(DOCK_PRESETS) as DockPreset[];

/** Preset'in alanlarını dock ayarına yazar; renkler / özel CSS / `reserve` korunur. */
export function applyPreset(dock: DockConfig, preset: DockPreset): DockConfig {
  return { ...dock, ...DOCK_PRESETS[preset], preset };
}

/**
 * Minimal preset "yalnız simgeler": hem simgesi hem yazısı olan araçlarda yazı gizli, ikincil
 * bilgisi olanlarda sıkışık kip. Araç görünümlerine (`widgets.look`) yazılır; başka preset'e
 * geçilince yalnızca bu alanlar geri alınır (kullanıcının kendi değişiklikleri kalır).
 */
export function minimalLook(): Record<string, WidgetLook> {
  const out: Record<string, WidgetLook> = {};
  for (const [id, caps] of Object.entries(LOOK_CAPS)) {
    if (!caps) continue;
    const look: WidgetLook = {};
    if (caps.icon && caps.label) look.showLabel = false;
    if (caps.compact) look.compact = true;
    if (Object.keys(look).length > 0) out[id] = look;
  }
  return out;
}

/** Preset değişince araç görünümlerini ayarlar (yalnızca minimal'e girerken / çıkarken bir şey yapar). */
export function applyPresetLook(
  looks: Record<string, WidgetLook>,
  from: DockPreset,
  to: DockPreset,
): Record<string, WidgetLook> {
  if ((from === "minimal") === (to === "minimal")) return looks;
  const out = { ...looks };
  for (const [id, mini] of Object.entries(minimalLook())) {
    if (to === "minimal") {
      out[id] = cleanLook({ ...out[id], ...mini });
    } else if (out[id]) {
      const rest: Record<string, unknown> = { ...out[id] };
      for (const [k, v] of Object.entries(mini)) if (rest[k] === v) delete rest[k];
      const next = cleanLook(rest as WidgetLook);
      if (Object.keys(next).length > 0) out[id] = next;
      else delete out[id];
    }
  }
  return out;
}

/** Hazır geçiş zeminleri (Dock zemini → Geçiş); ikisi açık renkli (yazı otomatik koyulaşır). */
export const GRADIENT_PRESETS: { id: string; name: string; from: string; to: string }[] = [
  { id: "night", name: "Gece mavisi", from: "#0f2027", to: "#2c5364" },
  { id: "dusk", name: "Alacakaranlık", from: "#2b1b4a", to: "#7a3b69" },
  { id: "ocean", name: "Okyanus", from: "#14316b", to: "#1f8a9e" },
  { id: "forest", name: "Orman", from: "#12372a", to: "#4d8a5b" },
  { id: "peach", name: "Şeftali", from: "#ffd9bf", to: "#ffb5b5" },
  { id: "frost", name: "Buz", from: "#e8eef9", to: "#c9d8ee" },
];

/** Özel CSS dock sayfasına eklenmeden önce süzülür (flyout ile aynı kurallar). */
export function dockCss(css: string) {
  return sanitizeCss(css);
}

/**
 * Duvar kâğıdı görüntüsünün ortalama rengi ("r g b", koyulaştırılmış): `tinted` zemin.
 * Görüntü yoksa ya da okunamazsa `null`.
 */
export function useAverageColor(image: string | null, enabled: boolean) {
  const [result, setResult] = useState<{ image: string; avg: string | null } | null>(null);
  useEffect(() => {
    if (!enabled || !image) return;
    let live = true;
    const setAvg = (avg: string | null) => setResult({ image, avg });
    const img = new Image();
    img.onload = () => {
      if (!live) return;
      try {
        const c = document.createElement("canvas");
        c.width = 16;
        c.height = 4;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        const sum = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
        const n = d.length / 4;
        // Yazı okunsun diye koyulaştırılır.
        setAvg(sum.map((s) => Math.round((s / n) * 0.6)).join(" "));
      } catch {
        setAvg(null);
      }
    };
    img.onerror = () => live && setAvg(null);
    img.src = image;
    return () => {
      live = false;
    };
  }, [image, enabled]);
  return enabled && image && result?.image === image ? result.avg : null;
}
