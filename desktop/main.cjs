/* MOG AI — Electron main process (Windows first).
 * Security model:
 *  - contextIsolation on, nodeIntegration off, sandbox on
 *  - the renderer can only call the explicitly registered IPC channels
 *  - every IPC handler validates input and sender frame
 *  - no arbitrary shell / exec. Only fixed executables from an allow-list.
 */
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  shell,
  nativeImage,
  safeStorage,
  screen,
  globalShortcut,
  dialog,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawn, spawnSync } = require("node:child_process");
const { LocalIndexer, setPlatformHelpers, DEFAULT_EXCLUSIONS } = require("./indexer.cjs");
const { startLocalServer } = require("./local-server.cjs");

// A single MOG instance owns the tray, microphone and local index.
// If the lock is unavailable, this process exits before creating any window/tray.
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.exit(0);
}

const isDev = Boolean(process.env.MOG_DEV_URL);
const DEV_URL = process.env.MOG_DEV_URL || "http://localhost:5173";
const APP_SECURITY = { contextIsolation: true, nodeIntegration: false, sandbox: true };
const APP_LOCK = new Map();

let mainWindow = null;
let tray = null;
let isQuitting = false;
let db = null;
let dbBackend = "unavailable";
let localIndexer = null;
let hiddenLaunch = false;
let localService = null;
let voiceWorker = null;
const activeAiStreams = new Map();
const prefsFile = () => path.join(app.getPath("userData"), "mog-prefs.json");

function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsFile(), "utf8")) || {};
  } catch {
    return {};
  }
}

function writePrefs(patch) {
  try {
    fs.mkdirSync(path.dirname(prefsFile()), { recursive: true });
    fs.writeFileSync(prefsFile(), JSON.stringify({ ...readPrefs(), ...patch }));
  } catch {
    /* non-fatal */
  }
}

function resolveAsset(name) {
  // buildResources (assets/) is copied to process.resourcesPath/assets by
  // extraResources, not into app.asar. Check resources first, then __dirname.
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, "assets", name) : "",
    path.join(__dirname, "assets", name),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      /* keep looking */
    }
  }
  return candidates[candidates.length - 1];
}

function resolveRendererDir() {
  const candidates = [
    process.env.MOG_RENDERER_DIR,
    path.join(process.resourcesPath || "", "renderer"),
    path.join(__dirname, "..", "dist"),
  ].filter(Boolean);
  return candidates.find((dir) => {
    try {
      return fs.existsSync(path.join(dir, "index.html"));
    } catch {
      return false;
    }
  }) || null;
}

async function showMog() {
  if (localService) {
    try {
      await shell.openExternal(localService.browserUrl);
      return;
    } catch {
      /* fall back to a window */
    }
  }
  if (mainWindow) {
    mainWindow.show();
    mainWindow.focus();
  } else {
    createWindow();
  }
}

function toggleMic() {
  if (localService) localService.broadcast("mic-toggle");
  if (mainWindow) {
    mainWindow.show();
    localService ? undefined : mainWindow.webContents.send("mog:mic-toggle");
  }
}

function showSettings() {
  if (localService) {
    localService.broadcast("show-settings");
    void showMog();
    return;
  }
  mainWindow?.show();
  mainWindow?.webContents.send("mog:show-settings");
}

function startVoiceWorker() {
  if (!localService || voiceWorker) return;
  try {
    voiceWorker = new BrowserWindow({
      show: false,
      width: 480,
      height: 700,
      title: "MOG AI — arka plan ses",
      skipTaskbar: true,
      webPreferences: {
        ...APP_SECURITY,
        preload: path.join(__dirname, "preload.cjs"),
        backgroundThrottling: false,
      },
    });
    const expectedOrigin = localService.origin;
    voiceWorker.webContents.session.setPermissionRequestHandler((wc, permission, callback) => {
      callback(permission === "media" && String(wc.getURL()).startsWith(expectedOrigin));
    });
    voiceWorker.webContents.session.setPermissionCheckHandler((wc, permission) => {
      return permission === "media" && String(wc.getURL()).startsWith(expectedOrigin);
    });
    void voiceWorker.loadURL(`${localService.browserUrl}?worker=1`);
    voiceWorker.on("closed", () => {
      voiceWorker = null;
    });
    writePrefs({ backgroundVoice: true });
  } catch (error) {
    console.error("Arka plan ses penceresi açılamadı:", error.message);
  }
}

function stopVoiceWorker() {
  try {
    voiceWorker?.destroy();
  } catch {
    /* noop */
  }
  voiceWorker = null;
  writePrefs({ backgroundVoice: false });
}

/* ------------------------------------------------------------------ */
/* Persistence: SQLite                                                 */
/* ------------------------------------------------------------------ */
function initDatabase() {
  const file = path.join(app.getPath("userData"), "mog.db");
  try {
    const Database = require("better-sqlite3");
    db = new Database(file);
    db.pragma("journal_mode = WAL");
    db.exec(`
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        category TEXT NOT NULL,
        at INTEGER NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        at INTEGER NOT NULL,
        sources TEXT,
        error INTEGER,
        action TEXT
      );
    `);
    dbBackend = "sqlite";
  } catch (error) {
    db = null;
    dbBackend = "unavailable";
    console.error("MOG database could not be opened:", error.message);
  }
}

const cleanString = (value, limit) =>
  typeof value === "string" ? value.slice(0, limit) : "";
const cleanInt = (value) =>
  Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : Date.now();

function readMemories() {
  if (!db) return [];
  return db
    .prepare("SELECT id, text, category, at, pinned FROM memories ORDER BY pinned DESC, at DESC LIMIT 80")
    .all()
    .map((row) => ({
      id: cleanString(row.id, 80),
      text: cleanString(row.text, 300),
      category: ["preference", "fact", "note"].includes(row.category) ? row.category : "note",
      at: cleanInt(row.at),
      pinned: Boolean(row.pinned),
    }));
}

function readChat() {
  if (!db) return [];
  return db
    .prepare("SELECT * FROM messages ORDER BY at ASC LIMIT 100")
    .all()
    .map((row) => {
      let sources;
      try {
        sources = row.sources ? JSON.parse(row.sources) : undefined;
      } catch {
        sources = undefined;
      }
      return {
        id: cleanString(row.id, 80),
        role: row.role === "user" ? "user" : "assistant",
        content: cleanString(row.content, 20000),
        at: cleanInt(row.at),
        sources: Array.isArray(sources) ? sources.slice(0, 8) : undefined,
        error: Boolean(row.error),
        action: row.action ? cleanString(row.action, 60) : undefined,
      };
    });
}

function writeMemories(items) {
  if (!db) return { ok: false, message: "SQLite başlatılamadı. Yerel hafıza yedeği kullanılıyor." };
  if (!Array.isArray(items)) return { ok: false, message: "Geçersiz hafıza verisi." };
  const insert = db.prepare(
    "INSERT OR REPLACE INTO memories (id, text, category, at, pinned) VALUES (?, ?, ?, ?, ?)"
  );
  const transaction = db.transaction((rows) => {
    db.prepare("DELETE FROM memories").run();
    for (const item of rows.slice(0, 80)) {
      if (!item || typeof item.text !== "string" || !item.text.trim()) continue;
      insert.run(
        cleanString(item.id, 80) || `m_${Math.random().toString(36).slice(2)}`,
        cleanString(item.text, 300),
        ["preference", "fact", "note"].includes(item.category) ? item.category : "note",
        cleanInt(item.at),
        item.pinned ? 1 : 0
      );
    }
  });
  transaction(items);
  return { ok: true, message: `SQLite: ${Math.min(items.length, 80)} hafıza kaydı yazıldı.` };
}

function writeChat(items) {
  if (!db) return { ok: false, message: "SQLite başlatılamadı. Yerel hafıza yedeği kullanılıyor." };
  if (!Array.isArray(items)) return { ok: false, message: "Geçersiz konuşma verisi." };
  const insert = db.prepare(
    "INSERT OR REPLACE INTO messages (id, role, content, at, sources, error, action) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  const transaction = db.transaction((rows) => {
    db.prepare("DELETE FROM messages").run();
    for (const message of rows.slice(-100)) {
      if (!message || typeof message.content !== "string") continue;
      insert.run(
        cleanString(message.id, 80) || `msg_${Math.random().toString(36).slice(2)}`,
        message.role === "user" ? "user" : "assistant",
        cleanString(message.content, 20000),
        cleanInt(message.at),
        Array.isArray(message.sources) ? JSON.stringify(message.sources.slice(0, 8)) : null,
        message.error ? 1 : 0,
        message.action ? cleanString(message.action, 60) : null
      );
    }
  });
  transaction(items);
  return { ok: true, message: "Konuşma SQLite'a kaydedildi." };
}

/* ------------------------------------------------------------------ */
/* Secrets: Chromium safeStorage (DPAPI on Windows)                    */
/* ------------------------------------------------------------------ */
const secretFile = (name = "ai-key") =>
  path.join(app.getPath("userData"), `mog-secret-${String(name).replace(/[^a-z0-9-]/gi, "").slice(0, 32)}.bin`);

function saveSecret(key, name = "ai-key") {
  if (!safeStorage.isEncryptionAvailable()) {
    return { ok: false, message: "İşletim sistemi güvenli depolaması kullanılamıyor; anahtar kaydedilmedi." };
  }
  try {
    fs.writeFileSync(secretFile(name), safeStorage.encryptString(String(key)), { mode: 0o600 });
    return { ok: true, message: "API anahtarı güvenli sistem kasasına kaydedildi." };
  } catch {
    return { ok: false, message: "API anahtarı güvenli biçimde kaydedilemedi." };
  }
}

function loadSecret(name = "ai-key") {
  try {
    if (!safeStorage.isEncryptionAvailable()) return "";
    const legacy = name === "ai-key" ? path.join(app.getPath("userData"), "mog-secret.bin") : "";
    const file = fs.existsSync(secretFile(name)) ? secretFile(name) : legacy && fs.existsSync(legacy) ? legacy : "";
    if (!file) return "";
    return safeStorage.decryptString(fs.readFileSync(file));
  } catch {
    return "";
  }
}

function deleteSecret(name = "ai-key") {
  try {
    if (fs.existsSync(secretFile(name))) fs.unlinkSync(secretFile(name));
    return { ok: true, message: "Kayıtlı API anahtarı silindi." };
  } catch {
    return { ok: false, message: "API anahtarı silinemedi." };
  }
}

/* Neural TTS: Microsoft Edge read-aloud websocket (same natural voices as Edge). */
function synthesizeEdgeSpeech(rawText, rawVoice) {
  const text = String(rawText || "").trim().slice(0, 1200);
  if (!text) return Promise.resolve({ ok: false, message: "Seslendirilecek metin boş." });
  const voice = /^[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural$/.test(String(rawVoice))
    ? String(rawVoice)
    : "tr-TR-AhmetNeural";
  let WebSocketImpl;
  try {
    WebSocketImpl = require("ws");
  } catch {
    return Promise.resolve({
      ok: false,
      message: "Edge Neural için 'ws' bağımlılığı eksik. desktop klasöründe npm install çalıştır.",
    });
  }
  return new Promise((resolve) => {
    const requestId = cryptoRandomHex(16);
    const connectionId = cryptoRandomHex(16);
    const url =
      "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
      `?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4&ConnectionId=${connectionId}`;
    const ws = new WebSocketImpl(url, {
      headers: {
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      },
    });
    const chunks = [];
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* noop */
      }
      resolve(result);
    };
    const timer = setTimeout(
      () => finish({ ok: false, message: "Edge Neural sentezi zaman aşımına uğradı." }),
      22000
    );
    ws.on("open", () => {
      const timestamp = new Date().toISOString();
      ws.send(
        `X-Timestamp:${timestamp}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: { sentenceBoundaryEnabled: false, wordBoundaryEnabled: false },
                  outputFormat: "audio-24khz-48kbitrate-mono-mp3",
                },
              },
            },
          })
      );
      const escaped = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
      const lang = voice.slice(0, 5);
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'>` +
        `<voice name='${voice}'><prosody pitch='-1Hz' rate='+2%' volume='+0%'>${escaped}</prosody></voice></speak>`;
      ws.send(
        `X-RequestId:${requestId}\r\nContent-Type:application/ssml+xml\r\n` +
          `X-Timestamp:${timestamp}\r\nPath:ssml\r\n\r\n${ssml}`
      );
    });
    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        const buffer = Buffer.from(data);
        if (buffer.length < 2) return;
        const headerLength = buffer.readUInt16BE(0);
        const header = buffer.slice(2, 2 + headerLength).toString("utf8");
        if (header.includes("Path:audio")) chunks.push(buffer.slice(2 + headerLength));
      } else {
        const textMessage = data.toString("utf8");
        if (textMessage.includes("Path:turn.end")) {
          if (!chunks.length) {
            finish({ ok: false, message: "Edge Neural ses verisi döndürmedi." });
            return;
          }
          const audio = Buffer.concat(chunks).toString("base64");
          finish({ ok: true, audio: `data:audio/mpeg;base64,${audio}`, mime: "audio/mpeg" });
        }
      }
    });
    ws.on("error", () => finish({ ok: false, message: "Edge Neural servisine bağlanılamadı." }));
    ws.on("close", () => {
      if (!settled && chunks.length) {
        const audio = Buffer.concat(chunks).toString("base64");
        finish({ ok: true, audio: `data:audio/mpeg;base64,${audio}`, mime: "audio/mpeg" });
      } else if (!settled) {
        finish({ ok: false, message: "Edge Neural bağlantısı ses üretmeden kapandı." });
      }
    });
  });
}

function cryptoRandomHex(bytes) {
  return require("node:crypto").randomBytes(bytes).toString("hex");
}

/* ------------------------------------------------------------------ */
/* Allow-listed desktop actions                                        */
/* ------------------------------------------------------------------ */
const localAppData = process.env.LOCALAPPDATA || "";
const programFiles = process.env.ProgramFiles || "C:\\Program Files";
const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
const winDir = process.env.WINDIR || "C:\\Windows";

const ALLOWED_APPS = {
  discord: {
    name: "Discord",
    candidates: [`${localAppData}\\Discord\\Update.exe`],
    args: ["--processStart", "Discord.exe"],
  },
  steam: {
    name: "Steam",
    candidates: [`${programFilesX86}\\Steam\\steam.exe`, `${programFiles}\\Steam\\steam.exe`],
    args: [],
  },
  valorant: {
    name: "Valorant",
    candidates: [`${programFiles}\\Riot Games\\Riot Client\\RiotClientServices.exe`],
    args: ["--launch-product=valorant", "--launch-patchline=live"],
  },
  spotify: {
    name: "Spotify",
    candidates: [
      `${localAppData}\\Microsoft\\WindowsApps\\Spotify.exe`,
      `${programFiles}\\WindowsApps\\Spotify.exe`,
      `${localAppData}\\Spotify\\Spotify.exe`,
    ],
    args: [],
  },
  vscode: {
    name: "VS Code",
    candidates: [
      `${localAppData}\\Programs\\Microsoft VS Code\\Code.exe`,
      `${programFiles}\\Microsoft VS Code\\Code.exe`,
    ],
    args: [],
  },
  chrome: {
    name: "Chrome",
    candidates: [
      `${programFiles}\\Google\\Chrome\\Application\\chrome.exe`,
      `${programFilesX86}\\Google\\Chrome\\Application\\chrome.exe`,
      `${programFilesX86}\\Microsoft\\Edge\\Application\\msedge.exe`,
    ],
    args: [],
  },
  explorer: {
    name: "Dosya Gezgini",
    candidates: [`${winDir}\\explorer.exe`],
    args: [],
  },
  calculator: {
    name: "Hesap Makinesi",
    candidates: [`${winDir}\\System32\\calc.exe`],
    args: [],
  },
};

function launchAllowListedApp(appId) {
  const entry = ALLOWED_APPS[appId];
  if (!entry) return { ok: false, message: "Bu uygulama izinli katalogda değil." };
  if (process.platform !== "win32") {
    return { ok: false, message: "Uygulama başlatma bu masaüstü için yapılandırılmadı (Windows hedefleniyor)." };
  }
  const previous = APP_LOCK.get(appId);
  if (previous && Date.now() - previous < 1800) {
    return { ok: false, message: `${entry.name} için önceki başlatma isteği hâlâ işleniyor.` };
  }
  const executable = entry.candidates.find((candidate) => {
    try {
      return candidate && fs.existsSync(candidate);
    } catch {
      return false;
    }
  });
  if (!executable) {
    return {
      ok: false,
      message: `${entry.name} bilinen kurulum yollarında bulunamadı. Uygulamayı elle kurun veya web sürümünü kullanın.`,
    };
  }
  try {
    APP_LOCK.set(appId, Date.now());
    const child = spawn(executable, entry.args, {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
      shell: false,
    });
    child.on("error", (error) => console.error("spawn error", appId, error.message));
    child.unref();
    return { ok: true, message: `${entry.name} başlatıldı.` };
  } catch {
    return { ok: false, message: `${entry.name} başlatılamadı.` };
  }
}

function openExternalUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl));
    if (!["http:", "https:"].includes(url.protocol)) {
      return { ok: false, message: "Yalnızca http/https adresleri açılabilir." };
    }
    void shell.openExternal(url.toString());
    return { ok: true, message: "Bağlantı varsayılan tarayıcıda açıldı." };
  } catch {
    return { ok: false, message: "Geçersiz bağlantı." };
  }
}

function openFolder(rawPath) {
  const target = String(rawPath || "").trim();
  if (!target || target.length > 320) return { ok: false, message: "Geçersiz klasör yolu." };
  try {
    const resolved = path.resolve(target);
    const stat = fs.statSync(resolved);
    if (!stat.isDirectory()) return { ok: false, message: "Verilen yol bir klasör değil." };
    void shell.openPath(resolved);
    return { ok: true, message: "Klasör açıldı." };
  } catch {
    return { ok: false, message: "Klasör bulunamadı veya erişim izni yok." };
  }
}

function setSystemVolume(rawLevel) {
  const level = Number(rawLevel);
  if (!Number.isFinite(level) || level < 0 || level > 100) {
    return { ok: false, message: "Ses seviyesi 0-100 aralığında olmalıdır." };
  }
  if (process.platform !== "win32") {
    return { ok: false, message: "Sistem sesi denetimi Windows'a özeldir." };
  }
  const directScript = path.join(__dirname, "scripts", "set-volume.ps1");
  const unpackedScript = path.join(__dirname.replace(/app\.asar([\\/])/, "app.asar.unpacked$1"), "scripts", "set-volume.ps1");
  const script = fs.existsSync(directScript) ? directScript : unpackedScript;
  try {
    const result = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Level", String(Math.round(level))],
      { timeout: 12000, windowsHide: true, encoding: "utf8", shell: false }
    );
    if (result.status === 0) {
      return { ok: true, message: `Sistem sesi %${Math.round(level)} olarak ayarlandı.` };
    }
    return { ok: false, message: "Ses seviyesi değiştirilemedi. Windows ses aygıtını denetleyin." };
  } catch {
    return { ok: false, message: "Ses komutu çalıştırılamadı." };
  }
}

let previousCpu = null;
function readCpuPercent() {
  const cpus = os.cpus();
  const totals = cpus.reduce(
    (acc, cpu) => {
      const times = cpu.times;
      acc.idle += times.idle;
      acc.total += times.user + times.nice + times.sys + times.irq + times.idle;
      return acc;
    },
    { idle: 0, total: 0 }
  );
  if (!previousCpu) {
    previousCpu = totals;
    return Math.min(100, Math.max(0, ((totals.total - totals.idle) / Math.max(1, totals.total)) * 100));
  }
  const idleDelta = totals.idle - previousCpu.idle;
  const totalDelta = totals.total - previousCpu.total;
  previousCpu = totals;
  if (totalDelta <= 0) return 0;
  return Math.min(100, Math.max(0, (1 - idleDelta / totalDelta) * 100));
}

function readDisk() {
  try {
    const root = process.platform === "win32" ? `${process.env.SystemDrive || "C:"}\\` : "/";
    const stats = fs.statfsSync(root);
    const total = (stats.blocks * stats.bsize) / 1024 / 1024 / 1024;
    const free = (stats.bavail * stats.bsize) / 1024 / 1024 / 1024;
    return { used: total - free, total };
  } catch {
    return { used: undefined, total: undefined };
  }
}

function getSystemStats() {
  const disk = readDisk();
  return {
    cpu: readCpuPercent(),
    memoryUsed: (os.totalmem() - os.freemem()) / 1024 / 1024 / 1024,
    memoryTotal: os.totalmem() / 1024 / 1024 / 1024,
    diskUsed: disk.used,
    diskTotal: disk.total,
    platform: `Windows · ${os.arch()}`,
    hostname: os.hostname(),
    uptime: os.uptime(),
  };
}

/* ------------------------------------------------------------------ */
/* Window, tray, shortcuts                                             */
/* ------------------------------------------------------------------ */
function rendererIndex() {
  if (isDev) return DEV_URL;
  return path.join(process.resourcesPath, "renderer", "index.html");
}

function createWindow(options = {}) {
  const workArea = screen.getPrimaryDisplay().workArea;
  const width = Number(process.env.MOG_COMPACT === "1") ? 480 : 1180;
  const height = 840;

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 420,
    minHeight: 620,
    x: Math.round(workArea.x + workArea.width - width - 24),
    y: Math.round(workArea.y + 48),
    backgroundColor: "#08080b",
    title: "MOG AI",
    icon: resolveAsset("icon.png"),
    show: false,
    resizable: true,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    webPreferences: {
      ...APP_SECURITY,
      preload: path.join(__dirname, "preload.cjs"),
      spellcheck: true,
      // Keep wake-word recognition alive while the panel is hidden in the tray.
      backgroundThrottling: false,
    },
  });

  if (options.worker && localService) {
    void mainWindow.loadURL(`${localService.browserUrl}?worker=1`);
  } else if (isDev) {
    void mainWindow.loadURL(DEV_URL);
  } else if (localService) {
    void mainWindow.loadURL(localService.browserUrl);
  } else {
    void mainWindow.loadFile(rendererIndex());
  }

  mainWindow.once("ready-to-show", () => {
    if (hiddenLaunch || options.worker) {
      mainWindow?.hide();
      return;
    }
    mainWindow.show();
  });

  mainWindow.webContents.on("did-finish-load", () => {
    const status = localIndexer?.status();
    if (status) mainWindow?.webContents.send("mog:index-status", status);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    const allowed =
      (localService && url.startsWith(localService.origin)) ||
      (isDev ? url.startsWith(DEV_URL) : url.startsWith("file://"));
    if (!allowed) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    }
  });

  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  try {
    const iconPath = resolveAsset("icon.png");
    const image = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
      : nativeImage.createEmpty();
    tray = new Tray(image);
    tray.setToolTip("MOG AI — kişisel asistan");
    const refreshMenu = () => {
      const menu = Menu.buildFromTemplate([
        {
          label: "MOG'u aç",
          click: () => {
            void showMog();
          },
        },
        { type: "separator" },
        {
          label: "Mikrofonu aç / kapat",
          accelerator: "CommandOrControl+Shift+M",
          click: () => {
            toggleMic();
          },
        },
        {
          label: "Arka planda sesli dinleme (tarayıcı kapalıyken)",
          type: "checkbox",
          enabled: Boolean(localService),
          checked: Boolean(voiceWorker),
          click: (item) => {
            if (item.checked) startVoiceWorker();
            else stopVoiceWorker();
          },
        },
        {
          label: "Pencere her zaman üstte (yerel pencere)",
          enabled: Boolean(mainWindow),
          type: "checkbox",
          checked: Boolean(mainWindow?.isAlwaysOnTop()),
          click: (item) => mainWindow?.setAlwaysOnTop(item.checked),
        },
        {
          label: "Windows açılışında başlat",
          type: "checkbox",
          enabled: process.platform === "win32",
          checked: process.platform === "win32" ? app.getLoginItemSettings().openAtLogin : false,
          click: (item) => {
            try {
              app.setLoginItemSettings({
                openAtLogin: item.checked,
                openAsHidden: item.checked,
                args: item.checked ? ["--hidden"] : [],
              });
            } catch {
              /* tray reflects OS state on next refresh */
            }
          },
        },
        {
          label: "Ayarlar",
          click: () => {
            showSettings();
          },
        },
        { type: "separator" },
        {
          label: "Çıkış",
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]);
      tray.setContextMenu(menu);
    };
    refreshMenu();
    tray.on("click", () => {
      if (localService) {
        void showMog();
        return;
      }
      if (!mainWindow) return;
      if (mainWindow.isVisible()) mainWindow.hide();
      else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
    setInterval(refreshMenu, 30000);
  } catch (error) {
    console.error("Tray oluşturulamadı:", error.message);
  }
}

function trustedSender(event) {
  const url = event.senderFrame?.url ?? "";
  if (localService && url.startsWith(localService.origin)) return true;
  return isDev ? url.startsWith(DEV_URL) : url.startsWith("file://");
}

function extractDeltaContent(delta) {
  if (!delta) return "";
  if (typeof delta === "string") return delta;
  if (Array.isArray(delta)) {
    return delta
      .map((part) => (part && typeof part === "object" && "text" in part ? String(part.text) : ""))
      .join("");
  }
  return "";
}

async function runAiStream({ url, payload, controller, send }) {
  if (typeof fetch !== "function") {
    send({ type: "error", detail: "Bu Electron sürümünde fetch yok. Electron 22+ gerekir." });
    return;
  }
  const headers = {};
  const incoming = payload?.headers && typeof payload.headers === "object" ? payload.headers : {};
  for (const [name, value] of Object.entries(incoming)) {
    if (!name || typeof value !== "string") continue;
    if (/^(host|content-length|connection|cookie|origin|referer)$/i.test(name)) continue;
    headers[name] = value;
  }
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: String(payload?.body || ""),
    signal: controller.signal,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    send({ type: "error", status: response.status, detail: detail.slice(0, 4000) });
    return;
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/event-stream") || !response.body) {
    const text = await response.text();
    let content = text;
    try {
      const data = JSON.parse(text);
      const raw = data?.choices?.[0]?.message?.content;
      content = extractDeltaContent(raw) || raw || text;
    } catch {
      /* plain text provider */
    }
    if (!content) {
      send({ type: "error", detail: "Sağlayıcı boş yanıt döndürdü." });
      return;
    }
    send({ type: "delta", text: content });
    send({ type: "done" });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let received = false;
  while (true) {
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
        return;
      }
      try {
        const data = JSON.parse(raw);
        if (data?.error) {
          send({
            type: "error",
            detail: typeof data.error === "string" ? data.error : data.error.message || "Akış hatası",
          });
          return;
        }
        const choice = data?.choices?.[0];
        const reasoning = choice?.delta?.reasoning_content || choice?.delta?.reasoning;
        if (reasoning) send({ type: "reasoning", text: String(reasoning) });
        const content = extractDeltaContent(choice?.delta?.content);
        if (content) {
          received = true;
          send({ type: "delta", text: content });
        }
        if (choice?.finish_reason === "stop") {
          send({ type: "done" });
          return;
        }
      } catch {
        /* partial/non-JSON SSE comment */
      }
    }
  }
  if (received) send({ type: "done" });
  else send({ type: "error", detail: "Model akışı içerik üretmeden tamamlandı." });
}

function registerIpc() {
  ipcMain.handle("mog:open-app", (event, appId) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return launchAllowListedApp(String(appId));
  });
  ipcMain.handle("mog:open-url", (event, url) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return openExternalUrl(url);
  });
  ipcMain.handle("mog:open-path", (event, target) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return openFolder(target);
  });
  ipcMain.handle("mog:set-volume", (event, level) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return setSystemVolume(level);
  });
  ipcMain.handle("mog:stats", (event) => {
    if (!trustedSender(event)) return { cpu: 0, memoryUsed: 0, memoryTotal: 1 };
    return getSystemStats();
  });
  ipcMain.handle("mog:set-always-on-top", (event, pinned) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    const next = Boolean(pinned);
    mainWindow?.setAlwaysOnTop(next);
    return { ok: true, message: next ? "Pencere her zaman üstte." : "Pencere sabitlemesi kaldırıldı." };
  });
  ipcMain.handle("mog:key-save", (event, key) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    const clean = String(key || "");
    if (clean.length > 512) return { ok: false, message: "Anahtar çok uzun." };
    return saveSecret(clean);
  });
  ipcMain.handle("mog:key-load", (event) => {
    if (!trustedSender(event)) return "";
    return loadSecret();
  });
  ipcMain.handle("mog:key-delete", (event) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return deleteSecret();
  });
  ipcMain.handle("mog:secret-save", (event, name, value) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    const clean = String(value || "");
    if (clean.length > 512) return { ok: false, message: "Anahtar çok uzun." };
    return saveSecret(clean, String(name || "ai-key"));
  });
  ipcMain.handle("mog:secret-load", (event, name) => {
    if (!trustedSender(event)) return "";
    return loadSecret(String(name || "ai-key"));
  });
  ipcMain.handle("mog:secret-delete", (event, name) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return deleteSecret(String(name || "ai-key"));
  });
  ipcMain.handle("mog:tts-synthesize", (event, text, voice, options) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return synthesizeEdgeSpeech(text, voice, undefined, options || {});
  });

  ipcMain.handle("mog:ai-models", async (event, payload) => {
    if (!trustedSender(event)) return { ok: false, models: [], message: "Yetkisiz çağrı reddedildi." };
    let target;
    try {
      target = new URL(String(payload?.url || ""));
      if (!["http:", "https:"].includes(target.protocol)) throw new Error("protocol");
      if (target.protocol === "http:" && !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(target.hostname)) throw new Error("insecure");
    } catch {
      return { ok: false, models: [], message: "Geçersiz model adresi." };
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
      return { ok: response.ok, status: response.status, models: [...new Set(ids)].map((id) => ({ id })), message: response.ok ? undefined : detail.slice(0, 500) };
    } catch {
      return { ok: false, status: 502, models: [], message: "Model listesine ulaşılamadı." };
    } finally {
      clearTimeout(timer);
    }
  });

  ipcMain.on("mog:ai-stream", (event, payload) => {
    if (!trustedSender(event)) return;
    const id = String(payload?.id || "").slice(0, 80);
    if (!id) return;
    const sender = event.sender;
    const send = (message) => {
      if (!sender.isDestroyed()) sender.send("mog:ai-event", { id, ...message });
    };
    let url;
    try {
      url = new URL(String(payload?.url || ""));
      if (!["http:", "https:"].includes(url.protocol)) throw new Error("protocol");
    } catch {
      send({ type: "error", status: 400, detail: "Geçersiz sağlayıcı adresi." });
      return;
    }
    if (activeAiStreams.has(id)) activeAiStreams.get(id)?.controller?.abort();
    const controller = new AbortController();
    activeAiStreams.set(id, { controller });
    runAiStream({ url, payload, controller, send })
      .catch((error) => send({ type: "error", detail: error instanceof Error ? error.message : "İstek hatası" }))
      .finally(() => activeAiStreams.delete(id));
  });

  ipcMain.on("mog:ai-cancel", (event, payload) => {
    if (!trustedSender(event)) return;
    const id = String(payload?.id || "");
    const active = activeAiStreams.get(id);
    if (active) {
      active.controller.abort();
      activeAiStreams.delete(id);
    }
  });
  ipcMain.handle("mog:memory-load", (event) => {
    if (!trustedSender(event)) return { memories: [], chat: [] };
    return { memories: readMemories(), chat: readChat(), backend: dbBackend };
  });
  ipcMain.handle("mog:memory-save-memories", (event, items) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return writeMemories(items);
  });
  ipcMain.handle("mog:memory-save-chat", (event, items) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return writeChat(items);
  });
  ipcMain.handle("mog:memory-clear", (event) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    if (!db) return { ok: false, message: "SQLite başlatılamadı." };
    db.prepare("DELETE FROM memories").run();
    db.prepare("DELETE FROM messages").run();
    return { ok: true, message: "Yerel SQLite hafızası temizlendi." };
  });

  /* Local index — metadata only, allow-listed roots, no file contents. */
  const unavailableIndex = () => ({
    available: false,
    enabled: false,
    indexable: false,
    scanning: false,
    indexed: 0,
    folders: 0,
    apps: 0,
    roots: [],
    exclusions: [],
    lastScan: null,
    watchActive: false,
    note: "Yerel indeks başlatılamadı.",
  });

  ipcMain.handle("mog:index-status", (event) => {
    if (!trustedSender(event)) return unavailableIndex();
    return localIndexer ? localIndexer.status() : unavailableIndex();
  });
  ipcMain.handle("mog:index-configure", (event, config) => {
    if (!trustedSender(event) || !localIndexer) return unavailableIndex();
    const status = localIndexer.normalizeConfig({
      enabled: config?.enabled !== false,
      roots: Array.isArray(config?.roots) ? config.roots : [],
      exclusions: Array.isArray(config?.exclusions) ? config.exclusions : [],
      autoWatch: config?.autoWatch !== false,
      includeHidden: Boolean(config?.includeHidden),
      maxFiles: Number(config?.maxFiles) || 20000,
    });
    if (status.enabled && status.indexed > 0 && status.watchActive === false) localIndexer.startWatchers();
    return localIndexer.status();
  });
  ipcMain.handle("mog:index-scan", async (event) => {
    if (!trustedSender(event) || !localIndexer) return unavailableIndex();
    return localIndexer.scan();
  });
  ipcMain.handle("mog:index-stop", (event) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "İndeks hazır değil." };
    return localIndexer.cancel();
  });
  ipcMain.handle("mog:index-search", (event, query, limit) => {
    if (!trustedSender(event) || !localIndexer) {
      return { ok: false, message: "Yerel indeks kullanılamıyor.", results: [], total: 0 };
    }
    return localIndexer.search(String(query || ""), Number(limit) || 24);
  });
  ipcMain.handle("mog:index-open", (event, target) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.open(String(target || ""), false);
  });
  ipcMain.handle("mog:index-reveal", (event, target) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.open(String(target || ""), true);
  });
  ipcMain.handle("mog:index-trash", (event, target) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.trash(String(target || ""));
  });
  ipcMain.handle("mog:index-move", (event, source, destination) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.move(String(source || ""), String(destination || ""));
  });
  ipcMain.handle("mog:index-pick-roots", async (event) => {
    if (!trustedSender(event)) return { ok: false, paths: [], message: "Yetkisiz çağrı reddedildi." };
    try {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: "MOG'un indeksleyebileceği klasörleri seç",
        properties: ["openDirectory", "multiSelections"],
        buttonLabel: "Bu klasörleri izin ver",
      });
      return { ok: true, paths: result.canceled ? [] : result.filePaths };
    } catch {
      return { ok: false, paths: [], message: "Klasör seçici açılamadı." };
    }
  });

  /* Windows auto-start (login item), shown in Settings and tray. */
  const autoStartSupported = process.platform === "win32" || process.platform === "darwin";
  ipcMain.handle("mog:autostart-get", (event) => {
    if (!trustedSender(event)) return { ok: false, enabled: false, supported: false };
    if (!autoStartSupported) {
      return { ok: false, enabled: false, supported: false, message: "Otomatik başlatma Windows/macOS hedeflidir." };
    }
    try {
      return { ok: true, enabled: app.getLoginItemSettings().openAtLogin, supported: true };
    } catch {
      return { ok: false, enabled: false, supported: false, message: "Otomatik başlatma okunamadı." };
    }
  });
  ipcMain.handle("mog:autostart-set", (event, enabled) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    if (!autoStartSupported) {
      return { ok: false, message: "Otomatik başlatma yalnızca Windows/macOS'ta desteklenir." };
    }
    try {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        openAsHidden: Boolean(enabled),
        args: enabled ? ["--hidden"] : [],
      });
      return {
        ok: true,
        enabled: Boolean(enabled),
        message: enabled
          ? "MOG Windows açılışında tepside başlayacak."
          : "Otomatik başlatma kapatıldı.",
      };
    } catch {
      return { ok: false, message: "Otomatik başlatma ayarlanamadı." };
    }
  });
}

app.whenReady().then(async () => {
  hiddenLaunch = process.argv.includes("--hidden");
  initDatabase();
  setPlatformHelpers({
    openPath: (target) => shell.openPath(target),
    showItemInFolder: (target) => shell.showItemInFolder(target),
    trashItem: (target) => shell.trashItem(target),
  });
  localIndexer = new LocalIndexer({
    userDataDir: app.getPath("userData"),
    onStatus: (status) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("mog:index-status", status);
      }
    },
  });
  registerIpc();

  const rendererDir = resolveRendererDir();
  const localMode = !isDev && Boolean(rendererDir);
  if (localMode) {
    localService = await startLocalServer({
      rendererDir,
      userDataDir: app.getPath("userData"),
      electron: { app, shell, safeStorage, dialog },
      indexer: localIndexer,
      allowedOrigins: String(process.env.MOG_ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean),
    });
  }

  if (localService) {
    // Main UX: default browser against the authenticated loopback service.
    if (!hiddenLaunch) {
      try {
        await shell.openExternal(localService.browserUrl);
      } catch {
        createWindow({ worker: false });
      }
    }
    if (readPrefs().backgroundVoice) startVoiceWorker();
    const initial = localIndexer?.status();
    if (initial?.enabled && initial.lastScan && initial.indexed > 0) localIndexer.startWatchers();
  } else {
    createWindow();
    const initialIndex = localIndexer?.status();
    if (initialIndex?.enabled && initialIndex.lastScan && initialIndex.indexed > 0) localIndexer.startWatchers();
  }
  createTray();

  globalShortcut.register("CommandOrControl+Shift+M", () => toggleMic());
  globalShortcut.register("CommandOrControl+Shift+Space", () => {
    if (localService) {
      void showMog();
      return;
    }
    if (!mainWindow) return;
    if (mainWindow.isVisible()) mainWindow.hide();
    else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on("activate", () => {
    if (localService) void showMog();
    else if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow?.show();
  });
});

app.on("second-instance", () => {
  if (localService) {
    void showMog();
    return;
  }
  if (!mainWindow) return;
  mainWindow.show();
  mainWindow.focus();
});

app.on("before-quit", () => {
  isQuitting = true;
  try {
    voiceWorker?.destroy();
  } catch {
    /* noop */
  }
  if (localService) {
    void localService.close();
    localService = null;
  }
  localIndexer?.stopWatchers();
  localIndexer?.persist();
  db?.close?.();
});

app.on("window-all-closed", () => {
  // Browser-first mode and the tray keep MOG alive; never quit on window close.
  if (!localService && !tray && process.platform !== "win32") app.quit();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});
