import {
  Activity,
  BrainCircuit,
  Database,
  FolderSearch,
  Globe2,
  MessageSquare,
  Monitor,
  SlidersHorizontal,
  Sparkles,
  Square,
} from "lucide-react";
import { useMog } from "@/state/MogContext";
import { PROVIDERS, type TabId } from "@/lib/mog";
import { ChatTab } from "@/components/ChatTab";
import { ResearchTab } from "@/components/ResearchTab";
import { ControlTab } from "@/components/ControlTab";
import { FilesTab } from "@/components/FilesTab";
import { MemoryTab } from "@/components/MemoryTab";
import { SettingsTab } from "@/components/SettingsTab";
import { MogMark, StatusDot } from "@/components/ui";
import { cn } from "@/utils/cn";

const TABS: Array<{ id: TabId; label: string; icon: typeof MessageSquare }> = [
  { id: "chat", label: "Sohbet", icon: MessageSquare },
  { id: "research", label: "Araştırma", icon: Globe2 },
  { id: "control", label: "Kontrol", icon: Monitor },
  { id: "files", label: "Dosyalar", icon: FolderSearch },
  { id: "memory", label: "Hafıza", icon: Database },
  { id: "settings", label: "Ayarlar", icon: SlidersHorizontal },
];

export function AssistantPanel() {
  const { tab, setTab, voice, thinking, settings, providerStatus, online, memories, bridge, research, connection } = useMog();
  const provider = PROVIDERS[settings.provider];
  const ready = providerStatus === "online" && online && connection === "verified";
  const configured = providerStatus === "online" && online;

  const statusLabel = voice.speaking
    ? "Konuşuyor"
    : thinking
      ? "Düşünüyor"
      : voice.listening
        ? "Dinliyor"
        : ready
          ? "Hazır"
          : configured
            ? "Ayarlı"
            : "Kurulum";

  return (
    <aside className="relative flex h-full min-h-0 w-full flex-col bg-[#08080b]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-52 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,49,73,0.09),transparent_70%)]" />
      <div className="absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-mog-500/50 to-transparent" />

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.055] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative shrink-0">
              <MogMark size={32} />
              <span
                className={cn(
                  "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#08080b]",
                  voice.listening ? "bg-mog-500" : ready ? "bg-emerald-400" : "bg-amber-400"
                )}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-[12.5px] font-semibold tracking-[0.16em] text-zinc-100">MOG</h2>
                <span className="rounded border border-mog-500/20 bg-mog-500/[0.055] px-1 py-0.5 font-mono-ui text-[6.5px] uppercase tracking-[0.1em] text-mog-300/80">
                  çekirdek
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1 truncate font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-zinc-600">
                {provider.label}
                <span className="text-zinc-700">·</span>
                {bridge ? "masaüstü" : "tarayıcı"}
                <span className="text-zinc-700">·</span>
                {settings.language === "tr-TR" ? "TR" : "EN"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.09em]",
                ready
                  ? "border-emerald-400/15 bg-emerald-400/[0.045] text-emerald-300/75"
                  : "border-amber-400/15 bg-amber-400/[0.045] text-amber-300/75"
              )}
            >
              <StatusDot tone={ready ? "online" : "warn"} pulse={ready && !thinking} />
              {statusLabel}
            </span>
            {voice.speaking ? (
              <button
                onClick={voice.stopSpeaking}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-mog-500/25 bg-mog-500/[0.07] text-mog-300 transition hover:bg-mog-500/15"
                aria-label="Konuşmayı durdur"
                title="Sesi kes"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            ) : (
              <span className="hidden h-7 items-center rounded-lg border border-white/[0.055] px-2 sm:flex">
                <Activity className="h-3 w-3 text-zinc-600" />
              </span>
            )}
          </div>
        </div>

        <nav className="no-scrollbar flex shrink-0 items-stretch border-b border-white/[0.055] px-1" aria-label="MOG modülleri">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  "relative flex flex-1 flex-col items-center gap-1 px-0.5 pb-2 pt-2.5 transition",
                  active ? "text-zinc-100" : "text-zinc-600 hover:text-zinc-400"
                )}
                aria-current={active ? "page" : undefined}
              >
                <span className="relative">
                  <Icon className="h-[15px] w-[15px]" />
                  {item.id === "memory" && memories.length ? (
                    <span className="absolute -right-1.5 -top-1 h-1.5 w-1.5 rounded-full bg-mog-500" />
                  ) : null}
                  {item.id === "research" && research.status === "loading" ? (
                    <span className="absolute -right-1.5 -top-1 h-1.5 w-1.5 animate-blink rounded-full bg-emerald-400" />
                  ) : null}
                </span>
                <span className={cn("font-mono-ui text-[7px] uppercase tracking-[0.04em] sm:text-[8px] sm:tracking-[0.06em]", active && "text-zinc-200")}>
                  {item.label}
                </span>
                {active ? <span className="absolute inset-x-2 -bottom-px h-px bg-mog-500" /> : null}
                {active ? (
                  <span className="absolute inset-x-3 -bottom-px h-[7px] bg-mog-500/30 blur-md" />
                ) : null}
              </button>
            );
          })}
        </nav>

        <div key={tab} className="animate-panel min-h-0 flex-1">
          {tab === "chat" ? <ChatTab /> : null}
          {tab === "research" ? <ResearchTab /> : null}
          {tab === "control" ? <ControlTab /> : null}
          {tab === "files" ? <FilesTab /> : null}
          {tab === "memory" ? <MemoryTab /> : null}
          {tab === "settings" ? <SettingsTab /> : null}
        </div>

        {tab !== "chat" ? (
          <div className="flex shrink-0 items-center justify-between border-t border-white/[0.05] px-3.5 py-1.5">
            <span className="flex items-center gap-1.5 font-mono-ui text-[6.5px] uppercase tracking-[0.08em] text-zinc-700">
              <BrainCircuit className="h-2.5 w-2.5" />
              {memories.length} anı
            </span>
            <span className="flex items-center gap-1 font-mono-ui text-[6.5px] uppercase tracking-[0.08em] text-zinc-700">
              <Sparkles className="h-2.5 w-2.5" />
              {providerStatus === "online" ? provider.model || provider.label : "sağlayıcı bekliyor"}
            </span>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
