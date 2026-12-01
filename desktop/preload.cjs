/* MOG AI — secure preload bridge.
 * Only fixed, named IPC channels are exposed to the renderer.
 * No Node.js APIs, no filesystem or shell access leaks into the web layer.
 */
const { contextBridge, ipcRenderer } = require("electron");

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld("mogAPI", {
  version: "3.3.0",
  isDesktop: true,
  transport: "electron",

  // validated desktop actions
  openApp: (appId) => invoke("mog:open-app", String(appId)),
  openAppByName: (name) => invoke("mog:open-app-name", String(name)),
  listInstalledApps: (query) => invoke("mog:apps-list", query ? String(query) : ""),
  openPath: (targetPath) => invoke("mog:open-path", String(targetPath)),
  openUrl: (url) => invoke("mog:open-url", String(url)),
  setVolume: (level) => invoke("mog:set-volume", Number(level)),
  getSystemStats: () => invoke("mog:stats"),
  setAlwaysOnTop: (pinned) => invoke("mog:set-always-on-top", Boolean(pinned)),

  // microphone kill-switch + assistant panel, shared with the tray
  getMicEnabled: () => invoke("mog:mic-get"),
  setMicEnabled: (enabled) => invoke("mog:mic-set", Boolean(enabled)),
  togglePanel: () => invoke("mog:panel-toggle"),

  // Local file index (metadata only, allow-listed roots)
  indexStatus: () => invoke("mog:index-status"),
  indexConfigure: (config) => invoke("mog:index-configure", config),
  indexScan: (force) => invoke("mog:index-scan", Boolean(force)),
  indexStop: () => invoke("mog:index-stop"),
  indexSearch: (query, limit) => invoke("mog:index-search", String(query), Number(limit) || 24),
  indexOpen: (targetPath) => invoke("mog:index-open", String(targetPath)),
  indexReveal: (targetPath) => invoke("mog:index-reveal", String(targetPath)),
  indexTrash: (targetPath) => invoke("mog:index-trash", String(targetPath)),
  indexMove: (sourcePath, destinationDir) => invoke("mog:index-move", String(sourcePath), String(destinationDir)),
  indexDeepSearch: (query, limit) => invoke("mog:index-deep-search", String(query), Number(limit) || 24),
  indexDrives: () => invoke("mog:index-drives"),
  indexCreateFolder: (parentDir, name) => invoke("mog:index-create-folder", String(parentDir), String(name)),
  indexWriteFile: (parentDir, name, content) => invoke("mog:index-write-file", String(parentDir), String(name), String(content)),
  indexCopy: (sourcePath, destinationDir) => invoke("mog:index-copy", String(sourcePath), String(destinationDir)),
  indexRename: (targetPath, name) => invoke("mog:index-rename", String(targetPath), String(name)),
  indexInstall: (spec) => invoke("mog:index-install", String(spec)),
  indexPickRoots: () => invoke("mog:index-pick-roots"),
  onIndexStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("mog:index-status", listener);
    return () => ipcRenderer.removeListener("mog:index-status", listener);
  },

  // Windows auto-start / tray lifecycle
  getAutoStart: () => invoke("mog:autostart-get"),
  setAutoStart: (enabled) => invoke("mog:autostart-set", Boolean(enabled)),

  // secrets (Windows DPAPI / Chromium safeStorage in the main process)
  saveApiKey: (key) => invoke("mog:key-save", String(key)),
  loadApiKey: () => invoke("mog:key-load"),
  deleteApiKey: () => invoke("mog:key-delete"),
  saveSecret: (name, value) => invoke("mog:secret-save", String(name), String(value)),
  loadSecret: (name) => invoke("mog:secret-load", String(name)),
  deleteSecret: (name) => invoke("mog:secret-delete", String(name)),

  // neural speech: Edge TTS synthesized inside the Electron main process
  synthesizeSpeech: (text, voice, options) => invoke("mog:tts-synthesize", String(text), String(voice || ""), options && typeof options === "object" ? { rate: Number(options.rate) || 1, pitch: Number(options.pitch) || 0.92 } : { rate: 1, pitch: 0.92 }),

  // opt-in speech-to-text (user-provided OpenAI-compatible endpoint)
  transcribeAudio: (payload) =>
    invoke("mog:stt-transcribe", {
      baseUrl: String(payload?.baseUrl || ""),
      apiKey: String(payload?.apiKey || ""),
      model: String(payload?.model || ""),
      language: String(payload?.language || ""),
      mime: String(payload?.mime || "audio/webm"),
      audio: String(payload?.audio || ""),
    }),

  // local, opt-in usage insights (never leaves the machine)
  getUsageInsights: (limit) => invoke("mog:usage-get", Number(limit) || 20),
  setUsageLearning: (enabled) => invoke("mog:usage-configure", Boolean(enabled)),
  resetUsage: () => invoke("mog:usage-reset"),

  // installed Steam/Epic games discovered from local launcher manifests
  listGames: (query) => invoke("mog:games-list", query ? String(query) : ""),
  openGame: (name) => invoke("mog:open-game", String(name)),

  // Model discovery through the local/Electron bridge (no browser CORS)
  listModels: (payload) => invoke("mog:ai-models", payload),

  // CORS-free OpenAI-compatible streaming through the main process
  streamChat: (payload, onEvent) => {
    const id = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const listener = (_event, message) => {
      if (!message || message.id !== id) return;
      if (message.type === "done" || message.type === "error") {
        ipcRenderer.removeListener("mog:ai-event", listener);
      }
      try {
        onEvent({
          type: message.type,
          text: message.text,
          status: message.status,
          detail: message.detail,
        });
      } catch (error) {
        console.error("MOG AI event handler failed:", error?.message);
      }
    };
    ipcRenderer.on("mog:ai-event", listener);
    ipcRenderer.send("mog:ai-stream", {
      id,
      url: String(payload?.url || ""),
      headers: payload?.headers && typeof payload.headers === "object" ? payload.headers : {},
      body: String(payload?.body || ""),
    });
    return () => {
      ipcRenderer.removeListener("mog:ai-event", listener);
      ipcRenderer.send("mog:ai-cancel", { id });
    };
  },

  // SQLite persistence (better-sqlite3 in the main process)
  loadMemory: () => invoke("mog:memory-load"),
  saveMemories: (items) => invoke("mog:memory-save-memories", items),
  saveChat: (items) => invoke("mog:memory-save-chat", items),
  clearMemory: () => invoke("mog:memory-clear"),

  // main-process events
  onMicToggle: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("mog:mic-toggle", listener);
    return () => ipcRenderer.removeListener("mog:mic-toggle", listener);
  },
  onMicState: (callback) => {
    const listener = (_event, state) => callback(Boolean(state?.enabled));
    ipcRenderer.on("mog:mic-state", listener);
    return () => ipcRenderer.removeListener("mog:mic-state", listener);
  },
  onPanelToggle: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("mog:panel-toggle", listener);
    return () => ipcRenderer.removeListener("mog:panel-toggle", listener);
  },
  onShowSettings: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("mog:show-settings", listener);
    return () => ipcRenderer.removeListener("mog:show-settings", listener);
  },
});
