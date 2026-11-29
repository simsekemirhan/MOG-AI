/* MOG AI — Turkish speech quality helpers.
 * Applied to speech-recognition output before intent matching and to text
 * before it reaches the TTS engine, so recognition and pronunciation are
 * both improved without touching the AI provider.
 */

const APP_FIXES: Array<[RegExp, string]> = [
  [/\b(spotifi|spotfy|spotifay|spotify|spotifay)\b/gi, "spotify"],
  [/\b(diskor|diskord|diskard|discort|discord)\b/gi, "discord"],
  [/\b(steem|stim|istim|steam)\b/gi, "steam"],
  [/\b(valoran|valarent|valarant|valorant)\b/gi, "valorant"],
  [/\b(vi es kod|vs kot|vs kod|viskod|vskod|vs code)\b/gi, "vs code"],
  [/\b(krom|krom tarayıcı|chrome tarayıcı)\b/gi, "chrome"],
  [/\b(hesap makinası|hesap makinesi|hesap makine)\b/gi, "hesap makinesi"],
  [/\b(dosya gezgini|dosya yöneticisi|explorer)\b/gi, "dosya gezgini"],
  [/\b(vot sap|whatsap|whatsapp web|vatsap)\b/gi, "whatsapp"],
  [/\b(yutub|youtube|yutup)\b/gi, "youtube"],
  [/\b(evren ey ay|evren ai)\b/gi, "evren ai"],
];

const COMMAND_FIXES: Array<[RegExp, string]> = [
  // Turkish STT often hears "aç" as "aş/as/açsana".
  [/\b(aş|as)\s*(mısın|misin|mı|mi)?\s*$/i, "aç"],
  [/\b(aç\s*sana|açar mısın|açarmısın|acarmisin)\s*$/i, "aç"],
  [/\b(açmak\s+istiyorum)\s*$/i, "aç"],
  [/\b(göster|goster)\b/gi, "göster"],
  [/\b(dinlemeyi\s+bırak|uyu|kapat\s+mikrofonu)\b/gi, "uyu"],
  [/\b(sesi\s+yükselt|sesi\s+aç)\b/gi, "sesi yükselt"],
  [/\b(sesi\s+azalt|sesi\s+kıs|sesi\s+düşür)\b/gi, "sesi azalt"],
];

const FILLERS = /^(ee+|ıı+|hmm+|şey|bir) (ee+|ıı+|hmm+)\b/i;

export function normalizeTurkishTranscript(value: string): string {
  let text = value.replace(/\s+/g, " ").trim();
  if (!text) return text;
  text = text.replace(FILLERS, "").replace(/\s+/g, " ").trim();
  for (const [pattern, replacement] of APP_FIXES) text = text.replace(pattern, replacement);
  for (const [pattern, replacement] of COMMAND_FIXES) text = text.replace(pattern, replacement);
  // Restore sentence start capital and trailing full stop for one-command utterances.
  if (/^(aç|kapat|araştır|ara|göster|uyu|spotify|discord|steam|valorant|chrome)\b/.test(text)) {
    text = text.charAt(0).toLocaleUpperCase("tr-TR") + text.slice(1);
  }
  if (/^(aç|uyu|kapat)$/.test(text)) text = text.replace(/^aç$/, "aç");
  return text;
}

/** Makes text more natural when read by a Turkish neural voice. */
export function turkishSpeakable(text: string): string {
  return text
    .replace(/\[(\d+)\]/g, "")
    .replace(/(\d)\s*%/g, "%$1")
    .replace(/%(\d+)/g, "yüzde $1")
    .replace(/\b(CPU|GPU)\b/g, (unit) => (unit === "CPU" ? "si pi yu" : "ci pi yu"))
    .replace(/\bRAM\b/g, "ram")
    .replace(/\bSSD\b/g, "es es di")
    .replace(/\bHDD\b/g, "hard disk")
    .replace(/\b(\d+)\s?TB\b/g, "$1 terabayt")
    .replace(/\b(\d+)\s?GB\b/g, "$1 gigabayt")
    .replace(/\b(\d+)\s?MB\b/g, "$1 megabayt")
    .replace(/\b(\d+)\s?KB\b/g, "$1 kilobayt")
    .replace(/\b(\d+)\s?ms\b/g, "$1 milisaniye")
    .replace(/\bAI\b/g, "ey ay")
    .replace(/\bAPI\b/g, "ey pi ay")
    .replace(/\bURL\b/g, "u ar el")
    .replace(/\bFPS\b/g, "ef pi es")
    .replace(/\bHTML\b/g, "eç ti em el")
    .replace(/\bCSS\b/g, "ce es es")
    .replace(/\bJS\b/g, "ce es")
    .replace(/\bTS\b/g, "ti es")
    .replace(/\bVS Code\b/g, "vi es kod")
    .replace(/\bhttp(s)?:\/\//g, "bağlantı ")
    .replace(/→/g, ", sonra ")
    .replace(/\+/g, " artı ")
    .replace(/&/g, " ve ")
    .replace(/@/g, " et ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Highlight text that will be spoken while the model is still streaming. */
export function splitSpeechSentences(buffer: string): { ready: string; rest: string } {
  const parts = buffer.split(/(?<=[.!?…])\s+|\n+/);
  if (parts.length < 2) return { ready: "", rest: buffer };
  const rest = parts.pop() ?? "";
  return { ready: parts.join(" ").trim(), rest };
}
