/* MOG AI — Render web service.
 * Serves the single-file UI and exposes the real Windows installer URL.
 * Priority: MOG_EXE_URL → derived from MOG_GITHUB_REPO → honest 503.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const port = Number(process.env.PORT) || 10000;
const explicitExe = String(process.env.MOG_EXE_URL || "").trim();
const githubRepo = String(process.env.MOG_GITHUB_REPO || "").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
const configuredReleases = String(process.env.MOG_RELEASES_URL || "").trim();
const releasesUrl = configuredReleases || (githubRepo ? `https://github.com/${githubRepo}/releases` : "");
const file = "MOG-AI-Setup.exe";
const derivedExe = githubRepo ? `https://github.com/${githubRepo}/releases/latest/download/${file}` : "";
const exeUrl = explicitExe || derivedExe;
let version = "3.0.0";
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "desktop", "package.json"), "utf8"));
  if (pkg.version) version = String(pkg.version);
} catch { /* keep fallback */ }

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon" };

let availability = { checkedAt: 0, available: null, reason: "" };
const AVAILABILITY_TTL = 60 * 1000;

async function installerAvailable() {
  if (!exeUrl) return { available: false, reason: "MOG_EXE_URL veya MOG_GITHUB_REPO tanımlanmamış." };
  if (Date.now() - availability.checkedAt < AVAILABILITY_TTL && availability.available !== null) return availability;
  if (!/^https?:\/\//i.test(exeUrl)) return { available: false, reason: "Kurulum URL'si geçersiz." };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  let result;
  try {
    let response = await fetch(exeUrl, { method: "HEAD", redirect: "follow", signal: controller.signal, headers: { Accept: "application/octet-stream" } });
    if (response.status === 405 || response.status === 403) {
      response = await fetch(exeUrl, { method: "GET", redirect: "follow", signal: controller.signal, headers: { Range: "bytes=0-0", Accept: "application/octet-stream" } });
      try { await response.body?.cancel(); } catch { /* noop */ }
    }
    result = response.ok || response.status === 206
      ? { available: true, reason: "Windows kurulum dosyası hazır." }
      : { available: false, reason: `Kurulum dosyası bulunamadı (HTTP ${response.status}). GitHub Release yayınlandı mı?` };
  } catch {
    result = { available: false, reason: "Kurulum URL'sine ulaşılamadı. MOG_EXE_URL / MOG_GITHUB_REPO değerini kontrol et." };
  } finally {
    clearTimeout(timer);
  }
  availability = { checkedAt: Date.now(), ...result };
  return availability;
}

function headers(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=()");
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https: http://127.0.0.1:* http://localhost:*; media-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
}
function json(res, status, payload) { headers(res); res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(payload)); }

http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/healthz") {
    // Keep the platform health check fast and independent of GitHub latency.
    return json(res, 200, { ok: true, service: "mog-ai-web", version, downloadConfigured: Boolean(exeUrl), platform: process.platform });
  }
  if (url.pathname === "/api/version") {
    const status = await installerAvailable();
    return json(res, 200, {
      version,
      available: status.available,
      downloadUrl: status.available ? "/download/windows" : null,
      releasesUrl: releasesUrl || null,
      file,
      notes: status.reason,
      directUrl: status.available ? exeUrl : null,
    });
  }
  if (url.pathname === "/download/windows") {
    if (!exeUrl) {
      return json(res, 503, {
        ok: false,
        message: "Windows kurulumu henüz yayınlanmadı. Render'da MOG_GITHUB_REPO veya MOG_EXE_URL tanımla.",
        releasesUrl: releasesUrl || null,
      });
    }
    const status = await installerAvailable();
    if (!status.available) {
      return json(res, 503, { ok: false, message: status.reason, releasesUrl: releasesUrl || null });
    }
    headers(res);
    res.writeHead(302, { Location: exeUrl, "Cache-Control": "no-store" });
    return res.end();
  }
  if (url.pathname.startsWith("/api/")) return json(res, 404, { ok: false, message: "Bilinmeyen API." });
  if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false, message: "Yöntem desteklenmiyor." });
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  if (rel.split(/[\\/]+/).includes("..")) return json(res, 403, { ok: false, message: "Geçersiz yol." });
  if (!rel || !path.extname(rel)) rel = "index.html";
  const base = path.resolve(dist);
  const full = path.resolve(base, rel);
  if (!full.startsWith(`${base}${path.sep}`) && full !== path.join(base, "index.html")) return json(res, 403, { ok: false, message: "Geçersiz yol." });
  if (!fs.existsSync(full)) {
    if (full === path.join(base, "index.html")) {
      headers(res);
      res.writeHead(503, { "Content-Type": "text/html; charset=utf-8" });
      return res.end("<h1>MOG AI</h1><p>Arayüz derlemesi bulunamadı. Build komutunu kontrol edin.</p>");
    }
    return json(res, 404, { ok: false, message: "Bulunamadı." });
  }
  try {
    const data = await fs.promises.readFile(full);
    const ext = path.extname(full).toLowerCase();
    headers(res);
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=86400" });
    return res.end(data);
  } catch { return json(res, 500, { ok: false, message: "Dosya okunamadı." }); }
}).listen(port, "0.0.0.0", () => console.log(`MOG AI web :${port} · installer ${exeUrl ? (githubRepo ? `github:${githubRepo}` : "explicit") : "missing"}`));
