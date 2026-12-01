/* MOG AI — loopback desktop service (127.0.0.1 only).
 * Host allow-list, per-run token, same-origin browser check, no CORS,
 * allow-listed actions, no arbitrary shell, AI proxy SSRF guards. */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const dns = require("node:dns").promises;
const { spawn, spawnSync } = require("node:child_process");
const { LocalIndexer, setPlatformHelpers } = require("./indexer.cjs");
const { synthesizeEdgeSpeech } = require("./edge-tts.cjs");
const { transcribeAudio } = require("./stt.cjs");

const DEFAULT_PORT = Number(process.env.MOG_LOCAL_PORT) || 47821;
let APP_VERSION = "3.0.0";
try { APP_VERSION = require("./package.json").version || APP_VERSION; } catch { /* keep fallback */ }
const MAX_BODY = 8 * 1024 * 1024;
const APPS = {
  discord: { name: "Discord", paths: [`${process.env.LOCALAPPDATA}\\Discord\\Update.exe`], args: ["--processStart", "Discord.exe"] },
  steam: { name: "Steam", paths: [`${process.env.ProgramFiles}\\Steam\\steam.exe`, `${process.env["ProgramFiles(x86)"]}\\Steam\\steam.exe`], args: [] },
  valorant: { name: "Valorant", paths: [`${process.env.ProgramFiles}\\Riot Games\\Riot Client\\RiotClientServices.exe`], args: ["--launch-product=valorant", "--launch-patchline=live"] },
  spotify: { name: "Spotify", paths: [`${process.env.LOCALAPPDATA}\\Microsoft\\WindowsApps\\Spotify.exe`, `${process.env.LOCALAPPDATA}\\Spotify\\Spotify.exe`, process.env.APPDATA ? `${process.env.APPDATA}\\Spotify\\Spotify.exe` : ""], args: [] },
  vscode: { name: "VS Code", paths: [`${process.env.LOCALAPPDATA}\\Programs\\Microsoft VS Code\\Code.exe`, `${process.env.ProgramFiles}\\Microsoft VS Code\\Code.exe`], args: [] },
  chrome: { name: "Chrome", paths: [`${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`], args: [] },
  explorer: { name: "Dosya Gezgini", paths: [`${process.env.WINDIR}\\explorer.exe`], args: [] },
  calculator: { name: "Hesap Makinesi", paths: [`${process.env.WINDIR}\\System32\\calc.exe`], args: [] },
};
const loop = (host) => host === "127.0.0.1" || host === "localhost" || host === "[::1]";

function validateAiUrl(raw) {
  try {
    const url = new URL(String(raw || ""));
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    if (url.protocol === "http:" && !loop(url.hostname)) return null;
    if (!loop(url.hostname) && /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.|fc00:|fd[0-9a-f]{2}:|fe80:)/i.test(url.hostname)) return null;
    return url;
  } catch { return null; }
}

function createStore(dir) {
  let db = null;
  try {
    const Database = require("better-sqlite3");
    db = new Database(path.join(dir, "mog-desktop.db"));
    db.pragma("journal_mode = WAL");
    db.exec("CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY,text TEXT NOT NULL,category TEXT NOT NULL,at INTEGER NOT NULL,pinned INTEGER DEFAULT 0);CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY,role TEXT NOT NULL,content TEXT NOT NULL,at INTEGER NOT NULL,sources TEXT,error INTEGER,action TEXT);");
  } catch { db = null; }
  const file = path.join(dir, "mog-local-memory.json");
  const json = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return { memories: [], chat: [] }; } };
  const write = (data) => { try { fs.mkdirSync(dir, { recursive: true }); const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file); } catch { /* noop */ } };
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  return {
    backend: db ? "sqlite" : "json",
    load() {
      if (db) {
        const memories = db.prepare("SELECT * FROM memories ORDER BY pinned DESC,at DESC LIMIT 80").all().map((r) => ({ id: str(r.id, 80), text: str(r.text, 300), category: r.category, at: Number(r.at), pinned: Boolean(r.pinned) }));
        const chat = db.prepare("SELECT * FROM messages ORDER BY at ASC LIMIT 100").all().map((r) => { let sources; try { sources = r.sources ? JSON.parse(r.sources) : undefined; } catch { sources = undefined; } return { id: str(r.id, 80), role: r.role === "user" ? "user" : "assistant", content: str(r.content, 20000), at: Number(r.at), sources: Array.isArray(sources) ? sources.slice(0, 8) : undefined, error: Boolean(r.error), action: r.action || undefined }; });
        return { memories, chat };
      }
      const data = json();
      return { memories: Array.isArray(data.memories) ? data.memories.slice(0, 80) : [], chat: Array.isArray(data.chat) ? data.chat.slice(-100) : [] };
    },
    saveMemories(items) {
      const rows = (Array.isArray(items) ? items : []).slice(0, 80).filter((i) => i && typeof i.text === "string");
      if (db) { const ins = db.prepare("INSERT OR REPLACE INTO memories (id,text,category,at,pinned) VALUES (?,?,?,?,?)"); db.transaction(() => { db.prepare("DELETE FROM memories").run(); rows.forEach((i) => ins.run(str(i.id, 80) || crypto.randomUUID(), str(i.text, 300), ["preference", "fact", "note"].includes(i.category) ? i.category : "note", Number(i.at) || Date.now(), i.pinned ? 1 : 0)); })(); }
      else write({ ...json(), memories: rows });
      return { ok: true, message: `${rows.length} hafıza kaydı kaydedildi.` };
    },
    saveChat(items) {
      const rows = (Array.isArray(items) ? items : []).slice(-100).filter((i) => i && typeof i.content === "string");
      if (db) { const ins = db.prepare("INSERT OR REPLACE INTO messages (id,role,content,at,sources,error,action) VALUES (?,?,?,?,?,?,?)"); db.transaction(() => { db.prepare("DELETE FROM messages").run(); rows.forEach((i) => ins.run(str(i.id, 80) || crypto.randomUUID(), i.role === "user" ? "user" : "assistant", str(i.content, 20000), Number(i.at) || Date.now(), Array.isArray(i.sources) ? JSON.stringify(i.sources.slice(0, 8)) : null, i.error ? 1 : 0, i.action ? str(i.action, 60) : null)); })(); }
      else write({ ...json(), chat: rows });
      return { ok: true, message: "Konuşma kaydedildi." };
    },
    clear() { if (db) { db.prepare("DELETE FROM memories").run(); db.prepare("DELETE FROM messages").run(); } else write({ memories: [], chat: [] }); return { ok: true, message: "Yerel hafıza temizlendi." }; },
    close() { try { db?.close(); } catch { /* noop */ } },
  };
}

function startLocalServer(options = {}) {
  const { rendererDir = null, userDataDir = path.join(os.homedir(), ".mog-ai"), electron = null, allowedOrigins = [], portPreferred = DEFAULT_PORT } = options;
  const token = crypto.randomBytes(24).toString("hex");
  const exp = electron?.app ?? null;
  const shellApi = electron?.shell ?? null;
  const safeStorage = electron?.safeStorage ?? null;
  const dialog = electron?.dialog ?? null;
  try { fs.mkdirSync(userDataDir, { recursive: true }); } catch { /* noop */ }
  setPlatformHelpers({
    openPath: async (t) => (shellApi ? shellApi.openPath(t) : "Yerel köprü yok."),
    showItemInFolder: (t) => shellApi?.showItemInFolder?.(t),
    trashItem: async (t) => { if (!shellApi?.trashItem) throw new Error("Çöp kutusu yalnızca masaüstünde."); return shellApi.trashItem(t); },
    openExternal: async (u) => { if (!shellApi?.openExternal) throw new Error("Bağlantı açma yalnızca masaüstünde."); await shellApi.openExternal(u); },
  });
  const indexer = options.indexer ?? new LocalIndexer({ userDataDir });
  const store = createStore(userDataDir);
  const events = new Set();
  const secretsDir = path.join(userDataDir, "secrets");
  if (indexer && typeof indexer === "object") {
    const previousStatus = indexer.onStatus;
    indexer.onStatus = (status) => {
      previousStatus?.(status);
      broadcast("index-status", status);
    };
  }
  const ref = { origin: "", port: "" };

  const server = http.createServer((req, res) => { void handle(req, res).catch((e) => json(res, 500, { ok: false, message: String(e?.message || e).slice(0, 160) })); });
  const headers = (res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=()");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https: http://127.0.0.1:* http://localhost:*; media-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  };
  function json(res, status, payload) { headers(res); res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(payload)); }
  function sameOrigin(req) { const origin = req.headers.origin; return Boolean(origin && origin !== "null" && [ref.origin, `http://localhost:${ref.port}`, ...allowedOrigins].includes(origin)); }
  function hostOk(req) { const host = String(req.headers.host || "").toLowerCase(); return host === `127.0.0.1:${ref.port}` || host === `localhost:${ref.port}`; }
  function tokenOk(req, url) {
    const supplied = String(req.headers["x-mog-token"] || "") || url.searchParams.get("token") || "";
    if (!supplied || supplied.length !== token.length) return false;
    try { return crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(token)); } catch { return false; }
  }
  function authed(req, url) { return tokenOk(req, url) && (!req.headers.origin || sameOrigin(req)); }
  function broadcast(type, payload = {}) { const frame = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`; for (const client of events) { try { client.write(frame); } catch { events.delete(client); } } }
  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on("data", (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error("Gövde çok büyük.")); req.destroy(); return; } chunks.push(c); });
      req.on("end", () => { if (!chunks.length) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { reject(new Error("Geçersiz JSON.")); } });
      req.on("error", reject);
    });
  }
  function launch(appId) {
    const entry = APPS[String(appId || "")];
    if (!entry) return { ok: false, message: "Uygulama izinli katalogda değil." };
    if (process.platform !== "win32") return { ok: false, message: "Uygulama başlatma Windows'a özeldir." };
    const exe = entry.paths.find((p) => p && fs.existsSync(p));
    if (!exe) return { ok: false, message: `${entry.name} kurulum yolu bulunamadı.` };
    try { const child = spawn(exe, entry.args, { detached: true, stdio: "ignore", shell: false }); child.on("error", () => undefined); child.unref(); return { ok: true, message: `${entry.name} başlatıldı.` }; }
    catch { return { ok: false, message: `${entry.name} başlatılamadı.` }; }
  }
  let previousCpu = null;
  function stats() {
    const cpus = os.cpus();
    const current = cpus.reduce((s, c) => {
      s.idle += c.times.idle;
      s.total += c.times.user + c.times.nice + c.times.sys + c.times.irq + c.times.idle;
      return s;
    }, { idle: 0, total: 0 });
    let cpu;
    if (previousCpu) {
      const idleDelta = current.idle - previousCpu.idle;
      const totalDelta = current.total - previousCpu.total;
      cpu = totalDelta > 0 ? (1 - idleDelta / totalDelta) * 100 : 0;
    } else {
      cpu = (1 - current.idle / Math.max(1, current.total)) * 100;
    }
    previousCpu = current;
    let disk = {};
    try { const st = fs.statfsSync(process.platform === "win32" ? `${process.env.SystemDrive || "C:"}\\` : "/"); disk = { diskUsed: (st.blocks - st.bavail) * st.bsize / 1024 ** 3, diskTotal: st.blocks * st.bsize / 1024 ** 3 }; } catch { /* optional */ }
    return { cpu: Math.max(0, Math.min(100, cpu)), memoryUsed: (os.totalmem() - os.freemem()) / 1024 ** 3, memoryTotal: os.totalmem() / 1024 ** 3, ...disk, platform: `${os.type()} · ${os.arch()}`, hostname: os.hostname(), uptime: os.uptime() };
  }
  function unpackedFile(relative) {
    const direct = path.join(__dirname, relative);
    if (fs.existsSync(direct)) return direct;
    const unpacked = path.join(__dirname.replace(/app\.asar([\\/])/, "app.asar.unpacked$1"), relative);
    return fs.existsSync(unpacked) ? unpacked : direct;
  }

  function setVolume(level) {
    const value = Math.round(Number(level));
    if (!Number.isFinite(value) || value < 0 || value > 100) return { ok: false, message: "Ses 0-100 arasında olmalı." };
    if (process.platform !== "win32") return { ok: false, message: "Sistem sesi Windows'a özeldir." };
    try { const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", unpackedFile(path.join("scripts", "set-volume.ps1")), "-Level", String(value)], { timeout: 12000, windowsHide: true, encoding: "utf8", shell: false }); return r.status === 0 ? { ok: true, message: `Sistem sesi %${value} yapıldı.` } : { ok: false, message: "Ses değiştirilemedi." }; }
    catch { return { ok: false, message: "Ses komutu çalıştırılamadı." }; }
  }
  const secretFile = (name) => path.join(secretsDir, `${String(name || "secret").replace(/[^a-z0-9-]/gi, "").slice(0, 32) || "secret"}.bin`);
  function saveSecret(name, value) {
    if (!value) return deleteSecret(name);
    if (!safeStorage?.isEncryptionAvailable?.()) return { ok: false, message: "Güvenli kasa yok; anahtar kaydedilmedi." };
    try { fs.mkdirSync(secretsDir, { recursive: true }); fs.writeFileSync(secretFile(name), safeStorage.encryptString(String(value)), { mode: 0o600 }); return { ok: true, message: "Anahtar güvenli kasaya kaydedildi." }; }
    catch { return { ok: false, message: "Anahtar kaydedilemedi." }; }
  }
  function loadSecret(name) { try { if (!safeStorage?.isEncryptionAvailable?.()) return ""; const f = secretFile(name); return fs.existsSync(f) ? safeStorage.decryptString(fs.readFileSync(f)) : ""; } catch { return ""; } }
  function deleteSecret(name) { try { if (fs.existsSync(secretFile(name))) fs.unlinkSync(secretFile(name)); return { ok: true, message: "Anahtar silindi." }; } catch { return { ok: false, message: "Anahtar silinemedi." }; } }

  async function aiStream(req, res, payload) {
    const target = validateAiUrl(payload?.url);
    if (!target) return json(res, 400, { ok: false, status: 400, message: "Base URL geçerli bir https adresi değil veya güvenlik kontrolünden geçmedi." });
    if (!loop(target.hostname)) {
      // Reject hostnames that resolve to private/loopback addresses (SSRF).
      let addresses;
      try {
        addresses = await dns.lookup(target.hostname, { all: true, verbatim: true });
      } catch {
        return json(res, 502, { ok: false, status: 502, message: `Sağlayıcı alan adı çözümlenemedi (DNS): ${target.hostname}.` });
      }
      const forbidden = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.|::1$|fc00:|fd[0-9a-f]{2}:|fe80:)/i;
      if (!addresses.length) return json(res, 502, { ok: false, status: 502, message: "Sağlayıcı alan adı için IP bulunamadı." });
      if (addresses.some((entry) => forbidden.test(entry.address))) {
        return json(res, 400, { ok: false, message: "Sağlayıcı adresi özel ağa çözümleniyor; reddedildi." });
      }
    }
    const h = { "Content-Type": "application/json", Accept: "text/event-stream, application/json" };
    for (const [k, v] of Object.entries(payload?.headers || {})) if (typeof v === "string" && !/^(host|content-length|connection|cookie|origin|referer)$/i.test(k)) h[k] = v;
    const controller = new AbortController();
    req.on("close", () => controller.abort());
    try {
      const response = await fetch(target, { method: "POST", headers: h, body: String(payload?.body || ""), signal: controller.signal, redirect: "error" });
      headers(res); res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      if (!response.ok) { res.write(`data: ${JSON.stringify({ type: "error", status: response.status, detail: (await response.text()).slice(0, 3000) })}\n\n`); return res.end(); }
      if (!(response.headers.get("content-type") || "").includes("text/event-stream") || !response.body) {
        const raw = await response.text();
        let content = raw;
        try { const d = JSON.parse(raw); const c = d?.choices?.[0]?.message?.content; if (typeof c === "string") content = c; } catch { /* plain text */ }
        if (content) res.write(`data: ${JSON.stringify({ type: "delta", text: content })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: content ? "done" : "error", detail: content ? undefined : "Boş yanıt" })}\n\n`);
        return res.end();
      }
      const reader = response.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split(/\r?\n/); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim(); if (!raw) continue;
          if (raw === "[DONE]") { res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`); return res.end(); }
          try {
            const d = JSON.parse(raw);
            if (d.error) { res.write(`data: ${JSON.stringify({ type: "error", detail: typeof d.error === "string" ? d.error : d.error.message })}\n\n`); return res.end(); }
            const choice = d.choices?.[0]; const reasoning = choice?.delta?.reasoning_content || choice?.delta?.reasoning;
            if (reasoning) res.write(`data: ${JSON.stringify({ type: "reasoning", text: String(reasoning) })}\n\n`);
            const c = choice?.delta?.content;
            const text = typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p?.text ? String(p.text) : "")).join("") : "";
            if (text) res.write(`data: ${JSON.stringify({ type: "delta", text })}\n\n`);
            if (choice?.finish_reason === "stop") { res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`); return res.end(); }
          } catch { /* partial */ }
        }
      }
      res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`); res.end();
    } catch { try { res.write(`data: ${JSON.stringify({ type: "error", detail: "Sağlayıcı akışı kesildi." })}\n\n`); res.end(); } catch { /* noop */ } }
  }

  async function staticFile(req, res, pathname) {
    if (!rendererDir || !fs.existsSync(rendererDir)) { headers(res); res.writeHead(503, { "Content-Type": "text/html; charset=utf-8" }); res.end("<h1>MOG AI</h1><p>Yerel arayüz dosyaları bulunamadı.</p>"); return; }
    let rel = decodeURIComponent(pathname).replace(/^\/+/, "");
    if (!rel || !path.extname(rel)) rel = "index.html";
    const full = path.resolve(rendererDir, rel); const base = path.resolve(rendererDir);
    if (!full.startsWith(`${base}${path.sep}`) && full !== path.join(base, "index.html")) return json(res, 403, { ok: false, message: "Geçersiz yol." });
    try {
      let data = await fs.promises.readFile(full); const ext = path.extname(full).toLowerCase();
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
      if (ext === ".html") {
        // Per-run bootstrap token lives only in this document's memory.
        const injection = `<script>window.__MOG_LOCAL_TOKEN__=${JSON.stringify(token).replace(/</g, "\\u003c")};</script>`;
        const html = data.toString("utf8");
        data = Buffer.from(html.includes("</head>") ? html.replace("</head>", `${injection}</head>`) : `${injection}${html}`, "utf8");
      }
      headers(res); res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-store" : "public,max-age=3600" }); res.end(data);
    } catch { json(res, 404, { ok: false, message: "Dosya bulunamadı." }); }
  }

  async function handle(req, res) {
    if (!hostOk(req)) return json(res, 421, { ok: false, message: "Geçersiz Host başlığı." });
    const url = new URL(req.url || "/", ref.origin); const p = url.pathname;
    if (process.env.MOG_DEBUG_REQUESTS === "1") {
      try {
        fs.appendFileSync(
          path.join(userDataDir, "mog-requests.log"),
          `${new Date().toISOString()} ${req.method} ${p} len=${req.headers["content-length"] ?? "-"} te=${req.headers["transfer-encoding"] ?? "-"}\n`
        );
      } catch {
        /* debug logging is best effort */
      }
    }
    if (p === "/api/health") return json(res, 200, { ok: true, mog: true, version: APP_VERSION, port: ref.port, platform: process.platform, local: true });
    if (p === "/api/token") {
      // Tokens are injected into the served document; no network token exchange.
      return json(res, 410, { ok: false, message: "Jeton ağ üzerinden verilmez." });
    }
    if (p === "/api/events") {
      if (!authed(req, url)) return json(res, 401, { ok: false, message: "Yetkisiz." });
      headers(res); res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" }); res.write("retry: 2500\n\n"); events.add(res);
      const hb = setInterval(() => { try { res.write(": ping\n\n"); } catch { clearInterval(hb); } }, 25000);
      req.on("close", () => { clearInterval(hb); events.delete(res); }); return;
    }
    if (p === "/api/capabilities") return json(res, 200, { ok: true, version: APP_VERSION, aiProxy: true, models: true, streaming: true, stt: true, usage: Boolean(options.usage), games: true });
    if (p === "/api/ai/stream" && req.method === "POST") { if (!authed(req, url)) return json(res, 401, { ok: false, message: "Yetkisiz." }); return aiStream(req, res, await readBody(req)); }
    if (p === "/api/ai/models" && req.method === "POST") {
      if (!authed(req, url)) return json(res, 401, { ok: false, message: "Yetkisiz." });
      const payload = await readBody(req);
      const target = validateAiUrl(payload?.url);
      if (!target) return json(res, 400, { ok: false, status: 400, message: "Base URL geçerli bir https adresi değil veya güvenlik kontrolünden geçmedi." });
      if (!loop(target.hostname)) {
        try {
          const addresses = await dns.lookup(target.hostname, { all: true, verbatim: true });
          const forbidden = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.|::1$|fc00:|fd[0-9a-f]{2}:|fe80:)/i;
          if (!addresses.length || addresses.some((entry) => forbidden.test(entry.address))) return json(res, 400, { ok: false, message: "Sağlayıcı adresi özel ağa çözümleniyor; reddedildi." });
        } catch {
          return json(res, 400, { ok: false, message: "Sağlayıcı alan adı çözümlenemedi." });
        }
      }
      const headers = { "Content-Type": "application/json", Accept: "application/json" };
      for (const [name, value] of Object.entries(payload?.headers || {})) {
        if (typeof value === "string" && !/^(host|content-length|connection|cookie|origin|referer|sec-)/i.test(name)) headers[name] = value;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch(target, { method: "GET", headers, signal: controller.signal, redirect: "error" });
        const detail = await response.text();
        let ids = [];
        try {
          const data = JSON.parse(detail);
          const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
          for (const item of list) {
            const id = typeof item === "string" ? item : item?.id;
            if (typeof id === "string" && id) ids.push(id);
          }
        } catch {
          /* non-JSON */
        }
        return json(res, 200, { ok: response.ok, status: response.status, models: [...new Set(ids)].map((id) => ({ id })), message: response.ok ? undefined : detail.slice(0, 500) });
      } catch {
        return json(res, 200, { ok: false, status: 502, models: [], message: "Model listesine ulaşılamadı." });
      } finally {
        clearTimeout(timer);
      }
    }
    if (p.startsWith("/api/")) {
      if (!authed(req, url)) return json(res, 401, { ok: false, message: "Yetkisiz yerel servis çağrısı." });
      const b = req.method === "POST" ? await readBody(req) : {};
      if (p === "/api/stats") return json(res, 200, stats());
      if (p === "/api/open-app") return json(res, 200, launch(b.appId));
      if (p === "/api/open-app-name" && req.method === "POST") {
        return json(res, 200, await indexer.openInstalledApp(String(b.name || "")));
      }
      if (p === "/api/apps") {
        const query = url.searchParams.get("q") || "";
        const apps = query ? indexer.findInstalledApp(query, 12) : indexer.installedApps().slice(0, 200);
        return json(res, 200, { ok: true, apps: apps.map((app) => ({ name: app.name, path: app.path })) });
      }
      if (p === "/api/mic") {
        if (req.method === "POST") {
          const enabled = Boolean(b.enabled);
          if (options.micSet) return json(res, 200, options.micSet(enabled));
          broadcast("mic-state", { enabled });
          return json(res, 200, {
            ok: true,
            enabled,
            message: enabled ? "Mikrofon açıldı." : "Mikrofon kapatıldı.",
          });
        }
        return json(res, 200, { ok: true, enabled: options.micGet ? options.micGet() : true });
      }
      if (p === "/api/panel-toggle" && req.method === "POST") {
        broadcast("panel-toggle", {});
        return json(res, 200, { ok: true, message: "Sağ panel durumu değiştirildi." });
      }
      if (p === "/api/open-url") {
        try { const u = new URL(String(b.url || "")); if (!["http:", "https:"].includes(u.protocol)) throw new Error(); if (shellApi?.openExternal) void shellApi.openExternal(u.toString()); else if (process.platform === "win32") spawn("cmd", ["/c", "start", "", u.toString()], { detached: true, stdio: "ignore", windowsHide: true }).unref(); return json(res, 200, { ok: true, message: "Bağlantı açıldı." }); }
        catch { return json(res, 200, { ok: false, message: "Yalnızca http/https adresleri açılabilir." }); }
      }
      if (p === "/api/open-path") return json(res, 200, await indexer.open(String(b.path || "")));
      if (p === "/api/volume") return json(res, 200, setVolume(b.level));
      if (p.startsWith("/api/secrets/")) {
        const name = p.split("/").pop();
        if (!["ai-key", "tts-key", "stt-key"].includes(name)) return json(res, 400, { ok: false, message: "Bilinmeyen kasa anahtarı." });
        if (req.method === "POST") return json(res, 200, saveSecret(name, b.value));
        if (req.method === "DELETE") return json(res, 200, deleteSecret(name));
        return json(res, 200, { value: loadSecret(name) });
      }
      if (p === "/api/memory") { if (req.method === "DELETE") return json(res, 200, store.clear()); return json(res, 200, store.load()); }
      if (p === "/api/memory/memories" && req.method === "POST") return json(res, 200, store.saveMemories(b.items));
      if (p === "/api/memory/chat" && req.method === "POST") return json(res, 200, store.saveChat(b.items));
      if (p === "/api/tts" && req.method === "POST") return json(res, 200, await synthesizeEdgeSpeech(b.text, b.voice, undefined, { rate: b.rate, pitch: b.pitch }));
      if (p === "/api/stt" && req.method === "POST") return json(res, 200, await transcribeAudio(b));
      if (p === "/api/games") {
        const query = url.searchParams.get("q") || "";
        const games = query ? indexer.findGame(query, 12) : indexer.installedGames();
        return json(res, 200, { ok: true, games: games.map((game) => ({ name: game.name, source: game.source, id: game.id })) });
      }
      if (p === "/api/open-game" && req.method === "POST") return json(res, 200, await indexer.openGame(String(b.name || "")));
      if (p === "/api/usage") {
        const tracker = options.usage;
        if (!tracker) return json(res, 200, { ok: false, enabled: false, insights: [], message: "Kullanım öğrenimi masaüstü uygulamasında çalışır." });
        if (req.method === "DELETE") return json(res, 200, tracker.reset());
        return json(res, 200, { ok: true, ...tracker.report(Number(url.searchParams.get("limit")) || 20) });
      }
      if (p === "/api/usage/configure" && req.method === "POST") {
        const enabled = b.enabled !== false;
        if (options.usageSet) options.usageSet(enabled);
        else options.usage?.setEnabled(enabled);
        return json(res, 200, { ok: true, enabled, message: enabled ? "Kullanım öğrenimi açıldı." : "Kullanım öğrenimi kapatıldı." });
      }
      if (p === "/api/index/status") return json(res, 200, indexer.status());
      if (p === "/api/index/configure" && req.method === "POST") { const s = indexer.normalizeConfig({ enabled: b.enabled !== false, roots: Array.isArray(b.roots) ? b.roots : [], exclusions: Array.isArray(b.exclusions) ? b.exclusions : [], autoWatch: b.autoWatch !== false, includeHidden: Boolean(b.includeHidden), maxFiles: Number(b.maxFiles) || 20000 }); broadcast("index-status", s); return json(res, 200, s); }
      if (p === "/api/index/scan" && req.method === "POST") { broadcast("index-status", { ...indexer.status(), scanning: true }); const s = await indexer.scan(); broadcast("index-status", s); return json(res, 200, s); }
      if (p === "/api/index/stop" && req.method === "POST") return json(res, 200, indexer.cancel());
      if (p === "/api/index/search") return json(res, 200, indexer.search(url.searchParams.get("q") || "", Number(url.searchParams.get("limit")) || 24));
      if (p === "/api/index/open" || p === "/api/index/reveal") return json(res, 200, await indexer.open(String(b.path || ""), p.endsWith("reveal")));
      if (p === "/api/index/trash") return json(res, 200, await indexer.trash(String(b.path || "")));
      if (p === "/api/index/move") return json(res, 200, await indexer.move(String(b.source || ""), String(b.destination || "")));
      if (p === "/api/index/deep-search") return json(res, 200, await indexer.deepSearch(url.searchParams.get("q") || "", Number(url.searchParams.get("limit")) || 24));
      if (p === "/api/index/drives") return json(res, 200, { ok: true, drives: indexer.drives() });
      if (p === "/api/index/create-folder") return json(res, 200, await indexer.createFolder(String(b.parent || ""), String(b.name || "")));
      if (p === "/api/index/write-file") return json(res, 200, await indexer.writeTextFile(String(b.parent || ""), String(b.name || ""), String(b.content || "")));
      if (p === "/api/index/copy") return json(res, 200, await indexer.copy(String(b.source || ""), String(b.destination || "")));
      if (p === "/api/index/rename") return json(res, 200, await indexer.rename(String(b.path || ""), String(b.name || "")));
      if (p === "/api/index/install") return json(res, 200, await indexer.install(String(b.spec || "")));
      if (p === "/api/index/pick-roots") { if (!dialog) return json(res, 200, { ok: false, paths: [], message: "Klasör seçici masaüstünde açılır." }); try { const r = await dialog.showOpenDialog({ title: "MOG'un indeksleyebileceği klasörler", properties: ["openDirectory", "multiSelections"], buttonLabel: "Bu klasörlere izin ver" }); return json(res, 200, { ok: true, paths: r.canceled ? [] : r.filePaths }); } catch { return json(res, 200, { ok: false, paths: [], message: "Seçici açılamadı." }); } }
      if (p === "/api/autostart") {
        const supported = Boolean(exp) && ["win32", "darwin"].includes(process.platform);
        if (req.method === "POST") { if (!supported) return json(res, 200, { ok: false, message: "Otomatik başlatma Windows/macOS'ta desteklenir." }); try { exp.setLoginItemSettings({ openAtLogin: Boolean(b.enabled), openAsHidden: Boolean(b.enabled), args: b.enabled ? ["--hidden"] : [] }); return json(res, 200, { ok: true, enabled: Boolean(b.enabled), message: b.enabled ? "MOG açılışta tepside başlayacak." : "Otomatik başlatma kapatıldı." }); } catch { return json(res, 200, { ok: false, message: "Otomatik başlatma ayarlanamadı." }); } }
        if (!supported) return json(res, 200, { ok: false, enabled: false, supported: false, message: "Otomatik başlatma Windows/macOS'ta desteklenir." });
        return json(res, 200, { ok: true, enabled: Boolean(exp.getLoginItemSettings().openAtLogin), supported: true });
      }
      if (p === "/api/version") return json(res, 200, { version: APP_VERSION, available: true, downloadUrl: "/download/windows", releasesUrl: process.env.MOG_RELEASES_URL || null, file: "MOG-AI-Setup.exe", localOrigin: ref.origin });
      return json(res, 404, { ok: false, message: "Bilinmeyen yerel API." });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false, message: "Yöntem desteklenmiyor." });
    return staticFile(req, res, p);
  }

  return new Promise((resolve) => {
    let attempt = portPreferred;
    const listen = () => {
      const onError = (error) => {
        server.removeListener("listening", onListening);
        if (error.code === "EADDRINUSE" && attempt < portPreferred + 8) { attempt += 1; listen(); return; }
        resolve(null);
      };
      const onListening = () => {
        server.removeListener("error", onError);
        const address = server.address(); const port = typeof address === "object" && address ? address.port : attempt;
        ref.port = String(port); ref.origin = `http://127.0.0.1:${port}`;
        setTimeout(() => { const s = indexer.status(); if (s.enabled && s.lastScan && s.indexed > 0) indexer.startWatchers(); }, 1200);
        resolve({ port, origin: ref.origin, token, browserUrl: ref.origin, broadcast, indexer, store, close: () => new Promise((done) => server.close(() => { store.close(); indexer.stopWatchers?.(); done(); })) });
      };
      server.once("error", onError); server.once("listening", onListening);
      server.listen(attempt, "127.0.0.1");
    };
    listen();
  });
}

module.exports = { startLocalServer, validateAiUrl, DEFAULT_PORT };
