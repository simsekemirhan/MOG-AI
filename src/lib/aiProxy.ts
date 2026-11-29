/* MOG AI — same-origin AI proxy used by the Render deployment.
 *
 * Browsers cannot call Evren AI directly: the gateway does not return
 * Access-Control-Allow-Origin. The Render server exposes a same-origin
 * proxy so the deployment can still use the user's own API key. The key is
 * forwarded in memory only and is never stored or logged by the server.
 */
export interface ProxyEvent {
  type: "delta" | "reasoning" | "done" | "error";
  text?: string;
  status?: number;
  detail?: string;
}

export interface ProxyModelResult {
  ok: boolean;
  status?: number;
  models?: Array<{ id: string; label?: string }>;
  message?: string;
  detail?: string;
}

let capabilityCache: boolean | null = null;
let capabilityPromise: Promise<boolean> | null = null;

export async function hasWebAiProxy(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (capabilityCache !== null) return capabilityCache;
  if (capabilityPromise) return capabilityPromise;
  capabilityPromise = (async () => {
    try {
      const response = await fetch("/api/capabilities", { cache: "no-store", credentials: "omit" });
      if (!response.ok) return false;
      const data = (await response.json()) as { aiProxy?: boolean };
      return Boolean(data.aiProxy);
    } catch {
      return false;
    } finally {
      capabilityPromise = null;
    }
  })();
  capabilityCache = await capabilityPromise;
  return capabilityCache;
}

export function proxyStream(
  payload: { url: string; headers: Record<string, string>; body: string },
  onEvent: (event: ProxyEvent) => void
): () => void {
  const controller = new AbortController();
  void (async () => {
    try {
      const response = await fetch("/api/ai/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(payload),
        signal: controller.signal,
        credentials: "omit",
        cache: "no-store",
      });
      if (!response.ok) {
        let detail = "";
        try {
          const data = (await response.json()) as { detail?: string; message?: string };
          detail = data.detail || data.message || "";
        } catch {
          detail = await response.text().catch(() => "");
        }
        onEvent({ type: "error", status: response.status, detail: detail.slice(0, 1200) });
        return;
      }
      if (!response.body) {
        onEvent({ type: "error", detail: "Yapay zekâ proxy yanıt gövdesi boş." });
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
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
          try {
            const event = JSON.parse(raw) as ProxyEvent;
            onEvent(event);
          } catch {
            /* ignore partial frame */
          }
        }
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        onEvent({ type: "error", detail: "Yapay zekâ proxy bağlantısı kesildi." });
      }
    }
  })();
  return () => controller.abort();
}

export async function proxyListModels(
  payload: { url: string; headers: Record<string, string> }
): Promise<ProxyModelResult> {
  try {
    const response = await fetch("/api/ai/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      credentials: "omit",
      cache: "no-store",
    });
    const data = (await response.json().catch(() => ({}))) as ProxyModelResult;
    if (!response.ok) {
      return {
        ok: false,
        status: data.status || response.status,
        message: data.message || `Model listesi alınamadı (HTTP ${response.status}).`,
        detail: data.detail,
      };
    }
    return data;
  } catch {
    return { ok: false, message: "Yapay zekâ proxy'sine ulaşılamadı." };
  }
}
