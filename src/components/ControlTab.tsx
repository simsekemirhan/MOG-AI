import { useEffect, useState, type CSSProperties } from "react";
import {
  ArrowUpRight,
  Calculator,
  Code2,
  Cpu,
  Crosshair,
  FolderOpen,
  Gamepad2,
  Globe2,
  HardDrive,
  Loader2,
  Lock,
  MemoryStick,
  MessageCircle,
  Monitor,
  Music2,
  Search,
  ShieldCheck,
  Terminal,
  TerminalSquare,
  Volume2,
} from "lucide-react";
import { useMog } from "@/state/MogContext";
import { APP_CATALOG, type AppDefinition } from "@/lib/mog";
import { StatusDot } from "@/components/ui";
import { cn } from "@/utils/cn";

const APP_ICONS: Record<string, typeof Globe2> = {
  message: MessageCircle,
  gamepad: Gamepad2,
  crosshair: Crosshair,
  music: Music2,
  code: Code2,
  globe: Globe2,
  folder: FolderOpen,
  calculator: Calculator,
};

export function ControlTab() {
  const { bridge, stats, openApp, proposeVolume, proposePath, notify, online } = useMog();
  const [launching, setLaunching] = useState<string | null>(null);
  const [volume, setVolume] = useState(55);
  const [folder, setFolder] = useState("");
  const [filter, setFilter] = useState("");
  const [installed, setInstalled] = useState<Array<{ name: string; path: string }>>([]);
  const [installedBusy, setInstalledBusy] = useState("");

  useEffect(() => {
    if (!bridge || !window.mogAPI?.listInstalledApps) {
      setInstalled([]);
      return;
    }
    let active = true;
    void window.mogAPI
      .listInstalledApps(filter.trim() || undefined)
      .then((result) => {
        if (active && result.ok) setInstalled(result.apps.slice(0, 60));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [bridge, filter]);

  const launchInstalled = async (name: string) => {
    if (!window.mogAPI?.openAppByName) return;
    setInstalledBusy(name);
    try {
      const result = await window.mogAPI.openAppByName(name);
      notify(result.message ?? (result.ok ? `${name} başlatıldı.` : `${name} bulunamadı.`), result.ok ? "success" : "error");
    } catch {
      notify(`${name} başlatılamadı.`, "error");
    } finally {
      setInstalledBusy("");
    }
  };

  const launch = async (app: AppDefinition) => {
    if (launching) return;
    setLaunching(app.id);
    try {
      const result = await openApp(app);
      notify(result.message ?? (result.ok ? `${app.name} açıldı.` : `${app.name} açılamadı.`), result.ok ? "success" : "error");
    } finally {
      setLaunching(null);
    }
  };

  const filtered = APP_CATALOG.filter((app) =>
    app.name.toLocaleLowerCase("tr-TR").includes(filter.toLocaleLowerCase("tr-TR"))
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-white/[0.055] px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono-ui text-[8px] uppercase tracking-[0.18em] text-mog-400/90">Bilgisayar kontrolü</span>
              <span
                className={cn(
                  "flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono-ui text-[7px] uppercase tracking-[0.08em]",
                  bridge
                    ? "border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300/70"
                    : "border-amber-400/15 bg-amber-400/[0.05] text-amber-300/70"
                )}
              >
                <StatusDot tone={bridge ? "online" : "warn"} />
                {bridge ? "köprü bağlı" : "tarayıcı modu"}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-[19px] font-normal tracking-[-0.02em] text-zinc-100">
              Ne açalım?
            </h2>
            <p className="mt-1 text-[10.5px] leading-relaxed text-zinc-500">
              Yalnızca doğrulanmış uygulama kataloğu. Tehlikeli işlemler onayına sunulur.
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.02]">
            <Monitor className="h-3.5 w-3.5 text-zinc-500" />
          </div>
        </div>
        <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-[#0f0f15] px-2.5 py-1.5">
          <Search className="h-3 w-3 text-zinc-600" />
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="İzinli uygulamalarda ara…"
            className="min-w-0 flex-1 bg-transparent text-[11px] text-zinc-200 outline-none placeholder:text-zinc-600"
            aria-label="Uygulama ara"
          />
          <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.1em] text-zinc-600">{APP_CATALOG.length} izinli</span>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {!bridge ? (
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
            <div className="flex items-start gap-2">
              <Monitor className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <div>
                <p className="text-[10.5px] font-medium text-zinc-300">Tarayıcı modundasın</p>
                <p className="mt-1 text-[9.5px] leading-relaxed text-zinc-600">
                  Web sürümlerini açabilirim. Windows uygulaması başlatma, sistem sesi, klasör açma ve gerçek CPU/RAM verileri
                  için güvenli Electron köprüsü gerekir. Köprü bağlanmadan hiçbir işlem başarılı gibi gösterilmez.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <section>
          <div className="flex items-center justify-between">
            <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">Uygulamalar</span>
            <span className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-700">izin listesi</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {filtered.map((app) => {
              const Icon = APP_ICONS[app.icon] ?? Globe2;
              const busy = launching === app.id;
              return (
                <button
                  key={app.id}
                  onClick={() => void launch(app)}
                  disabled={Boolean(launching)}
                  className="group relative overflow-hidden rounded-xl border border-white/[0.065] bg-white/[0.02] p-2.5 text-left transition hover:border-mog-500/25 hover:bg-white/[0.035] disabled:opacity-60"
                  title={`${app.name} · ${app.category}${app.bridgeOnly ? " · masaüstü gerekli" : ""}`}
                >
                  <div className="flex items-start justify-between">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-lg border"
                      style={{
                        color: app.color,
                        backgroundColor: `${app.color}12`,
                        borderColor: `${app.color}2e`,
                      }}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    {busy ? (
                      <Loader2 className="h-3 w-3 animate-spin text-zinc-500" />
                    ) : (
                      <ArrowUpRight className="h-3 w-3 text-zinc-700 transition group-hover:text-mog-400" />
                    )}
                  </div>
                  <p className="mt-2 truncate text-[10.5px] font-medium text-zinc-300">{app.name}</p>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="truncate text-[8.5px] text-zinc-600">{app.category}</span>
                    <span className="h-0.5 w-0.5 rounded-full bg-zinc-700" />
                    <span className="text-[7.5px] uppercase tracking-[0.05em] text-zinc-700">
                      {app.bridgeOnly ? "yerel" : "web"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          {!filtered.length ? (
            <p className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-4 text-center text-[10px] text-zinc-600">
              Bu ada uyan izinli uygulama yok.
            </p>
          ) : null}
        </section>

        <section>
          <div className="flex items-center justify-between">
            <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">Kurulu uygulamalar</span>
            <span className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-700">
              Başlat menüsü · {installed.length}
            </span>
          </div>
          <p className="mt-1 text-[9.5px] leading-relaxed text-zinc-600">
            Bilgisayarındaki gerçek kısayollar taranır; yalnızca Başlat menüsündeki uygulamalar açılır. Serbest komut çalıştırılmaz.
          </p>
          {!bridge ? (
            <p className="mt-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-3 text-[10px] text-zinc-600">
              Kurulu uygulama taraması masaüstü uygulamasında etkin.
            </p>
          ) : installed.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {installed.map((app) => (
                <button
                  key={app.path}
                  onClick={() => void launchInstalled(app.name)}
                  disabled={Boolean(installedBusy)}
                  title={app.path}
                  className="flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2 py-1 text-[9.5px] text-zinc-300 transition hover:border-mog-500/25 hover:bg-mog-500/[0.06] disabled:opacity-50"
                >
                  {installedBusy === app.name ? (
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  ) : (
                    <span className="h-1 w-1 rounded-full bg-mog-500/70" />
                  )}
                  <span className="max-w-[150px] truncate">{app.name}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-3 text-[10px] text-zinc-600">
              Kısayol bulunamadı veya arama sonucu boş.
            </p>
          )}
        </section>

        <section>
          <div className="flex items-center justify-between">
            <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">Sistem</span>
            <span className="flex items-center gap-1 font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-600">
              <span className={cn("h-1 w-1 rounded-full", stats ? "bg-emerald-400" : "bg-zinc-600")} />
              {stats ? "canlı veri" : "köprü gerekli"}
            </span>
          </div>
          {stats ? (
            <div className="mt-2 space-y-2 rounded-xl border border-white/[0.065] bg-white/[0.02] p-3">
              <MetricRow icon={Cpu} label="CPU" value={`%${Math.round(stats.cpu)}`} percent={stats.cpu} />
              <MetricRow
                icon={MemoryStick}
                label="RAM"
                value={`${stats.memoryUsed.toFixed(1)} / ${stats.memoryTotal.toFixed(1)} GB`}
                percent={(stats.memoryUsed / Math.max(1, stats.memoryTotal)) * 100}
              />
              {stats.diskTotal ? (
                <MetricRow
                  icon={HardDrive}
                  label="Disk"
                  value={`${(stats.diskUsed ?? 0).toFixed(0)} / ${stats.diskTotal.toFixed(0)} GB`}
                  percent={((stats.diskUsed ?? 0) / Math.max(1, stats.diskTotal)) * 100}
                />
              ) : null}
              <p className="pt-1 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-700">
                gerçek windows köprüsü · 8 sn yenileme
              </p>
            </div>
          ) : (
            <div className="mt-2 rounded-xl border border-white/[0.065] bg-white/[0.02] p-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-white/[0.05] bg-black/20 px-2.5 py-2">
                  <p className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-600">Mantıksal çekirdek</p>
                  <p className="mt-1 font-display text-[15px] text-zinc-300">{navigator.hardwareConcurrency ?? "—"}</p>
                </div>
                <div className="rounded-lg border border-white/[0.05] bg-black/20 px-2.5 py-2">
                  <p className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-600">Cihaz belleği</p>
                  <p className="mt-1 font-display text-[15px] text-zinc-300">
                    {(navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? "—"}
                    <span className="ml-1 text-[9px] text-zinc-600">GB</span>
                  </p>
                </div>
              </div>
              <p className="mt-2 text-[9px] leading-relaxed text-zinc-600">
                Tarayıcının gerçekten paylaştığı değerler. CPU yüzdesi, RAM kullanımı ve disk oranı tarayıcıya açık
                edilmediği için burada tahmin üretilmiyor.
              </p>
              <div className="mt-2 flex items-center gap-1.5 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-700">
                <span className={cn("h-1 w-1 rounded-full", online ? "bg-emerald-400" : "bg-amber-400")} />
                ağ {online ? "çevrimiçi" : "çevrimdışı"}
              </div>
            </div>
          )}
        </section>

        <section>
          <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">Sistem sesi</span>
          <div className="mt-2 rounded-xl border border-white/[0.065] bg-white/[0.02] p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-[10.5px] text-zinc-400">
                <Volume2 className="h-3.5 w-3.5 text-zinc-600" />
                Yeni ses seviyesi
              </span>
              <span className="font-mono-ui text-[10px] text-zinc-300">%{volume}</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              className="mog-range mt-3 w-full disabled:opacity-40"
              style={{ "--fill": `${volume}%` } as CSSProperties}
              aria-label="Yeni sistem ses seviyesi"
              disabled={!bridge}
            />
            <button
              onClick={() => proposeVolume(volume)}
              disabled={!bridge}
              className="mt-3 w-full rounded-lg border border-white/[0.08] bg-white/[0.035] py-1.5 text-[10px] font-medium text-zinc-300 transition hover:border-mog-500/25 hover:text-white disabled:cursor-not-allowed disabled:text-zinc-600"
              title={bridge ? "Onay penceresini aç" : "Yalnızca masaüstü köprüsünde"}
            >
              {bridge ? "Onaya sun ve uygula" : "Masaüstü köprüsü gerekli"}
            </button>
            <p className="mt-1.5 text-[8px] leading-relaxed text-zinc-700">
              Değişiklik onayın olmadan uygulanmaz. Değer, mevcut ses düzeyi iddiası değil; ayarlanacak hedef seviyedir.
            </p>
          </div>
        </section>

        <section>
          <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">Klasör aç</span>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              proposePath(folder);
            }}
            className="mt-2 space-y-2 rounded-xl border border-white/[0.065] bg-white/[0.02] p-3"
          >
            <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-black/25 px-2.5 py-1.5">
              <FolderOpen className="h-3 w-3 shrink-0 text-zinc-600" />
              <input
                value={folder}
                onChange={(event) => setFolder(event.target.value)}
                placeholder="C:\\Users\\Kullanıcı\\Belgeler"
                className="min-w-0 flex-1 bg-transparent font-mono-ui text-[10px] text-zinc-300 outline-none placeholder:text-zinc-700"
                aria-label="Açılacak klasör yolu"
              />
            </div>
            <button
              type="submit"
              disabled={!bridge || !folder.trim()}
              className="w-full rounded-lg border border-white/[0.08] bg-white/[0.035] py-1.5 text-[10px] font-medium text-zinc-300 transition hover:border-mog-500/25 hover:text-white disabled:cursor-not-allowed disabled:text-zinc-600"
            >
              {bridge ? "Yolu onaya sun" : "Masaüstü köprüsü gerekli"}
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-white/[0.06] bg-white/[0.015] p-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400/75" />
            <span className="font-mono-ui text-[8px] uppercase tracking-[0.14em] text-zinc-500">Güvenlik sınırları</span>
          </div>
          <ul className="mt-2 space-y-1.5">
            {[
              [{ icon: Lock, text: "İzinli uygulama ve eylem listesi" }],
              [{ icon: TerminalSquare, text: "Serbest terminal komutu yok" }],
              [{ icon: ShieldCheck, text: "Riskli işlemlerde açık kullanıcı onayı" }],
            ].map(([row], index) => {
              const Icon = row.icon;
              return (
                <li key={index} className="flex items-center gap-2 text-[9.5px] text-zinc-600">
                  <Icon className="h-3 w-3 shrink-0" />
                  {row.text}
                </li>
              );
            })}
          </ul>
          <div className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-black/25 px-2 py-1.5">
            <Terminal className="mt-0.5 h-3 w-3 shrink-0 text-zinc-700" />
            <p className="text-[8px] leading-relaxed text-zinc-700">
              IPC kanalı yalnızca sabit eylem adlarını kabul eder; kullanıcıdan gelen komutlar doğrudan kabuğa aktarılmaz.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function MetricRow({
  icon: Icon,
  label,
  value,
  percent,
}: {
  icon: typeof Cpu;
  label: string;
  value: string;
  percent: number;
}) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[10px] text-zinc-400">
          <Icon className="h-3 w-3 text-zinc-600" />
          {label}
        </span>
        <span className="font-mono-ui text-[9px] text-zinc-300">{value}</span>
      </div>
      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/[0.055]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-mog-700 to-mog-400 transition-all duration-700"
          style={{ width: `${Math.max(2, Math.min(100, percent))}%` }}
        />
      </div>
    </div>
  );
}
