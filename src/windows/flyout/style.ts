import type { CSSProperties } from "react";
import type { Config, FlyoutShow, FlyoutStyle, FlyoutsConfig } from "../../lib/ipc";
import { isLightColor, resolveAccent } from "../../lib/theme";
import { rgbCss, type Rgb } from "../../lib/color";

/** Kartın her yanındaki boşluk: gölge + kayma payı (pencere buna dahil boyutlanır). */
export const PAD = 24;

const PRESETS: FlyoutStyle["preset"][] = [
  "apple",
  "fluent",
  "minimal",
  "segmented",
  "ring",
  "vertical",
];
const FILLS: FlyoutStyle["fill"][] = ["white", "accent", "album", "custom", "gradient"];
const ENTERS: FlyoutStyle["enter"][] = ["rise", "side", "grow", "fade"];

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(Math.max(v, min), max) : fallback;
const hex = (v: unknown, fallback: string) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;

/** Elle bozulmuş değerlere karşı: sınırlar ve bilinen seçenekler içinde. */
export function normStyle(s: FlyoutStyle): FlyoutStyle {
  return {
    preset: PRESETS.includes(s.preset) ? s.preset : "apple",
    scale: num(s.scale, 0.8, 1.4, 1),
    radius: num(s.radius, 0, 1, 1),
    glassOpacity: num(s.glassOpacity, 0.2, 1, 1),
    fill: FILLS.includes(s.fill) ? s.fill : "white",
    fillColor: hex(s.fillColor, "#ffffff"),
    fillColor2: hex(s.fillColor2, "#6aa8ff"),
    showIcon: s.showIcon !== false,
    showValue: s.showValue !== false,
    enter: ENTERS.includes(s.enter) ? s.enter : "rise",
    bounce: num(s.bounce, 0, 1, 0.36),
    holdOnHover: s.holdOnHover !== false,
    customCss: typeof s.customCss === "string" ? s.customCss.slice(0, CSS_MAX) : "",
  };
}

/** Özel CSS'in en büyük uzunluğu (karakter). */
export const CSS_MAX = 8192;

/**
 * Özel CSS'ten dışarıdan yükleme yapabilecek kuralları atar: `@import`, `url(`,
 * `src(` ve görsel kümesi içeren (ya da kaçış `\` ile gizlenmiş olabilecek) kuralı.
 * Üst düzeydeki her `;` / `{…}` öbeği tek kuraldır; iç içe kural varsa bütünüyle atılır.
 */
export function sanitizeCss(css: string): string {
  const src = css.slice(0, CSS_MAX).replace(/\/\*[\s\S]*?(\*\/|$)/g, "");
  const rules: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && depth > 0 && --depth === 0) {
      rules.push(src.slice(start, i + 1));
      start = i + 1;
    } else if (c === ";" && depth === 0) {
      rules.push(src.slice(start, i + 1));
      start = i + 1;
    }
  }
  const BAD = /@import|\burl\s*\(|\bsrc\s*\(|image-set\s*\(|\\/i;
  return rules
    .map((r) => r.trim())
    .filter((r) => r && !BAD.test(r))
    .join("\n");
}

/** Bugünkü (sönüm 0.82) yay eğrisine karşılık gelen esneklik. */
export const DEFAULT_BOUNCE = 0.36;
/** Sönüm 0.82, yanıt 0.32 sn: hafifçe taşıp oturur (varsayılan esneklik). */
const DEFAULT_SPRING =
  "linear(0, 0.098, 0.297, 0.504, 0.68, 0.811, 0.9, 0.956, 0.988, 1.004, 1.01, 1.011, 1.01, 1.007, 1.005, 1.003, 1.002, 1.001, 1, 1, 1)";

const springCache = new Map<number, string>();

/**
 * Esneklikten (0–1) yay eğrisi: sönüm oranı 1 − 0.5·bounce (0.36 → 0.82, bugünkü
 * eğri), yanıt süresi 0.32 sn; 520 ms içinde örneklenir.
 */
export function springEasing(bounce: number): string {
  if (Math.abs(bounce - DEFAULT_BOUNCE) < 0.005) return DEFAULT_SPRING;
  const key = Math.round(bounce * 100);
  const hit = springCache.get(key);
  if (hit) return hit;
  const zeta = 1 - 0.5 * (key / 100);
  const w = (2 * Math.PI) / 0.32;
  const wd = w * Math.sqrt(1 - zeta * zeta);
  const pts: string[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 0.52;
    const x =
      1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + ((zeta * w) / wd) * Math.sin(wd * t));
    pts.push(i === n ? "1" : x.toFixed(3));
  }
  const css = `linear(${pts.join(", ")})`;
  springCache.set(key, css);
  return css;
}

/** Çubuk dolgusu ve üstündeki yazının rengi. */
export function fillOf(
  st: FlyoutStyle,
  theme: Config["theme"],
  systemAccent: string | null | undefined,
  album: Rgb | null,
): { fill: string; solid: string; on: string } | null {
  const dark = "#1c1c1e";
  switch (st.fill) {
    case "accent": {
      const a = resolveAccent(theme, systemAccent);
      return { fill: a, solid: a, on: isLightColor(a) ? dark : "#ffffff" };
    }
    case "album": {
      if (!album) return fillOf({ ...st, fill: "accent" }, theme, systemAccent, null);
      const mix = `color-mix(in srgb, ${rgbCss(album)} 45%, white)`;
      return { fill: mix, solid: mix, on: dark };
    }
    case "custom":
      return {
        fill: st.fillColor,
        solid: st.fillColor,
        on: isLightColor(st.fillColor) ? dark : "#ffffff",
      };
    case "gradient":
      return {
        fill: `linear-gradient(90deg, ${st.fillColor}, ${st.fillColor2})`,
        solid: st.fillColor,
        on: isLightColor(st.fillColor) ? dark : "#ffffff",
      };
    default:
      return null;
  }
}

type Kind = FlyoutShow["kind"];

/** Stilin kartın şeklini değiştirdiği türler; medya / sıradaki hep "apple". */
export const isLevelKind = (kind: Kind) =>
  kind === "volume" || kind === "brightness" || kind === "lockKey";

/** Bu kartın konumu (Rust `win/flyout.rs → placement_for` ile aynı). */
export function anchorOf(f: FlyoutsConfig, kind: Kind, preset: FlyoutStyle["preset"]) {
  const own =
    kind === "media"
      ? f.media.placement
      : kind === "lockKey"
        ? f.lockKeys.placement
        : kind === "volume"
          ? f.volume.placement
          : kind === "brightness"
            ? f.brightness.placement
            : kind === "status"
              ? f.system.placement
              : undefined;
  if (own) return own.anchor;
  return preset === "vertical" && isLevelKind(kind) ? "middleRight" : f.placement.anchor;
}

/** Kartın içerik genişliği (CSS px); `null`: içeriği kadar. */
export function widthOf(data: FlyoutShow, f: FlyoutsConfig, preset: FlyoutStyle["preset"]) {
  switch (data.kind) {
    case "media":
      return f.media.compact ? 300 : 348;
    case "nextUp":
      return 320;
    case "lockKey":
      return preset === "ring" ? 132 : null;
    case "status":
      return null;
    case "volume":
    case "brightness":
      switch (preset) {
        case "minimal":
          return 240;
        case "segmented":
          return 340;
        case "ring":
          return 132;
        case "vertical":
          return 52;
        default:
          return 300;
      }
  }
}

const ENTER_MS = 320;
/** Yay eğrisinin kendi oturma süresi. */
const SPRING_MS = 520;
const EXIT_MS = 240;

const EASING: Record<Exclude<FlyoutsConfig["easing"], "spring">, string> = {
  linear: "linear",
  sine: "cubic-bezier(0.37, 0, 0.63, 1)",
  quad: "cubic-bezier(0.45, 0, 0.55, 1)",
  cubic: "cubic-bezier(0.65, 0, 0.35, 1)",
};

/** Giriş / çıkış süreleri (ms); animasyon hızı 0 → anında. */
export function timingOf(f: FlyoutsConfig | undefined) {
  const speed = f ? Math.max(0, f.animationSpeed) : 1;
  return {
    exitMs: speed > 0 ? Math.round(EXIT_MS / speed) : 0,
    enterMs: speed > 0 ? Math.round((f?.easing === "spring" ? SPRING_MS : ENTER_MS) / speed) : 0,
  };
}

/** Giriş / çıkış animasyonunun CSS değişkenleri (`.frame` için). */
export function motionVars(
  f: FlyoutsConfig,
  st: FlyoutStyle,
  anchor: string,
  enterMs: number,
  exitMs: number,
): CSSProperties {
  const ease = f.easing === "spring" ? springEasing(st.bounce) : (EASING[f.easing] ?? EASING.cubic);
  const slideY = anchor.startsWith("bottom") ? 14 : -14;
  const slideX = anchor.endsWith("Left") ? -28 : 28;
  const from = {
    rise: `translateY(${slideY}px) scale(0.92)`,
    side: `translateX(${slideX}px) scale(0.96)`,
    grow: "scale(0.6)",
    fade: "none",
  }[st.enter];
  return {
    "--fly-enter": `${enterMs}ms`,
    "--fly-exit": `${exitMs}ms`,
    "--fly-ease": ease,
    // Yayın taşması çıkışta geri zıplama gibi görünür: kapanış düz hızlanır.
    "--fly-ease-exit": f.easing === "spring" ? "cubic-bezier(0.4, 0, 0.9, 0.6)" : ease,
    "--fly-from": from,
  } as CSSProperties;
}
