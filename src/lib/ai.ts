import {
  type ChatMessage,
  type MemoryItem,
  type Settings,
  normalizeBaseUrl,
  providerState,
} from "@/lib/mog";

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
}

export class AIClientError extends Error {
  userMessage: string;
  constructor(message: string, userMessage: string) {
    super(message);
    this.name = "AIClientError";
    this.userMessage = userMessage;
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

function buildSystemPrompt(settings: Settings, memories: MemoryItem[]): string {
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
- Bilgisayar eylemleri (uygulama açma, ses değiştirme, dosya açma) MOG'un izinli yerel komut motoru tarafından yürütülür. Yanıtınla eylem gerçekleştirdiğini iddia etme; sonuç kullanıcıya sistem tarafından gösterilir.
- API anahtarları, parolalar veya gizli bilgiler istenirse bunları isteme ve ifşa etme.
- Araştırma istenirse yalnızca verilen kaynaklara dayan, kaynak uydurma ve yanıtın sonunda kaynakları kısaca an.
- Türkçe konuşurken doğal, akıcı ve yazım kurallarına uygun ol. Kalıpları her yanıtta tekrarlama.

Kullanıcı hakkında hatırladıkların (yalnızca ilgiliyse kullan):
${memoryBlock}`;
}

function toWire(messages: ChatMessage[], limit = 16): WireMessage[] {
  return messages
    .filter((m) => !m.error && m.content.trim() && m.action !== "welcome")
    .slice(-limit)
    .map((m) => ({ role: m.role, content: m.content }));
}

function buildHeaders(settings: Settings): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream, application/json",
  };
  for (const [rawName, rawValue] of Object.entries(settings.customHeaders ?? {})) {
    const name = rawName.trim();
    const value = String(rawValue ?? "").trim();
    if (!name || !value || FORBIDDEN_HEADERS.has(name.toLowerCase())) continue;
    headers[name] = value;
  }
  if (settings.apiKey) headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  return headers;
}

function buildBody(settings: Settings, wire: WireMessage[], maxTokens: number, stream: boolean) {
  const body: Record<string, unknown> = {
    model: settings.model.trim(),
    messages: wire,
    temperature: settings.temperature,
    max_tokens: maxTokens,
    stream,
  };
  if (settings.reasoningEffort && settings.reasoningEffort !== "none") {
    body.reasoning_effort = settings.reasoningEffort;
  }
  return JSON.stringify(body);
}

function extractErrorMessage(detail: string): string {
  try {
    const parsed = JSON.parse(detail) as {
      error?: { message?: string; code?: string } | string;
      message?: string;
      code?: string;
    };
    if (typeof parsed.error === "string") return parsed.error;
    return parsed.error?.message ?? parsed.message ?? parsed.code ?? detail.slice(0, 220);
  } catch {
    return detail.slice(0, 220);
  }
}

function errorFromResponse(status: number, detail: string, settings: Settings): AIClientError {
  const lower = detail.toLowerCase();
  let hint: string;
  if (lower.includes("terms_not_accepted")) {
    hint =
      "Evren AI kullanım koşulları bu hesapta henüz kabul edilmemiş. Koşulları evren.ssyz.org.tr üzerindeki hesabından kendin inceleyip kabul et; MOG bunu senin adına kabul etmez.";
  } else if (status === 401 || status === 403) {
    hint = "API anahtarı reddedildi. Ayarlar'dan anahtarı ve yetkisini kontrol et.";
  } else if (status === 429) {
    hint =
      "Sağlayıcı istek/kota sınırına ulaşıldı. Ücretsiz uçlarda bekleme gerekir; kendi anahtarını veya yerel Ollama modelini kullanabilirsin.";
  } else if (status === 404) {
    hint = "Uç nokta veya model bulunamadı. Base URL ve Model ID alanlarını Ayarlar'dan doğrula.";
  } else if (status === 400) {
    hint = `Sağlayıcı isteği reddetti: ${extractErrorMessage(detail)}. Custom header ve reasoning ayarını kontrol et.`;
  } else if (status >= 500) {
    hint = "Sağlayıcı servisinde geçici bir hata var. Biraz sonra tekrar dene.";
  } else {
    hint = `Sağlayıcı ${status} döndürdü: ${extractErrorMessage(detail)}`;
  }
  if (settings.provider === "ollama") {
    hint += " Ollama'nın çalıştığını ve OLLAMA_ORIGINS ayarını doğrula.";
  }
  return new AIClientError(`HTTP ${status}: ${detail.slice(0, 300)}`, hint);
}

interface RequestContext {
  url: string;
  headers: Record<string, string>;
  body: string;
  cleanup: () => void;
  signal: AbortSignal;
}

function prepareRequest(
  settings: Settings,
  wire: WireMessage[],
  maxTokens: number,
  stream: boolean,
  external?: AbortSignal
): RequestContext {
  const url = normalizeBaseUrl(settings.baseUrl);
  if (!url) {
    throw new AIClientError("missing baseUrl", "Base URL tanımlı değil. Ayarlar → Yapay Zekâ bölümünü doldur.");
  }
  if (!settings.model.trim()) {
    throw new AIClientError("missing model", "Model ID tanımlı değil. Ayarlar'dan bir model gir.");
  }
  if (providerState(settings) === "unconfigured") {
    throw new AIClientError("missing key", "Bu sağlayıcı için API anahtarı gerekiyor. Ayarlar → API anahtarı.");
  }
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 75_000);
  const forwardAbort = () => controller.abort();
  external?.addEventListener("abort", forwardAbort);
  return {
    url,
    headers: buildHeaders(settings),
    body: buildBody(settings, wire, maxTokens, stream),
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      external?.removeEventListener("abort", forwardAbort);
      if (timedOut) controller.abort();
    },
  };
}

function networkError(error: unknown, settings: Settings): AIClientError {
  if (error instanceof AIClientError) return error;
  if (error instanceof DOMException && error.name === "AbortError") {
    return new AIClientError(
      "aborted-or-timeout",
      "Yanıt durduruldu veya 75 saniye içinde tamamlanmadı. Bağlantıyı ve sağlayıcıyı kontrol et."
    );
  }
  const message = error instanceof Error ? error.message : "network error";
  const hint =
    settings.provider === "ollama"
      ? "Ollama'nın çalıştığını (ollama serve) ve OLLAMA_ORIGINS iznini kontrol et."
      : settings.provider === "evren"
        ? "Evren AI kapısına ulaşılamadı. İnterneti kontrol et; tarayıcı CORS kısıtlaması varsa MOG masaüstü uygulamasını kullan."
        : "İnternet bağlantısını, Base URL'yi ve CORS iznini kontrol et.";
  return new AIClientError(message, `Sağlayıcıya ulaşılamadı. ${hint}`);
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

export async function streamChatCompletion(
  settings: Settings,
  messages: ChatMessage[],
  memories: MemoryItem[],
  callbacks: StreamCallbacks = {}
): Promise<StreamResult> {
  const wire: WireMessage[] = [
    { role: "system", content: buildSystemPrompt(settings, memories) },
    ...toWire(messages),
  ];
  return requestStream(settings, wire, 900, callbacks);
}

async function requestStreamViaBridge(
  settings: Settings,
  wire: WireMessage[],
  maxTokens: number,
  callbacks: StreamCallbacks
): Promise<StreamResult> {
  const bridge = window.mogAPI;
  if (!bridge?.streamChat) throw new AIClientError("bridge missing", "Masaüstü AI köprüsü kullanılamıyor.");
  const streamChat = bridge.streamChat;
  const url = normalizeBaseUrl(settings.baseUrl);
  if (!url) throw new AIClientError("missing baseUrl", "Base URL tanımlı değil. Ayarlar'ı doldur.");
  if (!settings.model.trim()) throw new AIClientError("missing model", "Model ID tanımlı değil.");
  if (providerState(settings) === "unconfigured") {
    throw new AIClientError("missing key", "Bu sağlayıcı için API anahtarı gerekiyor.");
  }
  const started = performance.now();
  let content = "";
  let reasoning = "";
  let firstTokenMs = 0;
  return new Promise<StreamResult>((resolve, reject) => {
    let settled = false;
    let cancel: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      if (cancel) cancel();
      cleanupAbort();
      reject(new AIClientError("timeout", "Sağlayıcı 75 saniye içinde akışı tamamlamadı. Bağlantıyı kontrol et."));
    }, 75_000);

    const cleanupAbort = () => {
      callbacks.signal?.removeEventListener("abort", onAbort);
    };
    const finish = (error?: AIClientError) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanupAbort();
      if (error) {
        reject(error);
        return;
      }
      const finalContent = content.trim();
      if (!finalContent) {
        reject(
          new AIClientError(
            "empty completion",
            reasoning
              ? "Model yalnızca düşünme çıktısı döndürdü. Daha düşük reasoning seviyesi dene."
              : "Sağlayıcı boş yanıt döndürdü. Model ID ve Base URL'yi kontrol et."
          )
        );
        return;
      }
      resolve({
        content: finalContent.replace(/^\s*MOG\s*:\s*/i, ""),
        reasoning: reasoning.trim(),
        firstTokenMs,
      });
    };
    const onAbort = () => {
      if (cancel) cancel();
      finish(new AIClientError("aborted", "Yanıt durduruldu."));
    };

    try {
      cancel = streamChat(
        { url, headers: buildHeaders(settings), body: buildBody(settings, wire, maxTokens, true) },
        (event) => {
          if (event.type === "delta" && event.text) {
            if (!firstTokenMs) firstTokenMs = Math.max(1, Math.round(performance.now() - started));
            content += event.text;
            callbacks.onDelta?.(event.text, content);
          } else if (event.type === "reasoning" && event.text) {
            reasoning += event.text;
            callbacks.onReasoning?.(event.text);
          } else if (event.type === "done") {
            finish();
          } else if (event.type === "error") {
            if (event.status) {
              finish(errorFromResponse(event.status, event.detail ?? "", settings));
            } else {
              const detail = event.detail ?? "Bilinmeyen sağlayıcı hatası.";
              finish(
                new AIClientError(
                  detail,
                  /terms_not_accepted/i.test(detail)
                    ? "Evren AI kullanım koşulları hesabında kabul edilmeli. Koşulları evren.ssyz.org.tr üzerinden kendin incele."
                    : `Sağlayıcı akışı tamamlanamadı: ${detail.slice(0, 180)}`
                )
              );
            }
          }
        }
      );
      if (callbacks.signal?.aborted) onAbort();
      else callbacks.signal?.addEventListener("abort", onAbort);
    } catch (error) {
      finish(
        error instanceof AIClientError
          ? error
          : new AIClientError("bridge error", "Masaüstü AI köprüsü isteği başlatamadı.")
      );
    }
  });
}

async function requestStream(
  settings: Settings,
  wire: WireMessage[],
  maxTokens: number,
  callbacks: StreamCallbacks
): Promise<StreamResult> {
  if (window.mogAPI?.streamChat) {
    return requestStreamViaBridge(settings, wire, maxTokens, callbacks);
  }
  const started = performance.now();
  let ctx: RequestContext | null = null;
  try {
    ctx = prepareRequest(settings, wire, maxTokens, true, callbacks.signal);
    const response = await fetch(ctx.url, {
      method: "POST",
      headers: ctx.headers,
      body: ctx.body,
      signal: ctx.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw errorFromResponse(response.status, detail, settings);
    }

    const contentType = response.headers.get("content-type") ?? "";
    let content = "";
    let reasoning = "";
    let firstTokenMs = 0;
    const pushContent = (delta: string) => {
      if (!delta) return;
      if (!firstTokenMs) firstTokenMs = Math.max(1, Math.round(performance.now() - started));
      content += delta;
      callbacks.onDelta?.(delta, content);
    };
    const pushReasoning = (delta?: string) => {
      if (!delta) return;
      reasoning += delta;
      callbacks.onReasoning?.(delta);
    };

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
            if (content) {
              done = true;
              break;
            }
            throw new AIClientError(parsed.error, `Sağlayıcı akış hatası: ${parsed.error}`);
          }
          pushReasoning(parsed.reasoning);
          pushContent(parsed.content ?? "");
          if (parsed.done) done = true;
        }
      }
      if (buffer.startsWith("data:")) {
        const parsed = parseSsePayload(buffer.slice(5).trim());
        if (parsed?.content) pushContent(parsed.content);
      }
    } else {
      const payload: unknown = await response.json();
      const data = payload as {
        choices?: Array<{ message?: { content?: unknown; reasoning_content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content;
      const text =
        typeof raw === "string"
          ? raw
          : Array.isArray(raw)
            ? raw
                .map((part) =>
                  part && typeof part === "object" && "text" in part
                    ? String((part as { text: unknown }).text)
                    : ""
                )
                .join("")
            : "";
      pushReasoning(data.choices?.[0]?.message?.reasoning_content);
      pushContent(text);
    }

    if (!content.trim()) {
      throw new AIClientError(
        "empty completion",
        reasoning
          ? "Model yalnızca düşünme çıktısı döndürdü. Farklı bir model veya daha düşük reasoning seviyesi dene."
          : "Sağlayıcı boş yanıt döndürdü. Model ID ve uç noktayı kontrol et."
      );
    }
    return {
      content: content.replace(/^\s*MOG\s*:\s*/i, "").trim(),
      reasoning: reasoning.trim(),
      firstTokenMs,
    };
  } catch (error) {
    throw networkError(error, settings);
  } finally {
    ctx?.cleanup();
  }
}

export async function completeChat(
  settings: Settings,
  messages: ChatMessage[],
  memories: MemoryItem[]
): Promise<string> {
  const result = await streamChatCompletion(settings, messages, memories);
  return result.content;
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
  const history: ChatMessage[] = [
    {
      id: "research-user",
      role: "user",
      at: Date.now(),
      content: `Araştırma sorusu: ${query}\n\nGerçek kaynaklar:\n${sourceText}`,
    },
  ];
  const result = await requestStream(
    settings,
    [
      { role: "system", content: system },
      ...toWire(history),
    ],
    700,
    {}
  );
  return result.content;
}

export interface ConnectionTestResult {
  ok: boolean;
  latency: number;
  message: string;
  model?: string;
  streamed?: boolean;
}

export async function testProvider(settings: Settings): Promise<ConnectionTestResult> {
  const started = performance.now();
  try {
    const result = await requestStream(
      settings,
      [
        { role: "system", content: "Yalnızca OK yaz. Başka hiçbir şey yazma." },
        { role: "user", content: "Bağlantı ve streaming testi. OK yaz." },
      ],
      24,
      {}
    );
    return {
      ok: true,
      latency: result.firstTokenMs || Math.round(performance.now() - started),
      streamed: true,
      message: `Streaming bağlantısı doğrulandı. İlk token: ${result.firstTokenMs} ms · yanıt: ${result.content.slice(0, 40)}`,
      model: settings.model,
    };
  } catch (error) {
    const message =
      error instanceof AIClientError ? error.userMessage : "Bilinmeyen bağlantı hatası. Ayarları kontrol et.";
    return { ok: false, latency: Math.round(performance.now() - started), message };
  }
}
