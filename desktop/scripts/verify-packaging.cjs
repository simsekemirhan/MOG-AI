#!/usr/bin/env node
/*
 * MOG AI — tek noktadan paketleme ön kontrolü.
 *
 * Amaç: GitHub Actions'ta "her seferinde başka bir eksik dosya" hatası yerine
 * TÜM eksikleri tek seferde listelemek; gerekli ikon gibi türetilebilir
 * dosyaları otomatik üretmek ve electron-builder.yml'deki yolların gerçekten
 * var olduğunu doğrulamak.
 *
 * Kullanım:
 *   node scripts/verify-packaging.cjs                     # tam kontrol (dist dahil)
 *   node scripts/verify-packaging.cjs --allow-missing-dist # build öncesi kaynak kontrolü
 */
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const desktop = path.resolve(__dirname, "..");
const root = path.resolve(desktop, "..");
const allowMissingDist = process.argv.includes("--allow-missing-dist");

const problems = [];
const notes = [];
const generated = [];

function check(relative, label, required = true) {
  const full = path.isAbsolute(relative) ? relative : path.join(root, relative);
  if (fs.existsSync(full)) {
    const stat = fs.statSync(full);
    if (stat.isFile() && stat.size === 0) {
      problems.push(`${label}: boş dosya → ${relative}`);
      return false;
    }
    return true;
  }
  if (required) problems.push(`${label}: eksik → ${relative}`);
  return false;
}

function read(relative) {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

// 1.5) NSIS sihirbaz görselleri: eksikse bağımlılıksız betikle üret.
const installerAssets = path.join(desktop, "scripts", "make-installer-assets.cjs");
for (const bmp of ["wizard.bmp", "header.bmp"]) {
  const file = path.join(desktop, "assets", "installer", bmp);
  let valid = false;
  try {
    const buffer = fs.readFileSync(file);
    valid = buffer.length > 1000 && buffer.toString("ascii", 0, 2) === "BM";
  } catch {
    valid = false;
  }
  if (!valid && fs.existsSync(installerAssets)) {
    notes.push(`desktop/assets/installer/${bmp} eksik → yeniden üretiliyor.`);
    const result = spawnSync(process.execPath, [installerAssets, "--force"], { cwd: desktop, stdio: "inherit" });
    if (result.status !== 0) problems.push(`NSIS görseli üretilemedi: ${bmp}`);
    else generated.push(`desktop/assets/installer/${bmp}`);
  }
}

// 1) Kök proje dosyaları
const rootRequired = [
  ["package.json", "Kök package.json"],
  ["package-lock.json", "Kök lockfile"],
  ["index.html", "Vite HTML"],
  ["vite.config.ts", "Vite yapılandırması"],
  ["tsconfig.json", "TypeScript yapılandırması"],
  ["src/main.tsx", "React girişi"],
  ["src/App.tsx", "Uygulama bileşeni"],
  ["src/index.css", "Stil dosyası"],
  ["server/web-server.mjs", "Render sunucusu"],
  ["render.yaml", "Render yapılandırması"],
];
for (const [file, label] of rootRequired) check(file, label);

// 2) Masaüstü kaynak ve yapılandırma dosyaları
const desktopRequired = [
  ["desktop/package.json", "Masaüstü package.json"],
  ["desktop/package-lock.json", "Masaüstü lockfile"],
  ["desktop/electron-builder.yml", "Electron Builder yapılandırması"],
  ["desktop/main.cjs", "Electron ana süreç"],
  ["desktop/preload.cjs", "Güvenli preload köprüsü"],
  ["desktop/local-server.cjs", "Yerel servis"],
  ["desktop/indexer.cjs", "Dosya indeksi"],
  ["desktop/edge-tts.cjs", "Edge nöral ses"],
  ["desktop/stt.cjs", "Konuşma tanıma köprüsü"],
  ["desktop/usage.cjs", "Yerel kullanım öğrenimi"],
  ["desktop/scripts/set-volume.ps1", "Ses seviyesi betiği"],
  ["desktop/scripts/make-icon.cjs", "İkon üretici"],
  ["desktop/scripts/make-installer-assets.cjs", "NSIS görsel üretici"],
  ["desktop/scripts/verify-packaging.cjs", "Paketleme doğrulayıcı"],
  ["desktop/scripts/verify-installer.cjs", "Kurulum içerik doğrulayıcı"],
  ["desktop/assets/icon.png", "Kaynak logo (PNG)"],
  ["desktop/assets/installer/wizard.bmp", "NSIS karşılama/bitiş görseli"],
  ["desktop/assets/installer/header.bmp", "NSIS üst başlık görseli"],
  ["desktop/assets/installer.nsh", "NSIS özelleştirme betiği"],
];
for (const [file, label] of desktopRequired) check(file, label);

// 3) Windows ICO: yoksa veya geçersizse PNG logodan üret
const iconPath = path.join(desktop, "assets", "icon.ico");
let iconOk = false;
if (fs.existsSync(iconPath) && fs.statSync(iconPath).size > 22) {
  const header = fs.readFileSync(iconPath).subarray(0, 4);
  iconOk = header[0] === 0 && header[1] === 0 && header[2] === 1 && header[3] === 0;
}
if (!iconOk) {
  notes.push("desktop/assets/icon.ico eksik/geçersiz → PNG logodan üretiliyor.");
  const result = spawnSync(process.execPath, [path.join(desktop, "scripts", "make-icon.cjs"), "--force"], {
    cwd: desktop,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    problems.push("Windows ICO üretilemedi (desktop/scripts/make-icon.cjs).");
  } else if (fs.existsSync(iconPath)) {
    generated.push("desktop/assets/icon.ico");
    iconOk = true;
  }
}
if (!iconOk) problems.push("Windows ICO doğrulanamadı: desktop/assets/icon.ico");

// 4) desktop/package.json yapısal kontrol
try {
  const pkg = JSON.parse(read("desktop/package.json"));
  if (!/^\d+\.\d+\.\d+$/.test(String(pkg.version))) problems.push(`desktop/package.json geçersiz sürüm: ${pkg.version}`);
  if (pkg.main !== "main.cjs") problems.push(`desktop/package.json main "main.cjs" olmalı (şu an: ${pkg.main})`);
  const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  if (!/simsekemirhan\/MOG-AI(\.git)?$/i.test(String(repo || ""))) {
    problems.push(`desktop/package.json repository simsekemirhan/MOG-AI değil: ${repo || "yok"}`);
  }
  const dist = String(pkg.scripts?.["dist:win"] || "");
  if (!dist.includes("--publish never")) problems.push("dist:win komutunda --publish never yok.");
  if (!pkg.devDependencies?.electron) problems.push("electron devDependency eksik.");
  if (!pkg.devDependencies?.["electron-builder"]) problems.push("electron-builder devDependency eksik.");
} catch (error) {
  problems.push(`desktop/package.json okunamadı: ${error.message}`);
}

// 5) electron-builder.yml yolları ve yayıncı alanları
let builder = "";
try {
  builder = read("desktop/electron-builder.yml");
} catch {
  problems.push("desktop/electron-builder.yml okunamadı.");
}
if (builder) {
  const expectations = [
    [/appId:\s*ai\.mog\.desktop/, "appId ai.mog.desktop"],
    [/productName:\s*MOG AI/, "productName MOG AI"],
    [/artifactName:\s*MOG-AI-Setup\.\$\{ext\}/, "artifactName MOG-AI-Setup.${ext}"],
    [/win:\s*[\s\S]*?icon:\s*assets\/icon\.ico/, "win.icon assets/icon.ico"],
    [/provider:\s*github/, "publish.provider github"],
    [/owner:\s*simsekemirhan/, "publish.owner simsekemirhan"],
    [/repo:\s*MOG-AI/, "publish.repo MOG-AI"],
    [/channel:\s*latest/, "publish.channel latest"],
    [/from:\s*\.\.\/dist/, "extraResources ../dist (renderer)"],
    [/from:\s*assets/, "extraResources assets"],
    [/npmRebuild:\s*false/, "npmRebuild false"],
    [/createDesktopShortcut:\s*always/, "createDesktopShortcut always"],
    [/runAfterFinish:\s*true/, "runAfterFinish true"],
    [/installerHeader:\s*installer\/header\.bmp/, "installerHeader"],
    [/installerSidebar:\s*installer\/wizard\.bmp/, "installerSidebar"],
    [/include:\s*installer\.nsh/, "NSIS include"],
  ];
  for (const [pattern, label] of expectations) {
    if (!pattern.test(builder)) problems.push(`electron-builder.yml eksik/hatalı: ${label}`);
  }
  // files listesindeki girişler gerçekten var mı?
  const filesBlock = builder.match(/^files:\n([\s\S]*?)^\w/m);
  if (filesBlock) {
    const entries = filesBlock[1]
      .split("\n")
      .map((line) => line.replace(/^\s*-\s*/, "").trim().replace(/^["']|["']$/g, ""))
      .filter((entry) => entry && !entry.startsWith("!") && !entry.includes("*") && !entry.endsWith("/"));
    for (const entry of entries) {
      const relative = entry === "package.json" ? "desktop/package.json" : `desktop/${entry}`;
      if (!check(relative, `electron-builder files girişi`)) {
        /* hata zaten eklendi */
      }
    }
  }
}

// 6) Arayüz çıktısı
if (!allowMissingDist) {
  if (check("dist/index.html", "Renderer çıktısı dist/index.html")) {
    const size = fs.statSync(path.join(root, "dist", "index.html")).size;
    if (size < 100 * 1024) problems.push(`dist/index.html beklenenden küçük: ${size} bayt`);
    else notes.push(`dist/index.html: ${(size / 1024).toFixed(0)} KB`);
  }
  // Uygulama paketine gömülmesin diye indirme klasörü temizlenir.
  const nested = path.join(root, "dist", "downloads");
  if (fs.existsSync(nested)) {
    fs.rmSync(nested, { recursive: true, force: true });
    notes.push("dist/downloads uygulama paketinden çıkarıldı.");
  }
}

// 7) Rapor
console.log("MOG AI paketleme ön kontrolü");
if (generated.length) console.log(`  Üretilen: ${generated.join(", ")}`);
for (const note of notes) console.log(`  • ${note}`);
if (problems.length === 0) {
  console.log("  ✔ Tüm gerekli dosyalar, ikon, repository ve publish ayarları hazır.");
  process.exit(0);
}
console.error(`  ✖ ${problems.length} sorun bulundu:`);
for (const problem of problems) console.error(`    - ${problem}`);
process.exit(1);
