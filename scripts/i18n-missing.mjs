// Eksik çeviri anahtarlarını listeler: `npm run i18n:missing <dil|en|all>` (dil: zh ja ru ko es de).
// Kaynak: koddaki `t("…")` / `tc("bağlam", "…")` metinleri (+ en.ts / en.rs'teki anahtarlar).
// - en: koddaki anahtarlardan en.ts / en.rs'te olmayanlar.
// - öteki diller: en.ts / en.rs + koddaki anahtarlardan o dilin dosyasında olmayanlar.
// Eksik varsa çıkış kodu 1. Yalnız sabit metinler bulunur (`t(değişken)` görünmez).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const LANGS = ["zh", "ja", "ru", "ko", "es", "de"];

const walk = (dir, ext, skip = () => false) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (skip(p)) return [];
    return statSync(p).isDirectory()
      ? walk(p, ext, skip)
      : ext.some((e) => p.endsWith(e))
        ? [p]
        : [];
  });

const unq = (lit) => JSON.parse(lit.startsWith('"') ? lit : `"${lit.slice(1, -1)}"`);
const STR = String.raw`"(?:[^"\\]|\\.)*"`;

/** Koddaki t("…") ve tc("…", "…") anahtarları (tc: "metin|bağlam"). */
function codeKeysTs() {
  const keys = new Set();
  const files = walk(join(root, "src"), [".ts", ".tsx"]);
  const tRe = new RegExp(String.raw`(?<![\w.$])t\(\s*(${STR})\s*[,)]`, "g");
  const tcRe = new RegExp(String.raw`(?<![\w.$])tc\(\s*(${STR})\s*,\s*(${STR})\s*[,)]`, "g");
  for (const f of files) {
    if (/[\\/]src[\\/]locales[\\/]/.test(f)) continue;
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(tRe)) keys.add(unq(m[1]));
    for (const m of src.matchAll(tcRe)) keys.add(`${unq(m[2])}|${unq(m[1])}`);
  }
  return keys;
}

/** src/locales/<dil>.ts içindeki anahtarlar (iki boşluk girintili `anahtar:` satırları). */
function dictKeysTs(lang) {
  const keys = new Set();
  const src = readFileSync(join(root, "src", "locales", `${lang}.ts`), "utf8");
  const re = new RegExp(String.raw`^ {2}(${STR}|[\p{L}\p{N}_$]+)\s*:`, "gmu");
  for (const m of src.matchAll(re)) keys.add(m[1].startsWith('"') ? unq(m[1]) : m[1]);
  return keys;
}

/** Rust tarafı: dil dosyasındaki `"anahtar" => …` (en.rs) ve `("anahtar", "çeviri")` (öteki diller) girdileri. */
function dictKeysRs(lang) {
  const keys = new Set();
  const src = readFileSync(join(root, "src-tauri", "src", "i18n", `${lang}.rs`), "utf8").replace(
    /^\s*\/\/.*$/gm,
    "",
  );
  for (const m of src.matchAll(new RegExp(String.raw`^\s*(${STR})\s*=>`, "gm")))
    keys.add(unq(m[1]));
  for (const m of src.matchAll(new RegExp(String.raw`\(\s*(${STR})\s*,\s*${STR}\s*,?\s*\)`, "g")))
    keys.add(unq(m[1]));
  return keys;
}

/** Rust kodundaki çevrilecek metinler: `t("…")` çağrıları + i18n.rs'in durum başlıkları. */
function codeKeysRs() {
  const keys = new Set();
  const dir = join(root, "src-tauri", "src");
  const tRe = new RegExp(String.raw`(?<![\w])(?:i18n::)?t\(\s*(${STR})\s*\)`, "g");
  for (const f of walk(dir, [".rs"], (p) => /[\\/]i18n([\\/]|\.rs$)/.test(p))) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(tRe)) keys.add(unq(m[1]));
  }
  const core = readFileSync(join(dir, "i18n.rs"), "utf8").split("#[cfg(test)]")[0];
  const body = core.slice(core.indexOf("pub fn status_title"));
  // (tür, bool) => "Başlık", / "Başlık" satırları ve if/else kolları
  for (const m of body.matchAll(new RegExp(String.raw`(?:=>\s*|^\s*)(${STR})\s*,?\s*$`, "gm")))
    keys.add(unq(m[1]));
  return keys;
}

// Harf içermeyen metinler ("…", "+") çevrilmez.
const diff = (want, have) => [...want].filter((k) => /\p{L}/u.test(k) && !have.has(k));
const show = (title, list) => {
  console.log(`\n${title}: ${list.length}`);
  for (const k of list) console.log("  " + JSON.stringify(k));
};

const arg = process.argv[2];
const targets = arg === "all" ? ["en", ...LANGS] : [arg];
if (!targets.every((l) => l === "en" || LANGS.includes(l))) {
  console.error("Kullanım: npm run i18n:missing <en|zh|ja|ru|ko|es|de|all>");
  process.exit(2);
}

const codeTs = codeKeysTs();
const codeRs = codeKeysRs();
const enTs = dictKeysTs("en");
const enRs = dictKeysRs("en");
let total = 0;
for (const lang of targets) {
  console.log(`\n=== ${lang} ===`);
  let missTs, missRs, extraTs;
  if (lang === "en") {
    missTs = diff(codeTs, enTs);
    missRs = diff(codeRs, enRs);
    extraTs = [];
  } else {
    const wantTs = new Set([...codeTs, ...enTs]);
    const wantRs = new Set([...codeRs, ...enRs]);
    const haveTs = dictKeysTs(lang);
    missTs = diff(wantTs, haveTs);
    missRs = diff(wantRs, dictKeysRs(lang));
    extraTs = diff(haveTs, wantTs);
  }
  show(`src/locales/${lang}.ts eksik`, missTs);
  show(`src-tauri/src/i18n/${lang}.rs eksik`, missRs);
  if (extraTs.length)
    show(`src/locales/${lang}.ts fazla (koddaki/en.ts'teki karşılığı yok)`, extraTs);
  total += missTs.length + missRs.length;
}
console.log(`\nToplam eksik: ${total}`);
process.exit(total ? 1 : 0);
