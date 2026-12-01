import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  APP_CATALOG,
  DEFAULT_SETTINGS,
  PROVIDERS,
  STORAGE,
  type ActivityItem,
  type AppDefinition,
  type BridgeResult,
  type ChatMessage,
  type IndexQueryResult,
  type Language,
  type LocalIndexEntry,
  type LocalIndexStatus,
  type MemoryCategory,
  type MemoryItem,
  type ProviderId,
  type Settings,
  type Source,
  type SystemStats,
  type TabId,
  createWelcomeMessage,
  extractMemory,
  isBridgeAvailable,
  loadJSON,
  matchLocalIntent,
  providerState,
  saveJSON,
  stripForSpeech,
  uid,
} from "@/lib/mog";
import { AIClientError, streamChatCompletion, synthesizeResearch } from "@/lib/ai";
import { extractiveBriefing, fetchSources } from "@/lib/research";
import { useVoice, type VoiceController } from "@/hooks/useVoice";

const LOCAL_KEY_STORE = "mog.key.local.v1";
const SESSION_KEY_STORE = "mog.key.session.v1";
const TTS_LOCAL_KEY_STORE = "mog.tts.local.v1";
const TTS_SESSION_KEY_STORE = "mog.tts.session.v1";
const STT_LOCAL_KEY_STORE = "mog.stt.local.v1";
const STT_SESSION_KEY_STORE = "mog.stt.session.v1";
const HEADERS_SESSION_STORE = "mog.headers.session.v1";

export interface ResearchViewState {
  query: string;
  answer: string;
  sources: Source[];
  status: "idle" | "loading" | "done" | "error";
  notice?: string;
  aiUsed?: boolean;
  error?: string;
}

export interface ApprovalRequest {
  title: string;
  detail: string;
  risk: "medium" | "high";
  confirmLabel: string;
  run: () => Promise<BridgeResult>;
}

interface Toast {
  message: string;
  tone: "info" | "success" | "error";
}

interface MogContextValue {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  setProvider: (provider: ProviderId) => void;
  toggleAlwaysOnTop: () => Promise<void>;
  chat: ChatMessage[];
  thinking: boolean;
  sendMessage: (text: string) => Promise<void>;
  clearChat: () => void;
  memories: MemoryItem[];
  addMemory: (text: string, category?: MemoryCategory) => void;
  updateMemory: (id: string, text: string) => void;
  removeMemory: (id: string) => void;
  togglePinMemory: (id: string) => void;
  clearMemories: () => void;
  activity: ActivityItem[];
  tab: TabId;
  setTab: (tab: TabId) => void;
  voice: VoiceController;
  bridge: boolean;
  stats: SystemStats | null;
  statsError: string;
  online: boolean;
  research: ResearchViewState;
  runResearch: (query: string) => Promise<ResearchViewState>;
  resetResearch: () => void;
  openApp: (app: AppDefinition) => Promise<BridgeResult>;
  openUrl: (url: string, label?: string) => Promise<BridgeResult>;
  proposeVolume: (level: number) => void;
  proposePath: (path: string) => void;
  approval: ApprovalRequest | null;
  approveAction: () => Promise<void>;
  cancelApproval: () => void;
  notify: (message: string, tone?: Toast["tone"]) => void;
  toast: Toast | null;
  resetAll: () => void;
  providerStatus: ReturnType<typeof providerState>;
  connection: "unknown" | "verified" | "failed";
  reportConnection: (ok: boolean) => void;
  indexInfo: LocalIndexStatus | null;
  indexBusy: boolean;
  indexError: string;
  scanIndex: () => Promise<LocalIndexStatus | null>;
  stopIndexScan: () => Promise<void>;
  configureIndex: (patch: Partial<Settings>) => Promise<LocalIndexStatus | null>;
  chooseIndexRoots: () => Promise<void>;
  searchIndex: (query: string, limit?: number) => Promise<IndexQueryResult>;
  openIndexed: (entry: LocalIndexEntry) => Promise<BridgeResult>;
  revealIndexed: (entry: LocalIndexEntry) => Promise<BridgeResult>;
  proposeIndexTrash: (entry: LocalIndexEntry) => void;
  proposeIndexMove: (entry: LocalIndexEntry, destination: string) => void;
  proposeIndexCreateFolder: (name: string) => void;
  proposeIndexWriteFile: (name: string, content: string) => void;
  proposeIndexCopy: (entry: LocalIndexEntry, destination: string) => void;
  proposeIndexRename: (entry: LocalIndexEntry, name: string) => void;
  proposeInstallProgram: (spec: string) => void;
  indexAllDrives: () => Promise<void>;
  searchIndexDeep: (query: string, limit?: number) => Promise<IndexQueryResult>;
  toggleAutoLaunch: (enabled: boolean) => Promise<void>;
  setMicEnabled: (enabled: boolean) => Promise<void>;
}

const MogContext = createContext<MogContextValue | null>(null);

function readStoredKey(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY_STORE) ?? localStorage.getItem(LOCAL_KEY_STORE) ?? "";
  } catch {
    return "";
  }
}

function readStoredTtsKey(): string {
  try {
    return sessionStorage.getItem(TTS_SESSION_KEY_STORE) ?? localStorage.getItem(TTS_LOCAL_KEY_STORE) ?? "";
  } catch {
    return "";
  }
}

function readStoredSttKey(): string {
  try {
    return sessionStorage.getItem(STT_SESSION_KEY_STORE) ?? localStorage.getItem(STT_LOCAL_KEY_STORE) ?? "";
  } catch {
    return "";
  }
}

function readStoredHeaders(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(HEADERS_SESSION_STORE);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .filter(([, value]) => typeof value === "string")
        .map(([name, value]) => [name, String(value)])
    );
  } catch {
    return {};
  }
}

function loadInitialSettings(): Settings {
  const stored = loadJSON<Partial<Settings>>(STORAGE.settings, {});
  const provider: ProviderId =
    stored.provider && Object.prototype.hasOwnProperty.call(PROVIDERS, stored.provider)
      ? stored.provider
      : DEFAULT_SETTINGS.provider;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    provider,
    apiKey: readStoredKey(),
    elevenApiKey: readStoredTtsKey(),
    sttApiKey: readStoredSttKey(),
    customHeaders: stored.customHeaders && Object.keys(stored.customHeaders).length
      ? stored.customHeaders
      : readStoredHeaders(),
    ttsEngine: stored.ttsEngine ?? (window.mogAPI?.transport === "local-http" ? "edge" : "system"),
  };
}

export function MogProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadInitialSettings);
  const [chat, setChat] = useState<ChatMessage[]>(() => {
    const stored = loadJSON<ChatMessage[]>(STORAGE.chat, []);
    return Array.isArray(stored) && stored.length ? stored.slice(-100) : [createWelcomeMessage("tr-TR")];
  });
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadJSON<MemoryItem[]>(STORAGE.memory, []));
  const [activity, setActivity] = useState<ActivityItem[]>(() => loadJSON<ActivityItem[]>(STORAGE.activity, []));
  const [tab, setTab] = useState<TabId>("chat");
  const [thinking, setThinking] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [approval, setApproval] = useState<ApprovalRequest | null>(null);
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [statsError, setStatsError] = useState("");
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [bridge] = useState<boolean>(() => isBridgeAvailable());
  const [connection, setConnection] = useState<"unknown" | "verified" | "failed">("unknown");
  const [indexInfo, setIndexInfo] = useState<LocalIndexStatus | null>(null);
  const [indexBusy, setIndexBusy] = useState(false);
  const [indexError, setIndexError] = useState("");
  const [research, setResearch] = useState<ResearchViewState>({
    query: "",
    answer: "",
    sources: [],
    status: "idle",
  });

  const thinkingRef = useRef(false);
  const sendRef = useRef<(text: string) => void>(() => undefined);
  // A new utterance that arrives while MOG is answering is queued instead of
  // being silently dropped, so natural back-and-forth conversation keeps up.
  const queuedMessageRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const memoriesRef = useRef(memories);
  memoriesRef.current = memories;
  const hydratedRef = useRef(false);
  const voiceRef = useRef<VoiceController | null>(null);
  const autoStartAttemptedRef = useRef(false);

  const notify = (message: string, tone: Toast["tone"] = "info") => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  };

  const pushActivity = (label: string, detail?: string, status: ActivityItem["status"] = "info") => {
    setActivity((prev) =>
      [{ id: uid(), label, detail, at: Date.now(), status }, ...prev].slice(0, 24)
    );
  };

  const voice = useVoice({
    settings,
    onTranscript: (text) => {
      void sendRef.current(text);
    },
    onWake: () => {
      pushActivity("Uyandırma sözcüğü algılandı", "Konuşma oturumu açık", "ok");
    },
  });
  voiceRef.current = voice;

  const updateSettings = (patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (patch.provider && patch.provider !== prev.provider) {
        const preset = PROVIDERS[patch.provider];
        if (!patch.baseUrl) next.baseUrl = preset.baseUrl;
        if (!patch.model) next.model = preset.model;
      }
      return next;
    });
  };

  const setProvider = (provider: ProviderId) => {
    const preset = PROVIDERS[provider];
    updateSettings({
      provider,
      baseUrl: preset.baseUrl,
      model: preset.model,
      apiKey: preset.needsKey ? settings.apiKey : "",
    });
  };

  useEffect(() => {
    const { apiKey, elevenApiKey, sttApiKey, customHeaders, ...persisted } = settings;
    saveJSON(STORAGE.settings, {
      ...persisted,
      customHeaders: settings.rememberKey ? customHeaders : {},
    });
    try {
      if (!settings.rememberKey && Object.keys(customHeaders).length) {
        sessionStorage.setItem(HEADERS_SESSION_STORE, JSON.stringify(customHeaders));
      } else {
        sessionStorage.removeItem(HEADERS_SESSION_STORE);
      }
      if (apiKey) {
        if (settings.rememberKey) {
          localStorage.setItem(LOCAL_KEY_STORE, apiKey);
          sessionStorage.removeItem(SESSION_KEY_STORE);
        } else {
          sessionStorage.setItem(SESSION_KEY_STORE, apiKey);
          localStorage.removeItem(LOCAL_KEY_STORE);
        }
      } else {
        localStorage.removeItem(LOCAL_KEY_STORE);
        sessionStorage.removeItem(SESSION_KEY_STORE);
      }
      if (elevenApiKey) {
        if (settings.rememberKey) {
          localStorage.setItem(TTS_LOCAL_KEY_STORE, elevenApiKey);
          sessionStorage.removeItem(TTS_SESSION_KEY_STORE);
        } else {
          sessionStorage.setItem(TTS_SESSION_KEY_STORE, elevenApiKey);
          localStorage.removeItem(TTS_LOCAL_KEY_STORE);
        }
      } else {
        localStorage.removeItem(TTS_LOCAL_KEY_STORE);
        sessionStorage.removeItem(TTS_SESSION_KEY_STORE);
      }
      if (sttApiKey) {
        if (settings.rememberKey) {
          localStorage.setItem(STT_LOCAL_KEY_STORE, sttApiKey);
          sessionStorage.removeItem(STT_SESSION_KEY_STORE);
        } else {
          sessionStorage.setItem(STT_SESSION_KEY_STORE, sttApiKey);
          localStorage.removeItem(STT_LOCAL_KEY_STORE);
        }
      } else {
        localStorage.removeItem(STT_LOCAL_KEY_STORE);
        sessionStorage.removeItem(STT_SESSION_KEY_STORE);
      }
    } catch {
      /* storage can be unavailable in hardened browser contexts */
    }
    if (window.mogAPI?.saveSecret) {
      if (apiKey && settings.rememberKey) {
        void window.mogAPI.saveSecret("ai-key", apiKey).catch(() => undefined);
      } else if (!apiKey) {
        void window.mogAPI.deleteSecret?.("ai-key").catch(() => undefined);
      }
      if (elevenApiKey && settings.rememberKey) {
        void window.mogAPI.saveSecret("tts-key", elevenApiKey).catch(() => undefined);
      } else if (!elevenApiKey) {
        void window.mogAPI.deleteSecret?.("tts-key").catch(() => undefined);
      }
      if (sttApiKey && settings.rememberKey) {
        void window.mogAPI.saveSecret("stt-key", sttApiKey).catch(() => undefined);
      } else if (!sttApiKey) {
        void window.mogAPI.deleteSecret?.("stt-key").catch(() => undefined);
      }
    }
  }, [settings]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    saveJSON(STORAGE.chat, chat.slice(-100));
    if (window.mogAPI?.saveChat) {
      const timer = window.setTimeout(() => {
        void window.mogAPI!.saveChat!(chat.slice(-100)).catch(() => undefined);
      }, 500);
      return () => window.clearTimeout(timer);
    }
  }, [chat]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    saveJSON(STORAGE.memory, memories.slice(0, 80));
    if (window.mogAPI?.saveMemories) {
      const timer = window.setTimeout(() => {
        void window.mogAPI!.saveMemories!(memories.slice(0, 80)).catch(() => undefined);
      }, 400);
      return () => window.clearTimeout(timer);
    }
  }, [memories]);

  useEffect(() => {
    saveJSON(STORAGE.activity, activity.slice(0, 24));
  }, [activity]);

  // Hydrate the secure desktop store once the preload bridge is present.
  useEffect(() => {
    hydratedRef.current = false;
    if (!bridge || !window.mogAPI) {
      hydratedRef.current = true;
      return;
    }
    let active = true;
    const hydrate = async () => {
      try {
        if (window.mogAPI!.loadApiKey) {
          const key = await window.mogAPI!.loadApiKey();
          if (active && key) setSettings((prev) => ({ ...prev, apiKey: key }));
        }
        if (window.mogAPI!.loadSecret) {
          const ttsKey = await window.mogAPI!.loadSecret("tts-key");
          if (active && ttsKey) setSettings((prev) => ({ ...prev, elevenApiKey: ttsKey }));
          const sttKey = await window.mogAPI!.loadSecret("stt-key");
          if (active && sttKey) setSettings((prev) => ({ ...prev, sttApiKey: sttKey }));
        }
        if (window.mogAPI!.loadMemory) {
          const data = await window.mogAPI!.loadMemory();
          if (!active) return;
          if (Array.isArray(data.memories) && data.memories.length) {
            setMemories(data.memories);
            memoriesRef.current = data.memories;
          }
          if (Array.isArray(data.chat) && data.chat.length) {
            setChat(data.chat.slice(-100));
          }
        }
        if (window.mogAPI!.getMicEnabled) {
          const mic = await window.mogAPI!.getMicEnabled();
          if (active && mic.ok && typeof mic.enabled === "boolean") {
            setSettings((prev) => (prev.micEnabled === mic.enabled ? prev : { ...prev, micEnabled: mic.enabled }));
          }
        }
      } catch {
        pushActivity("Masaüstü hafızası okunamadı", "Yerel yedek kullanılıyor", "warn");
      } finally {
        if (active) hydratedRef.current = true;
      }
    };
    void hydrate();

    const offMic = window.mogAPI!.onMicToggle?.(() => {
      voiceRef.current?.toggleListening();
    });
    // Tray / voice-command microphone kill-switch stays in sync with the UI.
    const offMicState = window.mogAPI!.onMicState?.((enabled) => {
      setSettings((prev) => (prev.micEnabled === enabled ? prev : { ...prev, micEnabled: enabled }));
      if (!enabled) voiceRef.current?.stopListening();
    });
    const offPanel = window.mogAPI!.onPanelToggle?.(() => {
      setSettings((prev) => ({ ...prev, panelOpen: !prev.panelOpen }));
    });
    const offSettings = window.mogAPI!.onShowSettings?.(() => {
      setTab("settings");
    });
    return () => {
      active = false;
      offMic?.();
      offMicState?.();
      offPanel?.();
      offSettings?.();
    };
  }, [bridge]);

  // Hard microphone off releases the stream immediately and blocks restarts.
  useEffect(() => {
    if (!settings.micEnabled && voice.listening) voice.stopListening();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.micEnabled]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Changing connection details invalidates a previous real test result.
  useEffect(() => {
    setConnection("unknown");
  }, [
    settings.provider,
    settings.baseUrl,
    settings.model,
    settings.apiKey,
    settings.customHeaders,
    settings.reasoningEffort,
  ]);

  useEffect(() => {
    if (!bridge || !window.mogAPI) return;
    let active = true;
    let timer = 0;
    const load = async () => {
      try {
        const next = await window.mogAPI!.getSystemStats();
        if (active) {
          setStats(next);
          setStatsError("");
        }
      } catch {
        if (active) setStatsError("Masaüstü köprüsü sistem verisini okuyamadı.");
      } finally {
        // Background/game-friendly: poll rarely while the panel is hidden.
        if (active) timer = window.setTimeout(() => void load(), document.hidden ? 45_000 : 10_000);
      }
    };
    void load();
    const onVisibility = () => {
      window.clearTimeout(timer);
      void load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [bridge]);

  // Hands-free activation: start listening once without a button after permission exists.
  // A manual stop never auto-restarts; toggling the microphone off/on resets the attempt.
  useEffect(() => {
    if (!settings.micEnabled) {
      autoStartAttemptedRef.current = false;
      return;
    }
    if (!settings.autoStartListening) {
      autoStartAttemptedRef.current = false;
      return;
    }
    if (voice.listening || autoStartAttemptedRef.current) return;
    autoStartAttemptedRef.current = true;
    if (!voice.supported) {
      // Sessiz kalmak yerine tek seferlik yönlendirme göster.
      notify("Sesli sohbet için Ayarlar → Ses ve mikrofon bölümünden konuşma tanıma motorunu seç.", "info");
      return;
    }
    const timer = window.setTimeout(() => {
      void voice.startListening();
    }, 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.autoStartListening, settings.micEnabled, voice.supported, voice.listening]);

  useEffect(() => {
    if (!navigator.permissions?.query) return;
    let permission: PermissionStatus | null = null;
    let active = true;
    const onChange = () => {
      if (
        active &&
        permission?.state === "granted" &&
        settings.autoStartListening &&
        settings.micEnabled &&
        !voice.listening
      ) {
        autoStartAttemptedRef.current = true;
        void voice.startListening();
      }
    };
    void navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((status) => {
        if (!active) return;
        permission = status;
        status.addEventListener("change", onChange);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      permission?.removeEventListener("change", onChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.autoStartListening, settings.micEnabled, voice.listening, voice.supported]);

  // Configure and hydrate the local metadata index through the desktop bridge.
  useEffect(() => {
    if (!bridge || !window.mogAPI?.indexConfigure) return;
    let active = true;
    const off = window.mogAPI.onIndexStatus?.((status) => {
      if (active) setIndexInfo(status);
    });
    void (async () => {
      try {
        const status = await window.mogAPI!.indexConfigure!({
          enabled: settings.indexEnabled,
          roots: settings.indexRoots,
          exclusions: settings.indexExclusions,
          autoWatch: settings.indexAutoWatch,
          includeHidden: settings.indexIncludeHidden,
          maxFiles: settings.indexMaxFiles,
        });
        if (active) {
          setIndexInfo(status);
          setIndexError("");
        }
      } catch {
        if (active) setIndexError("Yerel indeks yapılandırılamadı.");
      }
    })();
    return () => {
      active = false;
      off?.();
    };
  }, [
    bridge,
    settings.indexEnabled,
    settings.indexRoots,
    settings.indexExclusions,
    settings.indexAutoWatch,
    settings.indexIncludeHidden,
    settings.indexMaxFiles,
  ]);

  useEffect(() => {
    if (!bridge || !window.mogAPI?.getAutoStart) return;
    let active = true;
    void window.mogAPI
      .getAutoStart()
      .then((result) => {
        if (!active || !result.ok) return;
        setSettings((prev) => (prev.autoLaunch === result.enabled ? prev : { ...prev, autoLaunch: result.enabled }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [bridge]);

  const addMemory = (text: string, category: MemoryCategory = "note") => {
    const clean = text.trim().slice(0, 200);
    if (!clean) return;
    setMemories((prev) => {
      const normalized = clean.toLocaleLowerCase("tr-TR");
      if (prev.some((m) => m.text.toLocaleLowerCase("tr-TR") === normalized)) return prev;
      return [{ id: uid(), text: clean, category, at: Date.now() }, ...prev].slice(0, 80);
    });
  };

  const removeMemory = (id: string) => setMemories((prev) => prev.filter((m) => m.id !== id));

  const updateMemory = (id: string, text: string) => {
    const clean = text.trim().slice(0, 200);
    if (!clean) return;
    setMemories((prev) =>
      prev.map((memory) => (memory.id === id ? { ...memory, text: clean, at: Date.now() } : memory))
    );
    notify("Hafıza kaydı güncellendi.", "success");
  };

  const togglePinMemory = (id: string) =>
    setMemories((prev) =>
      prev
        .map((m) => (m.id === id ? { ...m, pinned: !m.pinned } : m))
        .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
    );

  const clearMemories = () => {
    setMemories([]);
    notify("Tüm hafıza kayıtları silindi.", "success");
    pushActivity("Hafıza temizlendi", "80 kayıt sınırı", "ok");
  };

  const clearChat = () => {
    setChat([createWelcomeMessage(settings.language)]);
    notify("Konuşma geçmişi temizlendi.", "success");
  };

  const openUrl = async (url: string, label?: string): Promise<BridgeResult> => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return { ok: false, message: "Geçersiz adres. Yalnızca http veya https bağlantıları açılabilir." };
    }
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return { ok: false, message: "Güvenlik: yalnızca http/https adresleri açılabilir." };
    }
    if (window.mogAPI?.isDesktop) {
      try {
        const result = await window.mogAPI.openUrl(parsed.toString());
        pushActivity("Bağlantı açıldı", label ?? parsed.hostname, result.ok ? "ok" : "error");
        return result;
      } catch {
        return { ok: false, message: "Masaüstü köprüsü adresi açamadı." };
      }
    }
    const opened = window.open(parsed.toString(), "_blank", "noopener,noreferrer");
    const ok = Boolean(opened);
    pushActivity(ok ? "Bağlantı açıldı" : "Bağlantı engellendi", label ?? parsed.hostname, ok ? "ok" : "warn");
    return {
      ok,
      message: ok
        ? `${label ?? parsed.hostname} yeni sekmede açıldı.`
        : "Tarayıcı yeni sekmeyi engelledi. Açılır pencerelere izin verip tekrar dene.",
    };
  };

  const openInstalledApp = async (name: string): Promise<BridgeResult> => {
    // "spotifyı" / "spotify'ı" gibi ekli tanımaları uygulama adına indirger.
    const clean = name
      .trim()
      .replace(/['’][\p{L}]+$/u, "")
      .replace(/\s+/g, " ");
    if (!clean) return { ok: false, message: "Uygulama adı boş." };
    if (!window.mogAPI?.openAppByName) {
      return { ok: false, message: "Kurulu uygulamaları adıyla açmak için MOG masaüstü uygulaması gerekir." };
    }
    try {
      const result = await window.mogAPI.openAppByName(clean);
      pushActivity(
        result.ok ? "Uygulama başlatıldı" : "Uygulama bulunamadı",
        result.name ?? clean,
        result.ok ? "ok" : "error"
      );
      if (result.ok) {
        return { ok: true, message: result.message ?? `${result.name ?? clean} başlatıldı.` };
      }
      // "Bulamadım" demeden önce kurulu uygulamalardan öneri topla.
      let suggestions: string[] = [];
      try {
        const listed = await window.mogAPI.listInstalledApps?.(clean);
        suggestions = (listed?.apps ?? []).slice(0, 3).map((app) => app.name);
      } catch {
        suggestions = [];
      }
      const hint = suggestions.length ? ` Bunu mu demek istedin: ${suggestions.join(", ")}?` : "";
      return {
        ok: false,
        message: `${result.message ?? `${clean} bulunamadı.`}${hint}`,
      };
    } catch {
      return { ok: false, message: `${clean} için masaüstü köprüsü yanıt vermedi.` };
    }
  };

  const openApp = async (app: AppDefinition): Promise<BridgeResult> => {
    if (!APP_CATALOG.some((candidate) => candidate.id === app.id)) {
      return { ok: false, message: "Bu uygulama izinli katalogda değil." };
    }
    if (window.mogAPI?.isDesktop) {
      try {
        const result = await window.mogAPI.openApp(app.id);
        if (result.ok) {
          pushActivity("Uygulama başlatıldı", app.name, "ok");
          return { ok: true, message: `${app.name} masaüstünde başlatıldı.` };
        }
        // Known path missing: Windows can still resolve the Start Menu shortcut.
        if (window.mogAPI.openAppByName) {
          const byName = await window.mogAPI.openAppByName(app.name);
          if (byName.ok) {
            pushActivity("Uygulama başlatıldı", byName.name ?? app.name, "ok");
            return { ok: true, message: byName.message ?? `${app.name} başlatıldı.` };
          }
        }
        // Yerel kurulum bulunamadıysa kullanıcıyı boşta bırakma: web sürümü
        // gerçekten açıldıysa bunu dürüstçe belirt.
        if (app.webUrl) {
          const web = await openUrl(app.webUrl, `${app.name} web`);
          if (web.ok) {
            pushActivity("Yerel uygulama yok; web sürümü açıldı", app.name, "warn");
            return {
              ok: true,
              message: `${app.name} yerel kurulumu bulunamadı, web sürümünü açtım.`,
            };
          }
        }
        pushActivity("Uygulama başlatılamadı", app.name, "error");
        return { ok: false, message: result.message ?? `${app.name} başlatılamadı.` };
      } catch {
        return { ok: false, message: `${app.name} için masaüstü köprüsü hata verdi.` };
      }
    }
    if (app.webUrl) {
      const result = await openUrl(app.webUrl, `${app.name} web`);
      return result.ok
        ? {
            ok: true,
            message: `${app.name} web sürümü yeni sekmede açıldı. Yerel uygulama başlatma masaüstü uygulamasında etkin.`,
          }
        : result;
    }
    pushActivity("Uygulama açılamadı", `${app.name} · masaüstü köprüsü yok`, "warn");
    return {
      ok: false,
      message: `${app.name} yalnızca masaüstü köprüsü üzerinden başlatılabilir. Electron uygulamasını çalıştırdığında izinli uygulama listesi etkinleşir.`,
    };
  };

  const proposeVolume = (level: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(level)));
    setApproval({
      title: "Sistem sesini değiştir",
      detail: `MOG, Windows ana ses seviyesini %${clamped} olarak ayarlamak istiyor. Bu işlem yalnızca onayınla gerçekleşir.`,
      risk: "medium",
      confirmLabel: "Sesi değiştir",
      run: async () => {
        if (!window.mogAPI?.setVolume) {
          return { ok: false, message: "Ses kontrolü yalnızca güvenli masaüstü köprüsünde kullanılabilir." };
        }
        try {
          return await window.mogAPI.setVolume(clamped);
        } catch {
          return { ok: false, message: "Ses seviyesi değiştirilemedi." };
        }
      },
    });
  };

  const proposePath = (path: string) => {
    if (!path.trim()) return;
    setApproval({
      title: "Klasörü aç",
      detail: `Şu yoldaki klasör açılacak: ${path}. Yalnızca izinli masaüstü köprüsü kullanılır.`,
      risk: "medium",
      confirmLabel: "Klasörü aç",
      run: async () => {
        if (!window.mogAPI?.openPath) {
          return { ok: false, message: "Klasör açma özelliği masaüstü uygulamasında kullanılabilir." };
        }
        try {
          return await window.mogAPI.openPath(path);
        } catch {
          return { ok: false, message: "Klasör açılamadı. Yolu doğrulayın." };
        }
      },
    });
  };

  const approveAction = async () => {
    if (!approval) return;
    const current = approval;
    setApproval(null);
    const result = await current.run();
    pushActivity(current.title, result.message, result.ok ? "ok" : "error");
    notify(result.message ?? (result.ok ? "İşlem tamamlandı." : "İşlem tamamlanamadı."), result.ok ? "success" : "error");
  };

  const cancelApproval = () => setApproval(null);

  const toggleAlwaysOnTop = async () => {
    const next = !settings.alwaysOnTop;
    updateSettings({ alwaysOnTop: next });
    if (window.mogAPI?.setAlwaysOnTop) {
      try {
        const result = await window.mogAPI.setAlwaysOnTop(next);
        notify(result.message ?? (next ? "Pencere üstte sabitlendi." : "Pencere sabitlemesi kaldırıldı."), result.ok ? "success" : "error");
      } catch {
        notify("Pencere sabitlemesi masaüstü köprüsünde değiştirilemedi.", "error");
      }
    } else {
      notify(next ? "Her zaman üstte tercihi kaydedildi. Pencere davranışı Electron uygulamasında uygulanır." : "Her zaman üstte tercihi kapatıldı.", "info");
    }
  };

  const configureIndex = async (patch: Partial<Settings>): Promise<LocalIndexStatus | null> => {
    updateSettings(patch);
    const bridgeApi = window.mogAPI;
    if (!bridgeApi?.indexConfigure) {
      setIndexError("Yerel dosya indeksi yalnızca MOG masaüstü uygulamasında çalışır.");
      return null;
    }
    const next = { ...settings, ...patch };
    try {
      const status = await bridgeApi.indexConfigure({
        enabled: next.indexEnabled,
        roots: next.indexRoots,
        exclusions: next.indexExclusions,
        autoWatch: next.indexAutoWatch,
        includeHidden: next.indexIncludeHidden,
        maxFiles: next.indexMaxFiles,
      });
      setIndexInfo(status);
      setIndexError("");
      return status;
    } catch {
      setIndexError("İndeks ayarları uygulanamadı.");
      return null;
    }
  };

  const scanIndex = async (): Promise<LocalIndexStatus | null> => {
    if (!window.mogAPI?.indexScan) {
      setIndexError("Tarama için MOG masaüstü uygulamasını kullan.");
      notify("Yerel disk taraması masaüstü uygulamasında etkin.", "info");
      return null;
    }
    if (indexBusy) return indexInfo;
    setIndexBusy(true);
    setIndexError("");
    try {
      const status = await window.mogAPI.indexScan();
      setIndexInfo(status);
      pushActivity("Yerel indeks yenilendi", `${status.indexed} öğe · ${status.scanMs ?? 0} ms`, "ok");
      notify(status.note ?? `${status.indexed} öğe indekslendi.`, "success");
      return status;
    } catch {
      setIndexError("Tarama tamamlanamadı. İzin verilen klasörleri kontrol et.");
      notify("Yerel indeks taranamadı.", "error");
      return null;
    } finally {
      setIndexBusy(false);
    }
  };

  const stopIndexScan = async () => {
    try {
      await window.mogAPI?.indexStop?.();
      notify("Tarama durduruluyor.", "info");
    } catch {
      notify("Tarama durdurulamadı.", "error");
    }
  };

  const chooseIndexRoots = async () => {
    if (!window.mogAPI?.indexPickRoots) {
      notify("Klasör seçici masaüstü uygulamasında kullanılabilir.", "info");
      return;
    }
    try {
      const picked = await window.mogAPI.indexPickRoots();
      if (!picked.ok) {
        notify(picked.message ?? "Klasör seçilemedi.", "error");
        return;
      }
      if (!picked.paths.length) return;
      const merged = [...new Set([...(indexInfo?.roots ?? settings.indexRoots), ...picked.paths])].slice(0, 12);
      await configureIndex({ indexRoots: merged });
      notify(`${picked.paths.length} klasör izin listesine eklendi. Tarama başlatılıyor…`, "success");
      await scanIndex();
    } catch {
      notify("Klasör izni eklenemedi.", "error");
    }
  };

  const searchIndex = async (query: string, limit = 24): Promise<IndexQueryResult> => {
    if (!window.mogAPI?.indexSearch) {
      return {
        ok: false,
        results: [],
        total: 0,
        message: "Yerel indeks masaüstü uygulamasında etkin.",
      };
    }
    try {
      const result = await window.mogAPI.indexSearch(query, limit);
      if (result.ok) setIndexError("");
      return result;
    } catch {
      return { ok: false, results: [], total: 0, message: "Yerel indeks sorgulanamadı." };
    }
  };

  /* Deep search: used when the metadata index has no answer yet. It walks the
   * approved roots live (bounded) and caches what it finds. */
  const searchIndexDeep = async (query: string, limit = 24): Promise<IndexQueryResult> => {
    if (!window.mogAPI?.indexDeepSearch) {
      return { ok: false, results: [], total: 0, message: "Derin arama yalnızca masaüstü uygulamasında çalışır." };
    }
    try {
      const result = await window.mogAPI.indexDeepSearch(query, limit);
      if (result.ok && result.results.length) {
        const status = await window.mogAPI.indexStatus?.();
        if (status) setIndexInfo(status);
      }
      return result;
    } catch {
      return { ok: false, results: [], total: 0, message: "Derin arama tamamlanamadı." };
    }
  };

  /* "Bilgisayarımı tamamen tanı": all fixed drives are added as explicit roots
   * after the user approves. System/credential folders remain excluded by the
   * indexer itself; nothing is scanned silently. */
  const indexAllDrives = async () => {
    if (!window.mogAPI?.indexDrives) {
      notify("Tüm diskleri tarama yalnızca masaüstü uygulamasında kullanılabilir.", "info");
      return;
    }
    try {
      const list = await window.mogAPI.indexDrives();
      if (!list.ok || !list.drives.length) {
        notify("Taranabilir disk bulunamadı.", "error");
        return;
      }
      const paths = list.drives.map((drive) => drive.path);
      setApproval({
        title: "Tüm diskleri tara",
        detail:
          `Şu sürücüler indekse eklenecek: ${paths.join(", ")}\n\n` +
          "Yalnızca dosya adı ve yolu indekslenir, dosya içerikleri okunmaz. Windows, Program Files, " +
          "ProgramData, AppData ve kimlik/hassas klasörler otomatik olarak hariç tutulur. Tarama birkaç dakika sürebilir.",
        risk: "medium",
        confirmLabel: "Diskleri ekle ve tara",
        run: async () => {
          const merged = [...new Set([...(indexInfo?.roots ?? settings.indexRoots), ...paths])].slice(0, 24);
          const configured = await configureIndex({ indexRoots: merged, indexMaxFiles: 60000 });
          if (!configured) return { ok: false, message: "İndeks ayarları uygulanamadı." };
          const scanned = await scanIndex();
          return scanned
            ? { ok: true, message: scanned.note ?? `${scanned.indexed} öğe indekslendi.` }
            : { ok: false, message: "Tarama başlatılamadı." };
        },
      });
    } catch {
      notify("Disk listesi alınamadı.", "error");
    }
  };


  const openIndexed = async (entry: LocalIndexEntry): Promise<BridgeResult> => {
    if (!window.mogAPI?.indexOpen) {
      return { ok: false, message: "Dosya açma masaüstü uygulamasında etkin." };
    }
    try {
      const result = await window.mogAPI.indexOpen(entry.path);
      pushActivity(result.ok ? "Dosya açıldı" : "Dosya açılamadı", entry.path, result.ok ? "ok" : "error");
      return result;
    } catch {
      return { ok: false, message: "Dosya açılamadı." };
    }
  };

  const revealIndexed = async (entry: LocalIndexEntry): Promise<BridgeResult> => {
    if (!window.mogAPI?.indexReveal) return { ok: false, message: "Klasörde gösterme masaüstünde etkin." };
    try {
      return await window.mogAPI.indexReveal(entry.path);
    } catch {
      return { ok: false, message: "Dosya konumu gösterilemedi." };
    }
  };

  const proposeIndexTrash = (entry: LocalIndexEntry) => {
    setApproval({
      title: "Dosyayı geri dönüşüm kutusuna taşı",
      detail: `${entry.name}\n${entry.path}\n\nBu işlem dosyayı kalıcı olarak silmez, Windows geri dönüşüm kutusuna taşır. Yalnızca onayınla uygulanır.`,
      risk: "high",
      confirmLabel: "Geri dönüşüm kutusuna taşı",
      run: async () => {
        if (!window.mogAPI?.indexTrash) return { ok: false, message: "Dosya işlemi masaüstünde etkin." };
        try {
          const result = await window.mogAPI.indexTrash(entry.path);
          if (result.ok) {
            const status = await window.mogAPI.indexStatus?.();
            if (status) setIndexInfo(status);
          }
          return result;
        } catch {
          return { ok: false, message: "Dosya taşınamadı." };
        }
      },
    });
  };

  const proposeIndexMove = (entry: LocalIndexEntry, destination: string) => {
    const clean = destination.trim();
    if (!clean) {
      notify("Hedef klasör yolunu gir.", "error");
      return;
    }
    setApproval({
      title: "Dosyayı taşı",
      detail: `${entry.name}\nKaynak: ${entry.path}\nHedef klasör: ${clean}\n\nTaşıma yalnızca izin verilen klasörlere yapılabilir ve onay gerektirir.`,
      risk: "high",
      confirmLabel: "Dosyayı taşı",
      run: async () => {
        if (!window.mogAPI?.indexMove) return { ok: false, message: "Taşıma masaüstünde etkin." };
        try {
          const result = await window.mogAPI.indexMove(entry.path, clean);
          if (result.ok) {
            const status = await window.mogAPI.indexStatus?.();
            if (status) setIndexInfo(status);
          }
          return result;
        } catch {
          return { ok: false, message: "Dosya taşınamadı." };
        }
      },
    });
  };

  const targetRoot = (): string => (indexInfo?.roots?.[0] || settings.indexRoots?.[0] || "").trim();

  const afterIndexMutation = async () => {
    const status = await window.mogAPI?.indexStatus?.();
    if (status) setIndexInfo(status);
  };

  const proposeIndexCreateFolder = (name: string) => {
    const clean = name.trim().slice(0, 120);
    const parent = targetRoot();
    if (!clean) return;
    if (!parent) {
      notify("Önce Dosyalar modülünden izin verilen bir klasör ekle.", "error");
      return;
    }
    setApproval({
      title: "Klasör oluştur",
      detail: `${parent} içinde “${clean}” klasörü oluşturulacak. Bu işlem yalnızca onayınla uygulanır.`,
      risk: "medium",
      confirmLabel: "Klasörü oluştur",
      run: async () => {
        if (!window.mogAPI?.indexCreateFolder) return { ok: false, message: "Klasör oluşturma masaüstünde etkin." };
        try {
          const result = await window.mogAPI.indexCreateFolder(parent, clean);
          if (result.ok) {
            await afterIndexMutation();
            setTab("files");
          }
          return result;
        } catch {
          return { ok: false, message: "Klasör oluşturulamadı." };
        }
      },
    });
  };

  const proposeIndexWriteFile = (name: string, content: string) => {
    const clean = name.trim().slice(0, 120);
    const parent = targetRoot();
    if (!clean) return;
    if (!parent) {
      notify("Önce Dosyalar modülünden izin verilen bir klasör ekle.", "error");
      return;
    }
    setApproval({
      title: "Dosya oluştur",
      detail:
        `${parent} içinde “${clean}” dosyası oluşturulacak.` +
        (content ? `\n\nİçerik:\n${content.slice(0, 400)}` : "\n\nBoş bir metin dosyası oluşturulacak."),
      risk: "medium",
      confirmLabel: "Dosyayı oluştur",
      run: async () => {
        if (!window.mogAPI?.indexWriteFile) return { ok: false, message: "Dosya oluşturma masaüstünde etkin." };
        try {
          const result = await window.mogAPI.indexWriteFile(parent, clean, content.slice(0, 20000));
          if (result.ok) {
            await afterIndexMutation();
            setTab("files");
          }
          return result;
        } catch {
          return { ok: false, message: "Dosya oluşturulamadı." };
        }
      },
    });
  };

  const proposeIndexCopy = (entry: LocalIndexEntry, destination: string) => {
    const clean = destination.trim();
    if (!clean) {
      notify("Hedef klasör yolunu gir.", "error");
      return;
    }
    setApproval({
      title: "Öğeyi kopyala",
      detail: `${entry.name}\nKaynak: ${entry.path}\nHedef klasör: ${clean}\n\nKopyalama yalnızca izin verilen klasörlere yapılabilir.`,
      risk: "medium",
      confirmLabel: "Kopyala",
      run: async () => {
        if (!window.mogAPI?.indexCopy) return { ok: false, message: "Kopyalama masaüstünde etkin." };
        try {
          const result = await window.mogAPI.indexCopy(entry.path, clean);
          if (result.ok) await afterIndexMutation();
          return result;
        } catch {
          return { ok: false, message: "Öğe kopyalanamadı." };
        }
      },
    });
  };

  const proposeIndexRename = (entry: LocalIndexEntry, name: string) => {
    const clean = name.trim().slice(0, 120);
    if (!clean) {
      notify("Yeni adı gir.", "error");
      return;
    }
    setApproval({
      title: "Yeniden adlandır",
      detail: `${entry.name}\n${entry.path}\n\nYeni ad: ${clean}`,
      risk: "medium",
      confirmLabel: "Yeniden adlandır",
      run: async () => {
        if (!window.mogAPI?.indexRename) return { ok: false, message: "Yeniden adlandırma masaüstünde etkin." };
        try {
          const result = await window.mogAPI.indexRename(entry.path, clean);
          if (result.ok) await afterIndexMutation();
          return result;
        } catch {
          return { ok: false, message: "Öğe yeniden adlandırılamadı." };
        }
      },
    });
  };

  const proposeInstallProgram = (spec: string) => {
    const clean = spec.trim().slice(0, 160);
    if (!clean) return;
    setApproval({
      title: "Program kur",
      detail:
        `“${clean}” kurulacak.\n\nYerel bir kurulum dosyasıysa sihirbazı açılır. Aksi halde MOG, ` +
        "winget ile sessiz kurulumu arka planda başlatır (paket lisanslarını ve kaynağını kabul ederek). " +
        "İşlem yalnızca onayınla başlar.",
      risk: "high",
      confirmLabel: "Kurulumu başlat",
      run: async () => {
        if (!window.mogAPI?.indexInstall) return { ok: false, message: "Kurulum masaüstünde etkin." };
        try {
          return await window.mogAPI.indexInstall(clean);
        } catch {
          return { ok: false, message: "Kurulum başlatılamadı." };
        }
      },
    });
  };

  const setMicEnabled = async (enabled: boolean) => {
    updateSettings({ micEnabled: enabled });
    autoStartAttemptedRef.current = false;
    if (!enabled) {
      // Hard stop: abort recognition and release the microphone stream.
      voice.stopListening();
    } else {
      window.setTimeout(() => {
        void voice.startListening();
      }, 320);
    }
    if (window.mogAPI?.setMicEnabled) {
      try {
        await window.mogAPI.setMicEnabled(enabled);
      } catch {
        /* the local UI state is still authoritative */
      }
    }
  };

  const toggleAutoLaunch = async (enabled: boolean) => {
    if (!window.mogAPI?.setAutoStart) {
      updateSettings({ autoLaunch: false });
      notify("Otomatik başlatma masaüstü uygulamasında kullanılabilir.", "info");
      return;
    }
    try {
      const result = await window.mogAPI.setAutoStart(enabled);
      if (result.ok) {
        updateSettings({ autoLaunch: enabled });
        notify(result.message ?? "Otomatik başlatma güncellendi.", "success");
      } else {
        notify(result.message ?? "Otomatik başlatma değiştirilemedi.", "error");
      }
    } catch {
      notify("Otomatik başlatma değiştirilemedi.", "error");
    }
  };

  const runResearch = async (raw: string): Promise<ResearchViewState> => {
    const query = raw.trim();
    if (!query) {
      return research;
    }
    if (!settings.internetResearch) {
      const error = "İnternet araştırması Ayarlar'dan kapatılmış.";
      setResearch({ query, answer: "", sources: [], status: "error", error });
      notify(error, "error");
      return { query, answer: "", sources: [], status: "error", error };
    }
    if (!navigator.onLine) {
      const error = "Cihaz çevrimdışı. Gerçek kaynaklara ulaşmak için internet bağlantısı gerekiyor.";
      setResearch({ query, answer: "", sources: [], status: "error", error });
      notify(error, "error");
      return { query, answer: "", sources: [], status: "error", error };
    }
    setResearch({ query, answer: "", sources: [], status: "loading" });
    try {
      const sources = await fetchSources(query, settings.language);
      let answer = extractiveBriefing(query, sources, settings.language);
      let aiUsed = false;
      let notice: string | undefined;
      if (sources.length && providerState(settings) !== "unconfigured") {
        try {
          answer = await synthesizeResearch(settings, query, sources);
          aiUsed = true;
        } catch (error) {
          notice =
            error instanceof AIClientError
              ? `Yapay zekâ özeti alınamadı: ${error.userMessage}`
              : "Yapay zekâ özeti alınamadı; doğrudan kaynak pasajları gösteriliyor.";
        }
      }
      const result: ResearchViewState = {
        query,
        answer,
        sources,
        status: "done",
        notice,
        aiUsed,
      };
      setResearch(result);
      // Requirement: a completed research is remembered in a compact form so
      // MOG can use it later without re-querying the network.
      if (settings.memoryEnabled && sources.length) {
        const summary = stripForSpeech(answer.replace(/[*_#>`[\]()]/g, " "), settings.language)
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 150);
        if (summary) addMemory(`Araştırma · ${query}: ${summary}`.slice(0, 200), "fact");
      }
      pushActivity(
        "Araştırma tamamlandı",
        `${sources.length} gerçek kaynak${aiUsed ? " · AI özeti" : " · çıkarımsal özet"}`,
        "ok"
      );
      return result;
    } catch {
      const error = "Araştırma servisine ulaşılamadı. Bağlantını kontrol edip tekrar dene.";
      setResearch({ query, answer: "", sources: [], status: "error", error });
      notify(error, "error");
      return { query, answer: "", sources: [], status: "error", error };
    }
  };

  const resetResearch = () => setResearch({ query: "", answer: "", sources: [], status: "idle" });

  const sendMessage = async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    if (thinkingRef.current) {
      queuedMessageRef.current = text.slice(0, 2000);
      return;
    }
    thinkingRef.current = true;

    const userMessage: ChatMessage = { id: uid(), role: "user", content: text, at: Date.now() };
    const history = [...chat, userMessage];
    setChat(history);
    pushActivity("Kullanıcı mesajı", text.slice(0, 70), "info");

    let nextMemories = memoriesRef.current;
    if (settings.memoryEnabled) {
      const extracted = extractMemory(text);
      if (extracted) {
        const normalized = extracted.text.toLocaleLowerCase("tr-TR");
        if (!nextMemories.some((m) => m.text.toLocaleLowerCase("tr-TR") === normalized)) {
          nextMemories = [
            { id: uid(), text: extracted.text, category: extracted.category, at: Date.now() },
            ...nextMemories,
          ].slice(0, 80);
          setMemories(nextMemories);
        }
      }
    }

    const preferredLanguage: Language = settings.language;
    const local = matchLocalIntent(text, {
      language: preferredLanguage,
      bridge,
      memoryCount: nextMemories.length,
      providerLabel: PROVIDERS[settings.provider].label,
      stats,
      userName: settings.userName,
      internetResearch: settings.internetResearch,
      indexReady: Boolean(indexInfo?.indexed),
      indexedCount: indexInfo?.indexed ?? 0,
    });

    const appendAssistant = (content: string, extra?: Partial<ChatMessage>) => {
      const message: ChatMessage = {
        id: uid(),
        role: "assistant",
        content,
        at: Date.now(),
        ...extra,
      };
      setChat((prev) => [...prev, message]);
      return message;
    };

    const findOne = async (rawQuery: string, kindHint?: "file" | "folder" | null) => {
      const result = await searchIndex(rawQuery, 10);
      let matches = kindHint ? result.results.filter((item) => item.kind === kindHint) : result.results;
      if (!matches.length) {
        const deep = await searchIndexDeep(rawQuery, 10);
        matches = kindHint ? deep.results.filter((item) => item.kind === kindHint) : deep.results;
      }
      return matches;
    };

    if (local) {
      try {
        if (local.action?.kind === "open-app") {
          const result = await openApp(local.action.app);
          const content = result.ok
            ? `${local.reply}${result.message ? `\n\n${result.message}` : ""}`
            : `${local.reply}\n\n${result.message}`;
          appendAssistant(content, { action: local.action.app.name, error: !result.ok });
          voice.speak(content);
        } else if (local.action?.kind === "app-open-name") {
          const result = await openInstalledApp(local.action.name);
          const content = `${local.reply}${result.message ? `\n\n${result.message}` : ""}`;
          appendAssistant(content, { action: local.action.name, error: !result.ok });
          voice.speak(result.ok ? `${local.action.name} başlatıldı.` : result.message ?? `${local.action.name} başlatılamadı.`);
        } else if (local.action?.kind === "mic-off") {
          await setMicEnabled(false);
          appendAssistant(local.reply, { action: "mikrofon kapalı" });
          pushActivity("Mikrofon tamamen kapatıldı", "Dinleme durdu · manuel açılabilir", "warn");
        } else if (local.action?.kind === "mic-on") {
          await setMicEnabled(true);
          appendAssistant(local.reply, { action: "mikrofon açık" });
          voice.speak(local.reply);
        } else if (local.action?.kind === "open-url") {
          const result = await openUrl(local.action.url, local.action.label);
          const content = `${local.reply}${result.message ? `\n\n${result.message}` : ""}`;
          appendAssistant(content, { error: !result.ok });
          voice.speak(content);
        } else if (local.action?.kind === "open-path") {
          proposePath(local.action.path);
          const content = `${local.reply}\n\nİşlem onayına sunuldu. Yalnızca onayladığında çalıştırılacak.`;
          appendAssistant(content);
          voice.speak(content);
        } else if (local.action?.kind === "volume") {
          proposeVolume(local.action.level);
          const content = `${local.reply}\n\nSes değişikliği onayına sunuldu.`;
          appendAssistant(content);
          voice.speak(content);
        } else if (local.action?.kind === "research") {
          const result = await runResearch(local.action.query);
          const content =
            result.status === "done"
              ? result.answer
              : result.error ?? "Araştırma tamamlanamadı.";
          appendAssistant(content, {
            sources: result.sources,
            error: result.status === "error",
            action: "research",
          });
        } else if (local.action?.kind === "scan-index") {
          const status = await scanIndex();
          const content = status
            ? `${local.reply}\n\n**${status.indexed}** öğe indekslendi · ${status.folders} klasör · ${status.apps} uygulama${
                status.note ? `\n${status.note}` : ""
              }`
            : `${local.reply}\n\nYerel indeks şu anda kullanılamıyor.`;
          appendAssistant(content, { error: !status });
          voice.speak(content);
        } else if (local.action?.kind === "index-all-drives") {
          appendAssistant(local.reply);
          voice.speak(local.reply);
          await indexAllDrives();
        } else if (local.action?.kind === "file-mkdir") {
          proposeIndexCreateFolder(local.action.name);
          const content = `${local.reply}\n\nİşlem onayına sunuldu.`;
          appendAssistant(content);
          voice.speak(content);
        } else if (local.action?.kind === "file-write") {
          proposeIndexWriteFile(local.action.name, local.action.content);
          const content = `${local.reply}\n\nİşlem onayına sunuldu.`;
          appendAssistant(content);
          voice.speak(content);
        } else if (local.action?.kind === "file-install") {
          proposeInstallProgram(local.action.spec);
          const content = `${local.reply}\n\nİşlem onayına sunuldu.`;
          appendAssistant(content);
          voice.speak(content);
        } else if (
          local.action?.kind === "file-copy" ||
          local.action?.kind === "file-rename" ||
          local.action?.kind === "file-trash"
        ) {
          const action = local.action;
          const matches = await findOne(action.query);
          if (!matches.length) {
            const content = `**${action.query}** için izin verilen klasörlerde eşleşen bir öğe bulamadım. Dosyalar modülünden indeksi yenileyebilirsin.`;
            appendAssistant(content, { action: "dosya" });
            voice.speak(`${action.query} için eşleşen öğe bulamadım.`);
          } else if (matches.length > 1) {
            const exact = matches.find(
              (item) => item.name.toLocaleLowerCase("tr-TR") === action.query.toLocaleLowerCase("tr-TR")
            );
            const pick = exact ?? matches[0];
            const list = matches
              .slice(0, 5)
              .map((item, index) => `${index + 1}. **${item.name}** — \`${item.path}\``)
              .join("\n");
            const content = `**${action.query}** için ${matches.length} eşleşme var. En olası: **${pick.name}**\n\n${list}\n\nDaha kesin bir ad söyle veya Dosyalar modülünden seç.`;
            setTab("files");
            appendAssistant(content, { action: "dosya" });
            voice.speak(`${action.query} için ${matches.length} eşleşme var. Dosyalar modülünde listeledim.`);
          } else {
            const target = matches[0];
            if (action.kind === "file-copy") proposeIndexCopy(target, action.destination);
            else if (action.kind === "file-rename") proposeIndexRename(target, action.name);
            else proposeIndexTrash(target);
            const content = `**${target.name}** için işlem onayına sunuldu.\n\n\`${target.path}\``;
            appendAssistant(content, { action: "dosya" });
            voice.speak(`${target.name} için işlem onayına sunuldu.`);
          }
        } else if (local.action?.kind === "file-open" || local.action?.kind === "file-search") {
          const isOpen = local.action.kind === "file-open";
          const rawQuery = local.action.query;
          const kindHint = rawQuery.startsWith("folder:")
            ? "folder"
            : rawQuery.startsWith("app:")
              ? "app"
              : null;
          const query = rawQuery.replace(/^(folder|app|file):/, "").trim();
          const result = await searchIndex(rawQuery, 10);
          let matches = kindHint ? result.results.filter((item) => item.kind === kindHint) : result.results;
          // Nothing in the cached metadata index? Walk the approved roots live.
          if (result.ok && !matches.length) {
            const deep = await searchIndexDeep(query, 10);
            const deepMatches = kindHint ? deep.results.filter((item) => item.kind === kindHint) : deep.results;
            if (deepMatches.length) matches = deepMatches;
          }
          if (!result.ok) {
            const content = `Yerel dosya indeksi kullanılamıyor.\n\n${result.message ?? "Masaüstü uygulamasındaki Dosyalar modülünden tarama başlatabilirsin."}`;
            appendAssistant(content, { error: true, action: "dosya" });
            voice.speak("Yerel dosya indeksi şu anda kullanılamıyor.");
          } else if (!matches.length) {
            const content = `**${query}** için izin verilen klasörlerde sonuç bulunamadı.\n\nDosyalar modülünden indeksi yenileyebilir veya klasör izinlerini genişletebilirsin.`;
            appendAssistant(content, { action: "dosya" });
            voice.speak(`${query} için yerel indekste sonuç bulamadım.`);
          } else if (isOpen && matches.length === 1) {
            const target = matches[0];
            const opened = await openIndexed(target);
            const content = opened.ok
              ? `**${target.name}** açıldı.\n\n\`${target.path}\``
              : `${target.name} açılamadı.\n\n${opened.message ?? ""}`;
            appendAssistant(content, { error: !opened.ok, action: "dosya" });
            voice.speak(
              opened.ok
                ? `${target.name} açıldı.`
                : `${target.name} açılamadı. ${opened.message ?? ""}`
            );
          } else if (isOpen && matches.length > 1) {
            setTab("files");
            const exact = matches.find(
              (item) => item.name.toLocaleLowerCase("tr-TR").replace(/\.[^.]+$/, "") === query.toLocaleLowerCase("tr-TR")
            );
            if (exact) {
              const opened = await openIndexed(exact);
              const content = opened.ok
                ? `**${exact.name}** açıldı.\n\n\`${exact.path}\``
                : `${exact.name} açılamadı. ${opened.message ?? ""}`;
              appendAssistant(content, { error: !opened.ok, action: "dosya" });
              voice.speak(opened.ok ? `${exact.name} açıldı.` : `${exact.name} açılamadı.`);
            } else {
              const list = matches
                .slice(0, 5)
                .map((item, index) => `${index + 1}. **${item.name}** — \`${item.path}\``)
                .join("\n");
              const content = `**${query}** için ${matches.length} eşleşme var. Dosyalar modülünde seçebilirsin:\n\n${list}`;
              appendAssistant(content, { action: "dosya" });
              voice.speak(`${query} için ${matches.length} sonuç buldum. Dosyalar modülünde listeledim.`);
            }
          } else {
            setTab("files");
            const list = matches
              .slice(0, 6)
              .map((item, index) => `${index + 1}. **${item.name}** — \`${item.path}\``)
              .join("\n");
            const content = `Yerel indekste **${query}** için ${matches.length} sonuç:\n\n${list}`;
            appendAssistant(content, { action: "dosya" });
            voice.speak(`${query} için ${matches.length} sonuç buldum.`);
          }
        } else {
          // "Uyku" ends the session but the wake-word listener stays alive.
          if (local.action?.kind === "sleep") voice.endSession();
          appendAssistant(local.reply);
          voice.speak(local.reply);
        }
      } finally {
        thinkingRef.current = false;
        setThinking(false);
        const queued = queuedMessageRef.current;
        queuedMessageRef.current = null;
        if (queued) {
          window.setTimeout(() => {
            void sendRef.current(queued);
          }, 220);
        }
      }
      return;
    }

    setThinking(true);
    const streamId = uid();
    setChat((prev) => [...prev, { id: streamId, role: "assistant", content: "", at: Date.now() }]);
    /* Son gerçek sistem işlemleri modele bağlam olarak verilir: MOG "az önce
     * Spotify'ı açtım" gibi bir cümleyi ancak gerçekten olduysa söyler. */
    const recentActions = activity
      .filter((item) => item.status !== "info")
      // Sohbet/telemetri satırları değil, yalnızca gerçek bilgisayar işlemleri.
      .filter((item) => !/(yanıtı|araştırma tamamlandı|indeks yenilendi|hafıza temizlendi|uyandırma)/i.test(item.label))
      .slice(0, 3)
      .reverse()
      .map((item) => `- ${item.label}${item.detail ? `: ${item.detail}` : ""}`)
      .join("\n");
    let spokenBuffer = "";
    /* Görsel metin ~60 ms'de bir güncellenir: her token için tüm arayüzü
     * yeniden çizmek yerine akış akıcı kalır. Seslendirme yine anlık ilerler. */
    let pendingFull = "";
    let chatFlushTimer = 0;
    const scheduleChatFlush = (full: string) => {
      pendingFull = full;
      if (chatFlushTimer) return;
      chatFlushTimer = window.setTimeout(() => {
        chatFlushTimer = 0;
        const text = pendingFull;
        setChat((prev) => prev.map((m) => (m.id === streamId ? { ...m, content: text } : m)));
      }, 60);
    };
    // Long sentences are cut at natural punctuation so the first audio chunk
    // starts playing before the whole paragraph is ready.
    const pushSpeech = (text: string) => {
      let rest = text.trim();
      while (rest.length > 150) {
        const head = rest.slice(0, 150);
        const cut = Math.max(
          head.lastIndexOf(", "),
          head.lastIndexOf("; "),
          head.lastIndexOf(": "),
          head.lastIndexOf(" ")
        );
        const at = cut > 60 ? cut + 1 : 150;
        const chunk = rest.slice(0, at).trim();
        if (chunk) voice.enqueueSpeech(chunk);
        rest = rest.slice(at).trim();
      }
      if (rest) voice.enqueueSpeech(rest);
    };
    const flushCompleteSentences = (full: string, force = false) => {
      spokenBuffer += full;
      const parts = spokenBuffer.split(/(?<=[.!?…])\s+|\n+/);
      if (force) {
        const rest = parts.join(" ").trim();
        spokenBuffer = "";
        if (rest) pushSpeech(rest);
        return;
      }
      if (parts.length < 2) return;
      spokenBuffer = parts.pop() ?? "";
      const ready = parts.join(" ").trim();
      if (ready) pushSpeech(ready);
    };
    try {
      const result = await streamChatCompletion(settings, history, nextMemories, {
        onDelta: (delta, full) => {
          scheduleChatFlush(full);
          flushCompleteSentences(delta);
        },
      }, recentActions);
      if (chatFlushTimer) {
        window.clearTimeout(chatFlushTimer);
        chatFlushTimer = 0;
      }
      setChat((prev) => prev.map((m) => (m.id === streamId ? { ...m, content: result.content } : m)));
      flushCompleteSentences("", true);
      reportConnection(true);
      pushActivity(
        "MOG yanıtı",
        `${PROVIDERS[settings.provider].label} · streaming · ilk token ${result.firstTokenMs} ms`,
        "ok"
      );
    } catch (error) {
      if (chatFlushTimer) {
        window.clearTimeout(chatFlushTimer);
        chatFlushTimer = 0;
      }
      const message =
        error instanceof AIClientError
          ? error.userMessage
          : "Yapay zekâ yanıtı alınamadı. Sağlayıcı ayarlarını kontrol et.";
      reportConnection(false);
      setChat((prev) =>
        prev.map((m) =>
          m.id === streamId
            ? {
                ...m,
                content: message,
                error: true,
              }
            : m
        )
      );
      pushActivity("Yapay zekâ hatası", message.slice(0, 90), "error");
    } finally {
      thinkingRef.current = false;
      setThinking(false);
      const queued = queuedMessageRef.current;
      queuedMessageRef.current = null;
      if (queued) {
        window.setTimeout(() => {
          void sendRef.current(queued);
        }, 220);
      }
    }
  };

  sendRef.current = (text: string) => {
    void sendMessage(text);
  };

  const resetAll = () => {
    voice.stopListening();
    try {
      Object.values(STORAGE).forEach((key) => localStorage.removeItem(key));
      sessionStorage.removeItem(SESSION_KEY_STORE);
      sessionStorage.removeItem(TTS_SESSION_KEY_STORE);
      sessionStorage.removeItem(STT_SESSION_KEY_STORE);
      sessionStorage.removeItem(HEADERS_SESSION_STORE);
      localStorage.removeItem(LOCAL_KEY_STORE);
      localStorage.removeItem(TTS_LOCAL_KEY_STORE);
      localStorage.removeItem(STT_LOCAL_KEY_STORE);
    } catch {
      /* noop */
    }
    if (window.mogAPI?.clearMemory) {
      void window.mogAPI.clearMemory().catch(() => undefined);
    }
    if (window.mogAPI?.deleteApiKey) {
      void window.mogAPI.deleteApiKey().catch(() => undefined);
    }
    if (window.mogAPI?.deleteSecret) {
      void window.mogAPI.deleteSecret("ai-key").catch(() => undefined);
      void window.mogAPI.deleteSecret("tts-key").catch(() => undefined);
      void window.mogAPI.deleteSecret("stt-key").catch(() => undefined);
    }
    setSettings(DEFAULT_SETTINGS);
    setChat([createWelcomeMessage("tr-TR")]);
    setMemories([]);
    setActivity([]);
    setResearch({ query: "", answer: "", sources: [], status: "idle" });
    setTab("chat");
    notify("MOG sıfırlandı. Tüm yerel kayıtlar silindi.", "success");
  };

  const providerStatus = providerState(settings);
  const reportConnection = (ok: boolean) => setConnection(ok ? "verified" : "failed");

  return (
    <MogContext.Provider
      value={{
        settings,
        updateSettings,
        setProvider,
        toggleAlwaysOnTop,
        chat,
        thinking,
        sendMessage,
        clearChat,
        memories,
        addMemory,
        updateMemory,
        removeMemory,
        togglePinMemory,
        clearMemories,
        activity,
        tab,
        setTab,
        voice,
        bridge,
        stats,
        statsError,
        online,
        research,
        runResearch,
        resetResearch,
        openApp,
        openUrl,
        proposeVolume,
        proposePath,
        approval,
        approveAction,
        cancelApproval,
        notify,
        toast,
        resetAll,
        providerStatus,
        connection,
        reportConnection,
        indexInfo,
        indexBusy,
        indexError,
        scanIndex,
        stopIndexScan,
        configureIndex,
        chooseIndexRoots,
        searchIndex,
        openIndexed,
        revealIndexed,
        proposeIndexTrash,
        proposeIndexMove,
        proposeIndexCreateFolder,
        proposeIndexWriteFile,
        proposeIndexCopy,
        proposeIndexRename,
        proposeInstallProgram,
        indexAllDrives,
        searchIndexDeep,
        toggleAutoLaunch,
        setMicEnabled,
      }}
    >
      {children}
    </MogContext.Provider>
  );
}

export function useMog(): MogContextValue {
  const value = useContext(MogContext);
  if (!value) throw new Error("useMog must be used within MogProvider");
  return value;
}
