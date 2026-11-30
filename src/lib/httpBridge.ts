/* MOG AI — browser bridge to the loopback desktop service.
 *
 * The installed Windows app serves the exact same UI from http://127.0.0.1.
 * In that origin, this module installs a `window.mogAPI`-compatible bridge
 * backed by authenticated HTTP calls. The Render deployment has no local
 * service, so it keeps the honest browser-only feature set.
 */
import type {
  BridgeResult,
  ChatMessage,
  IndexQueryResult,
  LocalIndexEntry,
  LocalIndexStatus,
  MemoryItem,
  MogBridge,
  SystemStats,
  GameEntry,
  SttResult,
  UsageReport,
} from "@/lib/mog";

const MOG_LOCAL_PORT = 47821;

async function jsonFetch<T>(
  base: string,
  token: string,
  path: string,
  init?: RequestInit,
  timeout = 30_000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-MOG-Token": token,
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
      credentials: "omit",
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return { ok: false, message: `Yerel servis ${response.status}: ${detail.slice(0, 180)}` } as T;
    }
    return (await response.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

function localBase(): string | null {
  if (typeof window === "undefined") return null;
  const hostname = window.location.hostname;
  const isLoopback = hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
  if (!isLoopback) return null;
  return window.location.origin;
}

declare global {
  interface Window {
    __MOG_LOCAL_TOKEN__?: string;
  }
}

async function readToken(_base: string): Promise<string> {
  // The local server injects a per-run token directly into the served HTML.
  // It never appears in the URL and is not persisted to storage.
  const token = window.__MOG_LOCAL_TOKEN__;
  if (!token || token.length < 32) throw new Error("token");
  return token;
}

function createHttpBridge(base: string, token: string): MogBridge {
  const call = <T>(path: string, init?: RequestInit, timeout?: number) =>
    jsonFetch<T>(base, token, path, init, timeout);
  const post = <T>(path: string, body: unknown, timeout?: number) =>
    call<T>(path, { method: "POST", body: JSON.stringify(body) }, timeout);
  const listeners = {
    mic: new Set<() => void>(),
    micState: new Set<(enabled: boolean) => void>(),
    panel: new Set<() => void>(),
    settings: new Set<() => void>(),
    index: new Set<(status: LocalIndexStatus) => void>(),
  };

  // Server-sent events keep tray actions and index changes in sync without
  // polling. A fetch stream is used instead of EventSource so the per-run
  // token stays in a header and never appears in a URL.
  let eventAbort: AbortController | null = null;
  let reconnectTimer = 0;
  const dispatchEvent = (eventName: string, data: string) => {
    if (eventName === "mic-toggle") listeners.mic.forEach((fn) => fn());
    else if (eventName === "mic-state") {
      try {
        const state = JSON.parse(data) as { enabled?: boolean };
        listeners.micState.forEach((fn) => fn(Boolean(state.enabled)));
      } catch {
        /* ignore malformed event */
      }
    } else if (eventName === "panel-toggle") listeners.panel.forEach((fn) => fn());
    else if (eventName === "show-settings") listeners.settings.forEach((fn) => fn());
    else if (eventName === "index-status") {
      try {
        const status = JSON.parse(data) as LocalIndexStatus;
        listeners.index.forEach((fn) => fn(status));
      } catch {
        /* ignore malformed event */
      }
    }
  };
  const ensureEvents = () => {
    if (eventAbort || typeof fetch !== "function") return;
    const controller = new AbortController();
    eventAbort = controller;
    void (async () => {
      try {
        const response = await fetch(`${base}/api/events`, {
          headers: { Accept: "text/event-stream", "X-MOG-Token": token },
          signal: controller.signal,
          credentials: "omit",
          cache: "no-store",
        });
        if (!response.ok || !response.body) throw new Error("events");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const lines = frame.split(/\r?\n/);
            const eventName = lines.find((line) => line.startsWith("event:"))?.slice(6).trim() || "message";
            const data = lines
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trimStart())
              .join("\n");
            if (data) dispatchEvent(eventName, data);
          }
        }
      } catch {
        /* reconnect below */
      } finally {
        if (eventAbort === controller) eventAbort = null;
        if (!controller.signal.aborted) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = window.setTimeout(ensureEvents, 2500);
        }
      }
    })();
  };

  const bridge: MogBridge = {
    version: "3.3.0",
    isDesktop: true,
    transport: "local-http",

    openApp: (appId) => post<BridgeResult>("/api/open-app", { appId }),
    openAppByName: (name) => post<BridgeResult & { name?: string; path?: string }>("/api/open-app-name", { name }),
    listInstalledApps: (query) =>
      call<{ ok: boolean; apps: Array<{ name: string; path: string }> }>(
        `/api/apps${query ? `?q=${encodeURIComponent(query)}` : ""}`
      ),
    getMicEnabled: () => call<{ ok: boolean; enabled: boolean }>("/api/mic"),
    setMicEnabled: (enabled) => post<BridgeResult & { enabled?: boolean }>("/api/mic", { enabled }),
    togglePanel: () => post<BridgeResult>("/api/panel-toggle", {}),
    openPath: (targetPath) => post<BridgeResult>("/api/open-path", { path: targetPath }),
    openUrl: (url) => post<BridgeResult>("/api/open-url", { url }),
    setVolume: (level) => post<BridgeResult>("/api/volume", { level }),
    getSystemStats: () => call<SystemStats>("/api/stats"),
    setAlwaysOnTop: () =>
      Promise.resolve({
        ok: true,
        message: "Bu arayüz tarayıcıda açık; pencere sabitleme tarayıcı tarafından yönetilir.",
      }),

    saveApiKey: (key) => post<BridgeResult>("/api/secrets/ai-key", { value: key }),
    loadApiKey: async () => {
      const result = await call<{ value?: string }>("/api/secrets/ai-key");
      return result.value ?? "";
    },
    deleteApiKey: () => post<BridgeResult>("/api/secrets/ai-key", { value: null }),
    saveSecret: (name, value) => post<BridgeResult>(`/api/secrets/${encodeURIComponent(name)}`, { value }),
    loadSecret: async (name) => {
      const result = await call<{ value?: string }>(`/api/secrets/${encodeURIComponent(name)}`);
      return result.value ?? "";
    },
    deleteSecret: (name) => post<BridgeResult>(`/api/secrets/${encodeURIComponent(name)}`, { value: null }),

    loadMemory: () => call<{ memories: MemoryItem[]; chat: ChatMessage[] }>("/api/memory"),
    saveMemories: (items) => post<BridgeResult>("/api/memory/memories", { items }),
    saveChat: (items) => post<BridgeResult>("/api/memory/chat", { items }),
    clearMemory: () => call<BridgeResult>("/api/memory", { method: "DELETE" }),

    synthesizeSpeech: (text, voice, options) => post<{ ok: boolean; message?: string; audio?: string; mime?: string }>("/api/tts", { text, voice, rate: options?.rate, pitch: options?.pitch }, 45_000),

    listModels: (payload) =>
      post<{ ok: boolean; status?: number; models?: Array<{ id: string }>; message?: string }>("/api/ai/models", payload, 25_000),

    streamChat: (payload, onEvent) => {
      const controller = new AbortController();
      void (async () => {
        try {
          const response = await fetch(`${base}/api/ai/stream`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-MOG-Token": token, Accept: "text/event-stream" },
            body: JSON.stringify(payload),
            signal: controller.signal,
            credentials: "omit",
          });
          if (!response.ok || !response.body) {
            const detail = await response.text().catch(() => "");
            onEvent({ type: "error", status: response.status, detail: detail.slice(0, 400) });
            return;
          }
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let finished = false;
          while (!finished) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (!line.startsWith("data:")) continue;
              const raw = line.slice(5).trim();
              if (!raw) continue;
              try {
                const event = JSON.parse(raw) as { type: string; text?: string; status?: number; detail?: string };
                onEvent({
                  type: event.type === "reasoning" ? "reasoning" : event.type === "done" ? "done" : event.type === "error" ? "error" : "delta",
                  text: event.text,
                  status: event.status,
                  detail: event.detail,
                });
                if (event.type === "done" || event.type === "error") finished = true;
              } catch {
                /* ignore partial frames */
              }
            }
          }
        } catch (error) {
          if (!(error instanceof DOMException && error.name === "AbortError")) {
            onEvent({ type: "error", detail: "Yerel AI köprüsüne ulaşılamadı." });
          }
        }
      })();
      return () => controller.abort();
    },

    onMicToggle: (callback) => {
      ensureEvents();
      listeners.mic.add(callback);
      return () => listeners.mic.delete(callback);
    },
    onMicState: (callback) => {
      ensureEvents();
      listeners.micState.add(callback);
      return () => listeners.micState.delete(callback);
    },
    onPanelToggle: (callback) => {
      ensureEvents();
      listeners.panel.add(callback);
      return () => listeners.panel.delete(callback);
    },
    onShowSettings: (callback) => {
      ensureEvents();
      listeners.settings.add(callback);
      return () => listeners.settings.delete(callback);
    },
    onIndexStatus: (callback) => {
      ensureEvents();
      listeners.index.add(callback);
      void call<LocalIndexStatus>("/api/index/status").then((status) => callback(status)).catch(() => undefined);
      return () => listeners.index.delete(callback);
    },

    indexStatus: () => call<LocalIndexStatus>("/api/index/status"),
    indexConfigure: (config) => post<LocalIndexStatus>("/api/index/configure", config),
    indexScan: () => post<LocalIndexStatus>("/api/index/scan", {}, 120_000),
    indexStop: () => post<BridgeResult>("/api/index/stop", {}),
    indexSearch: (query, limit) =>
      call<IndexQueryResult>(`/api/index/search?q=${encodeURIComponent(query)}&limit=${Number(limit) || 24}`),
    indexOpen: (targetPath) => post<BridgeResult>("/api/index/open", { path: targetPath }),
    indexReveal: (targetPath) => post<BridgeResult>("/api/index/reveal", { path: targetPath }),
    indexTrash: (targetPath) => post<BridgeResult>("/api/index/trash", { path: targetPath }),
    indexMove: (sourcePath, destinationDir) =>
      post<BridgeResult>("/api/index/move", { source: sourcePath, destination: destinationDir }),
    indexDeepSearch: (query, limit) =>
      call<IndexQueryResult & { deep?: boolean; examined?: number }>(
        `/api/index/deep-search?q=${encodeURIComponent(query)}&limit=${Number(limit) || 24}`,
        undefined,
        20_000
      ),
    indexDrives: () => call<{ ok: boolean; drives: Array<{ path: string; indexed: boolean }> }>("/api/index/drives"),
    indexCreateFolder: (parentDir, name) =>
      post<BridgeResult & { path?: string }>("/api/index/create-folder", { parent: parentDir, name }),
    indexWriteFile: (parentDir, name, content) =>
      post<BridgeResult & { path?: string }>("/api/index/write-file", { parent: parentDir, name, content }),
    indexCopy: (sourcePath, destinationDir) =>
      post<BridgeResult & { path?: string }>("/api/index/copy", { source: sourcePath, destination: destinationDir }),
    indexRename: (targetPath, name) =>
      post<BridgeResult & { path?: string }>("/api/index/rename", { path: targetPath, name }),
    indexInstall: (spec) => post<BridgeResult>("/api/index/install", { spec }, 30_000),
    indexPickRoots: () => post<{ ok: boolean; paths: string[]; message?: string }>("/api/index/pick-roots", {}, 120_000),

    getAutoStart: () => call<{ ok: boolean; enabled: boolean; supported: boolean; message?: string }>("/api/autostart"),
    setAutoStart: (enabled) => post<BridgeResult & { enabled?: boolean }>("/api/autostart", { enabled }),

    transcribeAudio: (payload) => post<SttResult>("/api/stt", payload, 45_000),

    getUsageInsights: async () => {
      const report = await call<UsageReport & { ok?: boolean; message?: string }>("/api/usage");
      return report.ok === false
        ? { enabled: false, insights: [], note: report.message ?? "Kullanım öğrenimi masaüstü uygulamasında çalışır." }
        : { ...report, insights: Array.isArray(report.insights) ? report.insights : [] };
    },
    setUsageLearning: (enabled) => post<BridgeResult & { enabled?: boolean }>("/api/usage/configure", { enabled }),
    resetUsage: () => call<BridgeResult>("/api/usage", { method: "DELETE" }),

    listGames: (query) =>
      call<{ ok: boolean; games: GameEntry[] }>(`/api/games${query ? `?q=${encodeURIComponent(query)}` : ""}`),
    openGame: (name) => post<BridgeResult & { name?: string; source?: string }>("/api/open-game", { name }),
  };

  // Touch the index endpoint once so the server starts its watchers.
  void bridge.indexStatus?.().catch(() => undefined);
  return bridge;
}

export type BridgeTransport = "electron" | "local-http" | "remote";

export async function installMogBridge(): Promise<BridgeTransport> {
  if (typeof window === "undefined") return "remote";
  if (window.mogAPI?.isDesktop) return "electron";
  const base = localBase();
  if (!base) return "remote";
  try {
    const health = await fetch(`${base}/api/health`, { cache: "no-store", credentials: "omit" });
    if (!health.ok) return "remote";
    const info = (await health.json()) as { mog?: boolean; port?: number };
    if (!info.mog) return "remote";
    const token = await readToken(base);
    window.mogAPI = createHttpBridge(base, token);
    return "local-http";
  } catch {
    return "remote";
  }
}

export const MOG_DEFAULT_LOCAL_PORT = MOG_LOCAL_PORT;
export type { LocalIndexEntry };
