/** Kısmi JSON bindirme: nesneler içe doğru birleşir, dizi ve değerler yerine konur, null yok sayılır
 *  (Rust `services/flyout_profiles.rs::overlay` ile aynı kural). */
export function overlay(base: unknown, over: unknown): unknown {
  const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v);
  if (!isObj(base) || !isObj(over)) return over;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v === null || v === undefined) continue;
    out[k] = k in out ? overlay(out[k], v) : v;
  }
  return out;
}

/** Etkin profilin dock bindirmesini (`theme`, `layout`, `widgets`) ayarın üstüne bindirir. */
export function withDockOverrides<C extends { theme: unknown; layout: unknown; widgets: unknown }>(
  config: C,
  dock: Record<string, unknown> | null | undefined,
): C {
  if (!dock) return config;
  const next = { ...config } as Record<string, unknown>;
  for (const key of ["theme", "layout", "widgets"] as const) {
    if (dock[key] != null) next[key] = overlay(config[key], dock[key]);
  }
  return next as C;
}
