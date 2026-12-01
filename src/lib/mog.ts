import { turkishSpeakable } from "@/lib/turkish";

/* MOG AI — shared domain model, provider presets and safe local intent engine */

export type Language = "tr-TR" | "en-US";
export type TabId = "chat" | "research" | "control" | "files" | "memory" | "settings";
export type ProviderId = "evren" | "pollinations" | "airforce" | "deepseek" | "openai" | "ollama" | "custom";
export type ReasoningEffort = "none" | "low" | "medium" | "high";
export type TtsEngine = "system" | "elevenlabs" | "edge";
// "auto": Web Speech when the runtime supports it, otherwise the opt-in
// OpenAI-compatible transcription endpoint (packaged Electron has no Google
// speech keys, so Web Speech alone is not enough on the desktop build).
export type SttEngine = "auto" | "webspeech" | "openai";
export type MessageRole = "user" | "assistant";
export type MemoryCategory = "preference" | "fact" | "note";
export type ServiceState = "online" | "offline" | "limited" | "unconfigured";

export interface Source {
  title: string;
  url: string;
  snippet: string;
  provider: string;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  at: number;
  sources?: Source[];
  error?: boolean;
  action?: string;
}

export interface MemoryItem {
  id: string;
  text: string;
  category: MemoryCategory;
  at: number;
  pinned?: boolean;
}

export interface ActivityItem {
  id: string;
  label: string;
  detail?: string;
  at: number;
  status: "ok" | "info" | "warn" | "error";
}

export interface SystemStats {
  cpu: number;
  memoryUsed: number;
  memoryTotal: number;
  diskUsed?: number;
  diskTotal?: number;
  platform?: string;
  hostname?: string;
  uptime?: number;
}

export interface BridgeResult {
  ok: boolean;
  message?: string;
}

export interface ModelInfo {
  id: string;
  label?: string;
}

export interface ModelListResult {
  ok: boolean;
  models: ModelInfo[];
  status?: number;
  message?: string;
  endpoint: string;
  source?: "bridge" | "proxy" | "direct";
  retryAfter?: number;
}

export interface ProviderCapabilities {
  reasoning: boolean;
  models: boolean;
  streaming: boolean;
}

export type IndexEntryKind = "file" | "folder" | "app";

export interface SpectrumBands {
  /** Normalised 0..1 low / mid / high energy. */
  low: number;
  mid: number;
  high: number;
  /** 24 log-spaced bins for the reactive waveform ring. */
  spectrum: number[];
  /** Overall level 0..1. */
  level: number;
  /** Real word-boundary pulse for system voices (decays in the visualiser). */
  pulse: number;
  source: "none" | "mic" | "tts";
}

export interface LocalIndexEntry {
  id: string;
  name: string;
  path: string;
  kind: IndexEntryKind;
  ext?: string;
  size?: number;
  mtime?: number;
  root?: string;
}

export interface LocalIndexStatus {
  available: boolean;
  enabled: boolean;
  indexable: boolean;
  scanning: boolean;
  indexed: number;
  folders: number;
  apps: number;
  games?: number;
  music?: number;
  roots: string[];
  exclusions: string[];
  lastScan: number | null;
  watchActive: boolean;
  scanMs?: number;
  note?: string;
}

export interface IndexQueryResult {
  ok: boolean;
  message?: string;
  results: LocalIndexEntry[];
  total?: number;
}

export interface SttResult {
  ok: boolean;
  text?: string;
  message?: string;
}

export interface UsageInsight {
  name: string;
  label?: string;
  seconds: number;
  days: number;
  lastAt: number;
}

export interface UsageReport {
  enabled: boolean;
  backend?: string;
  updatedAt?: number;
  insights: UsageInsight[];
  note?: string;
}

export interface GameEntry {
  name: string;
  source: "steam" | "epic" | "manual";
  id?: string;
  installDir?: string;
}

export interface MogBridge {
  version: string;
  isDesktop: boolean;
  transport?: "electron" | "local-http";
  openApp: (appId: string) => Promise<BridgeResult>;
  openPath: (path: string) => Promise<BridgeResult>;
  openUrl: (url: string) => Promise<BridgeResult>;
  setVolume: (level: number) => Promise<BridgeResult>;
  getSystemStats: () => Promise<SystemStats>;
  setAlwaysOnTop?: (pinned: boolean) => Promise<BridgeResult>;
  saveApiKey?: (key: string) => Promise<BridgeResult>;
  loadApiKey?: () => Promise<string>;
  deleteApiKey?: () => Promise<BridgeResult>;
  loadMemory?: () => Promise<{ memories: MemoryItem[]; chat: ChatMessage[] }>;
  saveMemories?: (items: MemoryItem[]) => Promise<BridgeResult>;
  saveChat?: (items: ChatMessage[]) => Promise<BridgeResult>;
  clearMemory?: () => Promise<BridgeResult>;
  saveSecret?: (name: string, value: string) => Promise<BridgeResult>;
  loadSecret?: (name: string) => Promise<string>;
  deleteSecret?: (name: string) => Promise<BridgeResult>;
  synthesizeSpeech?: (
    text: string,
    voice?: string,
    options?: { rate?: number; pitch?: number }
  ) => Promise<{ ok: boolean; message?: string; audio?: string; mime?: string }>;
  listModels?: (payload: {
    url: string;
    headers: Record<string, string>;
  }) => Promise<{ ok: boolean; status?: number; models?: ModelInfo[]; message?: string }>;
  streamChat?: (
    payload: { url: string; headers: Record<string, string>; body: string },
    onEvent: (event: {
      type: "delta" | "reasoning" | "done" | "error";
      text?: string;
      status?: number;
      detail?: string;
    }) => void
  ) => () => void;
  onMicToggle?: (callback: () => void) => () => void;
  onMicState?: (callback: (enabled: boolean) => void) => () => void;
  onPanelToggle?: (callback: () => void) => () => void;
  onShowSettings?: (callback: () => void) => () => void;
  openAppByName?: (name: string) => Promise<BridgeResult & { name?: string; path?: string }>;
  listInstalledApps?: (query?: string) => Promise<{ ok: boolean; apps: Array<{ name: string; path: string }> }>;
  getMicEnabled?: () => Promise<{ ok: boolean; enabled: boolean }>;
  setMicEnabled?: (enabled: boolean) => Promise<BridgeResult & { enabled?: boolean }>;
  togglePanel?: () => Promise<BridgeResult>;
  onIndexStatus?: (callback: (status: LocalIndexStatus) => void) => () => void;
  indexStatus?: () => Promise<LocalIndexStatus>;
  indexConfigure?: (config: {
    enabled: boolean;
    roots: string[];
    exclusions: string[];
    autoWatch: boolean;
    includeHidden: boolean;
    maxFiles: number;
  }) => Promise<LocalIndexStatus>;
  indexScan?: (force?: boolean) => Promise<LocalIndexStatus>;
  indexSearch?: (query: string, limit?: number) => Promise<IndexQueryResult>;
  indexOpen?: (targetPath: string) => Promise<BridgeResult>;
  indexReveal?: (targetPath: string) => Promise<BridgeResult>;
  indexTrash?: (targetPath: string) => Promise<BridgeResult>;
  indexMove?: (sourcePath: string, destinationDir: string) => Promise<BridgeResult>;
  indexDeepSearch?: (query: string, limit?: number) => Promise<IndexQueryResult & { deep?: boolean; examined?: number }>;
  indexDrives?: () => Promise<{ ok: boolean; drives: Array<{ path: string; indexed: boolean }> }>;
  indexCreateFolder?: (parentDir: string, name: string) => Promise<BridgeResult & { path?: string }>;
  indexWriteFile?: (parentDir: string, name: string, content: string) => Promise<BridgeResult & { path?: string }>;
  indexCopy?: (sourcePath: string, destinationDir: string) => Promise<BridgeResult & { path?: string }>;
  indexRename?: (targetPath: string, name: string) => Promise<BridgeResult & { path?: string }>;
  indexInstall?: (spec: string) => Promise<BridgeResult>;
  indexPickRoots?: () => Promise<{ ok: boolean; paths: string[]; message?: string }>;
  indexStop?: () => Promise<BridgeResult>;
  getAutoStart?: () => Promise<{ ok: boolean; enabled: boolean; supported: boolean; message?: string }>;
  setAutoStart?: (enabled: boolean) => Promise<BridgeResult & { enabled?: boolean }>;

  // Speech-to-text bridge (opt-in, user-provided OpenAI-compatible endpoint).
  transcribeAudio?: (payload: {
    baseUrl: string;
    apiKey: string;
    model: string;
    language?: string;
    mime?: string;
    audio: string;
  }) => Promise<SttResult>;

  // Local, opt-in usage insights (process sampling stays on this machine).
  getUsageInsights?: () => Promise<UsageReport>;
  resetUsage?: () => Promise<BridgeResult>;
  setUsageLearning?: (enabled: boolean) => Promise<BridgeResult & { enabled?: boolean }>;

  // Installed Steam/Epic games discovered from local manifests.
  listGames?: (query?: string) => Promise<{ ok: boolean; games: GameEntry[] }>;
  openGame?: (name: string) => Promise<BridgeResult & { name?: string; source?: string }>;
}

export interface SpeechRecognitionLike {
  lang: string;
  phrases?: unknown[];
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onspeechstart: (() => void) | null;
}

export interface SpeechResultEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

declare global {
  interface Window {
    mogAPI?: MogBridge;
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

export interface Settings {
  provider: ProviderId;
  apiKey: string;
  rememberKey: boolean;
  baseUrl: string;
  model: string;
  temperature: number;
  customHeaders: Record<string, string>;
  reasoningEffort: ReasoningEffort;
  language: Language;
  ttsEnabled: boolean;
  ttsEngine: TtsEngine;
  ttsVoiceURI: string;
  ttsRate: number;
  ttsPitch: number;
  elevenApiKey: string;
  elevenVoiceId: string;
  edgeVoice: string;
  wakeRequired: boolean;
  wakeWord: string;
  continuousMode: boolean;
  autoSend: boolean;
  micEnabled: boolean;
  autoStartListening: boolean;
  micSensitivity: number;
  micDeviceId: string;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  sttEngine: SttEngine;
  sttBaseUrl: string;
  sttModel: string;
  sttApiKey: string;
  sttConsent: boolean;
  autoLaunch: boolean;
  indexEnabled: boolean;
  indexRoots: string[];
  indexExclusions: string[];
  indexAutoWatch: boolean;
  indexIncludeHidden: boolean;
  indexMaxFiles: number;
  performanceMode: boolean;
  panelOpen: boolean;
  memoryEnabled: boolean;
  usageLearning: boolean;
  internetResearch: boolean;
  alwaysOnTop: boolean;
  userName: string;
}

export interface ProviderPreset {
  id: ProviderId;
  label: string;
  sublabel: string;
  baseUrl: string;
  model: string;
  needsKey: boolean;
  accent: string;
  badge?: string;
}

export const PROVIDERS: Record<ProviderId, ProviderPreset> = {
  evren: {
    id: "evren",
    label: "Evren AI",
    sublabel: "Türkiye · OpenAI uyumlu",
    baseUrl: "https://evren-llmapi.ssyz.org.tr/v1",
    model: "deepseek-v4.1-flash",
    needsKey: true,
    accent: "#ff4c60",
    badge: "ÖNERİLEN",
  },
  pollinations: {
    id: "pollinations",
    label: "Pollinations",
    sublabel: "API anahtarı gerekli",
    baseUrl: "https://gen.pollinations.ai/v1",
    model: "openai/gpt-5.4-nano",
    needsKey: true,
    accent: "#ff6272",
    badge: "ANAHTAR GEREKLİ",
  },
  airforce: {
    id: "airforce",
    label: "Airforce",
    sublabel: "Ücretsiz hesap anahtarı",
    baseUrl: "https://api.airforce/v1",
    model: "gpt-oss-20b",
    needsKey: true,
    accent: "#5ad1a0",
    badge: "ÜCRETSİZ KOTA",
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    sublabel: "DeepSeek API",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    needsKey: true,
    accent: "#4d8cff",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    sublabel: "OpenAI uyumlu",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    needsKey: true,
    accent: "#eaeaea",
  },
  ollama: {
    id: "ollama",
    label: "Ollama",
    sublabel: "Yerel · çevrimdışı",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.2",
    needsKey: false,
    accent: "#9d8cff",
    badge: "YEREL",
  },
  custom: {
    id: "custom",
    label: "Özel",
    sublabel: "OpenAI uyumlu uç",
    baseUrl: "",
    model: "",
    needsKey: true,
    accent: "#ffb547",
  },
};

export const DEFAULT_SETTINGS: Settings = {
  provider: "evren",
  apiKey: "",
  rememberKey: false,
  baseUrl: PROVIDERS.evren.baseUrl,
  model: PROVIDERS.evren.model,
  temperature: 0.7,
  customHeaders: {},
  reasoningEffort: "medium",
  language: "tr-TR",
  ttsEnabled: true,
  // Windows desktop defaults to the natural Edge neural male voice; the
  // browser build starts with the best installed system voice.
  ttsEngine: "system",
  ttsVoiceURI: "",
  elevenApiKey: "",
  elevenVoiceId: "pNInz6obpgDQGcFmaJgB",
  edgeVoice: "tr-TR-AhmetNeural",
  ttsRate: 1,
  ttsPitch: 0.92,
  wakeRequired: true,
  wakeWord: "mog",
  continuousMode: true,
  autoSend: true,
  micEnabled: true,
  autoStartListening: true,
  micSensitivity: 58,
  micDeviceId: "",
  echoCancellation: true,
  noiseSuppression: true,
  sttEngine: "auto",
  sttBaseUrl: "https://api.openai.com/v1",
  sttModel: "whisper-1",
  sttApiKey: "",
  sttConsent: false,
  autoLaunch: false,
  indexEnabled: true,
  indexRoots: [],
  indexExclusions: [],
  indexAutoWatch: true,
  indexIncludeHidden: false,
  indexMaxFiles: 20000,
  performanceMode: false,
  panelOpen: true,
  memoryEnabled: true,
  usageLearning: false,
  internetResearch: true,
  alwaysOnTop: true,
  userName: "",
};

export interface AppDefinition {
  id: string;
  name: string;
  aliases: string[];
  process: string;
  webUrl?: string;
  category: string;
  color: string;
  icon: string;
  risk: "low" | "medium";
  bridgeOnly?: boolean;
}

export const APP_CATALOG: AppDefinition[] = [
  {
    id: "discord",
    name: "Discord",
    aliases: ["discord", "diskor", "diskord", "diskort"],
    process: "Discord.exe",
    webUrl: "https://discord.com/app",
    category: "İletişim",
    color: "#5865F2",
    icon: "message",
    risk: "low",
  },
  {
    id: "steam",
    name: "Steam",
    aliases: ["steam", "istim", "stim"],
    process: "steam.exe",
    webUrl: "https://store.steampowered.com",
    category: "Oyun",
    color: "#c7d5e0",
    icon: "gamepad",
    risk: "low",
  },
  {
    id: "valorant",
    name: "Valorant",
    aliases: ["valorant"],
    process: "VALORANT.exe",
    webUrl: "https://playvalorant.com/tr-tr/",
    category: "Oyun",
    color: "#ff4655",
    icon: "crosshair",
    risk: "low",
    bridgeOnly: true,
  },
  {
    id: "spotify",
    name: "Spotify",
    aliases: ["spotify", "spotifi", "spotifay", "spotfy", "müzik"],
    process: "Spotify.exe",
    webUrl: "https://open.spotify.com",
    category: "Müzik",
    color: "#1DB954",
    icon: "music",
    risk: "low",
  },
  {
    id: "vscode",
    name: "VS Code",
    aliases: ["vs code", "vscode", "kod editörü"],
    process: "Code.exe",
    webUrl: "https://vscode.dev",
    category: "Geliştirme",
    color: "#3ba7f0",
    icon: "code",
    risk: "low",
    bridgeOnly: true,
  },
  {
    id: "chrome",
    name: "Chrome",
    aliases: ["chrome", "krom", "tarayıcı", "browser"],
    process: "chrome.exe",
    webUrl: "https://www.google.com",
    category: "İnternet",
    color: "#f5c84c",
    icon: "globe",
    risk: "low",
  },
  {
    id: "explorer",
    name: "Dosya Gezgini",
    aliases: ["dosya gezgini", "explorer", "dosyalar", "klasörler"],
    process: "explorer.exe",
    category: "Sistem",
    color: "#f3b64b",
    icon: "folder",
    risk: "low",
    bridgeOnly: true,
  },
  {
    id: "calculator",
    name: "Hesap Makinesi",
    aliases: ["hesap makinesi", "calculator"],
    process: "calc.exe",
    category: "Araçlar",
    color: "#b3a8ff",
    icon: "calculator",
    risk: "low",
    bridgeOnly: true,
  },
];

export const WEB_SITES: Record<string, string> = {
  youtube: "https://www.youtube.com",
  // Türkçe konuşma tanımanın sık ürettiği yazımlar
  yutub: "https://www.youtube.com",
  yutup: "https://www.youtube.com",
  google: "https://www.google.com",
  gmail: "https://mail.google.com",
  github: "https://github.com",
  instagram: "https://www.instagram.com",
  instegram: "https://www.instagram.com",
  netflix: "https://www.netflix.com",
  whatsapp: "https://web.whatsapp.com",
  "whatsapp web": "https://web.whatsapp.com",
  vatsap: "https://web.whatsapp.com",
  twitter: "https://x.com",
  haberler: "https://www.google.com/search?q=son+dakika+haberler",
};

export type LocalAction =
  | { kind: "open-app"; app: AppDefinition }
  | { kind: "app-open-name"; name: string }
  | { kind: "open-url"; url: string; label: string }
  | { kind: "open-path"; path: string }
  | { kind: "volume"; level: number }
  | { kind: "research"; query: string }
  | { kind: "file-search"; query: string }
  | { kind: "file-open"; query: string }
  | { kind: "file-mkdir"; name: string }
  | { kind: "file-write"; name: string; content: string }
  | { kind: "file-copy"; query: string; destination: string }
  | { kind: "file-rename"; query: string; name: string }
  | { kind: "file-trash"; query: string }
  | { kind: "file-install"; spec: string }
  | { kind: "index-all-drives" }
  | { kind: "scan-index" }
  | { kind: "mic-off" }
  | { kind: "mic-on" }
  | { kind: "sleep" };

export interface LocalIntent {
  reply: string;
  action?: LocalAction;
}

export interface LocalContext {
  language: Language;
  bridge: boolean;
  memoryCount: number;
  providerLabel: string;
  stats: SystemStats | null;
  userName: string;
  internetResearch: boolean;
  indexReady?: boolean;
  indexedCount?: number;
}

/* Turkish speech recognition frequently confuses MOG with similar sounding
 * short words. Normalise diacritics and accept a small, explicit variant set. */
const WAKE_VARIANTS = ["mog", "mok", "mag", "mug", "moh", "moga", "mogu", "mög", "möğ", "moc", "mōg"];

export function normalizeSpeech(value: string): string {
  return trLower(value)
    .replace(/[’'`´]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function wakeVariantsFor(wakeWord: string): string[] {
  const base = normalizeSpeech(wakeWord).replace(/\s+/g, "");
  if (!base) return WAKE_VARIANTS;
  const extras = new Set([base, ...WAKE_VARIANTS]);
  if (base.length >= 2) {
    extras.add(`${base}k`);
    extras.add(`${base}g`);
    extras.add(`${base}a`);
    extras.add(`${base}u`);
  }
  return [...extras];
}

export interface WakeMatch {
  matched: boolean;
  command: string;
}

export function detectWakeCommand(value: string, wakeWord: string): WakeMatch {
  const normalized = normalizeSpeech(value);
  if (!normalized) return { matched: false, command: "" };
  const words = normalized.split(" ");
  const variants = wakeVariantsFor(wakeWord);
  let index = -1;
  const greetingOffset = /^(hey|merhaba|selam|hello)$/.test(words[0]) ? 1 : 0;
  if (greetingOffset && words.length > greetingOffset && variants.includes(words[greetingOffset])) {
    index = greetingOffset;
  } else if (words.length > 0 && variants.includes(words[0])) {
    index = 0;
  }
  if (index < 0) {
    // tolerate a wake word glued to the first command: "mogaç", "mokaç"
    const glued = variants.find(
      (variant) => variant.length >= 3 && words[0].startsWith(variant) && words[0].length > variant.length + 1
    );
    if (glued) {
      const rest = words[0].slice(glued.length);
      const command = [rest, ...words.slice(1)].join(" ").trim();
      return { matched: true, command };
    }
    return { matched: false, command: "" };
  }
  return { matched: true, command: words.slice(index + 1).join(" ").trim() };
}

export const STORAGE = {
  settings: "mog.settings.v2",
  chat: "mog.chat.v2",
  memory: "mog.memory.v2",
  activity: "mog.activity.v2",
};

export function isBridgeAvailable(): boolean {
  return typeof window !== "undefined" && Boolean(window.mogAPI?.isDesktop);
}

/* ------------------------------------------------------------------ */
/* Shared helpers (restored and extended for the local web app)        */
/* ------------------------------------------------------------------ */

export function trLower(value: string): string {
  return value.toLocaleLowerCase("tr-TR");
}

export function formatClock(date = new Date(), language: Language = "tr-TR"): string {
  return new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(date);
}

export function formatDate(date: Date = new Date(), language: Language = "tr-TR"): string {
  return new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long" }).format(date);
}

export function formatRelative(at: number, language: Language = "tr-TR"): string {
  const seconds = Math.round((Date.now() - at) / 1000);
  if (seconds < 45) return language === "tr-TR" ? "az önce" : "just now";
  if (seconds < 3600) return language === "tr-TR" ? `${Math.round(seconds / 60)} dk önce` : `${Math.round(seconds / 60)} min ago`;
  const hours = Math.round(seconds / 3600);
  if (hours < 24) return language === "tr-TR" ? `${hours} sa önce` : `${hours} h ago`;
  return new Intl.DateTimeFormat(language, { day: "2-digit", month: "short" }).format(new Date(at));
}

export function greeting(date = new Date(), language: Language = "tr-TR"): string {
  const h = date.getHours();
  if (language === "en-US") {
    if (h < 5) return "Still awake";
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  }
  if (h < 5) return "Hâlâ ayaktasın";
  if (h < 12) return "Günaydın";
  if (h < 18) return "İyi günler";
  return "İyi akşamlar";
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ((JSON.parse(raw) as T) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage may be full or disabled */
  }
}

export function normalizeBaseUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (!clean) return "";
  if (/\/chat\/completions$/i.test(clean)) return clean;
  return `${clean}/chat/completions`;
}

export function modelsUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
  return `${clean}/models`;
}

/** Evren AI must always resolve to its official compatible endpoint. */
export function effectiveBaseUrl(settings: Settings): string {
  if (settings.provider === "evren") return PROVIDERS.evren.baseUrl;
  return settings.baseUrl.trim() || PROVIDERS[settings.provider].baseUrl;
}

export function effectiveModel(settings: Settings): string {
  const model = settings.model.trim();
  if (settings.provider === "evren" && !model) return PROVIDERS.evren.model;
  return model || PROVIDERS[settings.provider].model;
}

/** Reasoning parameters are only sent to providers/models that support them. */
export function providerCapabilities(settings: Settings): ProviderCapabilities {
  const model = effectiveModel(settings).toLowerCase();
  if (settings.provider === "evren") return { reasoning: false, models: true, streaming: true };
  if (settings.provider === "ollama") return { reasoning: false, models: true, streaming: true };
  if (settings.provider === "deepseek") return { reasoning: false, models: true, streaming: true };
  if (settings.provider === "openai") {
    return { reasoning: /^(o1|o3|o4|gpt-5)/i.test(model), models: true, streaming: true };
  }
  return { reasoning: false, models: true, streaming: true };
}

export function stripForSpeech(text: string, language: Language = "tr-TR"): string {
  let clean = text
    .replace(/```[\s\S]*?```/g, " Kod bloğu ekranda.")
    .replace(/\[(.*?)\]\((.*?)\)/g, "$1")
    .replace(/[*_#>`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (language === "tr-TR") clean = turkishSpeakable(clean);
  else clean = clean.replace(/\[(\d+)\]/g, "").replace(/%/g, " percent ");
  return clean.slice(0, 1400);
}

export function tokenOverlap(a: string, b: string): number {
  const clean = (value: string) =>
    trLower(value)
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((word) => word.length > 2);
  const first = new Set(clean(a));
  const second = new Set(clean(b));
  if (!first.size || !second.size) return 0;
  let shared = 0;
  first.forEach((token) => {
    if (second.has(token)) shared += 1;
  });
  return shared / Math.min(first.size, second.size);
}

export function maskKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "••••";
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function extractMemory(raw: string): { text: string; category: MemoryCategory } | null {
  const text = raw.trim().replace(/\s+/g, " ");
  if (text.length < 8 || text.length > 220) return null;
  const lower = trLower(text);
  if (/(api[\s-]?key|şifre|parola|token|secret|sk-[a-z0-9])/i.test(lower)) return null;
  const patterns: Array<{ re: RegExp; category: MemoryCategory }> = [
    { re: /\b(benim adım|adım|ismim)\b/, category: "fact" },
    { re: /\b(hoşuma gidiyor|seviyorum|tercih ederim|sevdiğim|favori)\b/, category: "preference" },
    { re: /\b(bundan sonra|her zaman|asla|genelde|alışkanlık)\b/, category: "preference" },
    { re: /\b(ilgileniyorum|öğreniyorum|kullanıyorum|çalışıyorum|yaşıyorum)\b/, category: "fact" },
    { re: /\b(hatırla|unutma|not al)\b/, category: "note" },
  ];
  const hit = patterns.find((pattern) => pattern.re.test(lower));
  if (!hit) return null;
  return { text: text.slice(0, 200), category: hit.category };
}

export function createWelcomeMessage(language: Language): ChatMessage {
  const content =
    language === "en-US"
      ? "Welcome back. The MOG core is ready.\n\nSay **“MOG”** to wake me, then keep talking naturally — you don't need to repeat the wake word. You can also type below."
      : "Tekrar hoş geldin. MOG çekirdeği hazır.\n\nBeni **“MOG”** diyerek uyandır; ardından doğal sohbete devam edebilirsin. Artık mikrofonu elle açmana gerek yok.\n\nSes, araştırma, uygulama kontrolü, yerel dosya indeksi ve hafıza sağ panelde.";
  return { id: uid(), role: "assistant", content, at: Date.now(), action: "welcome" };
}

function timeAnswer(language: Language): string {
  const time = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" }).format(new Date());
  return language === "en-US" ? `It's **${time}** right now.` : `Şu an **${time}**.`;
}

function dateAnswer(language: Language): string {
  const date = new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  return language === "en-US" ? `Today is **${date}**.` : `Bugün **${date}**.`;
}

function systemAnswer(ctx: LocalContext): string {
  if (ctx.stats) {
    const lines = [
      `**Gerçek sistem durumu** · ${ctx.stats.platform ?? "Windows"}`,
      `• CPU: **%${Math.round(ctx.stats.cpu)}**`,
      `• RAM: **${ctx.stats.memoryUsed.toFixed(1)} / ${ctx.stats.memoryTotal.toFixed(1)} GB**`,
    ];
    if (ctx.stats.diskTotal) lines.push(`• Disk: **${(ctx.stats.diskUsed ?? 0).toFixed(0)} / ${ctx.stats.diskTotal.toFixed(0)} GB**`);
    return lines.join("\n");
  }
  const cores = navigator.hardwareConcurrency;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return [
    "**Tarayıcı telemetrisi** (gerçek, sınırlı):",
    cores ? `• Mantıksal çekirdek: **${cores}**` : "",
    memory ? `• Cihaz belleği: **~${memory} GB**` : "",
    `• Ağ: **${navigator.onLine ? "çevrimiçi" : "çevrimdışı"}**`,
    "\nCPU, RAM ve disk oranları Windows uygulaması bağlandığında gerçek değerlerden gelir.",
  ]
    .filter(Boolean)
    .join("\n");
}

function helpAnswer(ctx: LocalContext): string {
  if (ctx.language === "en-US") {
    return [
      "I work across these modules:",
      "• **Chat** — natural voice or text conversation",
      "• **Research** — real web sources with a briefing",
      "• **Control** — allow-listed apps, folders and system stats",
      "• **Files** — local index search inside folders you allowed; find, create, copy, rename, recycle",
      "• **Memory** — persistent preferences and context; completed research is summarised here",
      "• **Settings** — provider, voice, privacy and Windows integration",
      "",
      "Try: “open Spotify”, “open report.pdf”, “find budget folder”, “research quantum computing”, “create folder backups”, “copy report.pdf to D:\\backup”, “rename report.pdf to report-2026”, “install Notepad++”, “scan all drives”, “MOG, what's the time?”",
    ].join("\n");
  }
  return [
    "Altı modülle çalışıyorum:",
    "• **Sohbet** — sesli veya yazılı doğal konuşma",
    "• **Araştırma** — gerçek internet kaynakları ve özet brifing",
    "• **Kontrol** — izinli uygulamalar, klasörler ve gerçek sistem verileri",
    "• **Dosyalar** — yalnızca izin verdiğin klasörlerde yerel indeks araması; bul, oluştur, kopyala, adlandır, geri dönüşüme taşı",
    "• **Hafıza** — kalıcı tercihler ve konuşma bağlamı; tamamlanan araştırmalar buraya özetlenir",
    "• **Ayarlar** — sağlayıcı, ses, mikrofon, gizlilik ve Windows entegrasyonu",
    "",
    "Örnekler: “Spotify'ı aç”, “rapor.pdf dosyasını aç”, “bütçe nerede”, “indeksi tara”, “tüm diskleri tara”, “yedekler klasörü oluştur”, “not oluştur plan: yarın toplantı var”, “rapor.pdf dosyasını D:\\yedek klasörüne kopyala”, “rapor.pdf dosyasının adını rapor-2026 yap”, “Notepad++ kur”, “kuantum bilgisayarları araştır”.",
    "",
    ctx.bridge
      ? "Masaüstü servisi bağlı; izinli bilgisayar işlemlerini onayınla yapabilirim."
      : "Tarayıcı modundayım. Bilgisayar işlemleri için Windows uygulamasını kur ve yerel arayüzü aç.",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Word-accurate Turkish command matching                             */
/* ------------------------------------------------------------------ */

/* Turkish letters are word characters, so `\b` and `includes()` are both
 * unsafe here: "aç" lives inside "açıklama", "kıs" inside "kısa", "ram"
 * inside "program" and "yap" inside "yapmalıyım". Every check below works on
 * whole words, plus an optional glued Turkish suffix that speech recognition
 * produces when it drops the apostrophe ("spotify'ı" → "spotifyı"). */
const WORD = "\\p{L}\\p{N}";

function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word match on normalized text. */
export function hasWord(text: string, word: string): boolean {
  const clean = normalizeSpeech(word);
  if (!clean) return false;
  const body = escapePattern(clean).replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[^${WORD}])${body}(?![${WORD}])`, "u").test(text);
}

/** Whole-word match that also tolerates a glued Turkish suffix. */
export function hasTurkishWord(text: string, word: string): boolean {
  const clean = normalizeSpeech(word);
  if (!clean) return false;
  if (hasWord(text, clean)) return true;
  const parts = clean.split(" ");
  const escaped = parts.map(escapePattern);
  if (parts.length > 1) {
    // Çok sözcüklü adlarda ek son sözcüğe gelir: "hesap makinesini".
    const head = escaped.slice(0, -1).join("\\s+");
    const tail = escaped[escaped.length - 1];
    return new RegExp(`(^|[^${WORD}])${head}\\s+${tail}[a-zçğıöşü]{0,4}(?![${WORD}])`, "u").test(text);
  }
  if (clean.length < 4) return false;
  return new RegExp(`(^|[^${WORD}])${escaped[0]}[a-zçğıöşü]{1,4}(?![${WORD}])`, "u").test(text);
}

export function wordCount(text: string): number {
  const clean = normalizeSpeech(text);
  return clean ? clean.split(" ").length : 0;
}

const OPEN_VERBS = [
  "aç",
  "ac",
  "açar mısın",
  "açar misin",
  "açarmısın",
  "açsana",
  "acsana",
  "açabilir misin",
  "başlat",
  "baslat",
  "başlatır mısın",
  "başlatabilir misin",
  "çalıştır",
  "calistir",
  "çalıştırır mısın",
  "gir",
  "open",
  "launch",
  "start",
];

/* "açma", "başlatma", "kapat" gibi ifadeler komut değildir. */
const NEGATED_OPEN = ["açma", "acma", "açmayın", "başlatma", "baslatma", "başlatmayın", "çalıştırma", "calistirma", "kapat", "kapatır mısın"];

/* Bunlar uygulama adı değil: "ışıkları aç" / "pencereyi aç" sohbet olarak kalır. */
const GENERIC_OPEN_TARGETS = [
  "mikrofon",
  "mikrofonu",
  "kendini",
  "ses",
  "sesi",
  "dosya",
  "dosyayı",
  "klasör",
  "klasörü",
  "uygulama",
  "uygulamayı",
  "program",
  "programı",
  "indeks",
  "indeksi",
  "panel",
  "pencere",
  "pencereyi",
  "link",
  "site",
  "internet",
  "sohbet",
  "sohbeti",
  "hafıza",
  "hafızayı",
  "araştırma",
  "cpu",
  "ram",
  "bellek",
  "disk",
  "ekran",
  "kamera",
  "ışık",
  "ışıkları",
  "kapı",
  "kapıyı",
  "gözlerini",
  "ağzını",
];

function hasOpenVerb(text: string): boolean {
  if (NEGATED_OPEN.some((word) => hasTurkishWord(text, word))) return false;
  return OPEN_VERBS.some((verb) => hasWord(text, verb));
}

/** "Spotify'ı nasıl açarım?" bir sorudur, komut değildir. */
function isKnowledgeQuestion(text: string, raw: string): boolean {
  if (/(mısın|misin|musun|müsün|mısınız|misiniz)/u.test(text)) return false;
  if (/(nasıl|nasil|neden|niçin|nicin|ne zaman|hangi)/u.test(text)) return true;
  return raw.includes("?");
}

export interface OpenTargetMatch {
  app?: AppDefinition;
  site?: string;
  url?: string;
}

/** Katalogdaki izinli uygulamalar ve bilinen siteler. */
export function findOpenTarget(text: string): OpenTargetMatch | null {
  for (const app of APP_CATALOG) {
    if (app.aliases.some((alias) => hasTurkishWord(text, alias))) return { app };
  }
  const sites = Object.keys(WEB_SITES).sort((a, b) => b.length - a.length);
  for (const site of sites) {
    if (hasTurkishWord(text, site)) return { site: SITE_LABELS[site] ?? site, url: WEB_SITES[site] };
  }
  return null;
}

/* Kullanıcıya ve seslendirmeye gösterilecek düzgün site adları. */
const SITE_LABELS: Record<string, string> = {
  youtube: "YouTube",
  yutub: "YouTube",
  yutup: "YouTube",
  google: "Google",
  gmail: "Gmail",
  github: "GitHub",
  instagram: "Instagram",
  instegram: "Instagram",
  netflix: "Netflix",
  whatsapp: "WhatsApp",
  "whatsapp web": "WhatsApp Web",
  vatsap: "WhatsApp",
  twitter: "X",
  haberler: "Haberler",
};

export function matchLocalIntent(rawInput: string, ctx: LocalContext): LocalIntent | null {
  const original = rawInput.trim();
  if (!original) return null;
  const tr = ctx.language === "tr-TR";
  const wake = detectWakeCommand(original, "mog");
  if (wake.matched && !wake.command) {
    return { reply: tr ? "Buradayım. Dinliyorum — ne üzerine çalışıyoruz?" : "I'm here. Listening — what are we working on?" };
  }
  /* Yazılı girdi uyandırma sözcüğünü içerebilir ("MOG, saat kaç"): komut
   * kalıpları gerçek isteği görsün diye önce ayırıyoruz. */
  const text = wake.matched && wake.command ? wake.command : original;
  const lower = trLower(text);
  const normalized = normalizeSpeech(text);
  if (/(kendini kapat|kendini tamamen kapat|mikrofonu (tamamen )?kapat|mikrofonu kes|kendini sustur|dinlemeyi tamamen kapat|mikrofonu devre dışı bırak|turn (yourself|the mic) off|mute (yourself|the mic))/i.test(lower)) {
    return {
      reply: tr
        ? "Mikrofonu tamamen kapatıyorum; seni dinlemeyi bırakıyorum. Tekrar konuşmak istediğinde mikrofon düğmesine bas veya **“mikrofonu aç”** de."
        : "I'm fully turning the microphone off and will stop listening. Press the microphone button or say **“turn the microphone on”** when you want me back.",
      action: { kind: "mic-off" },
    };
  }
  if (/(mikrofonu (tekrar )?aç|mikrofonu ac|mikrofonu etkinleştir|dinlemeye (tekrar )?başla|dinlemeye basla|kendini aç|turn (yourself|the mic) on|unmute)/i.test(lower)) {
    return {
      reply: tr
        ? "Mikrofonu tekrar açıyorum. **“MOG”** dediğinde seni dinlemeye hazırım."
        : "Microphone back on. Say **“MOG”** whenever you need me.",
      action: { kind: "mic-on" },
    };
  }
  if (
    hasTurkishWord(normalized, "uyku moduna") ||
    hasTurkishWord(normalized, "sessiz ol") ||
    hasTurkishWord(normalized, "dinlemeyi bırak") ||
    hasWord(normalized, "uyu") ||
    hasWord(normalized, "sleep") ||
    hasWord(normalized, "stop listening")
  ) {
    return {
      reply: tr ? "Dinlemeyi bırakıyorum. Beni tekrar **MOG** diyerek uyandırabilirsin." : "I'll stop listening. Say **MOG** whenever you need me.",
      action: { kind: "sleep" },
    };
  }
  if (
    hasTurkishWord(normalized, "sen kimsin") ||
    hasTurkishWord(normalized, "kendini tanıt") ||
    hasTurkishWord(normalized, "adın ne") ||
    hasWord(normalized, "who are you") ||
    hasWord(normalized, "what are you")
  ) {
    return {
      reply: tr
        ? "Ben **MOG** — bu bilgisayarda çalışan kişisel yapay zekâ asistanın. Sakin ve doğal konuşurum; sesli sohbet eder, kaynaklı araştırma yapar, izin verdiğin dosya ve uygulamalara erişirim."
        : "I'm **MOG**, your personal AI running on this machine. I talk naturally, research with real sources and only touch files and apps you allow.",
    };
  }
  /* Yardım yalnızca kısa ve doğrudan bir istekse devreye girer; "bana e-posta
   * yazmamda yardım et" gibi gerçek sohbet yapay zekâya bırakılır. */
  const helpWords = [
    "ne yapabilirsin",
    "neler yapabilirsin",
    "yeteneklerin",
    "yetenekler",
    "yardım",
    "yardim",
    "help",
    "komutlar",
    "komut listesi",
  ];
  if (wordCount(normalized) <= 5 && helpWords.some((word) => hasTurkishWord(normalized, word))) {
    return { reply: helpAnswer(ctx) };
  }
  if (
    hasTurkishWord(normalized, "saat kaç") ||
    hasTurkishWord(normalized, "saat kac") ||
    hasTurkishWord(normalized, "saati söyle") ||
    hasWord(normalized, "what time") ||
    hasWord(normalized, "time is it")
  ) {
    return { reply: timeAnswer(ctx.language) };
  }
  if (
    hasTurkishWord(normalized, "bugün günlerden") ||
    hasTurkishWord(normalized, "tarih ne") ||
    hasTurkishWord(normalized, "hangi gün") ||
    hasWord(normalized, "today's date") ||
    hasWord(normalized, "what date") ||
    hasWord(normalized, "what day")
  ) {
    return { reply: dateAnswer(ctx.language) };
  }
  if (
    hasWord(normalized, "cpu") ||
    hasWord(normalized, "ram") ||
    hasWord(normalized, "işlemci") ||
    hasTurkishWord(normalized, "sistem durumu") ||
    hasTurkishWord(normalized, "sistem bilgisi") ||
    hasTurkishWord(normalized, "bellek kullanımı") ||
    hasTurkishWord(normalized, "disk kullanımı") ||
    hasWord(normalized, "system status") ||
    hasWord(normalized, "system info") ||
    hasWord(normalized, "memory usage")
  ) {
    return { reply: systemAnswer(ctx) };
  }
  if (
    hasTurkishWord(normalized, "hafızan") ||
    hasTurkishWord(normalized, "hafızanda") ||
    hasTurkishWord(normalized, "beni hatırlıyor") ||
    hasTurkishWord(normalized, "ne hatırlıyorsun") ||
    hasWord(normalized, "memory status")
  ) {
    return {
      reply: tr
        ? `Hafızada **${ctx.memoryCount}** kayıt var. Bunları Hafıza modülünde görebilir, düzenleyebilir veya silebilirsin. Ses kayıtları varsayılan olarak tutulmaz.`
        : `I hold **${ctx.memoryCount}** saved memories. Review or delete them in the Memory module.`,
    };
  }
  if (
    wordCount(normalized) <= 4 &&
    (hasTurkishWord(normalized, "teşekkür") ||
      hasTurkishWord(normalized, "teşekkürler") ||
      hasWord(normalized, "sağ ol") ||
      hasWord(normalized, "sağol") ||
      hasWord(normalized, "thanks") ||
      hasWord(normalized, "thank you"))
  ) {
    return { reply: tr ? "Ne demek — her zaman." : "Anytime. That's what I'm here for." };
  }

  /* Ses seviyesi: yalnızca açık bir komut cümlesinde çalışır. */
  const volumeMention =
    hasTurkishWord(normalized, "ses seviyesi") || hasTurkishWord(normalized, "sesi") || hasWord(normalized, "ses") || hasWord(normalized, "volume");
  const volumeVerb = ["artır", "arttır", "yükselt", "azalt", "kıs", "düşür", "ayarla", "yap", "set", "increase", "decrease"].some(
    (word) => hasWord(normalized, word)
  );
  const volumeUp = hasWord(normalized, "sesi aç") || (hasWord(normalized, "ses") && hasWord(normalized, "aç"));
  if (volumeMention && (volumeVerb || volumeUp) && wordCount(normalized) <= 9) {
    const numberMatch = normalized.match(/(\d{1,3})/);
    const wantsUp = ["artır", "arttır", "yükselt", "increase"].some((word) => hasWord(normalized, word));
    const level = Math.max(
      0,
      Math.min(100, numberMatch ? Number(numberMatch[1]) : volumeUp || wantsUp ? 70 : 35)
    );
    return {
      reply: tr ? `Ses seviyesini **%${level}** yapmak istiyorum. Bu işlem onay gerektirir.` : `I'd like to set the volume to **${level}%**. This needs your approval.`,
      action: { kind: "volume", level },
    };
  }

  const urlMatch = text.match(/https?:\/\/[^\s]+/i);
  if (
    urlMatch &&
    (hasOpenVerb(normalized) || hasTurkishWord(normalized, "git") || hasTurkishWord(normalized, "ziyaret") || hasWord(normalized, "go to"))
  ) {
    return { reply: tr ? `**${urlMatch[0]}** adresini açıyorum.` : `Opening **${urlMatch[0]}**.`, action: { kind: "open-url", url: urlMatch[0], label: urlMatch[0] } };
  }
  const pathMatch = text.match(/(?:[A-Za-z]:\\[^\n]+|~\/[^\n]+)/);
  if (pathMatch && (hasOpenVerb(normalized) || hasTurkishWord(normalized, "göster"))) {
    return { reply: tr ? "Klasörü onayına sunuyorum." : "Submitting the folder for approval.", action: { kind: "open-path", path: pathMatch[0].trim() } };
  }

  if (
    hasTurkishWord(normalized, "tüm diskleri") ||
    hasTurkishWord(normalized, "tüm disk") ||
    hasTurkishWord(normalized, "bütün diskleri") ||
    hasTurkishWord(normalized, "bütün disk") ||
    hasTurkishWord(normalized, "tüm sürücüleri") ||
    hasTurkishWord(normalized, "bütün sürücüleri") ||
    hasTurkishWord(normalized, "tüm bilgisayarı") ||
    hasTurkishWord(normalized, "bütün bilgisayarı") ||
    hasTurkishWord(normalized, "bilgisayarımı tamamen") ||
    hasWord(normalized, "all drives") ||
    hasWord(normalized, "whole computer") ||
    hasWord(normalized, "whole pc")
  ) {
    return {
      reply: tr
        ? ctx.bridge
          ? "Tüm diskleri indekse ekleyip taramayı başlatıyorum. Sistem ve kimlik klasörleri yine hariç tutulur; onayını istiyorum."
          : "Tüm diskleri taramak için MOG masaüstü uygulamasını çalıştır."
        : "I'll add all drives to the index and start scanning. System and credential folders stay excluded; I need your approval.",
      action: ctx.bridge ? { kind: "index-all-drives" } : undefined,
    };
  }

  if (
    hasTurkishWord(normalized, "indeksi tara") ||
    hasTurkishWord(normalized, "indeksi yenile") ||
    hasTurkishWord(normalized, "dosyalarımı tara") ||
    hasTurkishWord(normalized, "bilgisayarı tara") ||
    hasTurkishWord(normalized, "yeniden tara") ||
    hasWord(normalized, "scan files") ||
    hasWord(normalized, "scan index") ||
    hasWord(normalized, "scan my files")
  ) {
    return {
      reply: tr
        ? ctx.bridge
          ? "İzin verilen klasörleri güvenli biçimde tarıyorum. Yalnızca dosya adı ve yol bilgisi indekslenir."
          : "Dosya indeksi için Windows uygulamasını çalıştır ve yerel arayüzü aç."
        : "Scanning the folders you allowed. Only names and paths are indexed.",
      action: ctx.bridge ? { kind: "scan-index" } : undefined,
    };
  }

  /* ---- local file commands (desktop bridge only) -------------------------- */
  const tidy = (value: string) =>
    value.replace(/^[\s"'“”‘’]+|[\s"'“”‘’]+$/g, "").replace(/\s+(?:lütfen|please)$/i, "").trim();
  const folderPattern = /(?:klas(?:ö|o)r|dizin|folder)/i;

  const mkdirMatch =
    text.match(/(?:klas(?:ö|o)r|dizin|folder)\s*(?:oluştur|yarat|ekle|create|make)\s*[:\-]?\s*["“]?([^"”\n]{2,80})/i) ||
    text.match(
      /^["“]?([^"”\n]{2,80}?)["”]?\s+(?:adında\s+|adli\s+|adlı\s+)?(?:bir\s+)?(?:klas(?:ö|o)r(?:ü|u)?|dizin(?:i)?)\s+(?:oluştur|yarat|ekle|create|make)/i
    );
  if (mkdirMatch && ctx.bridge) {
    const name = tidy(mkdirMatch[1]);
    if (name && name.length <= 80) {
      return {
        reply: tr
          ? `**${name}** adında bir klasör oluşturmak istiyorum. Onayına sunuyorum.`
          : `I'd like to create a folder named **${name}**. Submitting for your approval.`,
        action: { kind: "file-mkdir", name },
      };
    }
  }

  const noteMatch = text.match(
    /(?:not|metin dosyas[ıi]|dosya|belge|note|file)\s*(?:oluştur|yaz|kaydet|ekle|create|write)\s*[:\-]?\s*([^\n]{2,140})/i
  );
  if (noteMatch && ctx.bridge && !folderPattern.test(noteMatch[0])) {
    const rawNote = noteMatch[1].trim();
    const colon = rawNote.indexOf(":");
    const name = tidy(colon > 0 ? rawNote.slice(0, colon) : rawNote);
    const content = colon > 0 ? rawNote.slice(colon + 1).trim() : "";
    if (name && name.length <= 80) {
      return {
        reply: tr
          ? `**${name}** dosyasını ${content ? "içeriğiyle birlikte " : ""}oluşturmak istiyorum. Onayına sunuyorum.`
          : `I'd like to create the file **${name}**. Submitting for your approval.`,
        action: { kind: "file-write", name, content },
      };
    }
  }

  const trashMatch =
    text.match(/(?:sil|çöpe at|çöpe taşı|geri dönüşüme|delete|remove)\s*[:\-]?\s*["“]?([^"”\n]{2,120})/i) ||
    text.match(/([^"\n]{2,120}?)\s+(?:dosyasını|klasörünü|dosyayı|klasörü|dosyasini)\s*(?:sil|çöpe at|çöpe taşı|delete|remove)/i);
  if (
    trashMatch &&
    ctx.bridge &&
    !/(hafıza|hafizayi|hafızayı|geçmiş|sohbet|konuşma|memory|chat)/i.test(lower) &&
    (folderPattern.test(text) || /\.[a-z0-9]{1,8}\b/i.test(trashMatch[1]))
  ) {
    const query = tidy(trashMatch[1]);
    if (query) {
      return {
        reply: tr
          ? `**${query}** için eşleşen öğeyi bulup geri dönüşüm kutusuna taşımak istiyorum. Onayına sunuyorum.`
          : `I'll find **${query}** and move it to the recycle bin after your approval.`,
        action: { kind: "file-trash", query },
      };
    }
  }

  const copyMatch =
    text.match(
      /(?:kopyala|copy)\s+["“]?([^"”\n]{2,120}?)["”]?\s+(?:şuraya|buraya|to)\s+["“]?([a-zA-Z]:[\\/][^"”\n]+)["”]?/i
    ) ||
    text.match(
      /([^"\n]{2,120}?)\s+(?:dosyasını|klasörünü|dosyayı|klasörü|file|folder)\s+["“]?([a-zA-Z]:[\\/][^"\n]*?)["”]?\s*(?:klasörüne|klasörüna|içine|içerisine)?\s*(?:kopyala|copy)/i
    );
  if (copyMatch && ctx.bridge) {
    const query = tidy(copyMatch[1]);
    const destination = tidy(copyMatch[2]).replace(/[.!?]+$/, "").trim();
    if (query && destination) {
      return {
        reply: tr
          ? `**${query}** öğesini **${destination}** klasörüne kopyalamak istiyorum. Onayına sunuyorum.`
          : `I'd like to copy **${query}** to **${destination}**. Submitting for approval.`,
        action: { kind: "file-copy", query, destination },
      };
    }
  }

  const renameMatch =
    text.match(
      /(?:yeniden adlandır|rename)\s+["“]?([^"”\n]{2,120}?)["”]?\s+(?:to|olarak|şu şekilde)\s+["“]?([^"”\n]{1,120})["”]?/i
    ) ||
    text.match(
      /([^"\n]{2,120}?)\s+(?:dosyasının|klasörünün|dosyanın|klasörün|dosyasını|klasörünü)?\s*adını\s+["“]?([^"”\n]{1,120}?)["”]?\s*(?:yap|olarak değiştir|değiştir)/i
    );
  if (renameMatch && ctx.bridge) {
    const query = tidy(renameMatch[1]);
    const name = tidy(renameMatch[2]);
    if (query && name) {
      return {
        reply: tr
          ? `**${query}** öğesinin adını **${name}** yapmak istiyorum. Onayına sunuyorum.`
          : `I'd like to rename **${query}** to **${name}**. Submitting for approval.`,
        action: { kind: "file-rename", query, name },
      };
    }
  }

  if (/(?:^|\s)(?:kur|yükle|install)(?:\s|$)/i.test(lower)) {
    const installMatch =
      text.match(
        /(?:^|\s)(?:kur|yükle|install)\s*[:\-]?\s*["“]?([\p{L}\p{N}][\p{L}\p{N} ._+()\-]{1,60})["”]?/iu
      ) ||
      text.match(
        /^["“]?([\p{L}\p{N}][\p{L}\p{N} ._+()\-]{1,60}?)["”]?\s+(?:programını|uygulamasını|oyununu|programini|uygulamasini)?\s*(?:kur|yükle|install)(?:\s|$)/iu
      );
    const spec = installMatch ? tidy(installMatch[1]) : "";
    if (spec && !/^(bir|şu|bu|the|a|an)$/i.test(spec)) {
      if (!ctx.bridge) {
        return {
          reply: tr
            ? "Program kurma yalnızca MOG masaüstü uygulamasında kullanılabilir."
            : "Installing programs is only available in the MOG desktop app.",
        };
      }
      return {
        reply: tr
          ? `**${spec}** kurulumunu başlatmak istiyorum. Onayına sunuyorum.`
          : `I'd like to install **${spec}**. Submitting for your approval.`,
        action: { kind: "file-install", spec },
      };
    }
  }

  const searchMatch = text.match(/(?:dosya(?:yı|yi)?\s+ara|dosyasını bul|dosyasini bul|klasörünü bul|klasorunu bul|find file|search files?)\s*[:\-]?\s*(.+)/i);
  if (searchMatch && searchMatch[1].trim().length > 1) {
    const query = searchMatch[1].replace(/[?.!]+$/, "").trim();
    if (!ctx.bridge) {
      return { reply: tr ? "Yerel dosya indeksi Windows uygulamasında etkin. Tarayıcı diske erişmez." : "Local file indexing is available in the desktop app." };
    }
    return { reply: tr ? `**${query}** için yerel indekste arıyorum.` : `Searching the local index for **${query}**.`, action: { kind: "file-search", query } };
  }

  /* Katalogdaki uygulama/site adı geçiyorsa dosya indeksine değil, doğrudan
   * uygulama açmaya yönlendirilir ("Spotify uygulamasını aç"). */
  const openTarget = findOpenTarget(normalized);

  const openFileMatch = text.match(/(.+?)\s+(?:dosyasını|dosyasini|klasörünü|klasorunu|uygulamasını|uygulamasini)\s+(?:aç|bul|göster|open|find)/i);
  const openFileIsKnownApp = Boolean(openTarget) && Boolean(openFileMatch && /uygulama/i.test(openFileMatch[0]));
  if (openFileMatch && openFileMatch[1].trim().length > 1 && ctx.bridge && !openFileIsKnownApp) {
    const kind = /klasör|klasor/i.test(text) ? "folder:" : /uygulama/i.test(text) ? "app:" : "";
    const query = openFileMatch[1].replace(/^(?:benim|beni|bana|the|my)\s+/i, "").replace(/[?.!]+$/, "").trim();
    return { reply: tr ? "Yerel indekste arıyorum." : "Searching the local index.", action: { kind: "file-open", query: `${kind}${query}` } };
  }

  const whereMatch = text.match(/^(.{2,80}?)\s+(?:nerede|hangi klasörde|where is)/i);
  if (whereMatch && ctx.bridge && wordCount(normalized) <= 7) {
    return { reply: tr ? "Yerel indekste bakıyorum." : "Checking the local index.", action: { kind: "file-search", query: whereMatch[1].trim() } };
  }

  if (ctx.internetResearch !== false) {
    const researchMatch =
      text.match(/(?:araştır|arastir|internetten ara|haberleri|güncel bilgi|kaynaklı|research|look up)\s*[:\-]?\s*(.+)/i) ||
      text.match(/^(.{3,120}?)\s+(?:hakkında\s+)?(?:araştır|arastir|research|look up)[.!?]*$/i);
    if (researchMatch && researchMatch[1].length > 2) {
      return { reply: tr ? "Kaynakları tarıyorum." : "Scanning sources.", action: { kind: "research", query: researchMatch[1].replace(/[?.!]+$/, "").trim() } };
    }
  }

  if (hasOpenVerb(normalized) && !isKnowledgeQuestion(normalized, text)) {
    if (openTarget?.app) {
      return {
        reply: tr ? `**${openTarget.app.name}** başlatılıyor.` : `Launching **${openTarget.app.name}**.`,
        action: { kind: "open-app", app: openTarget.app },
      };
    }
    if (openTarget?.url && openTarget.site) {
      return {
        reply: tr ? `**${openTarget.site}** açılıyor.` : `Opening **${openTarget.site}**.`,
        action: { kind: "open-url", url: openTarget.url, label: openTarget.site },
      };
    }
    // Installed applications MOG has not hard-coded: resolve through the
    // Start Menu shortcut index ("Photoshop'u aç", "Epic Games'i başlat").
    if (ctx.bridge && wordCount(normalized) <= 7) {
      const named = text.match(
        /^([\p{L}\p{N}][\p{L}\p{N} .&_+'’-]{1,40}?)\s+(?:uygulamasını|uygulamasini|programını|programini|oyununu)?\s*(?:aç|ac|açsana|acsana|açar mısın|açar misin|açarmısın|açabilir misin|başlat|baslat|başlatır mısın|çalıştır|calistir|çalıştırır mısın|open|launch|start)(?:\s+(?:lütfen|lutfen|please))?[.!?]*$/iu
      );
      const rawCandidate = named?.[1]
        ?.replace(/^(?:benim için|benim icin|bana|lütfen|lutfen|please|the|my)\s+/i, "")
        .replace(/[?.!]+$/, "")
        .trim();
      if (rawCandidate && rawCandidate.length >= 3) {
        // Yalnızca kesme işaretiyle ayrılmış eki at: "photoshop'u" → "photoshop".
        // Kesme olmadan gelen ekler ("blenderi") dizin aramasında tolere edilir.
        const withoutSuffix = rawCandidate.replace(/['’][\p{L}]+$/u, "").trim();
        const candidate = withoutSuffix.length >= 3 ? withoutSuffix : rawCandidate;
        const generic = GENERIC_OPEN_TARGETS.some((word) => hasTurkishWord(candidate, word));
        if (candidate.length >= 3 && !generic && !findOpenTarget(candidate)) {
          return {
            reply: tr ? `**${candidate}** uygulamasını bilgisayarında arıyorum.` : `Looking for **${candidate}** on this computer.`,
            action: { kind: "app-open-name", name: candidate },
          };
        }
      }
    }
  }
  return null;
}

export function providerState(settings: Settings): ServiceState {
  if (!settings.baseUrl || !settings.model) return "unconfigured";
  if (PROVIDERS[settings.provider].needsKey && !settings.apiKey) return "unconfigured";
  return "online";
}
