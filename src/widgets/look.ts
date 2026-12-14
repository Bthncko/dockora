import type { Config, WidgetLook } from "../lib/ipc";
import { updateConfig, useConfigStore } from "../lib/store";

// Araç başına görünüm (PLAN-DOCK.md D2). Her widget DockWindow'da
// `[data-widget="id"]` kabuğunda durur; ayarlar bu kabuğa bağlı bir stil
// sayfasına çevrilir, böylece widget'lar ve DockWindow değişmeden çalışır.
// Widget'lar yalnızca işaretçi sınıfları (aşağıdaki LK) ve Tile'ın
// `data-tile` / `data-variant` öznitelikleriyle katılır.

/** Widget içindeki öğelerin görünüm işaretleri (className'e eklenir). */
export const LK = {
  icon: "look-icon",
  label: "look-label",
  /** Sıkışık kipte gizlenen ikincil bilgi. */
  secondary: "look-secondary",
} as const;

/** Bir widget hangi ortak seçenekleri destekler (ayarlarda yalnızca bunlar çıkar). */
export type LookCaps = { icon?: boolean; label?: boolean; compact?: boolean };

/** Ortak olanlar (boyut, hap, renk) apps dışında hepsi; apps: simge boyutu dock ayarında. */
export const LOOK_CAPS: Record<string, LookCaps | null> = {
  apps: null,
  start: {},
  media: { label: true, compact: true },
  weather: { icon: true, label: true, compact: true },
  clock: {},
  radios: {},
  volume: { label: true, compact: true },
  mic: {},
  battery: {},
  system: {},
  sysmon: {},
  timer: { icon: true, label: true },
  nextEvent: { icon: true, label: true, compact: true },
  worldClock: { label: true },
  recycleBin: { icon: true, label: true },
  brightness: { icon: true, label: true },
  keyboard: {},
  aiUsage: { icon: true, compact: true },
};

export const SIZE_ZOOM = { s: 0.86, m: 1, l: 1.1 } as const;

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[A-Za-z0-9_-]+$/;

/**
 * Bir aracın görünümünü CSS'e çevirir; varsayılan (boş) görünüm → "".
 * `scope`: ayarlardaki önizleme için kök seçici (kuralların yalnızca onun içinde geçmesi).
 */
export function lookCss(id: string, look: WidgetLook | undefined, scope = ""): string {
  if (!look || !ID.test(id)) return "";
  const w = `${scope ? `${scope} ` : ""}[data-widget="${id}"]`;
  const caps = LOOK_CAPS[id];
  if (caps === null) return "";
  const out: string[] = [];
  const hide = (sel: string) => out.push(`${w} ${sel}{display:none !important}`);

  // Hem simge hem yazı kapalıysa karo boş kalır: simge görünür kalır.
  if (look.showIcon === false && (look.showLabel !== false || !caps?.label)) hide(`.${LK.icon}`);
  if (look.showLabel === false) hide(`.${LK.label}`);
  if (look.compact) hide(`.${LK.secondary}`);
  if (look.size === "s" || look.size === "l") {
    out.push(`${w} [data-tile]{zoom:${SIZE_ZOOM[look.size]}}`);
  }
  if (look.pill) {
    out.push(`${w} [data-tile]{border-radius:var(--r-pill)}`);
    // Zeminsiz karo hap olunca zemin kazanır (aksi hâlde hap görünmez).
    out.push(
      `${w} [data-tile][data-variant="plain"]{background-color:var(--tile);box-shadow:inset 0 0 0 1px var(--hairline)}`,
    );
  }
  if (look.color && HEX.test(look.color)) {
    const c = look.color;
    out.push(`${w}{--accent:${c}}`);
    out.push(`${w} [data-tile][data-variant="tinted"]{--tile-color:${c} !important}`);
    out.push(
      `${w} [data-tile]:not([data-variant="tinted"]):not([data-variant="solid"]){color:${c}}`,
    );
  }
  return out.join("\n");
}

export function allLookCss(looks: Record<string, WidgetLook> | undefined, scope = ""): string {
  return Object.entries(looks ?? {})
    .map(([id, look]) => lookCss(id, look, scope))
    .filter(Boolean)
    .join("\n");
}

/** Varsayılana eşit alanlar çıkarılır: kayıtta yalnızca değişenler kalır. */
export function cleanLook(look: WidgetLook): WidgetLook {
  const out: WidgetLook = {};
  if (look.showIcon === false) out.showIcon = false;
  if (look.showLabel === false) out.showLabel = false;
  if (look.color && HEX.test(look.color)) out.color = look.color;
  if (look.size === "s" || look.size === "l") out.size = look.size;
  if (look.pill) out.pill = true;
  if (look.compact) out.compact = true;
  return out;
}

/** Bir aracın görünümüne değişiklik uygular (varsayılan kalan alanlar atılır; boşsa kayıt silinir). */
export function mergeLook(
  looks: Record<string, WidgetLook> | undefined,
  id: string,
  change: Partial<WidgetLook>,
): Record<string, WidgetLook> {
  const next = cleanLook({ ...looks?.[id], ...change });
  const out = { ...looks };
  if (Object.keys(next).length > 0) out[id] = next;
  else delete out[id];
  return out;
}

export function setWidgetLook(id: string, change: Partial<WidgetLook>, delayMs = 0) {
  updateConfig(
    (c) => ({ ...c, widgets: { ...c.widgets, look: mergeLook(c.widgets.look, id, change) } }),
    delayMs,
  );
}

/** Bu aracın görünümü varsayılandan farklı mı. */
export const hasLook = (config: Config, id: string) =>
  Object.keys(config.widgets.look?.[id] ?? {}).length > 0;

let installed = false;
let sheet: HTMLStyleElement | null = null;

/**
 * Genel stil sayfasını aç / kapat. Ayarlardaki dock önizlemesi kendi (taslaklı, kapsamlı)
 * araç görünümünü çizer; gerçek config'in genel sayfası onu bozmasın diye açıkken kapatır.
 */
export function setLookSheet(on: boolean) {
  if (sheet) sheet.disabled = !on;
}

/** Dock sayfasında bir kez: config.widgets.look değiştikçe stil sayfasını yeniler. */
export function installLook() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  const style = document.createElement("style");
  sheet = style;
  style.id = "widget-look";
  document.head.appendChild(style);
  let last: Record<string, WidgetLook> | undefined | null = null;
  const apply = () => {
    const looks = useConfigStore.getState().config?.widgets.look;
    if (looks === last) return;
    last = looks;
    style.textContent = allLookCss(looks);
  };
  apply();
  useConfigStore.subscribe(apply);
}
