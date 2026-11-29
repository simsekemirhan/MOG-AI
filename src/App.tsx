import { useEffect, useState } from "react";
import { PanelRightOpen } from "lucide-react";
import { MogProvider, useMog } from "@/state/MogContext";
import { ChromeBar } from "@/components/ChromeBar";
import { DesktopScene } from "@/components/DesktopScene";
import { AssistantPanel } from "@/components/AssistantPanel";
import { ApprovalModal, Toast } from "@/components/Overlays";
import { DownloadModal } from "@/components/DownloadModal";
import { cn } from "@/utils/cn";

function MogShell() {
  const [downloadOpen, setDownloadOpen] = useState(false);
  const { voice, settings, updateSettings, bridge, setMicEnabled } = useMog();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (voice.speaking) voice.stopSpeaking();
      }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "m") {
        event.preventDefault();
        if (!settings.micEnabled) void setMicEnabled(true);
        else voice.toggleListening();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        updateSettings({ panelOpen: !settings.panelOpen });
      }
    };
    const openDownload = () => setDownloadOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mog:download", openDownload);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mog:download", openDownload);
    };
  }, [voice, settings.panelOpen, updateSettings]);

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-ink-950 text-zinc-200 antialiased">
      <ChromeBar />
      <main className="flex min-h-0 flex-1 overflow-hidden">
        <DesktopScene />
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 lg:flex-none",
            settings.panelOpen ? "lg:w-[468px] xl:w-[492px]" : "lg:hidden"
          )}
        >
          <AssistantPanel />
        </div>
        {!settings.panelOpen ? (
          <aside
            className="hidden w-12 shrink-0 flex-col items-center justify-between border-l border-white/[0.06] bg-[#08080b] py-3 text-zinc-500 lg:flex"
            aria-label="MOG rayı"
          >
            <button
              onClick={() => updateSettings({ panelOpen: true })}
              className="flex flex-col items-center gap-3 rounded-lg p-1.5 transition hover:bg-white/[0.04] hover:text-zinc-200"
              aria-label="Asistan panelini raydan aç"
              title="Asistan panelini aç (Ctrl+B)"
            >
              <span className="font-display text-[10px] font-semibold tracking-[0.2em] text-zinc-300" style={{ writingMode: "vertical-rl" }}>
                MOG
              </span>
              <PanelRightOpen className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                if (!settings.micEnabled) void setMicEnabled(true);
                else voice.toggleListening();
              }}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-full border transition",
                voice.listening
                  ? "border-mog-400/50 bg-mog-600 text-white"
                  : "border-white/10 bg-white/[0.04] text-zinc-400"
              )}
              aria-label={voice.listening ? "Dinlemeyi durdur" : "Mikrofonu aç"}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
            </button>
            <span className={cn("h-1.5 w-1.5 rounded-full", bridge ? "bg-emerald-400" : "bg-amber-400")} title={bridge ? "Yerel servis bağlı" : "Tarayıcı modu"} />
          </aside>
        ) : null}
      </main>
      <ApprovalModal />
      <Toast />
      <DownloadModal open={downloadOpen} onClose={() => setDownloadOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <MogProvider>
      <MogShell />
    </MogProvider>
  );
}
