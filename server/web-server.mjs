/* MOG AI — Render web service.
 * Serves the single-file UI and exposes the real Windows installer URL.
 * Priority: MOG_EXE_URL → MOG_GITHUB_REPO → RENDER_GIT_REPO_SLUG → bundled file → honest 503.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dns from "node:dns/promises";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const port = Number(process.env.PORT) || 10000;
const explicitExe = String(process.env.MOG_EXE_URL || "").trim();
// Render exposes the deployed repository as RENDER_GIT_REPO_SLUG, so the
// download endpoint can derive the latest GitHub Release without manual env.
const repoCandidate = String(process.env.MOG_GITHUB_REPO || process.env.RENDER_GIT_REPO_SLUG || "")
  .trim()
  .replace(/^https?:\/\/github\.com\//i, "")
  .replace(/\.git$/i, "")
  .replace(/\/+$/, "");
// Only accept owner/repo; ignore malformed values instead of building a bad URL.
const githubRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoCandidate) ? repoCandidate : "";
const configuredReleases = String(process.env.MOG_RELEASES_URL || "").trim();
const releasesUrl = configuredReleases || (githubRepo ? `https://github.com/${githubRepo}/releases` : "");
const file = "MOG-AI-Setup.exe";
const LOCAL_INSTALLER_CANDIDATES = [
  path.join(dist, "downloads", file),
  path.join(root, "public", "downloads", file),
];
const localInstaller = LOCAL_INSTALLER_CANDIDATES.find((candidate) => fs.existsSync(candidate)) || null;
const derivedExe = githubRepo ? `https://github.com/${githubRepo}/releases/latest/download/${file}` : "";
const installerConfigured = Boolean(explicitExe || derivedExe || localInstaller);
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
  // A configured GitHub Release/CDN always wins so the site serves the newest
  // EXE. If it is unreachable, fall back to the installer bundled in the repo.
  if (exeUrl) {
    const result = await remoteInstallerAvailable();
    if (result.available) return { ...result, remote: true };
    if (localInstaller) {
      return {
        available: true,
        remote: false,
        reason: `GitHub/CDN kurulumu doğrulanamadı (${result.reason}); depoya paketlenmiş Windows kurulumu sunuluyor.`,
      };
    }
    return { ...result, remote: false };
  }
  if (localInstaller) {
    return { available: true, remote: false, reason: `Windows kurulum dosyası hazır (${(fs.statSync(localInstaller).size / 1024 / 1024).toFixed(0)} MB).` };
  }
  return { available: false, remote: false, reason: "Kurulum dosyası yayına dahil edilmemiş; GitHub Release yok ve MOG_EXE_URL/MOG_GITHUB_REPO tanımlı değil." };
}

async function remoteInstallerAvailable() {
  if (!exeUrl) return { available: false, reason: "Uzak kurulum adresi tanımlı değil." };
  if (!/^https:\/\//i.test(exeUrl)) {
    return { available: false, reason: "Güvenlik: harici kurulum adresi https olmalı." };
  }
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

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_AI = 30;
const AI_MAX_CONCURRENT = 4;
let activeAi = 0;
const rateBuckets = new Map();

function clientIp(req) {
  // Do not trust client-supplied X-Forwarded-For; use the transport peer.
  // On Render all traffic arrives through the platform proxy, giving a
  // conservative shared per-instance limit for this personal deployment.
  return req.socket.remoteAddress || "unknown";
}

function rateLimit(req, bucketName = "ai") {
  const now = Date.now();
  const key = `${bucketName}:${clientIp(req)}`;
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start >= RATE_WINDOW_MS) {
    rateBuckets.set(key, { start: now, count: 1 });
    return { ok: true, remaining: RATE_MAX_AI - 1 };
  }
  bucket.count += 1;
  if (bucket.count > RATE_MAX_AI) {
    return { ok: false, remaining: 0, retryAfter: Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - bucket.start)) / 1000)) };
  }
  return { ok: true, remaining: RATE_MAX_AI - bucket.count };
}

function tooMany(res, retryAfter) {
  res.setHeader("Retry-After", String(retryAfter));
  return json(res, 429, {
    ok: false,
    status: 429,
    message: `Çok fazla yapay zekâ isteği. IP başına dakikada ${RATE_MAX_AI} istek sınırı var; ${retryAfter} saniye sonra tekrar dene.`,
  });
}


const AI_BODY_LIMIT = 1.5 * 1024 * 1024;
const ALLOW_LOCAL_AI = process.env.MOG_ALLOW_LOCAL_AI === "1";

function isLoopback(hostname) {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
}

async function validateAiUrl(raw) {
  let target;
  try {
    target = new URL(String(raw || ""));
  } catch {
    return { url: null, status: 400, reason: "Base URL geçerli bir adres değil." };
  }
  if (!["http:", "https:"].includes(target.protocol)) {
    return { url: null, status: 400, reason: "Yalnızca https (ve yerel test için http loopback) adresleri desteklenir." };
  }
  if (target.username || target.password) {
    return { url: null, status: 400, reason: "URL içinde kullanıcı adı/parola taşınamaz." };
  }
  if (target.protocol === "http:" && !(ALLOW_LOCAL_AI && isLoopback(target.hostname))) {
    return { url: null, status: 400, reason: "Güvenlik: uzak sağlayıcılar için https zorunludur." };
  }
  if (!isLoopback(target.hostname)) {
    let addresses;
    let lastDnsError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        addresses = await dns.lookup(target.hostname, { all: true, verbatim: true });
        lastDnsError = null;
        break;
      } catch (error) {
        lastDnsError = error;
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
      }
    }
    if (lastDnsError || !addresses) {
      return { url: null, status: 502, reason: `Sağlayıcı alan adı çözümlenemedi (DNS): ${target.hostname}. Ağ/DNS erişimini kontrol et; Render bölgesinden alan adı erişilebilir olmalı.` };
    }
    const forbidden = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.|::1$|fc00:|fd[0-9a-f]{2}:|fe80:)/i;
    if (!addresses.length) {
      return { url: null, status: 502, reason: `Sağlayıcı alan adı için IP bulunamadı: ${target.hostname}.` };
    }
    if (addresses.some((entry) => forbidden.test(entry.address))) {
      return { url: null, status: 400, reason: "Sağlayıcı adresi özel/loopback ağa çözümleniyor; SSRF koruması isteği reddetti." };
    }
  }
  return { url: target, status: 200, reason: "" };
}

function safeAiHeaders(input) {
  const headers = { "Content-Type": "application/json", Accept: "text/event-stream, application/json" };
  for (const [name, value] of Object.entries(input && typeof input === "object" ? input : {})) {
    if (typeof value !== "string" || value.length > 4096) continue;
    if (/^(host|content-length|connection|cookie|origin|referer|sec-|proxy-)/i.test(name)) continue;
    headers[name] = value;
  }
  return headers;
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > AI_BODY_LIMIT) {
        reject(new Error("too-large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new Error("invalid-json"));
      }
    });
    req.on("error", reject);
  });
}

function sameOriginRequest(req) {
  const origin = String(req.headers.origin || "");
  const fetchSite = String(req.headers["sec-fetch-site"] || "");
  if (fetchSite === "cross-site" || fetchSite === "same-site") return false;
  const host = String(req.headers.host || "");
  if (!origin) {
    // Browser fetch POSTs always send Origin. Reject header-less scripted
    // calls so the proxy is not an open relay.
    return false;
  }
  return origin === `https://${host}` || origin === `http://${host}`;
}

function aiStreamPayloadError(detail) {
  try {
    const data = JSON.parse(detail);
    if (typeof data.error === "string") return data.error;
    return data.error?.message || data.message || detail.slice(0, 500);
  } catch {
    return String(detail || "").slice(0, 500);
  }
}

async function proxyAiModels(req, res, payload) {
  if (!sameOriginRequest(req)) return json(res, 403, { ok: false, message: "Bu proxy yalnızca MOG arayüzünden çağrılabilir." });
  const validation = await validateAiUrl(payload?.url);
  if (!validation.url) return json(res, validation.status || 400, { ok: false, status: validation.status, message: validation.reason });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(validation.url, {
      method: "GET",
      headers: safeAiHeaders(payload?.headers),
      redirect: "error",
      signal: controller.signal,
    });
    const text = await response.text();
    const ids = [];
    try {
      const data = JSON.parse(text);
      const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
      for (const item of list) {
        const id = typeof item === "string" ? item : item?.id;
        if (typeof id === "string" && id && !ids.includes(id)) ids.push(id);
      }
    } catch {
      /* non-JSON upstream */
    }
    return json(res, 200, {
      ok: response.ok,
      status: response.status,
      models: ids.map((id) => ({ id })),
      message: response.ok ? undefined : aiStreamPayloadError(text),
    });
  } catch {
    return json(res, 200, { ok: false, status: 502, models: [], message: "Sağlayıcının model listesine ulaşılamadı." });
  } finally {
    clearTimeout(timer);
  }
}

async function proxyAiStream(req, res, payload) {
  if (!sameOriginRequest(req)) return json(res, 403, { ok: false, message: "Bu proxy yalnızca MOG arayüzünden çağrılabilir." });
  const validation = await validateAiUrl(payload?.url);
  if (!validation.url) return json(res, validation.status || 400, { ok: false, status: validation.status, message: validation.reason });
  const controller = new AbortController();
  req.on("close", () => controller.abort());
  let response;
  try {
    response = await fetch(validation.url, {
      method: "POST",
      headers: safeAiHeaders(payload?.headers),
      body: String(payload?.body || ""),
      redirect: "error",
      signal: controller.signal,
    });
  } catch {
    return json(res, 502, { ok: false, status: 502, message: "Sağlayıcıya bağlanılamadı. Ağ, DNS veya CORS/proxy sorunu olabilir." });
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    return json(res, response.status, { ok: false, status: response.status, message: aiStreamPayloadError(detail), detail: detail.slice(0, 2500) });
  }
  headers(res);
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
  const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  const contentType = response.headers.get("content-type") || "";
  try {
    if (!contentType.includes("text/event-stream") || !response.body) {
      const raw = await response.text();
      let content = raw;
      try {
        const data = JSON.parse(raw);
        const value = data?.choices?.[0]?.message?.content;
        if (typeof value === "string") content = value;
      } catch {
        /* plain text */
      }
      if (content) send({ type: "delta", text: content });
      send({ type: content ? "done" : "error", detail: content ? undefined : "Sağlayıcı boş yanıt döndürdü." });
      return res.end();
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw) continue;
        if (raw === "[DONE]") {
          send({ type: "done" });
          return res.end();
        }
        try {
          const data = JSON.parse(raw);
          if (data.error) {
            send({ type: "error", detail: typeof data.error === "string" ? data.error : data.error.message });
            return res.end();
          }
          const choice = data.choices?.[0];
          const reasoning = choice?.delta?.reasoning_content || choice?.delta?.reasoning;
          if (reasoning) send({ type: "reasoning", text: String(reasoning) });
          const content = choice?.delta?.content;
          const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => (part?.text ? String(part.text) : "")).join("") : "";
          if (text) send({ type: "delta", text });
          if (choice?.finish_reason === "stop") {
            send({ type: "done" });
            return res.end();
          }
        } catch {
          /* partial frame */
        }
      }
    }
    send({ type: "done" });
    return res.end();
  } catch {
    try {
      send({ type: "error", detail: "Sağlayıcı akışı kesildi." });
      res.end();
    } catch {
      /* noop */
    }
  }
}



http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/healthz") {
    // Keep the platform health check fast and independent of GitHub latency.
    return json(res, 200, { ok: true, service: "mog-ai-web", version, downloadConfigured: installerConfigured, installerLocal: Boolean(localInstaller), platform: process.platform });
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
  if (url.pathname === "/api/capabilities") {
    return json(res, 200, { ok: true, version, aiProxy: true, models: true, streaming: true, installerLocal: Boolean(localInstaller), installerConfigured });
  }
  if (url.pathname === "/api/ai/models" && req.method === "POST") {
    const limit = rateLimit(req, "models");
    if (!limit.ok) return tooMany(res, limit.retryAfter || 60);
    try {
      const payload = await readJsonBody(req);
      return proxyAiModels(req, res, payload);
    } catch {
      return json(res, 400, { ok: false, message: "Geçersiz istek gövdesi." });
    }
  }
  if (url.pathname === "/api/ai/stream" && req.method === "POST") {
    const limit = rateLimit(req, "stream");
    if (!limit.ok) return tooMany(res, limit.retryAfter || 60);
    if (activeAi >= AI_MAX_CONCURRENT) {
      res.setHeader("Retry-After", "5");
      return json(res, 429, { ok: false, status: 429, message: "Eşzamanlı yapay zekâ isteği sınırı dolu. Birkaç saniye sonra tekrar dene." });
    }
    activeAi += 1;
    try {
      const payload = await readJsonBody(req);
      await proxyAiStream(req, res, payload);
    } catch {
      if (!res.headersSent) json(res, 400, { ok: false, message: "Geçersiz istek gövdesi." });
    } finally {
      activeAi = Math.max(0, activeAi - 1);
    }
    return;
  }
  if (url.pathname === "/download/windows") {
    const status = await installerAvailable();
    if (!status.available) {
      return json(res, 503, { ok: false, message: status.reason, releasesUrl: releasesUrl || null });
    }
    if (status.remote) {
      headers(res);
      res.writeHead(302, { Location: exeUrl, "Cache-Control": "no-store" });
      return res.end();
    }
    if (localInstaller) {
      const stats = await fs.promises.stat(localInstaller);
      headers(res);
      res.writeHead(200, {
        "Content-Type": "application/vnd.microsoft.portable-executable",
        "Content-Disposition": `attachment; filename="${file}"`,
        "Content-Length": String(stats.size),
        "Cache-Control": "public, max-age=300",
      });
      if (req.method === "HEAD") return res.end();
      return fs.createReadStream(localInstaller).pipe(res);
    }
    headers(res);
    res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ ok: false, message: "Kurulum kaynağı bulunamadı." }));
  }
  if (url.pathname === "/download/windows/sha256") {
    const sumFile = localInstaller ? path.join(path.dirname(localInstaller), "SHA256SUMS.txt") : null;
    if (!sumFile || !fs.existsSync(sumFile)) return json(res, 404, { ok: false, message: "SHA-256 özeti bulunamadı." });
    headers(res);
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    return fs.createReadStream(sumFile).pipe(res);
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
