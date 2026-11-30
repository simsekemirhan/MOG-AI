/* MOG AI — opt-in speech-to-text bridge.
 *
 * The packaged Electron build does not ship Google's speech service keys, so
 * Web Speech recognition cannot work there. This module forwards a short,
 * user-approved audio segment to an OpenAI-compatible
 * POST /audio/transcriptions endpoint chosen by the user. Nothing is sent
 * unless the user explicitly enables it in Settings.
 *
 * Security:
 *  - https only (plain http is accepted for loopback test servers)
 *  - no URL credentials, no redirects, private hosts resolved and rejected
 *  - strict size limit, short timeout, no audio persisted to disk
 */
const dns = require("node:dns").promises;

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const loop = (host) => host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
const PRIVATE = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.|::1$|fc00:|fd[0-9a-f]{2}:|fe80:)/i;

function validateSttUrl(raw) {
  try {
    const url = new URL(String(raw || "").trim());
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (url.username || url.password) return null;
    if (url.protocol === "http:" && !loop(url.hostname)) return null;
    if (!loop(url.hostname) && PRIVATE.test(url.hostname)) return null;
    const pathname = url.pathname.replace(/\/+$/, "");
    if (!/\/audio\/transcriptions$/.test(pathname)) {
      url.pathname = `${pathname}/audio/transcriptions`.replace(/\/{2,}/g, "/");
    }
    return url;
  } catch {
    return null;
  }
}

function audioExtension(mime) {
  const value = String(mime || "").toLowerCase();
  if (value.includes("wav")) return "wav";
  if (value.includes("mp4") || value.includes("m4a")) return "m4a";
  if (value.includes("mpeg") || value.includes("mp3")) return "mp3";
  if (value.includes("ogg")) return "ogg";
  return "webm";
}

async function transcribeAudio(payload = {}) {
  const target = validateSttUrl(payload.baseUrl);
  if (!target) {
    return { ok: false, message: "Konuşma servisi adresi geçerli bir https adresi değil." };
  }
  if (!loop(target.hostname)) {
    let addresses;
    try {
      addresses = await dns.lookup(target.hostname, { all: true, verbatim: true });
    } catch {
      return { ok: false, message: "Konuşma servisi alan adı çözümlenemedi." };
    }
    if (!addresses.length || addresses.some((entry) => PRIVATE.test(entry.address))) {
      return { ok: false, message: "Konuşma servisi özel ağa çözümleniyor; reddedildi." };
    }
  }
  const model = String(payload.model || "").trim().slice(0, 80);
  if (!model) return { ok: false, message: "Konuşma modeli belirtilmemiş." };
  let buffer;
  try {
    buffer = Buffer.from(String(payload.audio || ""), "base64");
  } catch {
    return { ok: false, message: "Ses verisi okunamadı." };
  }
  if (!buffer.length) return { ok: false, message: "Ses kaydı boş." };
  if (buffer.length > MAX_AUDIO_BYTES) return { ok: false, message: "Ses kaydı çok uzun." };

  const mime = String(payload.mime || "audio/webm").slice(0, 60);
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mime }), `mog-voice.${audioExtension(mime)}`);
  form.append("model", model);
  if (payload.language) form.append("language", String(payload.language).slice(0, 12));
  form.append("response_format", "json");
  if (payload.prompt) form.append("prompt", String(payload.prompt).slice(0, 200));

  const headers = { Accept: "application/json" };
  const apiKey = String(payload.apiKey || "").trim();
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(target, {
      method: "POST",
      headers,
      body: form,
      signal: controller.signal,
      redirect: "error",
    });
    const raw = await response.text();
    if (!response.ok) {
      let detail = raw.slice(0, 300);
      try {
        const parsed = JSON.parse(raw);
        detail = parsed?.error?.message || parsed?.message || detail;
      } catch {
        /* plain text */
      }
      return {
        ok: false,
        message:
          response.status === 401
            ? "Konuşma servisi anahtarı reddedildi. Ayarlar → Ses ve mikrofon bölümünden kontrol et."
            : `Konuşma servisi ${response.status} döndürdü. ${detail}`,
      };
    }
    let text = "";
    try {
      const data = JSON.parse(raw);
      text = typeof data?.text === "string" ? data.text : "";
    } catch {
      text = raw;
    }
    text = text.trim();
    if (!text) return { ok: false, message: "Konuşma servisi metin döndürmedi." };
    return { ok: true, text: text.slice(0, 2000) };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error && error.name === "AbortError"
          ? "Konuşma servisi zaman aşımına uğradı."
          : "Konuşma servisine ulaşılamadı.",
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { transcribeAudio, validateSttUrl };
