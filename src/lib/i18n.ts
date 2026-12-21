import { useSyncExternalStore } from "react";
import { enGB, enUS, tr as trLocale } from "date-fns/locale";
import type { Locale } from "date-fns";
import { EN } from "../locales/en";
import { useConfigStore } from "./store";

// Arayüz dili: Türkçe (kaynak metin), İngilizce, Çince, Japonca, Rusça, Korece,
// İspanyolca, Almanca. Metinler kodda Türkçe yazılır, `t("…")` seçili dile çevirir.
// Düşme sırası: seçili dil → İngilizce → Türkçe. İngilizce açılış paketinde; öteki
// diller (`src/locales/<dil>.ts`) ve date-fns yerel ayarı yalnız seçilince yüklenir.
// Rust'ın çizdiği Windows menüleri / bildirimler için karşılığı `src-tauri/src/i18n.rs`.

export type Lang = "tr" | "en" | "zh" | "ja" | "ru" | "ko" | "es" | "de";
export type LanguageSetting = "auto" | Lang;
type Vars = Record<string, string | number>;
type Dict = Record<string, string>;

/** Dil seçicisindeki sıra ve kendi adları ("auto" ayrıca eklenir). */
export const LANGUAGES: { value: Lang; label: string }[] = [
  { value: "tr", label: "Türkçe" },
  { value: "en", label: "English" },
  { value: "zh", label: "中文" },
  { value: "ja", label: "日本語" },
  { value: "ru", label: "Русский" },
  { value: "ko", label: "한국어" },
  { value: "es", label: "Español" },
  { value: "de", label: "Deutsch" },
];

const isLang = (v: unknown): v is Lang => LANGUAGES.some((l) => l.value === v);

/** Sonradan yüklenen diller: çeviri sözlüğü + date-fns yerel ayarı. */
const loaders: Record<
  Exclude<Lang, "tr" | "en">,
  { dict: () => Promise<{ default: Dict }>; dateFns: () => Promise<Locale> }
> = {
  zh: {
    dict: () => import("../locales/zh"),
    dateFns: () => import("date-fns/locale/zh-CN").then((m) => m.zhCN),
  },
  ja: {
    dict: () => import("../locales/ja"),
    dateFns: () => import("date-fns/locale/ja").then((m) => m.ja),
  },
  ru: {
    dict: () => import("../locales/ru"),
    dateFns: () => import("date-fns/locale/ru").then((m) => m.ru),
  },
  ko: {
    dict: () => import("../locales/ko"),
    dateFns: () => import("date-fns/locale/ko").then((m) => m.ko),
  },
  es: {
    dict: () => import("../locales/es"),
    dateFns: () => import("date-fns/locale/es").then((m) => m.es),
  },
  de: {
    dict: () => import("../locales/de"),
    dateFns: () => import("date-fns/locale/de").then((m) => m.de),
  },
};

/** Tarayıcı dilinden uygulama dili; tanınmayan dil İngilizce. */
const detect = (): Lang => {
  const code = (navigator.language || "").toLowerCase().split("-")[0];
  return isLang(code) ? code : "en";
};

export const resolveLang = (setting: string | undefined): Lang =>
  isLang(setting) ? setting : detect();

let lang: Lang = detect();
/** Yüklenmiş sözlükler (İngilizce her zaman var, Türkçe kaynak metindir). */
const dicts: Partial<Record<Lang, Dict>> = { en: EN };
const dateFnsLocales: Partial<Record<Lang, Locale>> = {};
/** Bir dil yüklenince artar: bileşenler yeniden çizilir. */
let version = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Dilin sözlüğünü ve date-fns yerel ayarını (gerekirse) yükler; bitince arayüzü yeniler. */
function ensureLoaded(l: Lang) {
  if (l === "tr" || l === "en" || dicts[l]) return;
  const load = loaders[l];
  Promise.all([load.dict(), load.dateFns()])
    .then(([d, df]) => {
      dicts[l] = d.default;
      dateFnsLocales[l] = df;
      version++;
      if (l === lang) notify();
    })
    .catch((e: unknown) => console.warn("dil dosyası yüklenemedi:", l, e));
}

function apply(next: Lang) {
  if (next === lang) return;
  lang = next;
  document.documentElement.lang = next;
  ensureLoaded(next);
  notify();
}

// Ayar değişince (bu pencerede ya da başka bir pencerede) dil de değişir.
useConfigStore.subscribe((s) => apply(resolveLang(s.config?.language)));
// Config bu modülden önce gelmiş olabilir (ör. sıcak yenileme): şimdikini de uygula.
lang = resolveLang(useConfigStore.getState().config?.language);
document.documentElement.lang = lang;
ensureLoaded(lang);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Dil değişince (ya da dil dosyası yüklenince) bileşeni yeniden çizer; pencere kökleri çağırır. */
export const useLang = (): Lang => {
  useSyncExternalStore(subscribe, () => `${lang}:${version}`);
  return lang;
};

export const currentLang = (): Lang => lang;

/** Seçili dilde karşılık; yoksa İngilizce; o da yoksa `undefined` (Türkçe kalır). */
const lookup = (key: string): string | undefined => dicts[lang]?.[key] ?? EN[key];

// `{ad}` yer tutuculu anahtarlar: "Sürüm {v}". Çalışma anında oluşan metinleri
// (Rust'tan gelen hata iletileri) eşleştirmek için desenlere de çevrilir.
const patterns: { re: RegExp; names: string[]; key: string }[] = [];
for (const key of Object.keys(EN)) {
  if (!key.includes("{")) continue;
  const names: string[] = [];
  const source = key
    .split(/\{(\w+)\}/)
    .map((part, i) => {
      if (i % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      names.push(part);
      return "(.+?)";
    })
    .join("");
  patterns.push({ re: new RegExp(`^${source}$`), names, key });
}

const fill = (text: string, vars: Vars) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

function translate(tr: string): string {
  const hit = lookup(tr);
  if (hit !== undefined) return hit;
  for (const p of patterns) {
    const m = p.re.exec(tr);
    if (m)
      return fill(
        lookup(p.key) ?? tr,
        Object.fromEntries(p.names.map((n, i) => [n, lookup(m[i + 1]!) ?? m[i + 1]!])),
      );
  }
  return tr;
}

/**
 * Türkçe kaynak metni seçili dile çevirir. Değişken: `t("Sürüm {v}", { v })`.
 * Rust'tan gelen hata iletileri de (`t(String(e))`) aynı yoldan geçer.
 */
export function t(tr: string, vars?: Vars): string {
  const text = lang === "tr" ? tr : translate(tr);
  return vars ? fill(text, vars) : text;
}

/**
 * Aynı Türkçe sözcüğün farklı anlamları için: `tc("hava", "Kapalı")` sözlükte
 * "Kapalı|hava" anahtarına bakar (Türkçede metnin kendisi görünür).
 */
export function tc(context: string, tr: string): string {
  if (lang === "tr") return tr;
  return lookup(`${tr}|${context}`) ?? translate(tr);
}

/** Uygulamanın görünen adı (Rust'taki `app_name` ile aynı). */
export const appName = () => "Dockora";

// --- yerel biçimler ---------------------------------------------------------------

/** Dil → varsayılan BCP 47 etiketi (Intl için). */
const TAGS: Record<Lang, string> = {
  tr: "tr-TR",
  en: "en-GB",
  zh: "zh-CN",
  ja: "ja-JP",
  ru: "ru-RU",
  ko: "ko-KR",
  es: "es-ES",
  de: "de-DE",
};

/**
 * Tarih/sayı biçimi: Windows'un bölgesi seçili dille uyuşuyorsa o (ör. es-MX),
 * değilse dilin varsayılanı (İngilizcede en-GB, 24 saat).
 */
export function locale(): string {
  if (lang === "tr") return "tr-TR";
  const nav = navigator.language || "";
  return nav.toLowerCase().startsWith(lang) ? nav : TAGS[lang];
}

const dtfCache = new Map<string, Intl.DateTimeFormat>();
/** Seçili dilde `Intl.DateTimeFormat` (önbellekli; dil değişince yenisi). */
export function dtf(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale()}|${JSON.stringify(options)}`;
  let f = dtfCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale(), options);
    dtfCache.set(key, f);
  }
  return f;
}

const nfCache = new Map<string, Intl.NumberFormat>();
export function nf(options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = `${locale()}|${JSON.stringify(options)}`;
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale(), options);
    nfCache.set(key, f);
  }
  return f;
}

/** date-fns için dil nesnesi. */
export const dateFnsLocale = (): Locale => {
  if (lang === "tr") return trLocale;
  if (lang === "en") return /^en-us/i.test(navigator.language) ? enUS : enGB;
  return dateFnsLocales[lang] ?? enGB; // yüklenene kadar İngilizce
};

/** Yüzde yazımı: Türkçede "%62", İngilizcede "62%". */
export const pct = (n: number | string) => (lang === "tr" ? `%${n}` : `${n}%`);

/** Dakikayı "2 sa 5 dk" / "2 h 5 min" yazar. */
export function fmtMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return t("{m} dk", { m });
  return m > 0 ? t("{h} sa {m} dk", { h, m }) : t("{h} sa", { h });
}

/** Rust'tan gelen hata iletisini (ya da Error nesnesini) ekranda gösterilecek metne çevirir. */
export const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
