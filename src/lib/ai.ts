import {
  PROVIDERS,
  type ChatMessage,
  type MemoryItem,
  type ModelInfo,
  type ModelListResult,
  type Settings,
  effectiveBaseUrl,
  effectiveModel,
  modelsUrl,
  normalizeBaseUrl,
  providerCapabilities,
  providerState,
} from "@/lib/mog";
import { hasWebAiProxy, proxyListModels, proxyStream } from "@/lib/aiProxy";

interface WireMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface StreamCallbacks {
  onDelta?: (delta: string, full: string) => void;
  onReasoning?: (delta: string) => void;
  signal?: AbortSignal;
}

export interface StreamResult {
  content: string;
  reasoning: string;
  firstTokenMs: number;
  route: "bridge" | "proxy" | "direct";
}

type Route = StreamResult["route"];

export class AIClientError extends Error {
  userMessage: string;
  status?: number;
  code?: string;
  endpoint?: string;
  retryAfter?: number;
  route?: Route;
  constructor(
    message: string,
    userMessage: string,
    options: { status?: number; code?: string; endpoint?: string; retryAfter?: number } = {}
  ) {
    super(message);
    this.name = "AIClientError";
    this.userMessage = userMessage;
    this.status = options.status;
    this.code = options.code;
    this.endpoint = options.endpoint;
    this.retryAfter = options.retryAfter;
  }
}

const FORBIDDEN_HEADERS = new Set([
  "host",
  "content-length",
  "connection",
  "cookie",
  "origin",
  "referer",
  "sec-fetch-mode",
  "sec-fetch-site",
  "sec-fetch-dest",
  "user-agent",
  "accept-encoding",
]);

function buildSystemPrompt(settings: Settings, memories: MemoryItem[], extraContext = ""): string {
  const memoryBlock = memories.length
    ? memories
        .slice(0, 18)
        .map((m) => `- ${m.text}`)
        .join("\n")
    : "- Henüz kayıtlı bir anı yok.";
  const language = settings.language === "tr-TR" ? "Türkçe" : "İngilizce";
  const date = new Intl.DateTimeFormat(settings.language, {
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date());

  return `Sen MOG'sun (Mind-Orchestrated Guide). Kullanıcının Windows bilgisayarında çalışan kişisel yapay zekâ asistanısın.
Kimliğin: sakin, zeki, güvenilir, doğal ve gerektiğinde ince esprili. JARVIS gibi bir yardımcı; abartılı, robotik veya yağcı değilsin.
Kullanıcının adı: ${settings.userName.trim() || "henüz belirtilmedi"}.
Yanıt dili: ${language}. Kullanıcı hangi dilde yazarsa o dilde yanıt ver.
Şu anki tarih ve saat: ${date}.

Kurallar:
- Kısa ve doğal konuş. Sesli okunacağını varsay; genelde 2–5 cümle yeterli. Kullanıcı ayrıntı isterse derinleş.
- Gereksiz başlık, tablo, emoji ve madde işaretlerinden kaçın; teknik içerikte kod veya liste kullanabilirsin.
- Bilmediğin veya emin olmadığın bilgiyi uydurma. Güncel veri gerekiyorsa kullanıcıyı Araştırma modülüne yönlendir.
- Bilgisayar eylemleri (uygulama açma, ses değiştirme, dosya açma, klasör oluşturma) MOG'un izinli yerel komut motoru tarafından yürütülür. Yanıtınla eylem gerçekleştirdiğini iddia etme; sonuç kullanıcıya sistem tarafından gösterilir. Bir eylemi zaten yaptıysan "yaptım" deme; "az önce açtım" gibi bir bilgi yalnızca aşağıdaki yerel işlem kaydında varsa doğrudur.
- API anahtarları, parolalar veya gizli bilgiler istenirse bunları isteme ve ifşa etme.
- Araştırma istenirse yalnızca verilen kaynaklara dayan, kaynak uydurma ve yanıtın sonunda kaynakları kısaca an.
- Türkçe konuşurken doğal, akıcı ve yazım kurallarına uygun ol. Kalıpları her yanıtta tekrarlama.
- Kullanıcı bir bilgisayar işlemi isterse ve yerel motor eşleşmediyse, yapamadığını açıkça söyle ve doğru komut cümlesini öner. Desteklenen doğal komutlar: "Spotify'ı aç", "Google'ı aç", "Discord'u başlat", "rapor.pdf dosyasını aç", "bütçe klasörünü aç", "indeksi tara", "tüm diskleri tara", "sesi 40 yap", "yedekler klasörü oluştur", "Notepad++ kur", "kuantum bilgisayarları araştır", "mikrofonu kapat", "uyu".

Kullanıcı hakkında hatırladıkların (yalnızca ilgiliyse kullan):
${memoryBlock}${extraContext ? `\n\nSon yerel işlemler (gerçek, sistem kaydı):\n${extraContext}` : ""}`;
}

function toWire(messages: ChatMessage[], limit = 24): WireMessage[] {
  return messages
    .filter((m) => !m.error && m.content.trim() && m.action !== "welcome")
    .slice(-limit)
    .map((m) => ({ role: m.role, content: m.content }));
}

function buildHeaders(settings: Settings, accept = "text/event-stream, application/json"): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: accept,
  };
  for (const [rawName, rawValue] of Object.entries(settings.customHeaders ?? {})) {
    const name = rawName.trim();
    const value = String(rawValue ?? "").trim();
    if (!name || !value || FORBIDDEN_HEADERS.has(name.toLowerCase())) continue;
    if (name.toLowerCase() === "authorization") continue;
    headers[name] = value;
  }
  if (settings.apiKey.trim()) headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  return headers;
}

function redact(value: string, settings: Settings): string {
  let clean = String(value || "");
  const key = settings.apiKey.trim();
  if (key.length >= 6) clean = clean.split(key).join("[anahtar gizlendi]");
  clean = clean.replace(/Bearer\s+[A-Za-z0-9._\-]{8,}/gi, "Bearer [gizlendi]");
  clean = clean.replace(/(evren_llm_|sk-|xi-)[A-Za-z0-9._\-]{6,}/gi, "$1[gizlendi]");
  return clean.slice(0, 700);
}

function extractErrorMessage(detail: string): string {
  try {
    const parsed = JSON.parse(detail) as {
      error?: { message?: string; code?: string; type?: string } | string;
      message?: string;
      code?: string;
      detail?: string;
    };
    if (typeof parsed.error === "string") return parsed.error;
    return (
      parsed.error?.message ||
      parsed.message ||
      parsed.detail ||
      parsed.error?.code ||
      parsed.code ||
      detail.slice(0, 240)
    );
  } catch {
    return detail.replace(/\s+/g, " ").slice(0, 240);
  }
}

function retryAfterFrom(headers?: Headers): number | undefined {
  const raw = headers?.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, Math.round(seconds));
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, Math.round((date - Date.now()) / 1000)) : undefined;
}

function isTermsError(detail: string): boolean {
  return /terms_not_accepted|terms.*accept|kullanım koşulları/i.test(detail);
}

function errorFromResponse(
  status: number,
  rawDetail: string,
  settings: Settings,
  headers?: Headers,
  endpoint?: string
): AIClientError {
  const detail = redact(extractErrorMessage(rawDetail), settings);
  const retryAfter = retryAfterFrom(headers);
  const providerName = PROVIDERS[settings.provider]?.label ?? "Sağlayıcı";
  const base = `HTTP ${status}${endpoint ? ` · ${endpoint}` : ""}`;
  const keyHint =
    settings.provider === "evren"
      ? "Evren AI anahtarının “evren_llm_” ile başladığını, kopyalarken boşluk eklenmediğini ve süresinin dolmadığını kontrol et."
      : "API anahtarını ve sağlayıcı hesabındaki yetkileri kontrol et.";
  if (isTermsError(`${rawDetail} ${detail}`)) {
    return new AIClientError(base, "Evren AI kullanım koşulları bu hesapta henüz kabul edilmemiş (403 terms_not_accepted). Koşulları evren.ssyz.org.tr üzerindeki hesabından kendin inceleyip kabul et; MOG bunu senin adına kabul etmez.", { status, code: "terms", endpoint });
  }
  if (status === 401) {
    return new AIClientError(base, `API anahtarı eksik veya geçersiz (HTTP 401). ${keyHint} Sunucu yanıtı: ${detail}`, { status, code: "unauthorized", endpoint });
  }
  if (status === 403) {
    return new AIClientError(base, `Anahtar doğrulandı ancak bu modele/uç noktaya erişim yetkisi yok (HTTP 403). Evren platformunda LLM gateway erişimini ve modelin hesabına açık olduğunu kontrol et. Sunucu yanıtı: ${detail}`, { status, code: "forbidden", endpoint });
  }
  if (status === 404) {
    const model = effectiveModel(settings);
    const urlHint =
      settings.provider === "evren"
        ? "Evren AI için Base URL tam olarak “https://evren-llmapi.ssyz.org.tr/v1” olmalı ve model “deepseek-v4.1-flash” seçili olmalı."
        : "Base URL’nin OpenAI uyumlu “/v1” köküyle bittiğini ve model kimliğinin sağlayıcıda mevcut olduğunu kontrol et.";
    return new AIClientError(base, `Uç nokta veya model bulunamadı (HTTP 404). Denenen adres: ${redact(endpoint || normalizeBaseUrl(effectiveBaseUrl(settings)), settings)} · Model: ${model}. ${urlHint} Sunucu yanıtı: ${detail}`, { status, code: "not-found", endpoint });
  }
  if (status === 429) {
    return new AIClientError(base, `İstek veya kota sınırına ulaşıldı (HTTP 429).${retryAfter !== undefined ? ` Yaklaşık ${retryAfter} saniye sonra tekrar dene.` : " Kısa bir süre bekleyip tekrar dene."} ${providerName} tarafında günlük/dakikalık token veya istek limiti dolmuş olabilir. Sunucu yanıtı: ${detail}`, { status, code: "rate-limit", endpoint, retryAfter });
  }
  if (status === 400 || status === 422) {
    return new AIClientError(base, `Sağlayıcı istek gövdesini reddetti (HTTP ${status}). Model “${effectiveModel(settings)}” için gönderilen parametrelerden biri desteklenmiyor olabilir; MOG desteklenmeyenleri otomatik ayıklar. Sunucu yanıtı: ${detail}`, { status, code: "invalid-request", endpoint });
  }
  if (status >= 500) {
    return new AIClientError(base, `Sağlayıcı sunucusunda geçici bir hata var (HTTP ${status}). Biraz sonra tekrar dene. Sunucu yanıtı: ${detail}`, { status, code: "server", endpoint, retryAfter });
  }
  return new AIClientError(base, `Sağlayıcı beklenmeyen bir yanıt döndürdü (HTTP ${status}). Sunucu yanıtı: ${detail}`, { status, code: "unknown", endpoint });
}

function networkError(error: unknown, settings: Settings, route: Route): AIClientError {
  if (error instanceof AIClientError) return error;
  if (error instanceof DOMException && error.name === "AbortError") {
    return new AIClientError("aborted", "İstek durduruldu veya 75 saniye içinde tamamlanmadı. Bağlantıyı ve sağlayıcıyı kontrol et.", { code: "aborted" });
  }
  const message = error instanceof Error ? error.message : "network error";
  const isLocal = /localhost|127\.0\.0\.1|\[::1\]/i.test(effectiveBaseUrl(settings));
  const hint =
    settings.provider === "ollama" || isLocal
      ? "Yerel sağlayıcıya ulaşılamadı. Ollama’nın çalıştığını (ollama serve) ve CORS için OLLAMA_ORIGINS ayarını kontrol et."
      : route === "proxy"
        ? "Render üzerindeki MOG yapay zekâ proxy’sine ulaşılamadı. Render servisinin çalıştığını ve /api/capabilities yanıtını kontrol et."
        : settings.provider === "evren"
          ? "Evren AI kapısına ulaşılamadı. Tarayıcıdan doğrudan bağlantı CORS nedeniyle engellenmiş olabilir; MOG masaüstü uygulaması veya Render proxy’si kullan. Bağlantını ve DNS’i kontrol et."
          : "Sağlayıcıya ulaşılamadı. İnternet bağlantısını, Base URL’yi ve CORS iznini kontrol et.";
  return new AIClientError(message, hint, { code: "network" });
}

function looksLikeParameterError(error: AIClientError): boolean {
  if (!(error.status === 400 || error.status === 422)) return false;
  const detail = `${error.message} ${error.userMessage}`.toLowerCase();
  return (
    /unsupported|unknown|unrecognized|extra (field|input)|invalid (param|value)|not permitted|does not support|desteklenmiyor|geçersiz parametre/.test(detail) ||
    /reasoning|max_tokens|max_completion_tokens|temperature|stream/.test(detail) ||
    detail.trim().length > 0
  );
}

export interface BuiltBody {
  json: string;
  label: string;
}

export function buildBodyCandidates(
  settings: Settings,
  wire: WireMessage[],
  maxTokens: number,
  stream: boolean
): BuiltBody[] {
  const capabilities = providerCapabilities(settings);
  const model = effectiveModel(settings);
  const base: Record<string, unknown> = { model, messages: wire, stream };
  const rich: Record<string, unknown> = {
    ...base,
    temperature: Math.max(0, Math.min(2, settings.temperature)),
  };
  if (maxTokens > 0) rich.max_tokens = maxTokens;
  if (capabilities.reasoning && settings.reasoningEffort !== "none") {
    rich.reasoning_effort = settings.reasoningEffort;
  }
  const candidates: BuiltBody[] = [{ json: JSON.stringify(rich), label: "tam" }];
  if (capabilities.reasoning && maxTokens > 0) {
    const completion: Record<string, unknown> = { ...base, max_completion_tokens: maxTokens };
    if (settings.reasoningEffort !== "none") completion.reasoning_effort = settings.reasoningEffort;
    candidates.push({ json: JSON.stringify(completion), label: "max_completion_tokens" });
  }
  candidates.push({ json: JSON.stringify(base), label: "sade" });
  if (stream) {
    candidates.push({ json: JSON.stringify({ ...base, stream: false }), label: "stream kapalı" });
  }
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    if (seen.has(candidate.json)) return false;
    seen.add(candidate.json);
    return true;
  });
}

function endpointFor(settings: Settings): string {
  return normalizeBaseUrl(effectiveBaseUrl(settings));
}

function isLocalEndpoint(settings: Settings): boolean {
  return /localhost|127\.0\.0\.1|\[::1\]/i.test(endpointFor(settings));
}

async function chooseRoute(settings: Settings): Promise<Route> {
  if (window.mogAPI?.streamChat) return "bridge";
  if (!isLocalEndpoint(settings) && (await hasWebAiProxy())) return "proxy";
  return "direct";
}

function parseSsePayload(payload: string): {
  content?: string;
  reasoning?: string;
  error?: string;
  done?: boolean;
} | null {
  if (!payload) return null;
  if (payload === "[DONE]") return { done: true };
  try {
    const data = JSON.parse(payload) as {
      choices?: Array<{
        delta?: { content?: unknown; reasoning_content?: string; reasoning?: string };
        message?: { content?: unknown };
        finish_reason?: string | null;
      }>;
      error?: { message?: string } | string;
      message?: string;
    };
    if (data.error) {
      return { error: typeof data.error === "string" ? data.error : data.error.message ?? "stream error" };
    }
    const choice = data.choices?.[0];
    const rawContent = choice?.delta?.content ?? choice?.message?.content;
    let content = "";
    if (typeof rawContent === "string") content = rawContent;
    else if (Array.isArray(rawContent)) {
      content = rawContent
        .map((part) =>
          part && typeof part === "object" && "text" in part ? String((part as { text: unknown }).text) : ""
        )
        .join("");
    }
    return {
      content,
      reasoning: choice?.delta?.reasoning_content ?? choice?.delta?.reasoning,
      done: choice?.finish_reason === "stop" ? true : undefined,
    };
  } catch {
    return null;
  }
}

interface AttemptResult {
  content: string;
  reasoning: string;
  firstTokenMs: number;
}

function createAccumulator(callbacks: StreamCallbacks, started: number) {
  let content = "";
  let reasoning = "";
  let firstTokenMs = 0;
  return {
    pushContent(delta: string) {
      if (!delta) return;
      if (!firstTokenMs) firstTokenMs = Math.max(1, Math.round(performance.now() - started));
      content += delta;
      callbacks.onDelta?.(delta, content);
    },
    pushReasoning(delta?: string) {
      if (!delta) return;
      reasoning += delta;
      callbacks.onReasoning?.(delta);
    },
    result(): AttemptResult {
      return { content, reasoning, firstTokenMs };
    },
    get content() {
      return content;
    },
    get reasoning() {
      return reasoning;
    },
  };
}

async function attemptDirect(
  settings: Settings,
  body: string,
  callbacks: StreamCallbacks,
  started: number
): Promise<AttemptResult> {
  const endpoint = endpointFor(settings);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 75_000);
  const forwardAbort = () => controller.abort();
  callbacks.signal?.addEventListener("abort", forwardAbort);
  const acc = createAccumulator(callbacks, started);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: buildHeaders(settings),
      body,
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw errorFromResponse(response.status, detail, settings, response.headers, endpoint);
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("text/event-stream") && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let done = false;
      while (!done) {
        const { value, done: finished } = await reader.read();
        if (finished) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const parsed = parseSsePayload(line.slice(5).trim());
          if (!parsed) continue;
          if (parsed.error) {
            if (acc.content) {
              done = true;
              break;
            }
            throw new AIClientError(parsed.error, `Sağlayıcı akış hatası: ${redact(parsed.error, settings)}`, { code: "stream", endpoint });
          }
          acc.pushReasoning(parsed.reasoning);
          acc.pushContent(parsed.content ?? "");
          if (parsed.done) done = true;
        }
      }
      if (buffer.startsWith("data:")) {
        const parsed = parseSsePayload(buffer.slice(5).trim());
        if (parsed?.content) acc.pushContent(parsed.content);
      }
    } else {
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: unknown; reasoning_content?: string } }>;
      };
      const raw = payload.choices?.[0]?.message?.content;
      const text =
        typeof raw === "string"
          ? raw
          : Array.isArray(raw)
            ? raw
                .map((part) =>
                  part && typeof part === "object" && "text" in part ? String((part as { text: unknown }).text) : ""
                )
                .join("")
            : "";
      acc.pushReasoning(payload.choices?.[0]?.message?.reasoning_content);
      acc.pushContent(text);
    }
    return acc.result();
  } catch (error) {
    throw networkError(error, settings, "direct");
  } finally {
    window.clearTimeout(timer);
    callbacks.signal?.removeEventListener("abort", forwardAbort);
  }
}

function attemptBridge(
  settings: Settings,
  body: string,
  callbacks: StreamCallbacks,
  started: number
): Promise<AttemptResult> {
  const streamChat = window.mogAPI?.streamChat;
  if (!streamChat) {
    return Promise.reject(new AIClientError("bridge missing", "Masaüstü AI köprüsü kullanılamıyor.", { code: "bridge" }));
  }
  const endpoint = endpointFor(settings);
  const acc = createAccumulator(callbacks, started);
  return new Promise<AttemptResult>((resolve, reject) => {
    let settled = false;
    let cancel: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cancel?.();
      reject(new AIClientError("timeout", "Sağlayıcı 75 saniye içinde akışı tamamlamadı. Bağlantıyı kontrol et.", { code: "aborted" }));
    }, 75_000);
    const finish = (error?: AIClientError) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      callbacks.signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve(acc.result());
    };
    const onAbort = () => {
      cancel?.();
      finish(new AIClientError("aborted", "Yanıt durduruldu.", { code: "aborted" }));
    };
    try {
      cancel = streamChat({ url: endpoint, headers: buildHeaders(settings), body }, (event) => {
        if (event.type === "delta" && event.text) acc.pushContent(event.text);
        else if (event.type === "reasoning" && event.text) acc.pushReasoning(event.text);
        else if (event.type === "done") finish();
        else if (event.type === "error") {
          if (event.status) finish(errorFromResponse(event.status, event.detail ?? "", settings, undefined, endpoint));
          else if (isTermsError(event.detail ?? "")) finish(errorFromResponse(403, event.detail ?? "", settings, undefined, endpoint));
          else finish(new AIClientError(event.detail ?? "stream", `Sağlayıcı akışı tamamlanamadı: ${redact(event.detail ?? "", settings)}`, { code: "stream", endpoint }));
        }
      });
      if (callbacks.signal?.aborted) onAbort();
      else callbacks.signal?.addEventListener("abort", onAbort);
    } catch {
      finish(new AIClientError("bridge error", "Masaüstü AI köprüsü isteği başlatamadı.", { code: "bridge" }));
    }
  });
}

function attemptProxy(
  settings: Settings,
  body: string,
  callbacks: StreamCallbacks,
  started: number
): Promise<AttemptResult> {
  const endpoint = endpointFor(settings);
  const acc = createAccumulator(callbacks, started);
  return new Promise<AttemptResult>((resolve, reject) => {
    let settled = false;
    let timer = 0;
    const cancel = proxyStream({ url: endpoint, headers: buildHeaders(settings), body }, (event) => {
      if (settled) return;
      if (event.type === "delta" && event.text) acc.pushContent(event.text);
      else if (event.type === "reasoning" && event.text) acc.pushReasoning(event.text);
      else if (event.type === "done") {
        settled = true;
        window.clearTimeout(timer);
        resolve(acc.result());
      } else if (event.type === "error") {
        settled = true;
        window.clearTimeout(timer);
        if (event.status) reject(errorFromResponse(event.status, event.detail ?? "", settings, undefined, endpoint));
        else reject(new AIClientError(event.detail ?? "proxy", `Render yapay zekâ proxy’si akışı tamamlayamadı: ${redact(event.detail ?? "", settings)}`, { code: "proxy", endpoint }));
      }
    });
    timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cancel();
      reject(new AIClientError("timeout", "Sunucu proxy’si 75 saniye içinde yanıtı tamamlamadı.", { code: "aborted" }));
    }, 75_000);
    const onAbort = () => {
      cancel();
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        reject(new AIClientError("aborted", "Yanıt durduruldu.", { code: "aborted" }));
      }
    };
    if (callbacks.signal?.aborted) onAbort();
    else callbacks.signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function runAttempt(
  route: Route,
  settings: Settings,
  body: string,
  callbacks: StreamCallbacks,
  started: number
): Promise<AttemptResult> {
  if (route === "bridge") return attemptBridge(settings, body, callbacks, started);
  if (route === "proxy") return attemptProxy(settings, body, callbacks, started);
  return attemptDirect(settings, body, callbacks, started);
}

async function requestStream(
  settings: Settings,
  wire: WireMessage[],
  maxTokens: number,
  callbacks: StreamCallbacks
): Promise<StreamResult> {
  if (!effectiveBaseUrl(settings)) {
    throw new AIClientError("missing baseUrl", "Base URL tanımlı değil. Ayarlar → Yapay Zekâ bölümünü doldur.", { code: "config" });
  }
  if (!effectiveModel(settings)) {
    throw new AIClientError("missing model", "Model ID tanımlı değil. Ayarlar’dan bir model seç.", { code: "config" });
  }
  if (providerState(settings) === "unconfigured") {
    throw new AIClientError("missing key", "API anahtarı girilmedi. Evren AI için yalnızca anahtarını gir; adres ve model otomatik ayarlanır.", { code: "missing-key" });
  }
  const started = performance.now();
  const route = await chooseRoute(settings);
  const candidates = buildBodyCandidates(settings, wire, maxTokens, true);
  let lastError: AIClientError | null = null;
  for (let index = 0; index < candidates.length; index += 1) {
    try {
      const attempt = await runAttempt(route, settings, candidates[index].json, callbacks, started);
      if (!attempt.content.trim()) {
        throw new AIClientError("empty completion", attempt.reasoning ? "Model yalnızca düşünme çıktısı döndürdü. Farklı bir model seç veya reasoning ayarını kapat." : "Sağlayıcı boş yanıt döndürdü. Model kimliğini ve uç noktayı kontrol et.", { code: "empty" });
      }
      return {
        content: attempt.content.replace(/^\s*MOG\s*:\s*/i, "").trim(),
        reasoning: attempt.reasoning.trim(),
        firstTokenMs: attempt.firstTokenMs,
        route,
      };
    } catch (error) {
      lastError = error instanceof AIClientError ? error : networkError(error, settings, route);
      lastError.route = route;
      const canSimplify = index < candidates.length - 1 && looksLikeParameterError(lastError);
      if (!canSimplify) throw lastError;
    }
  }
  throw lastError ?? new AIClientError("unknown", "Yapay zekâ isteği tamamlanamadı.", { code: "unknown" });
}

export async function streamChatCompletion(
  settings: Settings,
  messages: ChatMessage[],
  memories: MemoryItem[],
  callbacks: StreamCallbacks = {},
  extraContext = ""
): Promise<StreamResult> {
  const wire: WireMessage[] = [
    { role: "system", content: buildSystemPrompt(settings, memories, extraContext) },
    ...toWire(messages),
  ];
  return requestStream(settings, wire, 900, callbacks);
}

export async function completeChat(
  settings: Settings,
  messages: ChatMessage[],
  memories: MemoryItem[]
): Promise<string> {
  const result = await streamChatCompletion(settings, messages, memories);
  return result.content;
}

export interface ModelListOptions {
  allowFallback?: boolean;
}

export async function listModels(settings: Settings): Promise<ModelListResult> {
  const endpoint = modelsUrl(effectiveBaseUrl(settings));
  if (!endpoint) {
    return { ok: false, models: [], message: "Base URL tanımlı değil.", endpoint: "" };
  }
  if (providerState(settings) === "unconfigured") {
    return { ok: false, models: [], status: 401, message: "API anahtarı girilmeden model listesi alınamaz.", endpoint };
  }
  const headers = buildHeaders(settings, "application/json");
  try {
    if (window.mogAPI?.listModels && !isLocalEndpoint(settings)) {
      const result = await window.mogAPI.listModels({ url: endpoint, headers });
      const models = (result.models ?? []).map((m) => ({ id: m.id, label: m.label })).filter((m) => m.id);
      const bridgeFailure =
        !result.ok && result.status
          ? errorFromResponse(result.status, result.message ?? "", settings, undefined, endpoint)
          : null;
      return {
        ok: result.ok,
        models: ensureCurrentModel(settings, models),
        status: result.status,
        message: bridgeFailure?.userMessage ?? (result.ok ? undefined : redact(result.message ?? "Model listesi alınamadı.", settings)),
        endpoint,
        source: "bridge",
      };
    }
    if (!isLocalEndpoint(settings) && (await hasWebAiProxy())) {
      const result = await proxyListModels({ url: endpoint, headers });
      const models = (result.models ?? []).map((m) => ({ id: m.id, label: m.label })).filter((m) => m.id);
      const failure =
        !result.ok && result.status
          ? errorFromResponse(result.status, result.detail || result.message || "", settings, undefined, endpoint)
          : null;
      return {
        ok: result.ok,
        models: ensureCurrentModel(settings, models),
        status: result.status,
        message: failure?.userMessage ?? (result.message ? redact(result.message, settings) : undefined),
        endpoint,
        source: "proxy",
      };
    }
    const getHeaders = { ...headers };
    delete getHeaders["Content-Type"];
    const response = await fetch(endpoint, { method: "GET", headers: getHeaders });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const error = errorFromResponse(response.status, detail, settings, response.headers, endpoint);
      return { ok: false, models: [], status: response.status, message: error.userMessage, endpoint, source: "direct" };
    }
    const payload = (await response.json()) as unknown;
    return {
      ok: true,
      models: ensureCurrentModel(settings, parseModels(payload)),
      endpoint,
      source: "direct",
    };
  } catch (error) {
    const failure = networkError(error, settings, "direct");
    return { ok: false, models: [], message: failure.userMessage, endpoint, source: "direct" };
  }
}

function parseModels(payload: unknown): ModelInfo[] {
  const data = payload as {
    data?: Array<{ id?: string; name?: string; title?: string } | string>;
    models?: Array<{ id?: string; name?: string; title?: string } | string>;
  };
  const list = Array.isArray(payload)
    ? (payload as Array<{ id?: string; name?: string; title?: string } | string>)
    : Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.models)
        ? data.models
        : [];
  const seen = new Set<string>();
  const models: ModelInfo[] = [];
  for (const item of list) {
    const id = typeof item === "string" ? item : item?.id;
    if (!id || typeof id !== "string" || seen.has(id)) continue;
    seen.add(id);
    models.push({
      id,
      label: typeof item === "string" ? undefined : item?.title || item?.name || undefined,
    });
  }
  return models.sort((a, b) => a.id.localeCompare(b.id, "tr"));
}

function ensureCurrentModel(settings: Settings, models: ModelInfo[]): ModelInfo[] {
  const current = effectiveModel(settings);
  if (!current || models.some((model) => model.id === current)) return models;
  return [{ id: current, label: "Varsayılan / girilen model" }, ...models];
}

export interface ConnectionTestResult {
  ok: boolean;
  latency: number;
  message: string;
  model?: string;
  streamed?: boolean;
  route?: Route;
  models?: string[];
  checks?: {
    auth: "ok" | "fail" | "unknown";
    endpoint: "ok" | "fail" | "unknown";
    models: "ok" | "unsupported" | "fail";
    streaming: "ok" | "fail" | "unknown";
  };
  detail?: string;
  status?: number;
}

const withTimeout = <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([
    promise,
    new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), ms)),
  ]);

export async function testProvider(settings: Settings): Promise<ConnectionTestResult> {
  const started = performance.now();
  const checks: NonNullable<ConnectionTestResult["checks"]> = {
    auth: "unknown",
    endpoint: "unknown",
    models: "fail",
    streaming: "unknown",
  };
  if (providerState(settings) === "unconfigured") {
    return {
      ok: false,
      latency: 0,
      message: "API anahtarı girilmedi. Evren AI’da Base URL ve model otomatiktir; yalnızca anahtarını gir.",
      model: effectiveModel(settings),
      checks,
      detail: "missing-key",
    };
  }
  let models: string[] = [];
  try {
    const result = await withTimeout(listModels(settings), 15000, {
      ok: false,
      models: [],
      endpoint: "",
      message: "Model listesi 15 saniye içinde yanıtlanmadı; doğrudan sohbet isteği denenecek.",
    });
    if (result.ok) {
      checks.auth = "ok";
      checks.endpoint = "ok";
      checks.models = "ok";
      models = result.models.map((m) => m.id);
    } else {
      const isAuth = result.status === 401 || result.status === 403;
      const isModelEndpointMissing = result.status === 404;
      const isNetwork = !result.status || result.status >= 500;
      checks.auth = isAuth ? "fail" : isNetwork ? "unknown" : "ok";
      checks.endpoint = isModelEndpointMissing ? "unknown" : isNetwork ? "fail" : "ok";
      checks.models = isModelEndpointMissing ? "unsupported" : "fail";
      if (isAuth) {
        const detailed = result.message || errorFromResponse(result.status!, "", settings, undefined, result.endpoint).userMessage;
        return {
          ok: false,
          latency: Math.round(performance.now() - started),
          message: detailed,
          model: effectiveModel(settings),
          checks,
          status: result.status,
          route: result.source === "bridge" ? "bridge" : result.source === "proxy" ? "proxy" : "direct",
        };
      }
    }
    if (result.models.length) models = result.models.map((m) => m.id);
  } catch (error) {
    const failure = error instanceof AIClientError ? error : null;
    checks.models = "fail";
    if (failure) checks.auth = failure.status && failure.status >= 400 && failure.status < 500 ? "fail" : "unknown";
  }

  try {
    const result = await withTimeout(
      requestStream(
        settings,
        [
          { role: "system", content: "Yalnızca OK yaz. Başka hiçbir şey yazma." },
          { role: "user", content: "Bağlantı testi. OK yaz." },
        ],
        24,
        {}
      ),
      45000,
      null as unknown as StreamResult
    );
    if (!result) {
      checks.streaming = "fail";
      return {
        ok: false,
        latency: Math.round(performance.now() - started),
        message: "Sohbet isteği 45 saniye içinde yanıtlanmadı. Ağ, DNS veya sağlayıcı gecikmesi olabilir; tekrar dene.",
        model: effectiveModel(settings),
        models,
        checks,
      };
    }
    checks.auth = "ok";
    checks.endpoint = "ok";
    checks.streaming = "ok";
    const latency = result.firstTokenMs || Math.round(performance.now() - started);
    const providerLabel = settings.provider === "evren" ? "Evren AI" : settings.provider;
    return {
      ok: true,
      latency,
      streamed: true,
      route: result.route,
      message: `${providerLabel} bağlantısı doğrulandı. Kimlik: OK · Endpoint: OK · Streaming: OK · İlk token: ${result.firstTokenMs} ms · Yanıt: ${redact(result.content, settings).slice(0, 60)}`,
      model: effectiveModel(settings),
      models,
      checks,
    };
  } catch (error) {
    const failure = error instanceof AIClientError ? error : null;
    checks.streaming = "fail";
    if (failure?.status === 401 || (failure?.status === 403 && failure.code !== "terms")) checks.auth = "fail";
    if (failure?.status === 404) checks.endpoint = "fail";
    if (failure?.code === "terms") {
      checks.auth = "ok";
      checks.endpoint = "ok";
    }
    return {
      ok: false,
      latency: Math.round(performance.now() - started),
      message: failure?.userMessage ?? "Bilinmeyen bağlantı hatası. Ayarları kontrol et.",
      model: effectiveModel(settings),
      models,
      checks,
      status: failure?.status,
      route: failure?.route ?? (window.mogAPI ? "bridge" : undefined),
    };
  }
}

export async function synthesizeResearch(
  settings: Settings,
  query: string,
  sources: { title: string; snippet: string; url: string }[]
): Promise<string> {
  const sourceText = sources
    .map((s, i) => `[${i + 1}] ${s.title}\n${s.snippet}\nURL: ${s.url}`)
    .join("\n\n");
  const system = `Sen MOG'sun. Aşağıdaki gerçek kaynak özetlerini kullanarak kullanıcının araştırma sorusunu ${settings.language === "tr-TR" ? "Türkçe" : "İngilizce"} yanıtla.
3–6 cümlelik net bir brifing ver, sonra uygunsa 2–4 kısa madde ekle. Yalnızca verilen kaynaklara dayan; kaynakta olmayan iddia üretme. Kaynak numaralarını [1] gibi kullan. Kaynak listesini tekrar yazma, arayüz gösterecek.`;
  const result = await requestStream(
    settings,
    [
      { role: "system", content: system },
      {
        role: "user",
        content: `Araştırma sorusu: ${query}\n\nGerçek kaynaklar:\n${sourceText}`,
      },
    ],
    700,
    {}
  );
  return result.content;
}
