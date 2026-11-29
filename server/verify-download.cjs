#!/usr/bin/env node
/*
 * MOG AI — indirme hattı doğrulaması.
 *
 * `/api/version` → doğrudan GitHub asset URL'si, boyut, SHA-256
 * `/download/windows` → 302 (HTML/EXE gövdesi YOK)
 * GitHub asset → doğru content-type ve boyut
 * `--download` ile baytlar indirilir ve GitHub'ın SHA-256 digest'i ile karşılaştırılır.
 *
 * Kullanım:
 *   node server/verify-download.cjs --base http://127.0.0.1:10000
 *   node server/verify-download.cjs --base http://127.0.0.1:10000 --download
 */
const crypto = require("node:crypto");

const arg = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};

const base = arg("base", `http://127.0.0.1:${process.env.PORT || 10000}`).replace(/\/+$/, "");
const shouldDownload = process.argv.includes("--download");
const problems = [];
const notes = [];

const fail = (message) => problems.push(message);

(async () => {
  console.log(`MOG AI indirme doğrulaması · ${base}`);

  const versionResponse = await fetch(`${base}/api/version`, { redirect: "manual" });
  if (!versionResponse.ok || !/application\/json/i.test(versionResponse.headers.get("content-type") || "")) {
    fail(`/api/version JSON döndürmedi (HTTP ${versionResponse.status}, tür ${versionResponse.headers.get("content-type")}).`);
  }
  const info = await versionResponse.json().catch(() => ({}));
  if (!info.available) fail(`/api/version available=false: ${info.notes || "neden yok"}`);
  if (!/^https:\/\/github\.com\/simsekemirhan\/MOG-AI\/releases\/.+\.exe$/i.test(String(info.directUrl || ""))) {
    fail(`directUrl doğrudan GitHub EXE değil: ${info.directUrl}`);
  } else {
    notes.push(`directUrl → ${info.directUrl}`);
  }
  if (!(Number(info.size) > 40 * 1024 * 1024)) fail(`Bildirilen boyut çok küçük: ${info.size}`);
  else notes.push(`boyut → ${Number(info.size).toLocaleString("tr-TR")} bayt`);
  if (!/^[a-f0-9]{64}$/i.test(String(info.sha256 || ""))) fail(`Geçerli SHA-256 yok: ${info.sha256 || "yok"}`);
  else notes.push(`SHA-256 → ${info.sha256}`);

  // 1) Same-origin indirme endpoint'i YÖNLENDİRME olmalı; gövde EXE/HTML olmamalı.
  const redirectResponse = await fetch(`${base}/download/windows`, { redirect: "manual" });
  const location = redirectResponse.headers.get("location") || "";
  if (redirectResponse.status !== 302) {
    fail(`/download/windows 302 değil: HTTP ${redirectResponse.status} · tür ${redirectResponse.headers.get("content-type")}`);
  } else if (!/^https:\/\/github\.com\/simsekemirhan\/MOG-AI\/releases\//i.test(location)) {
    fail(`/download/windows doğrudan GitHub'a yönlendirmiyor: ${location}`);
  } else {
    notes.push(`/download/windows → 302 ${location.slice(0, 80)}…`);
  }
  if (/text\/html/i.test(redirectResponse.headers.get("content-type") || "")) {
    fail("/download/windows HTML içerik tipi döndürdü.");
  }

  // 2) Yerel EXE yolu asla HTML döndürmemeli.
  const localResponse = await fetch(`${base}/downloads/MOG-AI-Setup.exe`, { redirect: "manual" });
  if (localResponse.status !== 404 || !/application\/json/i.test(localResponse.headers.get("content-type") || "")) {
    fail(`/downloads/MOG-AI-Setup.exe 404 JSON değil (HTTP ${localResponse.status}, tür ${localResponse.headers.get("content-type")}).`);
  } else {
    notes.push("/downloads/MOG-AI-Setup.exe → 404 JSON (yerel EXE sunulmuyor).");
  }

  // 3) Doğrudan GitHub asset başlıkları.
  if (info.directUrl) {
    const assetHead = await fetch(info.directUrl, { method: "HEAD", redirect: "follow" });
    const type = assetHead.headers.get("content-type") || "";
    const length = Number(assetHead.headers.get("content-length") || 0);
    if (!assetHead.ok) fail(`GitHub asset HEAD HTTP ${assetHead.status}`);
    if (/text\/html/i.test(type)) fail(`GitHub asset HTML türünde: ${type}`);
    if (length && info.size && length !== Number(info.size)) fail(`Boyut uyuşmuyor: API ${info.size}, asset ${length}`);
    if (!Number.isNaN(length) && length > 0) notes.push(`GitHub HEAD → ${length.toLocaleString("tr-TR")} bayt · ${type || "tür yok"}`);

    // 4) İsteğe bağlı: baytları SİTENİN indirme endpoint'i üzerinden indir
    //    (302 takip edilir) ve GitHub digest'i ile karşılaştır.
    if (shouldDownload) {
      console.log("  … /download/windows üzerinden dosya indiriliyor (yaklaşık 90 MB)");
      const started = Date.now();
      const download = await fetch(`${base}/download/windows`, { redirect: "follow" });
      const finalType = download.headers.get("content-type") || "";
      if (!download.ok || !download.body) {
        fail(`İndirme başarısız: HTTP ${download.status}`);
      } else if (/text\/html/i.test(finalType)) {
        fail(`İndirme HTML döndürdü (${finalType}); EXE olarak kabul edilmedi.`);
      } else {
        const hash = crypto.createHash("sha256");
        let bytes = 0;
        for await (const chunk of download.body) {
          bytes += chunk.length;
          hash.update(chunk);
        }
        const digest = hash.digest("hex");
        notes.push(`site indirmesi → ${bytes.toLocaleString("tr-TR")} bayt · ${finalType || "tür yok"} · ${((Date.now() - started) / 1000).toFixed(1)} sn`);
        if (bytes < 40 * 1024 * 1024) fail(`İndirilen dosya çok küçük: ${bytes} bayt (HTML/SPA fallback olabilir).`);
        if (info.size && bytes !== Number(info.size)) fail(`İndirilen boyut uyuşmuyor: ${bytes} ≠ ${info.size}`);
        if (info.sha256 && digest !== String(info.sha256).toLowerCase()) {
          fail(`SHA-256 uyuşmuyor: site ${digest} ≠ GitHub ${info.sha256}`);
        } else if (info.sha256) {
          notes.push(`site indirmesi SHA-256 eşleşti → ${digest}`);
        } else {
          notes.push(`site indirmesi SHA-256 → ${digest} (GitHub digest yok)`);
        }
      }
    }
  }

  console.log("MOG AI indirme doğrulaması");
  for (const note of notes) console.log(`  • ${note}`);
  if (problems.length === 0) {
    console.log("  ✔ /api/version, 302 indirme yönlendirmesi, GitHub asset boyutu ve SHA-256 tutarlı.");
    process.exit(0);
  }
  console.error(`  ${problems.length} sorun:`);
  for (const problem of problems) console.error(`  ✖ ${problem}`);
  process.exit(1);
})().catch((error) => {
  console.error(`Doğrulama çalıştırılamadı: ${error.message}`);
  process.exit(1);
});
