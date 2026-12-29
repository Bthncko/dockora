// Microsoft Store için imzasız MSIX paketi üretir:  npm run msix
//
// 1. `tauri build --no-bundle --features store` (ayrı hedef klasör: normal derleme bozulmaz)
// 2. src-tauri/msix/AppxManifest.xml şablonunu doldurur (kimlik, yayıncı, sürüm)
// 3. Simgeleri src-tauri/icons/icon.png'den üretir (tauri icon, geçici klasöre)
// 4. makeappx pack → src-tauri/target/msix/Dockora_<sürüm>_x64.msix
//
// Paket imzasızdır (Store yükleyince kendisi imzalar); yerel kurulum için imza gerekir,
// bu betik kurmaz ve sertifika üretmez. Kimlik değerleri Partner Center'dan gelir:
// src-tauri/msix/store.config.json (ya da `--config <dosya>`).
//
// Seçenekler: --skip-build  derlemeyi atla (önceki store derlemesini paketle)
//             --config <dosya>  kimlik dosyası
// Ortam:      MAKEAPPX  makeappx.exe yolu (varsayılan: Windows SDK 10.0.26100.0)
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tauriDir = join(root, "src-tauri");
const args = process.argv.slice(2);
const skipBuild = args.includes("--skip-build");
const configArg = args.indexOf("--config");
const configPath =
  configArg >= 0 ? resolve(args[configArg + 1]) : join(tauriDir, "msix", "store.config.json");

const makeappx =
  process.env.MAKEAPPX ??
  "C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.26100.0\\x64\\makeappx.exe";
if (!existsSync(makeappx)) {
  console.error(
    `makeappx bulunamadı: ${makeappx}\nWindows SDK kur ya da MAKEAPPX ortam değişkenini ayarla.`,
  );
  process.exit(1);
}

const store = JSON.parse(readFileSync(configPath, "utf8"));
for (const key of ["identityName", "publisher", "publisherDisplayName"]) {
  if (!store[key]) throw new Error(`${configPath}: "${key}" boş`);
}
if (/PLACEHOLDER|0{8}-0{4}-0{4}-0{4}-0{12}/.test(JSON.stringify(store))) {
  console.warn(
    "UYARI: kimlik değerleri yer tutucu; paket Store'a yüklenemez (yalnız biçim denemesi).",
  );
}

// Paket sürümü: tauri.conf.json (a.b.c) → (a+1).b.c.0. Store ilk basamakta 0, son basamakta
// 0'dan başkasını kabul etmez; uygulamanın kendi sürümü değişmez (0.6.0 → paket 1.6.0.0).
// Kaydırma kalıcıdır: 1.0.0'da kaldırılırsa paket sürümü geriye gider ve Store reddeder.
const tauriConf = JSON.parse(readFileSync(join(tauriDir, "tauri.conf.json"), "utf8"));
if (!/^\d+\.\d+\.\d+$/.test(tauriConf.version))
  throw new Error(`Beklenmeyen sürüm: ${tauriConf.version}`);
const [major, minor, patch] = tauriConf.version.split(".").map(Number);
const version = `${major + 1}.${minor}.${patch}.0`;
console.log(`Uygulama sürümü ${tauriConf.version}, paket sürümü ${version}`);

const run = (cmd, argv, env = {}) =>
  execFileSync(cmd, argv, {
    stdio: "inherit",
    cwd: root,
    env: { ...process.env, ...env },
    shell: false,
  });

const targetDir = join(tauriDir, "target", "store");
const exe = join(targetDir, "release", "akilli-dock.exe");

if (!skipBuild) {
  // `npx` Windows'ta .cmd; kabuk üzerinden çalıştır.
  execFileSync(
    "npx tauri build --no-bundle --features store --config src-tauri/tauri.store.conf.json -- --no-default-features",
    {
      stdio: "inherit",
      cwd: root,
      shell: true,
      env: { ...process.env, CARGO_TARGET_DIR: targetDir },
    },
  );
}
if (!existsSync(exe)) {
  console.error(`Store derlemesi yok: ${exe}`);
  process.exit(1);
}

const outDir = join(tauriDir, "target", "msix");
const stage = join(outDir, "stage");
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, "Assets"), { recursive: true });

copyFileSync(exe, join(stage, "akilli-dock.exe"));

// Manifest
const escapeXml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const values = {
  IDENTITY_NAME: store.identityName,
  PUBLISHER: store.publisher,
  PUBLISHER_DISPLAY_NAME: store.publisherDisplayName,
  VERSION: version,
};
let manifest = readFileSync(join(tauriDir, "msix", "AppxManifest.xml"), "utf8");
for (const [key, value] of Object.entries(values)) {
  manifest = manifest.replaceAll(`{{${key}}}`, escapeXml(value));
}
const left = manifest.match(/\{\{[A-Z_]+\}\}/g);
if (left) throw new Error(`Manifestte doldurulmamış yer tutucu: ${[...new Set(left)].join(", ")}`);
writeFileSync(join(stage, "AppxManifest.xml"), manifest);

// Simgeler: tauri icon, icon.png'den Windows'un istediği boyutları üretir (geçici klasör;
// src-tauri/icons'a dokunmaz).
const iconTmp = join(outDir, "icons-tmp");
rmSync(iconTmp, { recursive: true, force: true });
execFileSync(`npx tauri icon src-tauri/icons/icon.png -o "${iconTmp}"`, {
  stdio: "inherit",
  cwd: root,
  shell: true,
});
const assets = {
  "Square44x44Logo.png": [
    "Square44x44Logo.png",
    "Square44x44Logo.targetsize-44_altform-unplated.png",
  ],
  "Square71x71Logo.png": ["Square71x71Logo.png"],
  "Square150x150Logo.png": ["Square150x150Logo.png"],
  "Square310x310Logo.png": ["Square310x310Logo.png"],
  "StoreLogo.png": ["StoreLogo.png"],
};
for (const [src, targets] of Object.entries(assets)) {
  for (const target of targets) copyFileSync(join(iconTmp, src), join(stage, "Assets", target));
}
rmSync(iconTmp, { recursive: true, force: true });

// Paketle
const msix = join(outDir, `Dockora_${version}_x64.msix`);
rmSync(msix, { force: true });
run(makeappx, ["pack", "/d", stage, "/p", msix, "/o"]);
console.log(`\nHazır (imzasız): ${msix}`);
