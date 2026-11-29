import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  HardDriveDownload,
  Loader2,
  MonitorSmartphone,
  ShieldCheck,
  X,
} from "lucide-react";
import { getReleaseInfo, type ReleaseInfo } from "@/lib/release";
import { cn } from "@/utils/cn";

const RELEASES_FALLBACK = import.meta.env?.VITE_MOG_RELEASES_URL ?? "";

export function DownloadModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [info, setInfo] = useState<ReleaseInfo | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    void getReleaseInfo()
      .then(setInfo)
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const releases = info?.releasesUrl || RELEASES_FALLBACK || "";
  const desktopRunning = Boolean(window.mogAPI?.isDesktop);
  const transport = window.mogAPI?.transport ?? (desktopRunning ? "electron" : "browser");
  const directHref = info?.directUrl ?? info?.downloadUrl ?? null;
  const isDirectGithub = Boolean(directHref && /^https:\/\/github\.com\/simsekemirhan\/MOG-AI\/releases\//i.test(directHref));
  const windowsAvailable = !desktopRunning && Boolean(info?.available && directHref);

  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/75 p-3 backdrop-blur-md sm:items-center" role="dialog" aria-modal="true" aria-labelledby="download-title">
      <div className="w-full max-w-[520px] animate-rise overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0b0b11] shadow-[0_30px_120px_-25px_rgba(0,0,0,0.95)]">
        <div className="h-px w-full bg-gradient-to-r from-transparent via-mog-500 to-transparent" />
        <div className="p-5">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-mog-500/25 bg-mog-500/[0.09]">
                <HardDriveDownload className="h-[18px] w-[18px] text-mog-400" />
              </div>
              <div>
                <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-mog-400">Masaüstü sürümü</span>
                <h2 id="download-title" className="font-display text-[18px] font-medium tracking-tight text-zinc-100">
                  MOG'u bilgisayarına kur
                </h2>
              </div>
            </div>
            <button onClick={onClose} className="rounded-md p-1.5 text-zinc-500 transition hover:bg-white/5 hover:text-zinc-200" aria-label="İndirme penceresini kapat">
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-zinc-400">
            Kurulum dosyası Windows 10/11 (x64) içindir. Dosya adı: MOG-AI-Setup.exe. Terminal veya VS Code gerekmez: indir, çalıştır, kur.
            MOG arayüzü kurulumdan sonra <strong className="font-medium text-zinc-200">varsayılan tarayıcında yerel servis üzerinden</strong> açılır;
            bilgisayar kontrolü yalnızca <code className="rounded bg-white/[0.06] px-1 text-[10px]">127.0.0.1</code> üzerine bağlı, jetonla korunan yerel servis üzerinden çalışır.
          </p>

          {desktopRunning ? (
            <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.045] p-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <p className="text-[10.5px] font-medium text-emerald-100/90">Masaüstü sürümü zaten çalışıyor</p>
              </div>
              <p className="mt-1.5 text-[9.5px] leading-relaxed text-emerald-200/60">
                Bu arayüz {transport === "local-http" ? "yerel servis (127.0.0.1)" : "Electron köprüsü"} üzerinden açıldı.
                Bilgisayar kontrolü, yerel dosya indeksi ve Windows entegrasyonu etkin. Tarayıcı sekmesini kapatmak yerel
                servisi durdurmaz; sesli dinleme için sekmeyi veya arka plan ses penceresini açık tut.
              </p>
            </div>
          ) : loading ? (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-3">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-mog-400" />
              <span className="text-[10.5px] text-zinc-500">Sürüm bilgisi alınıyor…</span>
            </div>
          ) : windowsAvailable ? (
            <div className="mt-4">
            <a
              href={directHref!}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-mog-600 py-3 text-[12px] font-semibold text-white transition hover:bg-mog-500"
            >
              <Download className="h-4 w-4" />
              Windows için indir · v{info!.version}
            </a>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-600">
              {info?.size ? <span>{info.size.toLocaleString("tr-TR")} bayt</span> : null}
              <span>{isDirectGithub ? "GitHub Releases · doğrudan" : info?.source ?? "doğrulanmış kaynak"}</span>
              {info?.file ? <span>{info.file}</span> : null}
            </div>
            {info?.sha256 ? (
              <p className="mt-1.5 break-all rounded border border-white/[0.055] bg-black/25 px-2 py-1.5 font-mono-ui text-[7px] leading-relaxed text-zinc-500">
                SHA-256 · {info.sha256}
              </p>
            ) : null}
            <p className="mt-1.5 text-[8px] leading-relaxed text-zinc-600">
              İndirme yalnızca GitHub Releases asset'ine gider; bu site EXE'yi yeniden paketlemez veya aktarmaz.
              Tarayıcı bir HTML sayfası indirirse dosyayı silin ve bağlantıyı yenileyin.
            </p>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <p className="text-[10.5px] font-medium text-zinc-300">Kurulum dosyası bu yayında bağlı değil</p>
              <p className="mt-1 text-[9.5px] leading-relaxed text-zinc-500">
                GitHub Releases üzerinde yayınlanmış kurulum dosyası doğrulanamadı. Sahte/bozuk bir dosya indirmene izin verilmiyor.
                <strong className="font-medium text-zinc-400">Windows Build &amp; Release</strong> workflow'u başarıyla tamamlandığında ve Release asset'i
                oluştuğunda bu düğme gerçek <code className="rounded bg-white/[0.06] px-1">{info?.file ?? "MOG-AI-Setup.exe"}</code> dosyasına doğrudan GitHub üzerinden bağlanır.
                Render, depoyu <code className="rounded bg-white/[0.06] px-1">RENDER_GIT_REPO_SLUG</code> ile otomatik algılar;
                farklı bir depo/CDN için <code className="rounded bg-white/[0.06] px-1">MOG_GITHUB_REPO</code> veya <code className="rounded bg-white/[0.06] px-1">MOG_EXE_URL</code> tanımlanabilir.
              </p>
              {releases ? (
                <a href={releases} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex items-center gap-1 text-[9.5px] font-medium text-mog-300 underline decoration-mog-500/30 underline-offset-2">
                  Sürümleri görüntüle <ExternalLink className="h-2.5 w-2.5" />
                </a>
              ) : null}
            </div>
          )}

          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {[
              { icon: ShieldCheck, title: "Yerel servis", text: "Sadece loopback" },
              { icon: MonitorSmartphone, title: "Tarayıcıda", text: "Otomatik açılır" },
              { icon: CheckCircle2, title: "Tepside", text: "Arka planda" },
            ].map((item) => (
              <div key={item.title} className="rounded-lg border border-white/[0.055] bg-white/[0.018] p-2">
                <item.icon className="h-3 w-3 text-mog-400/70" />
                <p className="mt-1 text-[9px] font-medium text-zinc-300">{item.title}</p>
                <p className="font-mono-ui text-[6.5px] uppercase tracking-[0.05em] text-zinc-600">{item.text}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-400/10 bg-emerald-400/[0.025] px-2.5 py-2">
            <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400/70" />
            <p className="text-[8.5px] leading-relaxed text-zinc-500">
              Yerel servis yalnızca <code className="text-zinc-400">127.0.0.1</code> adresine bağlanır, her çalışmada rastgele
              jeton üretir, farklı Origin'leri reddeder ve dosya işlemlerini onaya sunar.
            </p>
          </div>

          <button
            onClick={onClose}
            className={cn(
              "mt-3 w-full rounded-lg border border-white/[0.08] py-2 text-[10.5px] font-medium text-zinc-300 transition hover:bg-white/[0.04]"
            )}
          >
            Tarayıcıda kullanmaya devam et
          </button>
        </div>
      </div>
    </div>
  );
}
