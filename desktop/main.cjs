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
  session,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawn, spawnSync } = require("node:child_process");
const { LocalIndexer, setPlatformHelpers, DEFAULT_EXCLUSIONS } = require("./indexer.cjs");
const { startLocalServer } = require("./local-server.cjs");
const { UsageTracker } = require("./usage.cjs");
const { transcribeAudio } = require("./stt.cjs");

// Windows kimliği: kısayol/AUMID, tepsi, görev çubuğu ve %APPDATA%\MOG AI
// yolu tutarlı olsun. Bu, başlatma günlüğünün de doğru yerde olmasını sağlar.
try {
  app.setName("MOG AI");
  if (process.platform === "win32") app.setAppUserModelId("ai.mog.desktop");
} catch {
  /* non-fatal */
}

// A single MOG instance owns the tray, microphone and local index.
// If the lock is unavailable, the running instance receives "second-instance"
// and opens itself (browser or window). This process must not hang silently.
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  // The first instance receives "second-instance" and opens itself. As a
  // safety net (e.g. first instance is in a broken state), probe the local
  // service ports and open the existing MOG UI directly, then exit.
  logStartup("single-instance", "başka bir MOG örneği çalışıyor; mevcut örnek açılacak");
  setTimeout(() => {
    void (async () => {
      for (let port = 47821; port <= 47828; port += 1) {
        try {
          const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
            signal: AbortSignal.timeout(1500),
          });
          if (response.ok) {
            const data = await response.json().catch(() => ({}));
            if (data && data.mog) {
              await shell.openExternal(`http://127.0.0.1:${port}`);
              app.exit(0);
              return;
            }
          }
        } catch {
          /* try next port */
        }
      }
      try {
        await shell.openExternal("http://127.0.0.1:47821");
      } catch {
        /* noop */
      }
      app.exit(0);
    })();
  }, 250);
} else {
  logStartup("single-instance", "birincil örnek");
}

// Windows'ta eski GPU sürücüleri/uzak masaüstü Chromium'un açılışta
// çökmesine ve uygulamanın "hiç açılmamasına" neden olabilir. MOG arayüzü
// Canvas 2D kullanır; donanım hızlandırmayı varsayılan olarak kapatmak
// görsel deneyimi bozmadan uyumluluğu artırır. MOG_ENABLE_GPU=1 ile açılır.
try {
  if (process.platform === "win32" && process.env.MOG_ENABLE_GPU !== "1") {
    app.disableHardwareAcceleration();
  }
} catch {
  /* non-fatal */
}

const isDev = Boolean(process.env.MOG_DEV_URL);
const DEV_URL = process.env.MOG_DEV_URL || "http://localhost:5173";
const APP_SECURITY = { contextIsolation: true, nodeIntegration: false, sandbox: true };
const APP_LOCK = new Map();

/* Microphone access is granted only to MOG's own renderer origins.
 * Without this handler Electron denies getUserMedia in the main window even
 * though the user allowed the microphone, which made the level meter and the
 * whole voice pipeline look dead. Video capture stays denied. */
function rendererOriginAllowed(url) {
  const value = String(url || "");
  if (!value) return false;
  if (localService && value.startsWith(localService.origin)) return true;
  if (isDev && value.startsWith(DEV_URL)) return true;
  return value.startsWith("file://");
}

function allowAudioPermissions(targetSession) {
  if (!targetSession) return;
  try {
    targetSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      const origin = contents?.getURL?.() || "";
      if (permission === "media" || permission === "audioCapture" || permission === "speechRecognition") {
        const types = details?.mediaTypes;
        const audioOnly = !Array.isArray(types) || !types.length || types.includes("audio");
        callback(audioOnly && rendererOriginAllowed(origin));
        return;
      }
      // Everything else keeps Chromium's default (allow) behaviour.
      callback(true);
    });
    targetSession.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
      if (permission === "media" || permission === "audioCapture") {
        if (details?.mediaType === "video") return false;
        return rendererOriginAllowed(requestingOrigin);
      }
      return true;
    });
  } catch (error) {
    logStartup("permission-handler-error", error.message);
  }
}


let mainWindow = null;
let tray = null;
let isQuitting = false;
let db = null;
let dbBackend = "unavailable";
let localIndexer = null;
let hiddenLaunch = false;
let localService = null;
let voiceWorker = null;
let usageTracker = null;
let splashWindow = null;
let startupTrayNotified = false;
const activeAiStreams = new Map();

function startupLogFile() {
  try {
    return path.join(app.getPath("userData"), "mog-startup.log");
  } catch {
    return path.join(os.tmpdir(), "mog-startup.log");
  }
}

function logStartup(step, detail = "") {
  const line = `[${new Date().toISOString()}] ${step}${detail ? ` — ${detail}` : ""}`;
  console.log(line);
  try {
    const file = startupLogFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${line}\n`);
  } catch {
    /* logging must never break startup */
  }
}

function showStartupError(title, error) {
  const message = error instanceof Error ? error.message : String(error || "Bilinmeyen hata");
  logStartup("FATAL", `${title}: ${message}`);
  try {
    dialog.showErrorBox(
      title,
      `${message}\n\nGünlük: ${startupLogFile()}\n\nMOG'u tepsi menüsünden veya Başlat menüsünden yeniden açabilirsin.`
    );
  } catch {
    /* dialog may be unavailable during early startup */
  }
}

// Görünmez çökme yerine her zaman bir pencere göster. Bu blok, tray/window
// oluşturulamasa bile çalışır.
process.on("beforeExit", () => {
  logStartup("exit", "Electron olay döngüsü boşaldı");
});

process.on("uncaughtException", (error) => {
  logStartup("uncaughtException", error && error.stack ? error.stack.split("\n")[0] : String(error));
  showStartupError("MOG AI beklenmeyen bir hata ile karşılaştı", error);
});
process.on("unhandledRejection", (reason) => {
  logStartup("unhandledRejection", reason instanceof Error ? reason.message : String(reason));
});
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

/* ------------------------------------------------------------------ */
/* Live desktop state (microphone kill-switch, panel, window)          */
/* ------------------------------------------------------------------ */
function micEnabledPref() {
  return readPrefs().micEnabled !== false;
}

function eachRenderer(callback) {
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      if (!win.isDestroyed()) callback(win.webContents);
    } catch {
      /* window closing */
    }
  }
}

function applyMicEnabled(enabled) {
  const next = Boolean(enabled);
  writePrefs({ micEnabled: next });
  if (!next) {
    // A hard stop also drops the hidden background voice window so the
    // microphone is released completely (no silent background capture).
    try {
      voiceWorker?.webContents.send("mog:mic-state", { enabled: false });
    } catch {
      /* noop */
    }
  }
  eachRenderer((contents) => contents.send("mog:mic-state", { enabled: next }));
  if (localService) localService.broadcast("mic-state", { enabled: next });
  logStartup("mic-state", next ? "açık" : "tamamen kapalı");
  return {
    ok: true,
    enabled: next,
    message: next
      ? "Mikrofon yeniden açıldı. “MOG” diyerek beni uyandırabilirsin."
      : "Mikrofon tamamen kapatıldı. Açmak için tepsi menüsündeki “Mikrofonu aç” seçeneğini veya mikrofon düğmesini kullan.",
  };
}

function broadcastPanelToggle() {
  eachRenderer((contents) => contents.send("mog:panel-toggle"));
  if (localService) localService.broadcast("panel-toggle", {});
}

function openInBrowser() {
  if (!localService) {
    return { ok: false, message: "Yerel servis çalışmıyor; gömülü pencere açılacak." };
  }
  void shell.openExternal(localService.browserUrl);
  logStartup("browser-open", localService.browserUrl);
  return { ok: true, message: "MOG varsayılan tarayıcıda açıldı." };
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
  // MOG is a standalone desktop app: the embedded Electron window is the
  // primary surface. The browser stays available from the tray menu only.
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  closeSplash();
  createWindow({ worker: false });
}

function toggleMic() {
  if (!micEnabledPref()) {
    // A manual toggle always wins: re-enable the microphone first, then start.
    applyMicEnabled(true);
    setTimeout(() => {
      eachRenderer((contents) => contents.send("mog:mic-toggle"));
      if (localService) localService.broadcast("mic-toggle", {});
    }, 250);
  } else {
    eachRenderer((contents) => contents.send("mog:mic-toggle"));
    if (localService) localService.broadcast("mic-toggle", {});
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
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
    // Same audio-only policy as the main window (see allowAudioPermissions).
    allowAudioPermissions(voiceWorker.webContents.session);
    void expectedOrigin;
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
function synthesizeEdgeSpeech(rawText, rawVoice, _unused, options = {}) {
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
      // Respect the UI rate/pitch so the neural voice matches the settings.
      const rateValue = Number(options?.rate);
      const pitchValue = Number(options?.pitch);
      const ratePct = Math.round((Math.min(1.5, Math.max(0.5, Number.isFinite(rateValue) ? rateValue : 1)) - 1) * 100);
      const pitchHz = Math.round(((Number.isFinite(pitchValue) ? pitchValue : 0.92) - 1) * 50);
      const prosodyRate = `${ratePct >= 0 ? "+" : ""}${ratePct}%`;
      const prosodyPitch = `${pitchHz >= 0 ? "+" : ""}${pitchHz}Hz`;
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'>` +
        `<voice name='${voice}'><prosody pitch='${prosodyPitch}' rate='${prosodyRate}' volume='+0%'>${escaped}</prosody></voice></speak>`;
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
      process.env.APPDATA ? `${process.env.APPDATA}\\Spotify\\Spotify.exe` : "",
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
      `${localAppData}\\Google\\Chrome\\Application\\chrome.exe`,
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
function splashHtml() {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>MOG AI</title>
<style>
  html,body{margin:0;height:100%;background:#08080b;color:#f4eef0;font-family:Segoe UI,Arial,sans-serif;overflow:hidden}
  .wrap{height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;position:relative}
  .glow{position:absolute;width:420px;height:420px;border-radius:50%;background:radial-gradient(circle,rgba(255,49,73,.28),transparent 62%)}
  .core{width:88px;height:88px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff0ef,#ff6778 18%,#e81732 45%,#5c0714 78%,#12030a);box-shadow:0 0 42px rgba(255,49,73,.55);position:relative}
  .ring{position:absolute;inset:-14px;border-radius:50%;border:1px solid rgba(255,99,118,.42);border-top-color:rgba(255,255,255,.75);animation:spin 2.4s linear infinite}
  h1{margin:0;font-size:22px;letter-spacing:.26em;font-weight:600}
  p{margin:0;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#a99ca1}
  .bar{width:220px;height:3px;background:#241018;border-radius:99px;overflow:hidden}
  .fill{width:38%;height:100%;background:linear-gradient(90deg,#ff3149,#ff8a95);border-radius:99px;animation:load 1.4s ease-in-out infinite}
  .note{font-size:10px;color:#6f6268;letter-spacing:.06em}
  @keyframes spin{to{transform:rotate(360deg)}}
  @keyframes load{0%{transform:translateX(-110%)}100%{transform:translateX(300%)}}
</style></head><body><div class="wrap"><div class="glow"></div>
<div class="core"><div class="ring"></div></div><h1>MOG AI</h1>
<p>Yerel servis başlatılıyor</p><div class="bar"><div class="fill"></div></div>
<div class="note">İlk açılış birkaç saniye sürebilir</div></div></body></html>`;
}

function createSplash() {
  if (splashWindow || isDev) return;
  try {
    splashWindow = new BrowserWindow({
      width: 420,
      height: 320,
      frame: false,
      transparent: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      skipTaskbar: false,
      alwaysOnTop: true,
      center: true,
      title: "MOG AI başlatılıyor",
      backgroundColor: "#08080b",
      icon: resolveAsset(process.platform === "win32" ? "icon.ico" : "icon.png"),
      webPreferences: { ...APP_SECURITY, sandbox: true },
    });
    void splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashHtml())}`);
    splashWindow.show();
    logStartup("splash", "gösterildi");
  } catch (error) {
    logStartup("splash-error", error.message);
    splashWindow = null;
  }
}

function closeSplash() {
  try {
    splashWindow?.destroy();
  } catch {
    /* noop */
  }
  splashWindow = null;
}

function createFallbackWindow(title, detail) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
      return;
    }
    const workArea = screen.getPrimaryDisplay().workArea;
    mainWindow = new BrowserWindow({
      width: 720,
      height: 520,
      x: Math.round(workArea.x + (workArea.width - 720) / 2),
      y: Math.round(workArea.y + (workArea.height - 520) / 2),
      backgroundColor: "#08080b",
      title: "MOG AI — başlatma hatası",
      icon: resolveAsset(process.platform === "win32" ? "icon.ico" : "icon.png"),
      show: true,
      webPreferences: { ...APP_SECURITY },
    });
    const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>MOG AI</title>
<style>body{margin:0;background:#08080b;color:#ece9ec;font-family:Segoe UI,Arial,sans-serif;padding:34px}
h1{color:#ff6272;font-size:20px;letter-spacing:.12em}p{font-size:13px;line-height:1.6;color:#b6adb2}
pre{white-space:pre-wrap;background:#120d10;border:1px solid #3a1a22;border-radius:10px;padding:14px;color:#ffb4bc;font-size:11px}
small{color:#72676d}</style></head><body><h1>MOG AI başlatılamadı</h1>
<p>Yerel servis veya arayüz yüklenemedi. Aşağıdaki bilgiler sorunun nedenini gösterir.</p>
<pre>${String(detail).replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]))}</pre>
<p>1. MOG AI'yı tepsi menüsünden veya Başlat menüsünden yeniden açın.<br>
2. Kurulumu onarın: Ayarlar → Uygulamalar → MOG AI → Değiştir → Onar.<br>
3. Günlük dosyasını paylaşın: <small>${startupLogFile()}</small></p>
<p><a href="https://github.com/simsekemirhan/MOG-AI/releases" style="color:#ff8a95">Güncel sürüm / destek</a></p>
</body></html>`;
    void mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    logStartup("fallback-window", title);
  } catch (error) {
    logStartup("fallback-window-error", error.message);
  }
}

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
    icon: resolveAsset(process.platform === "win32" ? "icon.ico" : "icon.png"),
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
    mainWindow?.webContents.send("mog:mic-state", { enabled: micEnabledPref() });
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

  let loadRetried = false;
  mainWindow.webContents.on("did-fail-load", (_event, code, description, validatedUrl, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    logStartup("renderer-load-failed", `${code} ${description} ${validatedUrl || ""}`);
    if (!loadRetried && localService) {
      loadRetried = true;
      setTimeout(() => {
        try {
          void mainWindow?.loadURL(localService.browserUrl);
        } catch {
          /* fallthrough below */
        }
      }, 800);
      return;
    }
    createFallbackWindow(
      "Arayüz yüklenemedi",
      `Yerel arayüz yüklenemedi (${code} ${description}).\nURL: ${validatedUrl || "bilinmiyor"}\nYerel servis: ${localService?.origin || "kapalı"}`
    );
  });

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    logStartup("renderer-gone", details.reason);
    if (details.reason !== "clean-exit") {
      createFallbackWindow("Arayüz süreci kapandı", `Neden: ${details.reason}\nYerel servis: ${localService?.origin || "kapalı"}`);
    }
  });

  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      logStartup("window-hidden", "tepsiye küçültüldü");
    }
  });
}

function findUninstaller() {
  try {
    const exeDir = path.dirname(app.getPath("exe"));
    const candidates = fs
      .readdirSync(exeDir)
      .filter((name) => /^Uninstall.*\.exe$/i.test(name))
      .map((name) => path.join(exeDir, name));
    return candidates.find((candidate) => fs.existsSync(candidate)) || null;
  } catch {
    return null;
  }
}

async function uninstallMog() {
  const uninstaller = findUninstaller();
  if (!uninstaller) {
    showStartupError(
      "Kaldırma aracı bulunamadı",
      "Uninstall MOG AI.exe bulunamadı. Windows Ayarlar → Uygulamalar → MOG AI üzerinden kaldırabilirsin."
    );
    return;
  }
  let choice = 0;
  try {
    choice = dialog.showMessageBoxSync({
      type: "warning",
      buttons: ["Vazgeç", "MOG AI'yı kaldır"],
      defaultId: 0,
      cancelId: 0,
      title: "MOG AI'yı kaldır",
      message: "MOG AI bu bilgisayardan kaldırılsın mı?",
      detail:
        "Masaüstü ve Başlat menüsü kısayolları, tepsi simgesi ve otomatik başlatma kaydı kaldırılır. " +
        "Kişisel hafıza ve ayarlar korunur; kaldırma sihirbazında verileri de silebilirsin.",
    });
  } catch {
    choice = 0;
  }
  if (choice !== 1) return;
  logStartup("uninstall", uninstaller);
  isQuitting = true;
  try {
    const child = spawn(uninstaller, [], { detached: true, stdio: "ignore", shell: false });
    child.on("error", (error) => logStartup("uninstall-error", error.message));
    child.unref();
  } catch (error) {
    logStartup("uninstall-spawn-error", error.message);
    showStartupError("Kaldırma başlatılamadı", error);
    return;
  }
  setTimeout(() => app.quit(), 600);
}

function createTray() {
  try {
    const iconPath = resolveAsset(process.platform === "win32" ? "icon.ico" : "icon.png");
    const image = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
      : nativeImage.createEmpty();
    tray = new Tray(image);
    tray.setToolTip(`MOG AI v${app.getVersion()} — kişisel asistan`);
    const refreshMenu = () => {
      const menu = Menu.buildFromTemplate([
        {
          label: `MOG AI v${app.getVersion()} · ${localService ? "çalışıyor" : "yerel pencere"}`,
          enabled: false,
        },
        {
          label: "MOG'u aç (masaüstü penceresi)",
          click: () => {
            void showMog();
          },
        },
        {
          label: "Tarayıcıda aç",
          enabled: Boolean(localService),
          click: () => {
            const result = openInBrowser();
            if (!result.ok) void showMog();
          },
        },
        {
          label: "Sağ paneli aç / kapat",
          accelerator: "CommandOrControl+B",
          click: () => {
            void showMog();
            setTimeout(broadcastPanelToggle, 220);
          },
        },
        {
          label: "Gömülü pencereyi aç",
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.show();
              mainWindow.focus();
            } else if (localService) {
              createWindow({ worker: false });
            } else {
              createWindow();
            }
          },
        },
        { type: "separator" },
        {
          label: micEnabledPref()
            ? "Mikrofon: açık — tamamen kapat"
            : "Mikrofon: kapalı — tekrar aç",
          click: () => {
            const result = applyMicEnabled(!micEnabledPref());
            if (result.enabled) toggleMic();
          },
        },
        {
          label: "Dinlemeyi başlat / durdur",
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
        {
          label: "Tanılama günlüğünü aç",
          click: () => {
            try {
              fs.mkdirSync(path.dirname(startupLogFile()), { recursive: true });
              if (!fs.existsSync(startupLogFile())) fs.writeFileSync(startupLogFile(), "MOG AI başlatma günlüğü\n");
              void shell.openPath(startupLogFile());
            } catch {
              /* best-effort */
            }
          },
        },
        {
          label: "Kurulum klasörünü aç",
          click: () => {
            void shell.openPath(path.dirname(app.getPath("exe")));
          },
        },
        {
          label: "Kaldırma aracını çalıştır",
          click: () => {
            void uninstallMog();
          },
        },
        { type: "separator" },
        {
          label: "MOG AI'yı kapat (tepsi)",
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]);
      tray.setContextMenu(menu);
    };
    refreshMenu();
    if (process.platform === "win32" && !startupTrayNotified) {
      startupTrayNotified = true;
      try {
        tray.displayBalloon({
          title: "MOG AI çalışıyor",
          content: "Tarayıcıda açmak için tepsiden MOG AI'ya tıkla.",
          noSound: true,
        });
      } catch {
        /* balloon is best-effort */
      }
    }
    tray.on("click", () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isVisible()) mainWindow.hide();
        else {
          mainWindow.show();
          mainWindow.focus();
        }
        return;
      }
      void showMog();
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
  // Natural command fallback: launch an installed app by its Start Menu name.
  ipcMain.handle("mog:open-app-name", async (event, name) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    if (!localIndexer) return { ok: false, message: "Uygulama dizini hazır değil." };
    return localIndexer.openInstalledApp(String(name || "").slice(0, 80));
  });
  ipcMain.handle("mog:apps-list", (event, query) => {
    if (!trustedSender(event)) return { ok: false, apps: [] };
    if (!localIndexer) return { ok: false, apps: [] };
    const apps = query
      ? localIndexer.findInstalledApp(String(query).slice(0, 80), 12)
      : localIndexer.installedApps().slice(0, 200).map((app) => ({ ...app }));
    return { ok: true, apps: apps.map((app) => ({ name: app.name, path: app.path })) };
  });
  ipcMain.handle("mog:mic-get", (event) => {
    if (!trustedSender(event)) return { ok: false, enabled: false };
    return { ok: true, enabled: micEnabledPref() };
  });
  ipcMain.handle("mog:mic-set", (event, enabled) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return applyMicEnabled(enabled);
  });
  ipcMain.handle("mog:panel-toggle", (event) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    broadcastPanelToggle();
    return { ok: true, message: "Sağ panel durumu değiştirildi." };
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
  // Opt-in speech-to-text: the renderer sends a short audio segment and the
  // main process forwards it to the user's own OpenAI-compatible endpoint.
  ipcMain.handle("mog:stt-transcribe", async (event, payload) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    const audio = String(payload?.audio || "");
    if (!audio || audio.length > 12 * 1024 * 1024) return { ok: false, message: "Ses kaydı geçersiz veya çok uzun." };
    return transcribeAudio({
      baseUrl: String(payload?.baseUrl || ""),
      apiKey: String(payload?.apiKey || ""),
      model: String(payload?.model || ""),
      language: String(payload?.language || ""),
      mime: String(payload?.mime || "audio/webm"),
      audio,
    });
  });
  ipcMain.handle("mog:usage-get", (event, limit) => {
    if (!trustedSender(event)) return { enabled: false, insights: [] };
    if (!usageTracker) return { enabled: false, insights: [], note: "Kullanım öğrenimi masaüstü uygulamasında çalışır." };
    return usageTracker.report(Number(limit) || 20);
  });
  ipcMain.handle("mog:usage-configure", (event, enabled) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    const next = Boolean(enabled);
    writePrefs({ usageLearning: next });
    if (!usageTracker) return { ok: false, enabled: next, message: "Kullanım öğrenimi başlatılamadı." };
    usageTracker.setEnabled(next);
    return {
      ok: true,
      enabled: next,
      message: next ? "Kullanım öğrenimi açıldı. Veriler yalnızca bu bilgisayarda kalır." : "Kullanım öğrenimi kapatıldı.",
    };
  });
  ipcMain.handle("mog:usage-reset", (event) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    return usageTracker?.reset() ?? { ok: false, message: "Kullanım verisi yok." };
  });
  ipcMain.handle("mog:games-list", (event, query) => {
    if (!trustedSender(event)) return { ok: false, games: [] };
    if (!localIndexer) return { ok: false, games: [] };
    const games = query ? localIndexer.findGame(String(query).slice(0, 80), 12) : localIndexer.installedGames();
    return { ok: true, games: games.map((game) => ({ name: game.name, source: game.source, id: game.id })) };
  });
  ipcMain.handle("mog:open-game", async (event, name) => {
    if (!trustedSender(event)) return { ok: false, message: "Yetkisiz çağrı reddedildi." };
    if (!localIndexer) return { ok: false, message: "Oyun dizini hazır değil." };
    return localIndexer.openGame(String(name || "").slice(0, 80));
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
  ipcMain.handle("mog:index-deep-search", (event, query, limit) => {
    if (!trustedSender(event) || !localIndexer) {
      return { ok: false, message: "Yerel indeks kullanılamıyor.", results: [], total: 0 };
    }
    return localIndexer.deepSearch(String(query || ""), Number(limit) || 24);
  });
  ipcMain.handle("mog:index-drives", (event) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, drives: [] };
    return { ok: true, drives: localIndexer.drives() };
  });
  ipcMain.handle("mog:index-create-folder", (event, parent, name) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.createFolder(String(parent || ""), String(name || ""));
  });
  ipcMain.handle("mog:index-write-file", (event, parent, name, content) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.writeTextFile(String(parent || ""), String(name || ""), String(content || ""));
  });
  ipcMain.handle("mog:index-copy", (event, source, destination) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.copy(String(source || ""), String(destination || ""));
  });
  ipcMain.handle("mog:index-rename", (event, target, name) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.rename(String(target || ""), String(name || ""));
  });
  ipcMain.handle("mog:index-install", (event, spec) => {
    if (!trustedSender(event) || !localIndexer) return { ok: false, message: "Yerel indeks kullanılamıyor." };
    return localIndexer.install(String(spec || "").slice(0, 180));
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

/* winget bridge: fixed argv, no shell, validated single token from the indexer.
 * Installations run detached and are reported as "started" — winget itself
 * shows progress in its own window/history. */
function installPackageViaWinget(name) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve({ ok: false, message: "Program kurma Windows'ta kullanılabilir." });
      return;
    }
    let settled = false;
    const finish = (result) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    try {
      const probe = spawnSync("where", ["winget"], { windowsHide: true, timeout: 8000, encoding: "utf8" });
      if (probe.status !== 0) {
        finish({
          ok: false,
          message: "winget bulunamadı. Microsoft Store'dan “Uygulama Yükleyici”ni kurup tekrar dene.",
        });
        return;
      }
      const child = spawn(
        "winget",
        [
          "install",
          "--name",
          name,
          "--silent",
          "--accept-package-agreements",
          "--accept-source-agreements",
          "--disable-interactivity",
        ],
        { windowsHide: true, stdio: "ignore", shell: false, detached: true }
      );
      child.once("error", (error) => finish({ ok: false, message: `winget başlatılamadı: ${error.message}` }));
      child.once("spawn", () => {
        child.unref();
        finish({
          ok: true,
          message: `${name} için winget kurulumu arka planda başlatıldı. Bitince Başlat menüsünde görünür.`,
        });
      });
    } catch (error) {
      finish({ ok: false, message: `Kurulum başlatılamadı: ${String(error?.message || error).slice(0, 120)}` });
    }
  });
}

async function bootstrap() {
  hiddenLaunch = process.argv.includes("--hidden");
  logStartup("boot", `v${app.getVersion()} · packaged=${app.isPackaged} · hidden=${hiddenLaunch} · pid=${process.pid}`);
  createSplash();
  // The main window now gets the same audio-only permission policy as the
  // background voice worker. This is the fix for "microphone never opens".
  allowAudioPermissions(session.defaultSession);
  try {
    initDatabase();
    logStartup("database", dbBackend);
  } catch (error) {
    logStartup("database-error", error.message);
  }
  setPlatformHelpers({
    openPath: (target) => shell.openPath(target),
    showItemInFolder: (target) => shell.showItemInFolder(target),
    trashItem: (target) => shell.trashItem(target),
    openExternal: (target) => shell.openExternal(target),
    installPackage: installPackageViaWinget,
  });
  try {
    usageTracker = new UsageTracker({
      userDataDir: app.getPath("userData"),
      enabled: readPrefs().usageLearning === true,
    });
    if (usageTracker.enabled) usageTracker.start();
    logStartup("usage", usageTracker.enabled ? "açık" : "kapalı");
  } catch (error) {
    logStartup("usage-error", error.message);
    usageTracker = null;
  }
  try {
    localIndexer = new LocalIndexer({
      userDataDir: app.getPath("userData"),
      onStatus: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("mog:index-status", status);
        }
      },
    });
    logStartup("indexer", `enabled=${localIndexer.status().enabled}`);
  } catch (error) {
    logStartup("indexer-error", error.message);
    localIndexer = null;
  }
  registerIpc();

  const rendererDir = resolveRendererDir();
  const localMode = !isDev && Boolean(rendererDir);
  logStartup("renderer", rendererDir || "bulunamadı");
  if (localMode) {
    try {
      const started = await Promise.race([
        startLocalServer({
          rendererDir,
          userDataDir: app.getPath("userData"),
          electron: { app, shell, safeStorage, dialog },
          indexer: localIndexer,
          micGet: micEnabledPref,
          micSet: applyMicEnabled,
          usage: usageTracker,
          usageSet: (enabled) => {
            writePrefs({ usageLearning: Boolean(enabled) });
            usageTracker?.setEnabled(Boolean(enabled));
            return usageTracker?.status() ?? { enabled: Boolean(enabled) };
          },
          allowedOrigins: String(process.env.MOG_ALLOWED_ORIGINS || "")
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean),
        }),
        new Promise((resolve) => setTimeout(() => resolve(null), 20000)),
      ]);
      localService = started || null;
      logStartup("local-service", localService ? localService.origin : "zaman aşımı/başlatılamadı");
    } catch (error) {
      logStartup("local-service-error", error.message);
      localService = null;
    }

    // Tarayıcıyı açmadan önce servisin gerçekten yanıt verdiğini doğrula.
    if (localService) {
      let healthy = false;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        try {
          const response = await fetch(`${localService.origin}/api/health`, {
            signal: AbortSignal.timeout(1500),
          });
          if (response.ok) {
            const payload = await response.json().catch(() => ({}));
            if (payload && payload.mog) {
              healthy = true;
              break;
            }
          }
        } catch {
          /* service still starting */
        }
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
      if (!healthy) {
        logStartup("local-service-health", "yanıt yok; gömülü pencereye geçiliyor");
        try {
          await localService.close();
        } catch {
          /* noop */
        }
        localService = null;
      }
    }
  }

  if (localService) {
    // Standalone desktop experience: open the embedded Electron window.
    // No browser tab is opened unless the user explicitly asks from the tray.
    if (!hiddenLaunch) {
      closeSplash();
      createWindow({ worker: false });
      logStartup("window", "masaüstü penceresi açılıyor");
    } else {
      closeSplash();
    }
    if (readPrefs().backgroundVoice && micEnabledPref()) startVoiceWorker();
    if (localIndexer && localIndexer.status().enabled && localIndexer.status().lastScan && localIndexer.status().indexed > 0) {
      localIndexer.startWatchers();
    }
  } else {
    closeSplash();
    logStartup("fallback", "yerel servis yok; gömülü pencere açılıyor");
    if (!rendererDir && !isDev) {
      createFallbackWindow(
        "Kurulum eksik",
        "Paket içinde resources/renderer/index.html bulunamadı.\nMOG AI kurulumunu onarın."
      );
    } else {
      createWindow();
    }
  }

  try {
    createTray();
    logStartup("tray", "hazır");
  } catch (error) {
    logStartup("tray-error", error.message);
  }
  try {
    globalShortcut.register("CommandOrControl+Shift+M", () => toggleMic());
    globalShortcut.register("CommandOrControl+Shift+Space", () => {
      if (localService) {
        void showMog();
        return;
      }
      if (!mainWindow) {
        createWindow();
        return;
      }
      if (mainWindow.isVisible()) mainWindow.hide();
      else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch (error) {
    logStartup("shortcut-error", error.message);
  }

  app.on("activate", () => {
    if (localService) void showMog();
    else if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow?.show();
  });

  // Görünür geri bildirim garantisi: 25 saniye sonra hâlâ ne pencere ne
  // servis açıldıysa sessiz kalmak yerine hata penceresi göster.
  setTimeout(() => {
    if (!isQuitting && !mainWindow && !localService) {
      createFallbackWindow(
        "MOG AI açılamadı",
        `Yerel servis ve arayüz başlatılamadı.\nGünlük: ${startupLogFile()}`
      );
    }
  }, 25000);

  logStartup("ready", `tray=${Boolean(tray)} window=${Boolean(mainWindow)} service=${localService?.origin || "kapalı"}`);
}

if (singleInstance) {
app.whenReady().then(bootstrap).catch((error) => {
  closeSplash();
  showStartupError("MOG AI başlatılamadı", error);
  createFallbackWindow("MOG AI başlatılamadı", error instanceof Error ? error.stack || error.message : String(error));
  try {
    createTray();
  } catch {
    /* tray is best-effort */
  }
});
}
app.on("second-instance", () => {
  logStartup("second-instance", "açık örnek öne getiriliyor");
  if (localService) {
    void showMog();
    return;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  createWindow();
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
