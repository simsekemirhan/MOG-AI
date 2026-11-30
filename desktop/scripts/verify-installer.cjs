#!/usr/bin/env node
/*
 * MOG AI — NSIS kurulum paketi içerik doğrulayıcı.
 *
 * Neden ayrı script? Electron Builder'ın asar API'si Windows'ta yolları
 * ters eğik çizgiyle ("\\main.cjs") döndürür; Linux/macOS'ta normal eğik
 * çizgiyle ("/main.cjs"). Inline PowerShell/Node komutları bu fark yüzünden
 * dosyalar pakette olsa bile "eksik" diyebiliyordu. Bu script tüm asar
 * girdilerini normalize eder, hem listPackage hem statFile ile doğrular.
 *
 * Kullanım:
 *   node scripts/verify-installer.cjs
 *   node scripts/verify-installer.cjs --unpacked "C:\\...\\win-unpacked" --exe "C:\\...\\MOG-AI-Setup.exe"
 */
const fs = require("node:fs");
const path = require("node:path");

/** Windows/POSIX yol ayırıcı testleri: CI'da gerçek Windows paketi olmadan da çalışır. */
if (process.argv.includes("--self-test")) {
  const cases = [
    ["\\main.cjs", "main.cjs"],
    ["/main.cjs", "main.cjs"],
    ["\\\\main.cjs", "main.cjs"],
    ["/preload.cjs", "preload.cjs"],
    ["\\local-server.cjs", "local-server.cjs"],
    ["/indexer.cjs", "indexer.cjs"],
    ["\\edge-tts.cjs", "edge-tts.cjs"],
    ["/package.json", "package.json"],
    ["/renderer/index.html", "renderer/index.html"],
  ];
  let failed = false;
  for (const [input, expected] of cases) {
    const actual = normalize(input);
    if (actual !== expected) {
      console.error(`self-test FAIL: ${JSON.stringify(input)} → ${actual} (beklenen ${expected})`);
      failed = true;
    }
  }
  console.log(failed ? "Yol normalizasyonu testi başarısız." : `Yol normalizasyonu testi geçti (${cases.length} durum).`);
  process.exit(failed ? 1 : 0);
}

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const desktopDir = path.resolve(__dirname, "..");
// Argüman verilirse çağıranın çalışma dizinine göre (CI repo kökü), verilmezse
// desktop klasörüne göre çöz. Böylece hem `cd desktop && npm run ...` hem de
// repo kökünden `node desktop/scripts/verify-installer.cjs --unpacked ...`
// aynı şekilde çalışır.
const unpackedArg = arg("unpacked", "");
const exeArg = arg("exe", "");
const unpacked = unpackedArg
  ? path.resolve(process.cwd(), unpackedArg)
  : path.join(desktopDir, "release", "win-unpacked");
const exe = exeArg
  ? path.resolve(process.cwd(), exeArg)
  : path.join(desktopDir, "release", "MOG-AI-Setup.exe");

const REQUIRED_ASAR = [
  "main.cjs",
  "preload.cjs",
  "local-server.cjs",
  "indexer.cjs",
  "edge-tts.cjs",
  "stt.cjs",
  "usage.cjs",
  "package.json",
];
const REQUIRED_RESOURCES = [
  "renderer/index.html",
  "assets/icon.png",
  "assets/icon.ico",
  "app-update.yml",
];

/** Windows ve POSIX ayırıcılarını tek biçime indirger. */
function normalize(entry) {
  return String(entry)
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\.?\//, "")
    .replace(/^\/+/, "")
    .replace(/\/$/, "")
    .toLowerCase();
}

function fail(messages) {
  for (const message of messages) console.error(`  ✖ ${message}`);
  process.exit(1);
}

const problems = [];
const notes = [];

if (!fs.existsSync(unpacked)) fail([`win-unpacked bulunamadı: ${unpacked}`]);
if (!fs.existsSync(exe)) fail([`Kurulum dosyası bulunamadı: ${exe}`]);

// 1) EXE temel kontrolleri
const exeStat = fs.statSync(exe);
if (exeStat.size < 40 * 1024 * 1024) problems.push(`EXE beklenenden küçük: ${exeStat.size} bayt`);
const fd = fs.openSync(exe, "r");
const magic = Buffer.alloc(2);
fs.readSync(fd, magic, 0, 2, 0);
fs.closeSync(fd);
if (magic[0] !== 0x4d || magic[1] !== 0x5a) problems.push("EXE geçerli Windows PE değil (MZ başlığı yok).");

// 2) Electron çalıştırılabilir dosyası
let electronExe = null;
for (const name of ["MOG AI.exe", "mog ai.exe"]) {
  const candidate = path.join(unpacked, name);
  if (fs.existsSync(candidate)) { electronExe = candidate; break; }
}
if (!electronExe) problems.push('Paket içinde "MOG AI.exe" bulunamadı.');
else notes.push(`Electron: ${path.basename(electronExe)} (${(fs.statSync(electronExe).size / 1024 / 1024).toFixed(0)} MB)`);

// 3) app.asar
const asarPath = path.join(unpacked, "resources", "app.asar");
if (!fs.existsSync(asarPath)) {
  problems.push("resources/app.asar bulunamadı.");
} else if (fs.statSync(asarPath).size < 150 * 1024) {
  // Native SQLite artık isteğe bağlı olduğu için paket küçüldü; asıl doğrulama
  // aşağıdaki REQUIRED_ASAR listesi ve statFile çapraz kontrolüdür.
  problems.push(`resources/app.asar çok küçük: ${fs.statSync(asarPath).size} bayt`);
} else {
  let asar;
  try {
    asar = require(path.join(desktopDir, "node_modules", "@electron/asar"));
  } catch {
    try {
      asar = require("@electron/asar");
    } catch {
      asar = null;
    }
  }
  if (!asar) {
    problems.push("@electron/asar modülü bulunamadı; paket içeriği doğrulanamadı.");
  } else {
    let entries = [];
    try {
      entries = asar.listPackage(asarPath);
      // Windows davranışını yerelde doğrulamak için isteğe bağlı simülasyon.
      // GitHub runner Windows olduğu için gerçek çıktı zaten "\" içerir.
      if (process.argv.includes("--simulate-windows")) {
        entries = entries.map((entry) => String(entry).replace(/\//g, "\\"));
        notes.push("Windows yol biçimi simüle edildi (ters eğik çizgi).");
      }
    } catch (error) {
      problems.push(`app.asar okunamadı: ${error.message}`);
    }
    const normalized = new Map();
    for (const entry of entries) normalized.set(normalize(entry), entry);
    notes.push(`app.asar: ${entries.length} girdi (örnek: ${entries.slice(0, 3).map(normalize).join(", ")})`);

    for (const required of REQUIRED_ASAR) {
      const key = normalize(required);
      const listed = normalized.has(key) || normalized.has(`/${key}`);
      let statOk = false;
      try {
        const stat = asar.statFile(asarPath, required);
        statOk = Boolean(stat) && Number(stat.size) >= 0;
      } catch {
        statOk = false;
      }
      if (!listed && !statOk) {
        problems.push(`app.asar içinde eksik: ${required} (normalize: ${key})`);
      } else {
        notes.push(`asar ✓ ${required}${listed ? "" : " (statFile ile doğrulandı)"}`);
      }
    }

    // Paket içindeki package.json main alanı gerçekten var mı?
    try {
      const pkgBuffer = asar.extractFile(asarPath, "package.json");
      const pkg = JSON.parse(pkgBuffer.toString("utf8"));
      if (pkg.main && !normalized.has(normalize(pkg.main))) {
        problems.push(`app.asar package.json main dosyası yok: ${pkg.main}`);
      } else {
        notes.push(`main alanı doğru: ${pkg.main}`);
      }
    } catch (error) {
      problems.push(`app.asar/package.json okunamadı: ${error.message}`);
    }
  }
}

// 4) extraResources (renderer + assets + app-update.yml)
const resources = path.join(unpacked, "resources");
for (const relative of REQUIRED_RESOURCES) {
  const full = path.join(resources, relative.split("/").join(path.sep));
  if (!fs.existsSync(full)) {
    problems.push(`resources/${relative} eksik.`);
    continue;
  }
  const size = fs.statSync(full).size;
  if (size === 0) problems.push(`resources/${relative} boş.`);
  else notes.push(`kaynak ✓ ${relative} (${(size / 1024).toFixed(0)} KB)`);
}

// 5) Renderer HTML ve varsa ayrı JS/CSS dosyaları
const rendererDir = path.join(resources, "renderer");
const htmlPath = path.join(rendererDir, "index.html");
if (fs.existsSync(htmlPath)) {
  const html = fs.readFileSync(htmlPath, "utf8");
  if (html.length < 100 * 1024) problems.push(`renderer/index.html çok küçük: ${html.length} bayt`);
  for (const [needle, label] of [
    ['id="root"', "React kökü (#root)"],
    ["<script", "uygulama script etiketi"],
  ]) {
    if (!html.includes(needle)) problems.push(`renderer/index.html içinde ${label} yok.`);
  }
  if (!/MOG/.test(html)) problems.push("renderer/index.html MOG uygulama içeriği barındırmıyor.");
  const inlineScript = /<script[^>]*>[\s\S]{1000,}?<\/script>/i.test(html);
  const externalAssets = [];
  for (const match of html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))["']/gi)) {
    externalAssets.push(match[1]);
  }
  if (!inlineScript && externalAssets.length === 0) {
    problems.push("renderer/index.html ne inline script ne de harici JS/CSS referansı içeriyor.");
  }
  if (inlineScript) notes.push("renderer: inline JS paketlenmiş (vite-plugin-singlefile).");
  for (const asset of externalAssets) {
    if (/^(https?:)?\/\//i.test(asset)) continue; // harici CDN
    const cleaned = asset.replace(/^\/+/, "").split("?")[0];
    const full = path.join(rendererDir, cleaned.split("/").join(path.sep));
    if (!fs.existsSync(full)) problems.push(`renderer referansı eksik: ${asset}`);
    else if (fs.statSync(full).size === 0) problems.push(`renderer referansı boş: ${asset}`);
  }
  const walk = (dir) => {
    const output = [];
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) output.push(...walk(full));
      else output.push(full);
    }
    return output;
  };
  const rendererFiles = walk(rendererDir);
  notes.push(`renderer dosyaları: ${rendererFiles.map((f) => path.basename(f)).join(", ")}`);
  const jsFiles = rendererFiles.filter((f) => /\.js$/i.test(f));
  for (const js of jsFiles) {
    if (fs.statSync(js).size < 1024) problems.push(`Renderer JS dosyası çok küçük: ${path.basename(js)}`);
  }
}

// 6) Native modül (opsiyonel: yoksa JSON hafıza yedeği kullanılır)
const unpackedNative = path.join(resources, "app.asar.unpacked", "node_modules");
if (!fs.existsSync(unpackedNative)) {
  notes.push("app.asar.unpacked/node_modules yok — native SQLite yerine JSON hafıza yedeği kullanılacak.");
} else {
  const hasSqlite = fs.existsSync(path.join(unpackedNative, "better-sqlite3"));
  notes.push(hasSqlite ? "better-sqlite3 paket içinde (native modül)." : "better-sqlite3 paket içinde değil; JSON yedeği kullanılacak.");
}

// 7) Rapor
console.log("MOG AI kurulum paketi doğrulaması");
console.log(`  EXE: ${exe} (${(exeStat.size / 1024 / 1024).toFixed(1)} MB)`);
for (const note of notes) console.log(`  • ${note}`);
if (problems.length === 0) {
  console.log("  ✔ app.asar, renderer, extraResources ve EXE içerikleri doğrulandı.");
  process.exit(0);
}
console.error(`  ${problems.length} sorun bulundu:`);
fail(problems);
