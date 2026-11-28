import { useState } from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X, XCircle } from "lucide-react";
import { useMog } from "@/state/MogContext";
import { cn } from "@/utils/cn";

export function ApprovalModal() {
  const { approval, approveAction, cancelApproval } = useMog();
  const [busy, setBusy] = useState(false);
  if (!approval) return null;

  const handleApprove = async () => {
    setBusy(true);
    try {
      await approveAction();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
      <div
        className="w-full max-w-[430px] animate-rise overflow-hidden rounded-2xl border border-mog-500/25 bg-[#0c0c11] shadow-[0_28px_90px_-20px_rgba(0,0,0,0.9)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-title"
      >
        <div className="h-px w-full bg-gradient-to-r from-transparent via-mog-500 to-transparent" />
        <div className="p-5">
          <div className="flex items-start justify-between">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-mog-500/25 bg-mog-500/10">
              <ShieldAlert className="h-[18px] w-[18px] text-mog-400" />
            </div>
            <button
              onClick={cancelApproval}
              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-white/5 hover:text-zinc-200"
              aria-label="Onay penceresini kapat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4">
            <span className="font-mono-ui text-[8.5px] uppercase tracking-[0.18em] text-mog-400">İşlem onayı gerekli</span>
            <h2 id="approval-title" className="mt-2 font-display text-[17px] font-medium tracking-tight text-zinc-100">
              {approval.title}
            </h2>
            <p className="mt-2 text-[12px] leading-relaxed text-zinc-400">{approval.detail}</p>
          </div>
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-400/15 bg-amber-400/[0.055] px-3 py-2.5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <p className="text-[10.5px] leading-relaxed text-amber-200/75">
              MOG yalnızca izin verilen araçları çağırır. Serbest terminal komutu çalıştırılmaz; bu işlem onaylanmadan gerçekleşmez.
            </p>
          </div>
          <div className="mt-5 flex gap-2">
            <button
              onClick={cancelApproval}
              disabled={busy}
              className="flex-1 rounded-lg border border-white/10 bg-white/[0.03] py-2.5 text-[12px] font-medium text-zinc-300 transition hover:bg-white/[0.06] disabled:opacity-50"
            >
              İptal
            </button>
            <button
              onClick={() => void handleApprove()}
              disabled={busy}
              className="flex flex-[1.3] items-center justify-center gap-2 rounded-lg bg-mog-600 py-2.5 text-[12px] font-semibold text-white transition hover:bg-mog-500 disabled:opacity-60"
            >
              {busy ? "Uygulanıyor…" : approval.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Toast() {
  const { toast, notify } = useMog();
  if (!toast) return null;
  const tone = toast.tone;
  const Icon = tone === "success" ? CheckCircle2 : tone === "error" ? XCircle : Info;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[90] flex justify-center px-4 sm:inset-x-auto sm:right-5 sm:justify-end">
      <button
        onClick={() => notify("", "info")}
        className={cn(
          "pointer-events-auto flex max-w-[420px] animate-rise items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left shadow-2xl backdrop-blur-xl",
          tone === "success" && "border-emerald-400/20 bg-[#0c1411]/95",
          tone === "error" && "border-mog-500/30 bg-[#150c0e]/95",
          tone === "info" && "border-white/10 bg-[#0d0d12]/95"
        )}
      >
        <Icon
          className={cn(
            "mt-0.5 h-4 w-4 shrink-0",
            tone === "success" ? "text-emerald-400" : tone === "error" ? "text-mog-400" : "text-zinc-400"
          )}
        />
        <span className="text-[11.5px] leading-relaxed text-zinc-200">{toast.message}</span>
      </button>
    </div>
  );
}
