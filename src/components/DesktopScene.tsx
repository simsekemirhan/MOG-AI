import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BrainCircuit,
  Cpu,
  Database,
  FolderSearch,
  Globe2,
  Mic,
  MicOff,
  Monitor,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import { useMog } from "@/state/MogContext";
import { APP_CATALOG, PROVIDERS, formatClock, formatDate, formatRelative, greeting } from "@/lib/mog";
import { EnergySphere } from "@/components/EnergySphere";
import { DigitalFace } from "@/components/DigitalFace";
import { StatusDot, TinyBars } from "@/components/ui";
import { cn } from "@/utils/cn";

export function DesktopScene() {
  const {
    settings,
    voice,
    providerStatus,
    connection,
    memories,
    bridge,
    indexInfo,
    stats,
    online,
    setTab,
    activity,
    research,
    thinking,
    setMicEnabled,
  } = useMog();
  const [clock, setClock] = useState(() => formatClock());
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const tick = () => {
      setClock(formatClock(new Date(), settings.language));
      setNow(new Date());
    };
    tick();
    const interval = window.setInterval(tick, 20_000);
    return () => window.clearInterval(interval);
  }, [settings.language]);

  const provider = PROVIDERS[settings.provider];
  const micState = !voice.supported
    ? { tone: "off" as const, label: "Desteklenmiyor" }
    : !settings.micEnabled
      ? { tone: "off" as const, label: "Kapalı" }
      : voice.listening
        ? { tone: "active" as const, label: voice.sessionActive ? "Canlı · oturum açık" : "Canlı · “MOG” bekliyor" }
        : { tone: "warn" as const, label: "Hazır · başlatılmadı" };
  const micLabel = voice.speaking
    ? "Konuşmayı durdur"
    : voice.listening
      ? "Dinlemeyi durdur"
      : !settings.micEnabled
        ? "Mikrofon Ayarlar'dan kapalı"
        : "Mikrofonu aç";

  const services = [
    {
      label: "Yapay zekâ",
      value:
        providerStatus !== "online"
          ? "Yapılandırılmadı"
          : !online
            ? "Çevrimdışı"
            : connection === "verified"
              ? `${provider.label} · doğrulandı`
              : connection === "failed"
                ? `${provider.label} · hata`
                : `${provider.label} · test bekliyor`,
      tone:
        providerStatus === "online" && online && connection === "verified"
          ? ("online" as const)
          : ("warn" as const),
      icon: Sparkles,
      tab: "settings" as const,
    },
    {
      label: "Mikrofon",
      value: micState.label,
      tone: micState.tone,
      icon: voice.listening ? Mic : MicOff,
      tab: "settings" as const,
    },
    {
      label: "Ses motoru",
      value: settings.ttsEnabled ? voice.preferredVoiceName || "Sistem sesi" : "Kapalı",
      tone: settings.ttsEnabled && voice.supported ? ("online" as const) : ("off" as const),
      icon: Volume2,
      tab: "settings" as const,
    },
    {
      label: "Hafıza",
      value: settings.memoryEnabled ? `${memories.length} kayıt · açık` : "Kapalı",
      tone: settings.memoryEnabled ? ("online" as const) : ("off" as const),
      icon: BrainCircuit,
      tab: "memory" as const,
    },
    {
      label: "İnternet",
      value: online ? "Bağlı" : "Çevrimdışı",
      tone: online ? ("online" as const) : ("warn" as const),
      icon: Globe2,
      tab: "research" as const,
    },
    {
      label: "Masaüstü köprüsü",
      value: bridge ? "Güvenli · bağlı" : "Tarayıcı modu",
      tone: bridge ? ("online" as const) : ("warn" as const),
      icon: Monitor,
      tab: "control" as const,
    },
    {
      label: "Yerel dosyalar",
      value: bridge ? `${(indexInfo?.indexed ?? 0).toLocaleString("tr-TR")} öğe` : "Masaüstü gerekli",
      tone: bridge && indexInfo?.indexed ? ("online" as const) : ("warn" as const),
      icon: FolderSearch,
      tab: "files" as const,
    },
  ];

  const recent = activity.slice(0, 3);
  const name = settings.userName.trim();

  return (
    <section className="relative hidden min-w-0 flex-1 overflow-hidden border-r border-white/[0.055] bg-ink-950 lg:flex">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_39%_44%,rgba(185,16,42,0.18),transparent_52%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(255,49,73,0.055),transparent_38%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_16%_86%,rgba(255,49,73,0.055),transparent_34%)]" />
        <div className="grid-surface absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_46%_42%,black_18%,transparent_76%)]" />
        <div className="absolute -left-40 top-1/4 h-96 w-96 rounded-full bg-mog-700/[0.09] blur-[110px]" />
        <div className="absolute -right-24 top-1/2 h-[520px] w-[520px] -translate-y-1/2 rounded-full border border-mog-500/[0.05] opacity-70" />
        <div className="absolute -right-16 top-1/2 h-[380px] w-[380px] -translate-y-1/2 animate-[orbitSpin_52s_linear_infinite] rounded-full border border-dashed border-white/[0.045]" />
        <div className="absolute bottom-[5%] left-1/2 h-[260px] w-[min(680px,82%)] -translate-x-1/2 opacity-[0.15] [mask-image:linear-gradient(to_top,black,transparent)]">
          <div className="holo-grid h-full w-full" />
        </div>
        <div className={cn("scanline absolute inset-x-0 top-0 h-24 opacity-40", settings.performanceMode && "hidden")} />
        <div className="noise-surface absolute inset-0 opacity-[0.032]" />
        <div className="absolute right-0 top-0 h-full w-px bg-gradient-to-b from-transparent via-mog-500/25 to-transparent" />
        <div className="absolute left-3 top-1/2 hidden -translate-y-1/2 -rotate-90 whitespace-nowrap font-mono-ui text-[7.5px] uppercase tracking-[0.4em] text-white/[0.13] xl:block">
          Augmented personal intelligence
        </div>
      </div>

      <div className="relative z-10 flex h-full w-full flex-col px-6 py-5 xl:px-10 xl:py-7">
        <div className="flex items-start justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="h-px w-7 bg-mog-500" />
              <span className="font-mono-ui text-[8.5px] uppercase tracking-[0.2em] text-zinc-500">
                MOG / Kişisel çekirdek
              </span>
              <span className="rounded border border-white/[0.07] bg-white/[0.025] px-1.5 py-0.5 font-mono-ui text-[7.5px] uppercase tracking-[0.13em] text-zinc-600">
                {bridge ? "desktop" : "web"} · v3.2
              </span>
            </div>
            <h1 className="mt-3 font-display text-[32px] font-normal leading-[1.08] tracking-[-0.03em] text-zinc-100 xl:text-[38px]">
              {greeting(now, settings.language)}
              {name ? <span className="text-zinc-400">, {name}</span> : <span className="text-mog-500">.</span>}
            </h1>
            <p className="mt-2 max-w-[400px] text-pretty text-[11.5px] leading-relaxed text-zinc-400 xl:text-[12.5px]">
              Sesle uyandır, doğal konuş. İzin verdiğin işleri gerçek araçlarla yaparım.
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end pt-1">
            <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">{formatDate(now, settings.language)}</span>
            <span className="mt-1 font-display text-[25px] font-light leading-none tracking-[-0.02em] text-zinc-200">{clock}</span>
            <span className="mt-2 flex items-center gap-1.5 font-mono-ui text-[8px] uppercase tracking-[0.12em] text-zinc-400">
              <StatusDot tone={online ? "online" : "warn"} pulse={online} />
              {online ? "Sistem çevrimiçi" : "Çevrimdışı"}
            </span>
          </div>
        </div>

        <div className="mt-2 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_242px] items-center gap-5 xl:gap-8">
          <div className="relative mx-auto flex h-full w-full max-w-[540px] flex-col items-center justify-center">
            <div className="relative w-full max-w-[min(400px,44vh)]">
              <div className="absolute -top-1 left-0 z-10">
                <div className="flex items-center gap-1.5">
                  <span className={cn("h-1 w-1 rounded-full", voice.listening ? "bg-mog-500" : "bg-zinc-600")} />
                  <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.17em] text-zinc-500">
                    Ses frekansı · {voice.listening ? "canlı giriş" : "beklemede"}
                  </span>
                </div>
              </div>
              <div className="absolute -top-1 right-0 z-10 flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-black/30 px-2 py-1 backdrop-blur">
                <span
                  className={cn(
                    "h-1 w-1 rounded-full",
                    voice.speaking ? "bg-mog-500" : voice.listening ? "animate-blink bg-mog-500" : "bg-zinc-600"
                  )}
                />
                <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.14em] text-zinc-400">
                  {voice.speaking ? "Yanıtlıyor" : voice.listening ? "Dinliyor" : "Bekleme"}
                </span>
              </div>
              <div className="absolute left-0 top-1/2 z-10 -translate-y-1/2">
                <span className="font-mono-ui text-[7px] uppercase tracking-[0.14em] text-white/15" style={{ writingMode: "vertical-rl" }}>
                  MOG-01 / CORE
                </span>
              </div>
              <div className="absolute right-0 top-1/2 z-10 -translate-y-1/2">
                <span className="font-mono-ui text-[7px] uppercase tracking-[0.14em] text-white/15" style={{ writingMode: "vertical-rl" }}>
                  TR / EN · AES
                </span>
              </div>
              <EnergySphere
                levelRef={voice.levelRef}
                bandsRef={voice.bandsRef}
                listening={voice.listening}
                speaking={voice.speaking}
                thinking={thinking}
                sessionActive={voice.sessionActive}
                reduced={settings.performanceMode}
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative aspect-square w-[56%]">
                  <DigitalFace
                    levelRef={voice.levelRef}
                    bandsRef={voice.bandsRef}
                    listening={voice.listening}
                    speaking={voice.speaking}
                    thinking={thinking}
                    sessionActive={voice.sessionActive}
                    reduced={settings.performanceMode}
                  />
                </div>
              </div>
            </div>

            <div className="relative z-10 -mt-5 flex flex-col items-center xl:-mt-3">
              <div className="flex items-center gap-4">
                <div className="hidden w-[96px] justify-end sm:flex">
                  <TinyBars active={voice.listening || voice.speaking} bars={9} />
                </div>
                <button
                  onClick={() => {
                    if (!settings.micEnabled) void setMicEnabled(true);
                    else voice.toggleListening();
                  }}
                  className={cn(
                    "group relative flex h-[54px] w-[54px] items-center justify-center rounded-full border transition-all",
                    voice.listening
                      ? "border-mog-400/60 bg-mog-600 text-white shadow-[0_0_34px_-4px_rgba(255,49,73,0.7)]"
                      : "border-white/[0.12] bg-white/[0.055] text-zinc-200 hover:border-mog-500/50 hover:bg-mog-500/10 hover:text-mog-300"
                  )}
                  aria-label={micLabel}
                  title={voice.supported ? micLabel : "Bu tarayıcı konuşma tanımayı desteklemiyor"}
                >
                  <span className="absolute inset-0 rounded-full border border-white/10 opacity-0 transition group-hover:opacity-100" />
                  {voice.listening ? <MicOff className="h-[19px] w-[19px]" /> : <Mic className="h-[19px] w-[19px]" />}
                  {voice.listening ? <span className="absolute inset-[-5px] animate-ping rounded-full border border-mog-500/20" /> : null}
                </button>
                {voice.speaking ? (
                  <button
                    onClick={voice.stopSpeaking}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300 transition hover:border-mog-500/40 hover:text-mog-300"
                    aria-label="Konuşmayı durdur"
                    title="MOG'un sesini kes"
                  >
                    <Square className="h-3 w-3 fill-current" />
                  </button>
                ) : (
                  <div className="hidden h-9 items-center gap-1 sm:flex">
                    <span className="font-mono-ui text-[7px] uppercase tracking-[0.12em] text-zinc-700">kanal</span>
                    <span className="ml-1 font-mono-ui text-[8px] tracking-[0.1em] text-zinc-500">
                      {voice.listening ? "AKTİF" : "SESSİZ"}
                    </span>
                  </div>
                )}
                <div className="hidden w-[96px] sm:flex">
                  <TinyBars active={voice.speaking || voice.listening} bars={9} />
                </div>
              </div>
              {voice.listening && voice.interim ? (
                <div className="mt-2 max-w-[360px] rounded-lg border border-mog-500/20 bg-black/45 px-3 py-2 backdrop-blur">
                  <p className="mb-1 font-mono-ui text-[7px] uppercase tracking-[0.14em] text-mog-300/70">canlı metin</p>
                  <p className="line-clamp-2 text-center text-[11.5px] leading-relaxed text-zinc-200">
                    {voice.interim}
                    <span className="ml-0.5 inline-block h-3 w-[2px] translate-y-0.5 animate-blink bg-mog-400" />
                  </p>
                </div>
              ) : null}
              <p className="mt-2.5 text-center text-[11px] text-zinc-400">
                {voice.speaking
                  ? "MOG konuşuyor — sözünü kesmek için durdur."
                  : voice.listening
                    ? voice.sessionActive
                      ? "Sohbet oturumu açık, doğal konuşmaya devam edebilirsin."
                      : `“${settings.wakeWord.toUpperCase()}” deyince oturuma başlarım.`
                    : settings.autoStartListening && voice.supported
                      ? "Eller serbest hazır. “MOG” de ya da mikrofonu bir kez etkinleştir."
                      : "MOG'u dünyana bağla. Mikrofonu aç ve konuş."}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                <span className="flex items-center gap-1.5 rounded-full border border-mog-500/20 bg-mog-500/[0.07] px-2.5 py-1 font-mono-ui text-[8px] uppercase tracking-[0.13em] text-mog-300/90">
                  <StatusDot tone="active" pulse={voice.listening} />
                  “{settings.wakeWord.toUpperCase()}”
                </span>
                <span className="font-mono-ui text-[8px] uppercase tracking-[0.1em] text-zinc-600">
                  {settings.wakeRequired ? "uyandırma sözcüğü" : "sürekli dinleme"}
                </span>
                {voice.sessionActive ? (
                  <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.1em] text-emerald-300/80">
                    oturum açık
                  </span>
                ) : null}
              </div>

            </div>
          </div>

          <aside className="flex h-full max-h-full min-h-0 flex-col justify-center gap-3">
            <div className="holo-panel holo-corners overflow-hidden rounded-xl">
              <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-mog-500/45 to-transparent" />
              <div className="flex items-center justify-between border-b border-white/[0.055] px-3.5 py-2.5">
                <span className="font-mono-ui text-[8.5px] uppercase tracking-[0.17em] text-zinc-400">Servis durumu</span>
                <span className="flex items-center gap-1 font-mono-ui text-[7px] uppercase tracking-[0.1em] text-emerald-300/60">
                  <span className="h-1 w-1 rounded-full bg-emerald-400/80" /> canlı
                </span>
              </div>
              <div className="px-1.5 py-1">
                {services.map((service) => {
                  const Icon = service.icon;
                  return (
                    <button
                      key={service.label}
                      onClick={() => setTab(service.tab)}
                      className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-[7px] text-left transition hover:bg-white/[0.035]"
                      title={`${service.label}: ${service.value}`}
                    >
                      <Icon className="h-3 w-3 shrink-0 text-zinc-600 transition-colors group-hover:text-zinc-400" />
                      <span className="min-w-0 flex-1 truncate text-[10.5px] text-zinc-400">{service.label}</span>
                      <span className="max-w-[92px] truncate text-right text-[9.5px] text-zinc-500">{service.value}</span>
                      <StatusDot tone={service.tone} pulse={service.tone === "active"} />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="holo-panel holo-corners overflow-hidden rounded-xl [@media(max-height:800px)]:hidden">
              <div className="flex items-center justify-between border-b border-white/[0.05] px-3.5 py-2.5">
                <span className="font-mono-ui text-[8.5px] uppercase tracking-[0.17em] text-zinc-400">Son etkinlik</span>
                <button onClick={() => setTab("control")} className="text-zinc-600 transition hover:text-zinc-300" aria-label="Kontrol modülünü aç">
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>
              <div className="px-3.5 py-2.5">
                {recent.length === 0 ? (
                  <p className="py-2 text-[10.5px] leading-relaxed text-zinc-500">
                    Henüz kayıtlı işlem yok. Bir komut verdiğinde gerçek sonuçlar burada görünür.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {recent.map((item) => (
                      <div key={item.id} className="flex items-start gap-2">
                        <span
                          className={cn(
                            "mt-[5px] h-1 w-1 shrink-0 rounded-full",
                            item.status === "ok" && "bg-emerald-400",
                            item.status === "error" && "bg-mog-500",
                            item.status === "warn" && "bg-amber-400",
                            item.status === "info" && "bg-zinc-500"
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[9.5px] text-zinc-400">{item.label}</p>
                          <p className="truncate text-[8px] text-zinc-500">{formatRelative(item.at, settings.language)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>

        <div className="mt-3 grid shrink-0 grid-cols-3 gap-2.5">
          <button
            onClick={() => setTab("research")}
            className="group relative overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.022] p-3 text-left transition hover:border-mog-500/25 hover:bg-white/[0.035]"
          >
            <div className="flex items-start justify-between">
              <Globe2 className="h-3.5 w-3.5 text-zinc-500 transition group-hover:text-mog-400" />
              <ArrowUpRight className="h-3 w-3 text-zinc-700 transition group-hover:text-zinc-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-[11px] font-medium text-zinc-300">Araştırma</span>
              <span className="h-1 w-1 rounded-full bg-emerald-400/70" />
            </div>
            <p className="mt-0.5 truncate text-[9.5px] text-zinc-500">
              {research.status === "loading" ? "Kaynaklar taranıyor…" : research.sources.length ? `${research.sources.length} gerçek kaynak hazır` : "Gerçek kaynaklarla yanıt"}
            </p>
          </button>

          <button
            onClick={() => setTab("memory")}
            className="group relative overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.022] p-3 text-left transition hover:border-mog-500/25 hover:bg-white/[0.035]"
          >
            <div className="flex items-start justify-between">
              <Database className="h-3.5 w-3.5 text-zinc-500 transition group-hover:text-mog-400" />
              <span className="font-mono-ui text-[9px] text-zinc-600">{String(memories.length).padStart(2, "0")}</span>
            </div>
            <div className="mt-2 text-[11px] font-medium text-zinc-300">Hafıza</div>
            <p className="mt-0.5 truncate text-[9.5px] text-zinc-500">
              {settings.memoryEnabled ? "Konuşma bağlamı korunuyor" : "Hafıza devre dışı"}
            </p>
          </button>

          <button
            onClick={() => setTab(bridge ? "control" : "settings")}
            className="group relative overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.022] p-3 text-left transition hover:border-mog-500/25 hover:bg-white/[0.035]"
          >
            <div className="flex items-start justify-between">
              <Cpu className="h-3.5 w-3.5 text-zinc-500 transition group-hover:text-mog-400" />
              <span className="font-mono-ui text-[8px] uppercase tracking-[0.1em] text-zinc-600">
                {bridge ? "canlı" : "köprü"}
              </span>
            </div>
            <div className="mt-2 text-[11px] font-medium text-zinc-300">
              {stats ? `CPU %${Math.round(stats.cpu)} · RAM ${stats.memoryUsed.toFixed(1)} GB` : "Sistem telemetrisi"}
            </div>
            <p className="mt-0.5 truncate text-[9.5px] text-zinc-500">
              {stats ? `${stats.memoryTotal.toFixed(0)} GB toplam bellek` : "Masaüstünde gerçek veriler"}
            </p>
          </button>
        </div>

        <div className="mt-3 flex shrink-0 items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 font-mono-ui text-[7.5px] uppercase tracking-[0.14em] text-zinc-600">
            <ShieldCheck className="h-3 w-3" />
            Ses kayıtları varsayılan olarak saklanmaz
          </span>
            <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.14em] text-zinc-600">
            MOG CORE 3.0 · {APP_CATALOG.length} izinli uygulama · {settings.language === "tr-TR" ? "TR" : "EN"}
          </span>
        </div>
      </div>
    </section>
  );
}


