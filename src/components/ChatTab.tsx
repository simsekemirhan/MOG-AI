import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Cpu,
  Download,
  Globe2,
  Languages,
  Mic,
  MicOff,
  Music2,
  Send,
  Settings2,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useMog } from "@/state/MogContext";
import { PROVIDERS, formatClock, formatRelative, type ChatMessage } from "@/lib/mog";
import { RichText } from "@/components/RichText";
import { EnergySphere } from "@/components/EnergySphere";
import { MogMark, StatusDot } from "@/components/ui";
import { cn } from "@/utils/cn";

const SUGGESTIONS = [
  { icon: Cpu, label: "Sistem durumu", prompt: "Sistem durumumu göster", hint: "Gerçek cihaz verisi" },
  { icon: Music2, label: "Spotify'ı aç", prompt: "Spotify'ı aç", hint: "İzinli uygulama" },
  { icon: Globe2, label: "Dosyalarımı tara", prompt: "indeksi tara", hint: "Yerel meta veri" },
  { icon: Sparkles, label: "Neler yapabilirsin?", prompt: "Neler yapabilirsin?", hint: "Yetenekler" },
];

export function ChatTab() {
  const {
    chat,
    sendMessage,
    thinking,
    voice,
    settings,
    updateSettings,
    setTab,
    providerStatus,
    openUrl,
    notify,
    online,
    bridge,
  } = useMog();
  const [draft, setDraft] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const provider = PROVIDERS[settings.provider];

  const conversation = chat.filter((message) => message.action !== "welcome");
  const hasConversation = conversation.length > 0;
  const lastMessage = conversation[conversation.length - 1];
  const streamingText = thinking && lastMessage?.role === "assistant" ? lastMessage.content : "";
  const showThinking = thinking && !streamingText;

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }, [chat.length, thinking]);

  const submit = () => {
    const text = draft.trim();
    if (!text || thinking) return;
    if (voice.speaking) voice.stopSpeaking();
    setDraft("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.focus();
    }
    void sendMessage(text);
  };

  const copyMessage = async (message: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      notify("Panoya kopyalama tarayıcı tarafından engellendi.", "error");
    }
  };

  const statusText = voice.speaking
    ? "MOG konuşuyor"
    : voice.listening
      ? voice.interim
        ? "Seni dinliyorum…"
        : voice.sessionActive
          ? "Sohbet oturumu açık"
          : "Uyandırma sözcüğü bekliyor"
      : "Çekirdek hazır";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {!hasConversation ? (
          <div className="animate-rise px-4 pb-5 pt-4">
            <div className="mx-auto flex h-[128px] w-[128px] items-center justify-center">
              <EnergySphere
                levelRef={voice.levelRef}
                bandsRef={voice.bandsRef}
                listening={voice.listening}
                speaking={voice.speaking}
                thinking={thinking}
                sessionActive={voice.sessionActive}
              />
            </div>
            <div className="-mt-1 text-center">
              <div className="flex items-center justify-center gap-1.5">
                <StatusDot tone={voice.listening ? "active" : "online"} pulse={voice.listening} />
                <span className="font-mono-ui text-[8px] uppercase tracking-[0.17em] text-zinc-500">
                  MOG çekirdeği · {voice.listening ? "dinliyor" : "hazır"}
                </span>
              </div>
              <h2 className="mt-2 font-display text-[24px] font-normal tracking-[-0.025em] text-zinc-100">
                Ne yapıyoruz?
              </h2>
              <p className="mx-auto mt-1.5 max-w-[290px] text-pretty text-[11.5px] leading-relaxed text-zinc-500">
                <span className="text-zinc-300">“{settings.wakeWord.toUpperCase()}”</span> de, doğal sohbete devam et.
                Yaz veya konuş.
              </p>
              {voice.hint && voice.listening && !voice.sessionActive ? (
                <p className="mx-auto mt-2 max-w-[290px] rounded-lg border border-mog-500/20 bg-mog-500/[0.055] px-2.5 py-1.5 text-[10px] leading-relaxed text-mog-200/80">
                  {voice.hint}
                </p>
              ) : null}
            </div>

            {!online ? (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] p-3">
                <Globe2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <p className="text-[10.5px] leading-relaxed text-amber-200/80">
                  Cihaz çevrimdışı. Yerel komutlar çalışır; yapay zekâ ve internet araştırması bağlantı gelince etkinleşir.
                </p>
              </div>
            ) : !settings.micEnabled || providerStatus === "unconfigured" ? (
              <button
                onClick={() => setTab("settings")}
                className="mt-4 flex w-full items-center justify-between gap-3 rounded-xl border border-mog-500/20 bg-mog-500/[0.055] p-3 text-left transition hover:border-mog-500/35"
              >
                <div className="flex items-start gap-2">
                  <Settings2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mog-400" />
                  <p className="text-[10.5px] leading-relaxed text-zinc-300">
                    {!settings.micEnabled
                      ? "Mikrofon kapalı. Sesli sohbet için Ayarlar'dan aç."
                      : "Yapay zekâ sağlayıcısı yapılandırılmadı. Ayarlar'dan bağlantıyı tamamla."}
                  </p>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-mog-400" />
              </button>
            ) : voice.sttResolved === "none" ? (
              <button
                onClick={() => setTab("settings")}
                className="mt-4 flex w-full items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.045] p-3 text-left transition hover:border-amber-400/35"
              >
                <div className="flex items-start gap-2">
                  <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300/80" />
                  <p className="text-[10.5px] leading-relaxed text-amber-100/80">
                    Sesli sohbet için konuşma tanıma motorunu seç. Windows EXE içinde Web Speech anahtarı yok; Whisper
                    uyumlu bir servis adresi girip ses gönderimine izin ver.
                  </p>
                </div>
                <span className="shrink-0 rounded bg-amber-400/15 px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-amber-200/90">
                  ayarla
                </span>
              </button>
            ) : settings.autoStartListening && voice.supported && !voice.listening ? (
              <button
                onClick={() => void voice.startListening()}
                className="mt-4 flex w-full items-center justify-between gap-3 rounded-xl border border-mog-500/20 bg-mog-500/[0.055] p-3 text-left transition hover:border-mog-500/35"
              >
                <div className="flex items-start gap-2">
                  <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mog-400" />
                  <p className="text-[10.5px] leading-relaxed text-zinc-300">
                    Eller serbest mod hazır. Tarayıcı izni bekleniyor; mikrofonu bir kez etkinleştir.
                  </p>
                </div>
                <span className="shrink-0 rounded bg-mog-500/15 px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-mog-300">
                  etkinleştir
                </span>
              </button>
            ) : (
              <div className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.022] py-2">
              <span
                className={cn(
                  "h-1 w-1 rounded-full",
                  providerStatus !== "online" ? "bg-amber-400" : "bg-emerald-400"
                )}
              />
              <span className="font-mono-ui text-[8.5px] uppercase tracking-[0.1em] text-zinc-500">
                {providerStatus !== "online"
                  ? "sağlayıcı yapılandırılmadı"
                  : `${provider.label} · ${providerProviderNote(provider.id, bridge)}`}
              </span>
            </div>
            )}

            <button
              onClick={() => window.dispatchEvent(new Event("mog:download"))}
              className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-mog-500/20 bg-gradient-to-r from-mog-500/[0.08] to-transparent px-3 py-2.5 text-left transition hover:border-mog-500/35"
            >
              <span className="flex items-center gap-2">
                <Download className="h-3.5 w-3.5 text-mog-400" />
                <span>
                  <span className="block text-[10.5px] font-medium text-zinc-200">Windows uygulamasını indir</span>
                  <span className="block text-[8.5px] text-zinc-500">Kur, aç; bilgisayar kontrolü hazır</span>
                </span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-mog-400" />
            </button>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {SUGGESTIONS.map((suggestion) => {
                const Icon = suggestion.icon;
                return (
                  <button
                    key={suggestion.label}
                    onClick={() => {
                      if (voice.speaking) voice.stopSpeaking();
                      void sendMessage(suggestion.prompt);
                    }}
                    disabled={thinking}
                    className="group flex flex-col items-start rounded-xl border border-white/[0.065] bg-white/[0.022] p-3 text-left transition hover:border-mog-500/25 hover:bg-white/[0.04] disabled:opacity-50"
                  >
                    <Icon className="h-3.5 w-3.5 text-zinc-500 transition group-hover:text-mog-400" />
                    <span className="mt-2 text-[11px] font-medium leading-tight text-zinc-300">{suggestion.label}</span>
                    <span className="mt-0.5 text-[9px] text-zinc-600">{suggestion.hint}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-start gap-2 px-1">
              <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-zinc-700" />
              <p className="text-[9.5px] leading-relaxed text-zinc-600">
                Bilgisayar işlemleri yalnızca izinli araçlar ve onaylı masaüstü köprüsü üzerinden yürütülür. Serbest terminal
                komutu çalıştırılmaz.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-5 px-3.5 pb-5 pt-4">
            <div className="flex items-center gap-2">
              <span className="h-px flex-1 bg-white/[0.055]" />
              <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.16em] text-zinc-600">Bugün</span>
              <span className="h-px flex-1 bg-white/[0.055]" />
            </div>
            {conversation.map((message) => (
              <article key={message.id} className="animate-rise">
                {message.role === "user" ? (
                  <div className="flex flex-col items-end">
                    <div className="max-w-[88%] rounded-2xl rounded-br-md border border-mog-500/20 bg-mog-500/[0.075] px-3.5 py-2.5 text-[12px] leading-[1.65] text-zinc-100">
                      <p className="whitespace-pre-wrap break-words">{message.content}</p>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 pr-1 font-mono-ui text-[7.5px] uppercase tracking-[0.1em] text-zinc-600">
                      <span>sen</span>
                      <span className="h-0.5 w-0.5 rounded-full bg-zinc-600" />
                      <span>{formatClock(new Date(message.at), settings.language)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2.5">
                    <MogMark size={25} className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-[10.5px] font-medium tracking-[0.04em] text-zinc-300">MOG</span>
                          {message.action ? (
                            <span className="rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-500">
                              {message.action === "research" ? "araştırma" : message.action}
                            </span>
                          ) : null}
                        </div>
                        <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-zinc-600">
                          {formatClock(new Date(message.at), settings.language)}
                        </span>
                      </div>
                      <div
                        className={cn(
                          "relative mt-1.5 overflow-hidden rounded-xl rounded-tl-md border px-3.5 py-2.5 text-[12px] text-zinc-300",
                          message.error
                            ? "border-mog-500/25 bg-mog-950/30"
                            : "border-white/[0.07] bg-[linear-gradient(180deg,rgba(18,18,25,0.94),rgba(12,12,17,0.9))] shadow-[inset_0_1px_0_rgba(255,255,255,0.025)]"
                        )}
                      >
                        <RichText content={message.content} />
                        {thinking && message.id === lastMessage?.id ? (
                          <span className="ml-0.5 inline-block h-3 w-[2px] translate-y-0.5 animate-blink bg-mog-400" />
                        ) : null}
                      </div>
                      {message.sources && message.sources.length > 0 ? (
                        <div className="mt-2 space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <Globe2 className="h-3 w-3 text-zinc-600" />
                            <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.14em] text-zinc-600">
                              {message.sources.length} doğrulanabilir kaynak
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {message.sources.slice(0, 4).map((source, index) => (
                              <button
                                key={`${source.url}-${index}`}
                                onClick={() => void openUrl(source.url, source.title)}
                                title={source.title}
                                className="flex max-w-[220px] items-center gap-1.5 rounded-md border border-white/[0.07] bg-white/[0.025] px-2 py-1 text-[9px] text-zinc-500 transition hover:border-mog-500/25 hover:text-zinc-300"
                              >
                                <span className="font-mono-ui text-[8px] text-mog-400/80">{index + 1}</span>
                                <span className="truncate">{source.title}</span>
                                <ArrowUpRight className="h-2.5 w-2.5 shrink-0" />
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      <div className="mt-1.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => voice.speak(message.content)}
                            className="flex items-center gap-1 rounded px-1.5 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-zinc-600 transition hover:bg-white/[0.04] hover:text-zinc-300"
                            title="Bu yanıtı seslendir"
                          >
                            <Volume2 className="h-3 w-3" />
                            dinle
                          </button>
                          <button
                            onClick={() => void copyMessage(message)}
                            className="flex items-center gap-1 rounded px-1.5 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-zinc-600 transition hover:bg-white/[0.04] hover:text-zinc-300"
                            title="Yanıtı kopyala"
                          >
                            {copiedId === message.id ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                            {copiedId === message.id ? "kopyalandı" : "kopyala"}
                          </button>
                        </div>
                        <span className="font-mono-ui text-[7px] uppercase tracking-[0.09em] text-zinc-700">
                          {formatRelative(message.at, settings.language)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            ))}

            {showThinking ? (
              <div className="flex gap-2.5">
                <MogMark size={25} className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-[10.5px] font-medium tracking-[0.04em] text-zinc-300">MOG</span>
                    <span className="flex gap-1">
                      <span className="h-1 w-1 animate-blink rounded-full bg-mog-500" />
                      <span className="h-1 w-1 animate-blink rounded-full bg-mog-500 [animation-delay:180ms]" />
                      <span className="h-1 w-1 animate-blink rounded-full bg-mog-500 [animation-delay:360ms]" />
                    </span>
                  </div>
                  <div className="mt-1.5 inline-flex items-center gap-2 rounded-xl rounded-tl-md border border-white/[0.065] bg-[#0e0e14]/85 px-3 py-2">
                    <span className="font-mono-ui text-[8px] uppercase tracking-[0.12em] text-zinc-500">düşünüyor</span>
                    <span className="text-[10px] text-zinc-600">{provider.label}</span>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-white/[0.06] bg-gradient-to-t from-[#08080b] via-[#08080b] to-[#08080b]/85 px-3 pb-2.5 pt-2">
        {voice.listening ? (
          <div
            className={cn(
              "mb-2 rounded-xl border px-2.5 py-2 transition-colors",
              voice.interim
                ? "border-mog-500/30 bg-mog-500/[0.055]"
                : "border-white/[0.07] bg-white/[0.022]"
            )}
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-mono-ui text-[7px] uppercase tracking-[0.14em] text-mog-300/80">
                <span className="h-1 w-1 animate-blink rounded-full bg-mog-500" />
                canlı metin · anlık
              </span>
              <span className="font-mono-ui text-[6.5px] uppercase tracking-[0.08em] text-zinc-600">
                {voice.sessionActive ? "oturum açık" : "“MOG” beklemede"}
              </span>
            </div>
            <p className={cn("mt-1 min-h-[17px] text-[12px] leading-relaxed", voice.interim ? "text-zinc-100" : "text-zinc-600")}>
              {voice.interim || "Seni dinliyorum…"}
              {voice.interim ? <span className="ml-0.5 inline-block h-3 w-[2px] translate-y-0.5 animate-blink bg-mog-400" /> : null}
            </p>
          </div>
        ) : null}

        <div className="mb-1.5 flex min-h-[16px] items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={cn(
                "h-1 w-1 shrink-0 rounded-full",
                voice.speaking
                  ? "bg-mog-500"
                  : voice.listening
                    ? "animate-blink bg-mog-500"
                    : voice.sessionActive
                      ? "bg-emerald-400"
                      : "bg-zinc-600"
              )}
            />
            <span className="truncate font-mono-ui text-[8px] uppercase tracking-[0.12em] text-zinc-500">
              {thinking ? (streamingText ? "MOG yanıtlıyor · streaming" : "MOG düşünüyor") : statusText}
            </span>
            {voice.interim ? (
              <span className="truncate text-[9.5px] italic text-zinc-400">“{voice.interim}”</span>
            ) : null}
            {voice.sessionActive && !voice.speaking ? (
              <span className="hidden shrink-0 rounded border border-emerald-400/15 bg-emerald-400/[0.05] px-1.5 py-0.5 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-emerald-300/70 sm:inline">
                oturum açık
              </span>
            ) : null}
          </div>
          {voice.speaking ? (
            <button
              onClick={voice.stopSpeaking}
              className="flex shrink-0 items-center gap-1 rounded border border-mog-500/25 bg-mog-500/[0.08] px-1.5 py-1 font-mono-ui text-[7px] uppercase tracking-[0.09em] text-mog-300 transition hover:bg-mog-500/15"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              durdur
            </button>
          ) : (
            <span className="shrink-0 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-700">
              {bridge ? "masaüstü" : "tarayıcı"}
            </span>
          )}
        </div>

        {voice.voiceError ? (
          <p className="mb-1.5 line-clamp-2 px-1 text-[9px] leading-relaxed text-amber-300/70">{voice.voiceError}</p>
        ) : null}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className={cn(
            "rounded-xl border bg-[#0f0f15] p-1.5 transition-colors",
            voice.listening ? "border-mog-500/35 shadow-[0_0_0_3px_rgba(255,49,73,0.04)]" : "border-white/[0.085] focus-within:border-white/20"
          )}
        >
          <textarea
            ref={textareaRef}
            value={draft}
            rows={1}
            onChange={(event) => {
              setDraft(event.target.value);
              const el = event.currentTarget;
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 104)}px`;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={
              voice.listening
                ? voice.sessionActive
                  ? "Konuş ya da yaz…"
                  : `“${settings.wakeWord}” de ya da yaz…`
                : "MOG'a bir şey sor…"
            }
            maxLength={4000}
            className="max-h-[104px] min-h-[38px] w-full resize-none bg-transparent px-2 pb-1 pt-1.5 text-[12.5px] leading-relaxed text-zinc-100 outline-none placeholder:text-zinc-600"
            aria-label="MOG'a mesaj yaz"
          />
          <div className="flex items-center justify-between gap-1 px-0.5">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  if (voice.speaking) {
                    voice.stopSpeaking();
                    return;
                  }
                  voice.toggleListening();
                }}
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-lg transition",
                  voice.listening
                    ? "bg-mog-500/15 text-mog-400"
                    : "text-zinc-500 hover:bg-white/[0.055] hover:text-zinc-200"
                )}
                aria-label={voice.listening ? "Dinlemeyi durdur" : "Mikrofonu aç"}
                title={voice.listening ? "Dinlemeyi durdur" : "Sesli komut"}
              >
                {voice.listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ ttsEnabled: !settings.ttsEnabled })}
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-lg transition hover:bg-white/[0.055]",
                  settings.ttsEnabled ? "text-zinc-400 hover:text-zinc-200" : "text-zinc-600"
                )}
                aria-label={settings.ttsEnabled ? "Seslendirmeyi kapat" : "Seslendirmeyi aç"}
                title={settings.ttsEnabled ? "Seslendirme açık" : "Seslendirme kapalı"}
              >
                {settings.ttsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ language: settings.language === "tr-TR" ? "en-US" : "tr-TR" })}
                className="flex h-7 items-center gap-1 rounded-lg px-1.5 text-zinc-500 transition hover:bg-white/[0.055] hover:text-zinc-200"
                title="Ses tanıma ve yanıt dilini değiştir"
                aria-label="Dili değiştir"
              >
                <Languages className="h-3.5 w-3.5" />
                <span className="font-mono-ui text-[8px] tracking-[0.05em]">{settings.language === "tr-TR" ? "TR" : "EN"}</span>
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="hidden font-mono-ui text-[7px] uppercase tracking-[0.09em] text-zinc-700 sm:inline">
                {provider.label}
              </span>
              <button
                type="submit"
                disabled={!draft.trim() || thinking}
                className="flex h-7 items-center gap-1.5 rounded-lg bg-mog-600 px-2.5 text-white transition hover:bg-mog-500 disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-zinc-600"
                aria-label="Mesajı gönder"
              >
                <span className="font-mono-ui text-[8px] font-medium uppercase tracking-[0.1em]">gönder</span>
                <Send className="h-3 w-3" />
              </button>
            </div>
          </div>
        </form>

            <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
          <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-zinc-700">
            Enter gönder · Shift+Enter satır
          </span>
          <span className="flex items-center gap-1.5 truncate font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-zinc-700">
            <span className="h-1 w-1 rounded-full bg-emerald-400/50" />
            {provider.model || provider.label}
          </span>
        </div>
      </div>
    </div>
  );
}

function providerProviderNote(providerId: keyof typeof PROVIDERS, bridge: boolean): string {
  const provider = PROVIDERS[providerId];
  if (provider.id === "ollama") return "yerel model";
  if (provider.id === "pollinations") return "API bağlı bulut";
  if (provider.id === "airforce") return "ücretsiz · topluluk limiti";
  if (provider.id === "evren") return "streaming gateway";
  return provider.needsKey ? (bridge ? "API bağlı" : "API anahtarı") : "hazır";
}
