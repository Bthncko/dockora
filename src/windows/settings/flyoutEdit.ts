import type { Config, FlyoutProfile, FlyoutsConfig } from "../../lib/ipc";
import { t } from "../../lib/i18n";
import { updateConfig } from "../../lib/store";

// Göstergeler ayarı hangi kümeyi düzenliyor: temel ayar (null) ya da bir profilin
// `overrides`'ı. Profil düzenlenirken ekrandaki değerler "temel + bindirme" hâlidir;
// kaydedilen yalnızca temelden farklı alanlardır (Rust'taki birleştirmenin aynısı).

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

let target: string | null = null;

/** Düzenlenen profilin kimliği; `null` = Varsayılan (temel ayar). */
export function setEditTarget(id: string | null) {
  target = id;
}

/** `base` üstüne `over` bindirilmiş kopya (null yok sayılır, diziler yerine konur). */
export function overlay<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined || over === null ? base : over) as T;
  const out: Obj = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v === null || v === undefined) continue;
    out[k] = k in out ? overlay(out[k], v) : v;
  }
  return out as T;
}

/** `next`'in `base`'ten farklı alanları (iç içe); fark yoksa `undefined`. */
export function diff(base: unknown, next: unknown): unknown {
  if (isObj(base) && isObj(next)) {
    const out: Obj = {};
    for (const [k, v] of Object.entries(next)) {
      const d = k in base ? diff(base[k], v) : v;
      if (d !== undefined) out[k] = d;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return JSON.stringify(base) === JSON.stringify(next) ? undefined : next;
}

/** Profilin bindirmesi uygulanmış ayar (profil listesi temelden gelir). */
export function viewFlyouts(base: FlyoutsConfig, profile: FlyoutProfile): FlyoutsConfig {
  const over = { ...profile.overrides };
  delete over.profiles;
  return { ...overlay({ ...base, profiles: [] }, over), profiles: base.profiles } as FlyoutsConfig;
}

/** Düzenleyicinin gördüğü config: profil seçiliyse onun birleşmiş ayarı. */
export function viewConfig(config: Config, id: string | null): Config {
  const p = id ? config.flyouts.profiles.find((x) => x.id === id) : undefined;
  return p ? { ...config, flyouts: viewFlyouts(config.flyouts, p) } : config;
}

/** `flyouts` ayarını değiştirir; profil düzenleniyorsa yalnızca o profilin bindirmesini. */
export function patchFlyouts(change: (f: FlyoutsConfig) => FlyoutsConfig, delay = 0) {
  updateConfig((c) => {
    if (!target) return { ...c, flyouts: change(c.flyouts) };
    const id = target;
    const p = c.flyouts.profiles.find((x) => x.id === id);
    if (!p) return c;
    const { profiles } = c.flyouts;
    const next: Obj = { ...change(viewFlyouts(c.flyouts, p)) };
    const base: Obj = { ...c.flyouts };
    delete next.profiles;
    delete base.profiles;
    const overrides = (diff(base, next) ?? {}) as Obj;
    return {
      ...c,
      flyouts: {
        ...c.flyouts,
        profiles: profiles.map((x) => (x.id === id ? { ...x, overrides } : x)),
      },
    };
  }, delay);
}

const DEFAULTS: Record<string, string> = { game: "Oyun", night: "Gece" };

/** Hazır önerilerin adı (değiştirilmediyse) arayüz diline çevrilir. */
export const nameField = (p: FlyoutProfile) => (DEFAULTS[p.id] === p.name ? t(p.name) : p.name);
export const profileName = (p: FlyoutProfile) => nameField(p) || t("Adsız profil");
