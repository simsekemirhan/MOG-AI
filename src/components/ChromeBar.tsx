import { useEffect, useState } from "react";
import { Download, PanelRightClose, Pin, PinOff, Radio, Settings2, Volume2, VolumeX, Wifi, WifiOff } from "lucide-react";
import { useMog } from "@/state/MogContext";
import { formatClock } from "@/lib/mog";
import { MogMark, StatusDot } from "@/components/ui";
import { cn } from "@/utils/cn";

export function ChromeBar() {
  const { settings, updateSettings, voice, bridge, online, setTab, tab, toggleAlwaysOnTop, thinking } = useMog();
  const [clock, setClock] = useState(() => formatClock(new Date(), settings.language));
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat(settings.language, { day: "2-digit", month: "short" }).format(new Date())
  );

  useEffect(() => {
    const tick = () => {
      setClock(formatClock(new Date(), settings.language));
      setDate(new Intl.DateTimeFormat(settings.language, { day: "2-digit", month: "short" }).format(new Date()));
    };
    tick();
    const interval = window.setInterval(tick, 15_000);
    return () => window.clearInterval(interval);
  }, [settings.language]);

  const sessionLabel = voice.speaking
    ? "MOG yanıtlıyor"
    : thinking
      ? "Düşünüyor"
      : voice.listening
        ? voice.sessionActive
          ? "Sohbet açık"
          : "Uyandırma bekliyor"
        : "Çekirdek hazır";

  return (
    <header className="relative z-40 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#07070a]/95 px-3 backdrop-blur-2xl sm:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <MogMark size={27} />
        <div className="flex items-baseline gap-2">
          <span className="font-display text-[13px] font-semibold tracking-[0.12em] text-zinc-100">MOG</span>
          <span className="font-display text-[11px] font-light tracking-[0.18em] text-zinc-500">AI</span>
        </div>
        <span className="hidden h-3 w-px bg-white/10 sm:block" />
        <span className="hidden font-mono-ui text-[8.5px] uppercase tracking-[0.16em] text-zinc-600 sm:block">
          Masaüstü çekirdeği
        </span>
        <span className="hidden rounded border border-white/[0.08] bg-white/[0.025] px-1.5 py-0.5 font-mono-ui text-[8px] tracking-[0.12em] text-zinc-500 md:inline">
          v3.0
        </span>
      </div>

      <div className="hidden items-center gap-2 lg:flex">
        <span className="flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-white/[0.025] px-2.5 py-1">
          <Radio className={cn("h-3 w-3", voice.listening ? "text-mog-400" : "text-zinc-600")} />
          <span className="font-mono-ui text-[8.5px] uppercase tracking-[0.13em] text-zinc-400">{sessionLabel}</span>
          {voice.listening ? <span className="ml-0.5 h-1 w-1 animate-blink rounded-full bg-mog-500" /> : null}
        </span>
        <span className="mx-1 h-3.5 w-px bg-white/[0.07]" />
        <span className={cn("flex items-center gap-1.5 font-mono-ui text-[8.5px] uppercase tracking-[0.12em]", online ? "text-zinc-500" : "text-amber-400/80")}>
          {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          {online ? "Çevrimiçi" : "Çevrimdışı"}
        </span>
        {!online ? null : <StatusDot tone="online" className="ml-0.5" />}
      </div>

      <div className="flex items-center gap-1">
        <span
          className={cn(
            "mr-1 hidden items-center gap-1.5 rounded-md border px-2 py-1 font-mono-ui text-[8px] uppercase tracking-[0.12em] md:flex",
            bridge
              ? "border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300/75"
              : "border-white/[0.06] bg-white/[0.02] text-zinc-600"
          )}
          title={
            bridge
              ? "Güvenli Electron masaüstü köprüsü bağlı"
              : "Tarayıcı modu: uygulama başlatma ve sistem verileri için masaüstü köprüsü gerekli"
          }
        >
          <span className={cn("h-1 w-1 rounded-full", bridge ? "bg-emerald-400" : "bg-zinc-600")} />
          {bridge ? "Masaüstü bağlı" : "Tarayıcı modu"}
        </span>

        <button
          onClick={() => window.dispatchEvent(new Event("mog:download"))}
          className="mr-0.5 flex items-center gap-1.5 rounded-md border border-mog-500/25 bg-mog-500/[0.07] px-2 py-1.5 text-mog-300 transition hover:bg-mog-500/[0.13] hover:text-white"
          aria-label="Windows uygulamasını indir"
          title="Windows için indir"
        >
          <Download className="h-3 w-3" />
          <span className="hidden font-mono-ui text-[8px] uppercase tracking-[0.08em] sm:inline">Windows EXE</span>
        </button>
        <button
          onClick={() => updateSettings({ panelOpen: !settings.panelOpen })}
          className={cn(
            "hidden rounded-md p-2 transition hover:bg-white/[0.06] hover:text-zinc-100 lg:block",
            settings.panelOpen ? "text-zinc-400" : "text-mog-400"
          )}
          aria-label={settings.panelOpen ? "Asistan panelini kapat" : "Asistan panelini üst çubuktan aç"}
          title={settings.panelOpen ? "Paneli kapat (Ctrl+B)" : "Paneli aç (Ctrl+B)"}
        >
          <PanelRightClose className={cn("h-3.5 w-3.5 transition-transform", !settings.panelOpen && "rotate-180")} />
        </button>
        <button
          onClick={() => void toggleAlwaysOnTop()}
          className={cn(
            "group rounded-md p-2 transition hover:bg-white/[0.06]",
            settings.alwaysOnTop ? "text-mog-400" : "text-zinc-500 hover:text-zinc-200"
          )}
          aria-label={settings.alwaysOnTop ? "Her zaman üstteki sabitlemeyi kaldır" : "Pencereyi her zaman üstte tut"}
          aria-pressed={settings.alwaysOnTop}
          title={settings.alwaysOnTop ? "Her zaman üstte: açık" : "Her zaman üstte: kapalı"}
        >
          {settings.alwaysOnTop ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
        </button>

        <button
          onClick={() => updateSettings({ ttsEnabled: !settings.ttsEnabled })}
          className={cn(
            "rounded-md p-2 transition hover:bg-white/[0.06]",
            settings.ttsEnabled ? "text-zinc-300" : "text-zinc-600"
          )}
          aria-label={settings.ttsEnabled ? "Seslendirmeyi kapat" : "Seslendirmeyi aç"}
          aria-pressed={settings.ttsEnabled}
          title={settings.ttsEnabled ? "Seslendirme açık" : "Seslendirme kapalı"}
        >
          {settings.ttsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
        </button>

        <div className="mx-1 hidden items-center gap-1.5 rounded-md px-1.5 py-1 sm:flex">
          <span className="font-mono-ui text-[9px] uppercase tracking-[0.1em] text-zinc-600">{date}</span>
          <span className="font-mono-ui text-[10.5px] tracking-[0.08em] text-zinc-300">{clock}</span>
        </div>

        <button
          onClick={() => setTab("settings")}
          className={cn(
            "rounded-md p-2 transition hover:bg-white/[0.06] hover:text-zinc-100",
            tab === "settings" ? "bg-white/[0.05] text-zinc-100" : "text-zinc-500"
          )}
          aria-label="Ayarları aç"
          title="Ayarlar"
        >
          <Settings2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
