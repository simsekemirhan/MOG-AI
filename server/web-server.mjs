/* MOG AI — Render web service.
 * Serves the single-file UI and exposes the real Windows installer URL.
 * Priority: MOG_EXE_URL (validated) → MOG_GITHUB_REPO → RENDER_GIT_REPO_SLUG → DEFAULT_REPO.
 * The installer is NEVER streamed/repackaged: /download/windows only issues a
 * verified 302 to the GitHub Releases asset. HTML/SPA responses are rejected.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dns from "node:dns/promises";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const port = Number(process.env.PORT) || 10000;
const DEFAULT_REPO = "simsekemirhan/MOG-AI";
const REPO_SLUG = (() => {
  const candidate = String(process.env.MOG_GITHUB_REPO || process.env.RENDER_GIT_REPO_SLUG || DEFAULT_REPO)
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(candidate) ? candidate : DEFAULT_REPO;
})();
const EXPLICIT_EXE_URL = String(process.env.MOG_EXE_URL || "").trim();
const CONFIGURED_RELEASES_URL = String(process.env.MOG_RELEASES_URL || "").trim();
const RELEASES_PAGE = CONFIGURED_RELEASES_URL || `https://github.com/${REPO_SLUG}/releases`;
const GITHUB_TOKEN = String(process.env.GITHUB_TOKEN || "").trim();
const ASSET_NAME = "MOG-AI-Setup.exe";
const MIN_INSTALLER_BYTES = 40 * 1024 * 1024;
const GITHUB_API_URL = `https://api.github.com/repos/${REPO_SLUG}/releases/latest`;
const GITHUB_LATEST_URL = `https://github.com/${REPO_SLUG}/releases/latest/download/${ASSET_NAME}`;
const DOWNLOAD_SOURCE = EXPLICIT_EXE_URL ? "custom" : "github";
const isHttpsUrl = (value) => /^https:\/\/[^\s]+$/i.test(String(value || ""));
const isHtmlType = (value) => /text\/html|application\/xhtml/i.test(String(value || ""));

/** MOG_EXE_URL bu uygulamanın kendi indirme yolunu gösteriyorsa döngü olur. */
function isSelfReferentialInstallerUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (/^\/download\/(windows|windows\/sha256)\/?$/i.test(url.pathname)) return true;
    if (/^\/downloads\//i.test(url.pathname)) return true;
    const renderHost = String(process.env.RENDER_EXTERNAL_HOSTNAME || "").trim().toLowerCase();
    if (renderHost && url.hostname.toLowerCase() === renderHost) return true;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname)) return true;
    return false;
  } catch {
    return true;
  }
}


let version = "3.1.0";
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "desktop", "package.json"), "utf8"));
  if (pkg.version) version = String(pkg.version);
} catch { /* keep fallback */ }

const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon" };

/*
 * Kurulum dosyası ASLA bu sunucudan akıtılmaz veya yeniden paketlenmez.
 * Kanonik kaynak GitHub Releases asset'idir. `/download/windows` önce asset'in
 * gerçekten bir Windows EXE olduğunu doğrular (API boyut/digest + HEAD içerik
 * tipi/uzunluğu), sonra doğrudan GitHub'a 302 yönlendirir. HTML hata sayfası
 * veya SPA index.html'i asla .exe olarak sunulmaz.
 */
const installerCache = { record: null, checkedAt: 0, reason: "", negative: false };
const INSTALLER_TTL = 10 * 60 * 1000;
const INSTALLER_NEGATIVE_TTL = 60 * 1000;

function resetInstallerCache() {
  installerCache.record = null;
  installerCache.checkedAt = 0;
  installerCache.reason = "";
  installerCache.negative = false;
}

async function headInstaller(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    let response = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
      headers: { Accept: "application/octet-stream", "User-Agent": "MOG-AI-Download/1.0" },
    });
    if (!response.ok || response.status === 405 || response.status === 403) {
      try { await response.body?.cancel(); } catch { /* noop */ }
      response = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: { Accept: "application/octet-stream", Range: "bytes=0-0", "User-Agent": "MOG-AI-Download/1.0" },
      });
    }
    const contentType = response.headers.get("content-type") || "";
    const contentLength = Number(response.headers.get("content-length") || 0);
    const contentRange = response.headers.get("content-range") || "";
    const rangeTotal = Number((contentRange.match(/\/(\d+)$/) || [])[1] || 0);
    const finalUrl = response.url || url;
    try { await response.body?.cancel(); } catch { /* noop */ }
    return {
      ok: response.ok || response.status === 206,
      status: response.status,
      contentType,
      size: contentLength || rangeTotal || 0,
      finalUrl,
    };
  } catch (error) {
    return { ok: false, status: 0, contentType: "", size: 0, finalUrl: url, error: error instanceof Error ? error.message : "network" };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGithubAsset() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(GITHUB_API_URL, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "MOG-AI-Download/1.0",
        ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
      },
    });
    if (!response.ok) {
      return { ok: false, status: response.status, reason: `GitHub Releases API ${response.status} döndürdü.` };
    }
    const data = await response.json();
    const asset = (Array.isArray(data.assets) ? data.assets : []).find((item) => item && item.name === ASSET_NAME);
    if (!asset) return { ok: false, status: 404, reason: `Yayında ${ASSET_NAME} asset'i yok.` };
    if (isHtmlType(asset.content_type)) return { ok: false, status: 422, reason: "Asset içerik tipi HTML; EXE değil." };
    if (!(Number(asset.size) > MIN_INSTALLER_BYTES)) {
      return { ok: false, status: 422, reason: `Asset boyutu EXE için çok küçük: ${asset.size} bayt.` };
    }
    const digest = String(asset.digest || "");
    const sha256 = /^sha256:([a-f0-9]{64})$/i.exec(digest)?.[1]?.toLowerCase() || null;
    return {
      ok: true,
      record: {
        url: asset.browser_download_url || GITHUB_LATEST_URL,
        fallbackUrl: GITHUB_LATEST_URL,
        size: Number(asset.size),
        sha256,
        digest: digest || null,
        tag: data.tag_name || null,
        publishedAt: data.published_at || null,
        contentType: asset.content_type || null,
        source: "github",
        repo: REPO_SLUG,
      },
    };
  } catch (error) {
    return { ok: false, status: 0, reason: `GitHub API'ye ulaşılamadı: ${error instanceof Error ? error.message : "ağ"}` };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveInstaller(force = false) {
  const now = Date.now();
  const ttl = installerCache.negative ? INSTALLER_NEGATIVE_TTL : INSTALLER_TTL;
  if (!force && installerCache.checkedAt && now - installerCache.checkedAt < ttl) {
    return installerCache.record
      ? { ok: true, record: installerCache.record }
      : { ok: false, reason: installerCache.reason || "Kurulum kaynağı doğrulanamadı." };
  }

  // Açıkça verilen MOG_EXE_URL yalnızca https ve gerçek bir ikili ise kullanılır.
  // Geçersiz/eski bir env değeri indirmeyi kilitlemesin: güvenli biçimde
  // kanonik GitHub Releases kaynağına düşülür ve loglanır.
  if (EXPLICIT_EXE_URL) {
    if (isSelfReferentialInstallerUrl(EXPLICIT_EXE_URL)) {
      console.warn("[MOG download] MOG_EXE_URL bu siteye geri yönlendiriyor; kanonik GitHub Releases kullanılacak.");
    } else if (!isHttpsUrl(EXPLICIT_EXE_URL)) {
      console.warn(`[MOG download] MOG_EXE_URL https değil; GitHub Releases kullanılacak.`);
    } else {
      const head = await headInstaller(EXPLICIT_EXE_URL);
      if (head.ok && !isHtmlType(head.contentType) && head.size > MIN_INSTALLER_BYTES) {
        return cacheSuccess({
          url: EXPLICIT_EXE_URL,
          fallbackUrl: EXPLICIT_EXE_URL,
          size: head.size,
          sha256: null,
          digest: null,
          tag: null,
          publishedAt: null,
          contentType: head.contentType,
          source: "custom",
          repo: REPO_SLUG,
        });
      }
      console.warn(
        `[MOG download] MOG_EXE_URL doğrulanamadı (HTTP ${head.status}, tür ${head.contentType || "bilinmiyor"}, boyut ${head.size}); GitHub Releases kullanılacak.`
      );
    }
  }

  const github = await fetchGithubAsset();
  if (!github.ok) {
    // API limiti/kesintisi olsa bile sürüm URL'sini HEAD ile doğrulamayı dene.
    const head = await headInstaller(GITHUB_LATEST_URL);
    if (head.ok && !isHtmlType(head.contentType) && head.size > MIN_INSTALLER_BYTES) {
      return cacheSuccess({
        url: GITHUB_LATEST_URL,
        fallbackUrl: GITHUB_LATEST_URL,
        size: head.size,
        sha256: null,
        digest: null,
        tag: null,
        publishedAt: null,
        contentType: head.contentType,
        source: "github-head",
        repo: REPO_SLUG,
      });
    }
    return cacheFailure(`GitHub kurulumu doğrulanamadı: ${github.reason}${head.ok ? "" : ` · HEAD HTTP ${head.status}`}`);
  }

  const record = github.record;
  const head = await headInstaller(record.url);
  if (!head.ok) return cacheFailure(`GitHub asset indirme adresi doğrulanamadı (HTTP ${head.status}).`);
  if (isHtmlType(head.contentType)) return cacheFailure("GitHub indirme adresi HTML döndürdü; EXE olarak sunulmaz.");
  if (head.size > 0 && record.size !== head.size) {
    return cacheFailure(`GitHub asset boyutu tutarsız: API ${record.size} bayt, indirme ${head.size} bayt.`);
  }
  if (head.finalUrl && !/^https:\/\//i.test(head.finalUrl)) {
    return cacheFailure("GitHub indirme adresi güvenli https değil.");
  }
  return cacheSuccess(record);
}

function cacheSuccess(record) {
  installerCache.record = record;
  installerCache.checkedAt = Date.now();
  installerCache.reason = "";
  installerCache.negative = false;
  return { ok: true, record };
}

function cacheFailure(reason) {
  installerCache.record = null;
  installerCache.checkedAt = Date.now();
  installerCache.reason = reason;
  installerCache.negative = true;
  return { ok: false, reason };
}

function downloadError(res, status, message, extra = {}) {
  headers(res);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-MOG-Download-Status": "unavailable",
  });
  res.end(JSON.stringify({ ok: false, message, ...extra }));
}

function downloadRedirect(res, record) {
  headers(res);
  res.writeHead(302, {
    Location: record.url,
    "Cache-Control": "no-store",
    "X-MOG-Download-Status": "redirect",
    "X-MOG-Download-Source": record.source,
    "X-MOG-Download-Bytes": String(record.size),
    ...(record.sha256 ? { "X-MOG-Download-SHA256": record.sha256 } : {}),
  });
  res.end();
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
    return json(res, 200, {
      ok: true,
      service: "mog-ai-web",
      version,
      downloadConfigured: true,
      downloadSource: DOWNLOAD_SOURCE,
      repo: REPO_SLUG,
      platform: process.platform,
    });
  }
  if (url.pathname === "/api/version") {
    const resolved = await resolveInstaller(url.searchParams.get("refresh") === "1");
    if (!resolved.ok) {
      return json(res, 200, {
        version,
        available: false,
        downloadUrl: null,
        directUrl: null,
        releasesUrl: RELEASES_PAGE,
        file: ASSET_NAME,
        notes: resolved.reason,
        source: DOWNLOAD_SOURCE,
        repo: REPO_SLUG,
      });
    }
    const record = resolved.record;
    return json(res, 200, {
      version,
      available: true,
      // Aynı origin'den çağrılan doğrulanmış 302 endpoint'i.
      downloadUrl: "/download/windows",
      // GitHub asset'ine doğrudan bağlantı. Statik hostingde de çalışır.
      directUrl: record.url,
      releasesUrl: RELEASES_PAGE,
      file: ASSET_NAME,
      notes: `GitHub Releases üzerinden doğrudan indirme · ${(record.size / 1024 / 1024).toFixed(1)} MB.`,
      source: record.source,
      repo: record.repo,
      tag: record.tag,
      size: record.size,
      sha256: record.sha256,
      contentType: record.contentType,
    });
  }
  if (url.pathname === "/api/capabilities") {
    return json(res, 200, { ok: true, version, aiProxy: true, models: true, streaming: true, downloadSource: DOWNLOAD_SOURCE, repo: REPO_SLUG });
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
    const resolved = await resolveInstaller();
    if (!resolved.ok || !resolved.record) {
      return downloadError(res, 503, `Kurulum dosyası doğrulanamadı. ${resolved.reason}`, {
        releasesUrl: RELEASES_PAGE,
        repo: REPO_SLUG,
      });
    }
    // MOG_EXE_URL bu sunucunun kendisini gösteriyorsa yönlendirme döngüsü
    // oluşur; HTML'in EXE olarak inmesine izin verme.
    try {
      const target = new URL(resolved.record.url);
      const requestHost = String(req.headers.host || "").toLowerCase();
      if (target.host.toLowerCase() === requestHost || target.hostname === "localhost" && /localhost|127\.0\.0\.1/.test(requestHost)) {
        return downloadError(res, 503, "MOG_EXE_URL bu siteye geri yönlendiriyor (döngü). Değeri GitHub Releases asset URL'si olarak ayarlayın.", { releasesUrl: RELEASES_PAGE });
      }
    } catch {
      return downloadError(res, 503, "Kurulum adresi geçersiz.");
    }
    // Sunucu EXE'yi akıtmaz/yeniden paketlemez; doğrudan GitHub asset'ine
    // yönlendirir. Böylece 581 KB HTML'nin .exe olarak inmesi imkânsızdır.
    return downloadRedirect(res, resolved.record);
  }
  if (url.pathname === "/download/windows/sha256") {
    const resolved = await resolveInstaller();
    if (!resolved.ok || !resolved.record) {
      return downloadError(res, 503, `SHA-256 alınamadı. ${resolved.reason}`);
    }
    const { record } = resolved;
    headers(res);
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-MOG-Download-Source": record.source,
    });
    return res.end(
      record.sha256
        ? `${record.sha256}  ${ASSET_NAME}\n`
        : `SHA-256, GitHub API tarafından bildirilmedi. Boyut: ${record.size} bayt. Doğrulamak için: sha256sum ${ASSET_NAME}\n`
    );
  }
  if (url.pathname.startsWith("/api/")) return json(res, 404, { ok: false, message: "Bilinmeyen API." });
  if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false, message: "Yöntem desteklenmiyor." });
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  if (rel.split(/[\\/]+/).includes("..")) return json(res, 403, { ok: false, message: "Geçersiz yol." });

  // EXE ve indirme yolları SPA fallback'ine düşmemeli. Sunucu hiçbir yerel
  // kurulum dosyasını barındırmaz; yalnızca GitHub Releases'e yönlendirir.
  if (/\.exe$/i.test(rel) || /^downloads(\/|$)/i.test(rel)) {
    return downloadError(res, 404, "Bu sunucuda yerel EXE yok. Kurulum dosyası GitHub Releases üzerinden indirilir.", {
      releasesUrl: RELEASES_PAGE,
      downloadUrl: "/download/windows",
    });
  }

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
    // Uzantılı bir varlık istenip bulunamadıysa index.html döndürme.
    return json(res, 404, { ok: false, message: "Bulunamadı." });
  }
  try {
    const data = await fs.promises.readFile(full);
    const ext = path.extname(full).toLowerCase();
    headers(res);
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=86400" });
    return res.end(data);
  } catch { return json(res, 500, { ok: false, message: "Dosya okunamadı." }); }
}).listen(port, "0.0.0.0", () => console.log(`MOG AI web :${port} · installer source ${DOWNLOAD_SOURCE} · repo ${REPO_SLUG}`));
