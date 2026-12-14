import type { Config, DockConfig } from "./ipc";

/** Renk takımı: koyu zemin + açık yazı ("dark") ya da açık zemin + koyu yazı ("light"). */
export type Scheme = "dark" | "light";

/** `accent: "auto"` iken Windows rengi okunamazsa. tokens.css ile aynı. */
export const FALLBACK_ACCENT = "#3b9eff";
/** "Sistem" yazı tipi: Windows 11'in arayüz yazısı. */
const SYSTEM_FONT = '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';

/**
 * Tema vurgu rengi: "auto" Windows'unki (7.9), "wallpaper" duvar kâğıdının baskın rengi.
 * İkisinde de `autoAccent` kaynaktan gelir (lib/themeEnv.ts → useAccentSource).
 */
export function resolveAccent(theme: Config["theme"], autoAccent?: string | null) {
  return theme.accent === "auto" || theme.accent === "wallpaper"
    ? (autoAccent ?? FALLBACK_ACCENT)
    : theme.accent;
}

/** "SS:DD" → gün içi dakika; okunamazsa `null`. */
function minutesOf(hm: string | undefined) {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hm ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/**
 * Etkin renk takımı: "light" / "dark" sabit; "auto" Windows'un uygulama ayarını izler
 * (`systemDark`); "schedule" `lightFrom`–`lightTo` arası açık (gece yarısını aşabilir).
 */
export function resolveScheme(theme: Partial<Config["theme"]>, systemDark: boolean, now: Date) {
  switch (theme.mode) {
    case "light":
      return "light" as Scheme;
    case "auto":
      return (systemDark ? "dark" : "light") as Scheme;
    case "schedule": {
      const from = minutesOf(theme.lightFrom) ?? 7 * 60;
      const to = minutesOf(theme.lightTo) ?? 19 * 60;
      const t = now.getHours() * 60 + now.getMinutes();
      if (from === to) return "dark" as Scheme;
      const light = from < to ? t >= from && t < to : t >= from || t < to;
      return (light ? "light" : "dark") as Scheme;
    }
    default:
      return "dark" as Scheme;
  }
}

/** Hex rengin göreli parlaklığı (0–1); okunamazsa `null`. */
export function luminance(color: string) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Hex renk açık mı (göreli parlaklık > 0.4)? Okunamazsa koyu varsayılır. */
export function isLightColor(color: string) {
  return (luminance(color) ?? 0) > 0.4;
}

/** WCAG kontrast oranı (1–21), iki göreli parlaklık arasında. */
export function contrastRatio(a: number, b: number) {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/** Takımların ana yazı renklerinin göreli parlaklığı (tokens.css `--text`, opak karşılığı). */
const TEXT_LUM = { dark: 0.85, light: 0.007 };

/**
 * Verilen zemin renklerinin (hex) üstünde hangi takımın yazısı daha okunaklı: en kötü zemindeki
 * kontrast oranı daha yüksek olan seçilir (geçişte iki renk de hesaba girer). Okunamayan renkler
 * yok sayılır; hiçbiri okunmazsa koyu.
 */
export function textSchemeFor(colors: string[]): Scheme {
  const lums = colors.map(luminance).filter((l): l is number => l !== null);
  if (lums.length === 0) return "dark";
  const worst = (text: number) => Math.min(...lums.map((l) => contrastRatio(l, text)));
  // Açık takımın yazısı koyu, koyu takımın yazısı açık.
  return worst(TEXT_LUM.light) > worst(TEXT_LUM.dark) ? "light" : "dark";
}

const hex2 = (n: number) =>
  Math.round(Math.min(Math.max(n, 0), 255))
    .toString(16)
    .padStart(2, "0");

/** "r g b" (0–255) → "#rrggbb"; okunamazsa `null`. */
export function triplet(rgb: string | null | undefined) {
  const p = (rgb ?? "").trim().split(/\s+/).map(Number);
  return p.length === 3 && p.every(Number.isFinite) ? `#${p.map(hex2).join("")}` : null;
}

/**
 * Duvar kâğıdı piksellerinden (RGBA dizisi) vurgu rengi: doygunluğa göre ağırlıklı, en baskın ton
 * kümesinin ortalaması; görünür bir renk olması için doygunluk / açıklık sınırlanır. Gri
 * (renksiz) görüntüde `null` (çağıran Windows vurgusuna düşer).
 */
export function dominantAccent(data: ArrayLike<number>): string | null {
  const BINS = 12;
  const w = new Array<number>(BINS).fill(0);
  const sx = new Array<number>(BINS).fill(0);
  const sy = new Array<number>(BINS).fill(0);
  const ss = new Array<number>(BINS).fill(0);
  let total = 0;
  const n = Math.floor(data.length / 4);
  for (let i = 0; i < n; i++) {
    const r = data[i * 4] / 255;
    const g = data[i * 4 + 1] / 255;
    const b = data[i * 4 + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const chroma = max - min;
    const l = (max + min) / 2;
    if (chroma < 0.08 || l < 0.08 || l > 0.95) continue;
    const sat = chroma / (1 - Math.abs(2 * l - 1));
    let h: number;
    if (max === r) h = ((g - b) / chroma + 6) % 6;
    else if (max === g) h = (b - r) / chroma + 2;
    else h = (r - g) / chroma + 4;
    const rad = (h / 6) * 2 * Math.PI;
    const weight = sat * (1 - Math.abs(2 * l - 1) * 0.5);
    const bin = Math.min(BINS - 1, Math.floor((h / 6) * BINS));
    w[bin] += weight;
    sx[bin] += Math.cos(rad) * weight;
    sy[bin] += Math.sin(rad) * weight;
    ss[bin] += sat * weight;
    total += weight;
  }
  if (n === 0 || total / n < 0.04) return null;
  let best = 0;
  for (let i = 1; i < BINS; i++) if (w[i] > w[best]) best = i;
  const hue = ((Math.atan2(sy[best], sx[best]) / (2 * Math.PI)) * 360 + 360) % 360;
  const s = Math.min(Math.max(ss[best] / w[best], 0.55), 0.9);
  const l = 0.58;
  // HSL → RGB
  const k = (v: number) => (v + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (v: number) => l - a * Math.max(-1, Math.min(k(v) - 3, Math.min(9 - k(v), 1)));
  return `#${[f(0), f(8), f(4)].map((c) => hex2(c * 255)).join("")}`;
}

/**
 * Vurgu zeminindeki metin rengi: koyu `--on-accent` ile beyazdan hangisi daha
 * okunaklıysa (kesişim ≈ 0.19). Böylece koyu bir vurguda koyu yazı kaybolmaz.
 */
function onAccent(color: string) {
  const l = luminance(color);
  return l !== null && l < 0.19 ? "#ffffff" : "#0b1220";
}

/** `theme.dock` varsayılanı (Rust `DockConfig::default` ile aynı). */
export const DEFAULT_DOCK: DockConfig = {
  preset: "strip",
  height: 52,
  floating: false,
  edgeGap: 8,
  width: "full",
  iconSize: 40,
  iconGap: 6,
  magnify: 1.8,
  reserve: true,
  radius: null,
  border: "hairline",
  shadow: 0.35,
  background: "glass",
  bgColor: "#12141c",
  bgColor2: "#2a2f45",
  separators: false,
  customCss: "",
};

/** Çubuğun üst payı: Rust `placement::TOP_PAD`. */
const TOP_PAD = 4;
/** En az büyütme payı: Rust `placement::MAGNIFY_PAD`. */
const MAGNIFY_PAD = 44;

const clamp = (v: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : fallback;

/**
 * Dock ölçüleri (mantıksal px), Rust `placement::Spec` ile aynı formül:
 * ayrılan şerit = üst pay + çubuk + kenar boşluğu; pay = en az 44, büyüyen ikonlara göre artar.
 */
export function dockMetrics(dock: DockConfig) {
  const height = clamp(dock.height, 40, 88, 52);
  const edgeGap = clamp(dock.edgeGap, 0, 32, 8);
  const magnify = clamp(dock.magnify, 1, 2.2, 1.8);
  const icon = clamp(dock.iconSize, 28, 64, 40);
  return {
    height,
    edgeGap,
    strip: TOP_PAD + height + edgeGap,
    pad: Math.max(MAGNIFY_PAD, Math.round(icon * (magnify - 1) + 12)),
  };
}

/** Boyut ayarı, sınırlar içinde (Rust → `Theme::ui_scale` ile aynı). */
export function uiScale(theme: Config["theme"]) {
  return Number.isFinite(theme.scale) ? Math.min(Math.max(theme.scale, 0.85), 1.25) : 1;
}

/**
 * Buzlu camın (paneller, bildirim kartları; Rust `win/glass.rs`) örtüsü: arkası
 * açıksa koyulaşır (yazı okunsun), düz zeminde opak.
 */
export function glassAlpha(
  theme: { opacity: number; glass: string },
  luma: number,
  scheme: Scheme = "dark",
) {
  if (theme.glass === "flat") return 1;
  // Açık takımda örtü açık: koyu duvar kâğıdı örtüyü yoğunlaştırır.
  const l = Math.min(Math.max(luma, 0), 1);
  const base = 0.42 + 0.4 * (scheme === "light" ? 1 - l : l);
  // Saydamlık ayarı yükseldikçe opaklığa yaklaşır.
  return Math.min(1, base + Math.max(0, theme.opacity - 0.6));
}

/**
 * Dock camının örtü opaklığı (`--glass-alpha`). Koyu takımda parlak duvar kâğıdı örtüyü
 * yoğunlaştırır (plan `0.45 + 0.35 · luma`); açık takımda koyu duvar kâğıdı yoğunlaştırır, ama
 * zemin 0.58'in altına inmez: parlak, doygun bir duvar kâğıdında (camgöbeği) koyu yazı orta
 * tonda kalıp zor okunuyordu. Koyu takım birebir aynı.
 */
export function dockOverlay(scheme: Scheme, luma: number) {
  const l = Math.min(Math.max(luma, 0), 1);
  return scheme === "light" ? 0.58 + 0.3 * (1 - l) : 0.45 + 0.35 * l;
}

type Options = {
  /** Duvar kâğıdı şeridinin parlaklığı (0–1); yoksa (düz cam) örtü tam. */
  luma?: number;
  systemAccent?: string | null;
  /** Renk takımı (lib/themeEnv.ts → useScheme); yoksa koyu. */
  scheme?: Scheme;
  /** Bu pencerenin tamamı boyut ayarıyla ölçeklensin mi (yalnızca dock). */
  zoomDocument?: boolean;
  /** Duvar kâğıdının ortalama rengi ("r g b"); dock `tinted` zemini için. */
  backdropAvg?: string | null;
};

/**
 * Config'teki temayı :root değişkenlerine yazar (tokens.css).
 *
 * İki ayrı opaklık:
 * - `--glass-opacity` (ayarlardaki saydamlık): cam katmanlarının tamamı. 1 = tam
 *   buzlu cam, düştükçe arkadaki gerçek masaüstü görünür.
 * - `--glass-alpha` (otomatik): bulanık duvar kâğıdının üstündeki koyu örtü,
 *   şeridin parlaklığına (`luma`, 0–1, 7.2) göre. Plan `0.45 + 0.30 · luma`;
 *   beyaz duvar kâğıdında `--text-2` böyle 4.4:1 kalıyor (hedef ≥ 4.5:1),
 *   0.35 ile 5.0:1 (`--text` 9.1:1).
 * Duvar kâğıdı şeridi yoksa (luma yok) örtü tam, saydamlığı yalnızca ayar belirler.
 *
 * 7.9: yazı tipi, hareket ayarı (`data-motion`, global.css) ve dock'ta boyut (zoom).
 */
export function applyTheme(theme: Config["theme"], options: Options = {}) {
  const { luma, systemAccent, zoomDocument, backdropAvg, scheme = "dark" } = options;
  const html = document.documentElement;
  const root = html.style;
  const opacity = Math.min(Math.max(theme.opacity, 0.1), 1);
  // Dock'ta zemin rengi koyu / açık takımı ezebilir (kontrast).
  const eff = zoomDocument ? dockScheme(theme, scheme, backdropAvg) : scheme;
  const lum = luma === undefined ? 0 : Math.min(Math.max(luma, 0), 1);
  const alpha = luma === undefined ? 1 : dockOverlay(eff, lum);
  html.dataset.scheme = eff;
  const accent = resolveAccent(theme, systemAccent);
  root.setProperty("--accent", accent);
  root.setProperty("--on-accent", onAccent(accent));
  root.setProperty("--on-accent-knob", isLightColor(accent) ? "#14181f" : "#ffffff");
  root.setProperty("--glass-opacity", opacity.toFixed(3));
  root.setProperty("--glass-alpha", alpha.toFixed(3));
  // Bulanıklığı olmayan yüzeyler (bildirim kartı, önizleme, görüntüsü alınamayan
  // panel): arkadaki pencerenin yazısı karışmasın diye koyu; düzde opak. Buzlu
  // camlı panel kendi örtüsünü arkasının parlaklığından hesaplar (PopupWindow).
  const flat = theme.glass === "flat";
  root.setProperty("--panel-alpha", (flat ? 1 : Math.max(0.88, opacity)).toFixed(3));
  html.dataset.glass = flat ? "flat" : "glass";
  root.setProperty("--r-bar", `${Math.max(theme.radius, 0)}px`);
  if (theme.font === "system") root.setProperty("--font", SYSTEM_FONT);
  else root.removeProperty("--font");
  html.dataset.motion = theme.reduceMotion ?? "system";
  if (zoomDocument) {
    root.zoom = String(uiScale(theme));
    const { vars, attrs } = dockStyle(theme, backdropAvg, scheme);
    for (const [name, value] of Object.entries(vars)) {
      if (value === null) root.removeProperty(name);
      else root.setProperty(name, value);
    }
    for (const [name, value] of Object.entries(attrs)) {
      if (value === null) html.removeAttribute(name);
      else html.setAttribute(name, value);
    }
  }
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Dock'un yazı takımı: düz renk / geçiş / duvar kâğıdı rengi zeminde, zemin açıksa koyu yazı
 * (kontrast oranına göre, `textSchemeFor`); cam / zeminsizde seçilen takım.
 */
export function dockScheme(theme: Config["theme"], scheme: Scheme, backdropAvg?: string | null) {
  const dock = { ...DEFAULT_DOCK, ...theme.dock };
  const c1 = HEX.test(dock.bgColor) ? dock.bgColor : DEFAULT_DOCK.bgColor;
  const c2 = HEX.test(dock.bgColor2) ? dock.bgColor2 : DEFAULT_DOCK.bgColor2;
  if (dock.background === "solid") return textSchemeFor([c1]);
  if (dock.background === "gradient") return textSchemeFor([c1, c2]);
  const avg = triplet(backdropAvg);
  if (dock.background === "tinted" && avg) return textSchemeFor([avg]);
  if (dock.background === "tinted") return textSchemeFor([c1]);
  return scheme;
}
const ICON_DEFAULT = 40;

type Style = { vars: Record<string, string | null>; attrs: Record<string, string | null> };

/**
 * Dock'un tüm CSS değişkenleri ve öznitelikleri (geometri + görünüm + genişlik); `null` =
 * kaldır / varsayılan. Gerçek dock bunu :root'a, ayarlardaki önizleme kendi kabuğuna yazar.
 */
export function dockStyle(
  theme: Config["theme"],
  backdropAvg?: string | null,
  scheme: Scheme = "dark",
): Style {
  const dock = { ...DEFAULT_DOCK, ...theme.dock };
  const m = dockMetrics(dock);
  const style = dockLook(dock, theme, m.height, backdropAvg);
  style.attrs["data-scheme"] = dockScheme(theme, scheme, backdropAvg);
  const { vars, attrs } = style;
  vars["--bar-visual"] = `${m.height}px`;
  vars["--bar-gap-edge"] = `${m.edgeGap}px`;
  vars["--bar-height"] = `${m.strip}px`;
  vars["--magnify-pad"] = `${m.pad}px`;
  const width = dock.width;
  if (width === "full") {
    attrs["data-dock-width"] = null;
    vars["--bar-width"] = null;
  } else {
    attrs["data-dock-width"] = width === "content" ? "content" : "percent";
    vars["--bar-width"] = width === "content" ? "max-content" : `${clamp(width, 40, 100, 100)}%`;
  }
  return style;
}

/** Dock görünümü (köşe, gölge, simge ölçüsü, zemin): değişkenler ve öznitelikler. */
function dockLook(
  dock: DockConfig,
  theme: Config["theme"],
  height: number,
  backdropAvg?: string | null,
): Style {
  const vars: Style["vars"] = {};
  const attrs: Style["attrs"] = {};
  const set = (name: string, value: string | null) => (vars[name] = value);
  const attr = (name: string, value: string | null) => (attrs[name] = value);

  const icon = clamp(dock.iconSize, 28, 64, 40);
  set("--icon-size", `${icon}px`);
  set("--icon-gap", `${clamp(dock.iconGap, 0, 16, 6)}px`);
  // Satır içeriği çubukta dikey ortalanır (varsayılanda 6 px).
  set("--bar-pad", `${Math.max(0, (height - Math.max(ICON_DEFAULT, icon)) / 2)}px`);
  set("--row-align", icon === ICON_DEFAULT ? null : "center");

  const radius = dock.radius ?? theme.radius;
  set("--r-bar", `${clamp(radius, 0, 60, 16)}px`);

  const s = clamp(dock.shadow, 0, 1, 0.35);
  if (Math.abs(s - 0.35) < 1e-6) set("--shadow-bar", null);
  else if (s < 0.005) set("--shadow-bar", "none");
  else {
    const y = Math.max(0, Math.round(2 + (s - 0.35) * 16));
    const blur = Math.max(2, Math.round(8 + (s - 0.35) * 40));
    set("--shadow-bar", `0 ${y}px ${blur}px rgba(0, 0, 0, ${s.toFixed(2)})`);
  }

  const c1 = HEX.test(dock.bgColor) ? dock.bgColor : DEFAULT_DOCK.bgColor;
  const c2 = HEX.test(dock.bgColor2) ? dock.bgColor2 : DEFAULT_DOCK.bgColor2;
  // Duvar kâğıdı yoksa (düz zemin) `tinted` düz renge düşer.
  let bg: DockConfig["background"] = dock.background;
  if (bg === "tinted" && !backdropAvg) bg = "solid";
  if (bg === "solid") set("--dock-bg", c1);
  else if (bg === "gradient") set("--dock-bg", `linear-gradient(to right, ${c1}, ${c2})`);
  else if (bg === "tinted") set("--dock-bg", `rgb(${backdropAvg} / 0.7)`);
  else set("--dock-bg", null);
  attr("data-dock-bg", bg === "glass" ? null : bg);
  attr("data-dock-border", dock.border === "hairline" ? null : dock.border);
  attr("data-dock-sep", dock.separators ? "" : null);
  attr(
    "data-dock-preset",
    dock.preset === "minimal" || dock.preset === "macos" ? dock.preset : null,
  );
  // Zemin yoksa gölge de yok (kutu yok); ayrıca CSS kenarlığı ve camı gizler.
  if (bg === "transparent") set("--shadow-bar", "none");
  return { vars, attrs };
}
