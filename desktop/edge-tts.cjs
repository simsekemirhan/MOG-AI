/* MOG AI — Edge neural TTS (Microsoft Edge read-aloud websocket).
 * Best-effort, undocumented endpoint. Callers must fall back to system TTS.
 */
const crypto = require("node:crypto");

function randomHex(bytes) {
  return crypto.randomBytes(bytes).toString("hex");
}

function synthesizeEdgeSpeech(rawText, rawVoice, WebSocketImpl, prosody = {}) {
  const text = String(rawText || "").trim().slice(0, 1400);
  if (!text) return Promise.resolve({ ok: false, message: "Seslendirilecek metin boş." });
  const voice = /^[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural$/.test(String(rawVoice)) ? String(rawVoice) : "tr-TR-AhmetNeural";
  let WS = WebSocketImpl;
  if (!WS) {
    try {
      WS = require("ws");
    } catch {
      return Promise.resolve({ ok: false, message: "Edge Neural için 'ws' bağımlılığı eksik." });
    }
  }
  return new Promise((resolve) => {
    const requestId = randomHex(16);
    const connectionId = randomHex(16);
    const url =
      "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
      `?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4&ConnectionId=${connectionId}`;
    const ws = new WS(url, {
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
    const timer = setTimeout(() => finish({ ok: false, message: "Edge Neural sentezi zaman aşımına uğradı." }), 22000);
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
      const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const lang = voice.slice(0, 5);
      // Map the MOG UI rate (0.6–1.4) to Edge SSML percentages and keep a
      // slightly lower pitch for a warm, tok male timbre.
      const rateValue = Number(prosody.rate);
      const pitchValue = Number(prosody.pitch);
      const ratePct = Math.round((Math.min(1.5, Math.max(0.5, Number.isFinite(rateValue) ? rateValue : 1)) - 1) * 100);
      const pitchHz = Math.round(((Number.isFinite(pitchValue) ? pitchValue : 0.92) - 1) * 50);
      const rate = `${ratePct >= 0 ? "+" : ""}${ratePct}%`;
      const pitch = `${pitchHz >= 0 ? "+" : ""}${pitchHz}Hz`;
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'>` +
        `<voice name='${voice}'><prosody pitch='${pitch}' rate='${rate}' volume='+0%'>${escaped}</prosody></voice></speak>`;
      ws.send(`X-RequestId:${requestId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${timestamp}\r\nPath:ssml\r\n\r\n${ssml}`);
    });
    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        const buffer = Buffer.from(data);
        if (buffer.length < 2) return;
        const headerLength = buffer.readUInt16BE(0);
        const header = buffer.slice(2, 2 + headerLength).toString("utf8");
        if (header.includes("Path:audio")) chunks.push(buffer.slice(2 + headerLength));
        return;
      }
      if (data.toString("utf8").includes("Path:turn.end")) {
        if (!chunks.length) return finish({ ok: false, message: "Edge Neural ses verisi döndürmedi." });
        finish({ ok: true, audio: Buffer.concat(chunks).toString("base64"), mime: "audio/mpeg" });
      }
    });
    ws.on("error", () => finish({ ok: false, message: "Edge Neural servisine bağlanılamadı." }));
    ws.on("close", () => {
      if (!settled && chunks.length) {
        finish({ ok: true, audio: Buffer.concat(chunks).toString("base64"), mime: "audio/mpeg" });
      } else if (!settled) {
        finish({ ok: false, message: "Edge Neural bağlantısı ses üretmeden kapandı." });
      }
    });
  });
}

module.exports = { synthesizeEdgeSpeech };
