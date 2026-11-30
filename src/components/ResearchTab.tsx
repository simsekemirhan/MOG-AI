import { useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  Copy,
  Globe2,
  Loader2,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import { useMog } from "@/state/MogContext";
import { RichText } from "@/components/RichText";
import { StatusDot } from "@/components/ui";
import { cn } from "@/utils/cn";

const EXAMPLES = [
  "yapay zekâ haberleri",
  "kuantum bilgisayarlar",
  "Türkiye uzay programı",
  "yeni nesil GPU'lar",
];

export function ResearchTab() {
  const {
    research,
    runResearch,
    settings,
    updateSettings,
    setTab,
    voice,
    openUrl,
    notify,
    online,
  } = useMog();
  const [query, setQuery] = useState(research.query);
  const loading = research.status === "loading";

  const perform = (value: string) => {
    const clean = value.trim();
    if (!clean || loading) return;
    setQuery(clean);
    void runResearch(clean);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(research.answer);
      notify("Araştırma özeti panoya kopyalandı.", "success");
    } catch {
      notify("Panoya kopyalama engellendi.", "error");
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-white/[0.055] px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono-ui text-[8px] uppercase tracking-[0.18em] text-mog-400/90">İnternet araştırması</span>
              <span className="flex items-center gap-1 rounded border border-emerald-400/15 bg-emerald-400/[0.05] px-1.5 py-0.5 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-emerald-300/70">
                <StatusDot tone={online ? "online" : "warn"} />
                {online ? "gerçek kaynak" : "çevrimdışı"}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-[19px] font-normal tracking-[-0.02em] text-zinc-100">
              Kaynaklarla araştır
            </h2>
            <p className="mt-1 text-[10.5px] leading-relaxed text-zinc-500">
              Wikipedia ve güncel teknoloji kaynaklarını tarar, bulduğu bağlantıları gösterir.
            </p>
          </div>
          <button
            onClick={() => setTab("settings")}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] text-zinc-500 transition hover:text-zinc-200"
            aria-label="Araştırma ayarlarını aç"
            title="Araştırma ayarları"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            perform(query);
          }}
          className="mt-3"
        >
          <div className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0f0f15] p-1.5 transition focus-within:border-mog-500/35">
            <Search className="ml-1.5 h-3.5 w-3.5 shrink-0 text-zinc-600" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Ne araştırmamı istersin?"
              className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-[12px] text-zinc-100 outline-none placeholder:text-zinc-600"
              maxLength={300}
              aria-label="Araştırma sorgusu"
            />
            <button
              type="submit"
              disabled={!query.trim() || loading}
              className="flex h-7 items-center gap-1.5 rounded-lg bg-mog-600 px-2.5 font-mono-ui text-[8px] font-medium uppercase tracking-[0.09em] text-white transition hover:bg-mog-500 disabled:bg-white/[0.06] disabled:text-zinc-600"
            >
              {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowUpRight className="h-3 w-3" />}
              {loading ? "arıyor" : "araştır"}
            </button>
          </div>
        </form>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              onClick={() => perform(example)}
              disabled={loading}
              className="rounded-full border border-white/[0.06] bg-white/[0.02] px-2.5 py-1 text-[9px] text-zinc-500 transition hover:border-mog-500/25 hover:text-zinc-300 disabled:opacity-50"
            >
              {example}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {!settings.internetResearch ? (
          <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.045] p-4">
            <div className="flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-amber-400" />
              <p className="text-[12px] font-medium text-amber-100/90">İnternet araştırması kapalı</p>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-amber-200/65">
              Araştırma modülü Ayarlar'dan kapatıldı. Açtığında MOG yalnızca gerçek, erişilebilir kaynakları tarar.
            </p>
            <button
              onClick={() => updateSettings({ internetResearch: true })}
              className="mt-3 rounded-lg bg-amber-400/10 px-3 py-1.5 text-[10.5px] font-medium text-amber-200 transition hover:bg-amber-400/15"
            >
              Araştırmayı aç
            </button>
          </div>
        ) : research.status === "idle" ? (
          <div className="animate-rise pt-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-mog-500/15 bg-mog-500/[0.055]">
              <BookOpen className="h-5 w-5 text-mog-400/80" />
            </div>
            <h3 className="mt-4 text-center font-display text-[15px] font-medium tracking-tight text-zinc-200">
              Kanıtla konuşurum.
            </h3>
            <p className="mx-auto mt-1.5 max-w-[280px] text-center text-[10.5px] leading-relaxed text-zinc-500">
              Sorunu yazdığında açık kaynakları tarar, bulduğum gerçek pasajları özetler ve her kaynağı ayrı ayrı gösteririm.
            </p>
            <div className="mt-5 space-y-2">
              {[
                { step: "01", title: "Kaynak taraması", text: "Wikipedia ve Hacker News API'leri sorgulanır." },
                { step: "02", title: "Yapay zekâ sentezi", text: "Seçili model yalnızca toplanan kaynaklardan özet çıkarır." },
                { step: "03", title: "Doğrulanabilir yanıt", text: "Her iddianın bağlantısı arayüzde görünür." },
              ].map((item) => (
                <div key={item.step} className="flex gap-3 rounded-xl border border-white/[0.055] bg-white/[0.018] p-3">
                  <span className="font-mono-ui text-[8px] text-mog-400/80">{item.step}</span>
                  <div>
                    <p className="text-[11px] font-medium text-zinc-300">{item.title}</p>
                    <p className="mt-0.5 text-[9.5px] leading-relaxed text-zinc-600">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-2 px-1">
              <ShieldCheck className="h-3 w-3 shrink-0 text-zinc-700" />
              <p className="text-[9px] leading-relaxed text-zinc-700">
                Kapalı ağlara veya yerel dosyalara istek gönderilmez. Kaynak uydurulmaz.
              </p>
            </div>
          </div>
        ) : research.status === "loading" ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-mog-500/15 bg-mog-500/[0.045] p-3">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-mog-400" />
              <div>
                <p className="text-[11px] font-medium text-zinc-200">“{research.query}” araştırılıyor</p>
                <p className="mt-0.5 text-[9px] text-zinc-500">Açık kaynaklar taranıyor ve yanıt derleniyor…</p>
              </div>
            </div>
            {[90, 74, 82, 58].map((width, index) => (
              <div
                key={index}
                className="h-3 animate-pulse rounded bg-white/[0.04]"
                style={{ width: `${width}%`, animationDelay: `${index * 120}ms` }}
              />
            ))}
            <div className="h-24 animate-pulse rounded-xl bg-white/[0.025]" />
          </div>
        ) : research.status === "error" ? (
          <div className="rounded-xl border border-mog-500/25 bg-mog-950/20 p-4">
            <p className="text-[12px] font-medium text-zinc-200">Araştırma tamamlanamadı</p>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-zinc-500">{research.error}</p>
            <button
              onClick={() => perform(research.query)}
              className="mt-3 flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.035] px-3 py-1.5 text-[10.5px] text-zinc-300 transition hover:bg-white/[0.06]"
            >
              <RefreshCw className="h-3 w-3" />
              Tekrar dene
            </button>
          </div>
        ) : (
          <div className="animate-rise space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.13em] text-zinc-600">brifing</span>
                  <span
                    className={cn(
                      "rounded border px-1.5 py-0.5 font-mono-ui text-[7px] uppercase tracking-[0.08em]",
                      research.aiUsed
                        ? "border-mog-500/20 bg-mog-500/[0.06] text-mog-300/80"
                        : "border-white/[0.07] bg-white/[0.03] text-zinc-500"
                    )}
                  >
                    {research.aiUsed ? "AI sentezi" : "kaynak özeti"}
                  </span>
                  {research.sources.length ? (
                    <button
                      onClick={() => void openUrl(research.sources[0].url, research.sources[0].title)}
                      className="flex items-center gap-1 text-[8px] text-zinc-600 transition hover:text-zinc-300"
                      title="İlk kaynağı aç"
                    >
                      <Globe2 className="h-2.5 w-2.5" />
                      {research.sources.length} kaynak
                    </button>
                  ) : null}
                </div>
                <h3 className="mt-1 max-w-[320px] font-display text-[15px] font-medium leading-snug tracking-tight text-zinc-100">
                  {research.query}
                </h3>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  onClick={() => voice.speak(research.answer)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.07] text-zinc-500 transition hover:text-mog-300"
                  aria-label="Araştırmayı seslendir"
                  title="Sesli dinle"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
                {voice.speaking ? (
                  <button
                    onClick={voice.stopSpeaking}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-mog-500/25 text-mog-300"
                    aria-label="Seslendirmeyi durdur"
                  >
                    <Square className="h-3 w-3 fill-current" />
                  </button>
                ) : null}
                <button
                  onClick={() => void copy()}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.07] text-zinc-500 transition hover:text-zinc-200"
                  aria-label="Brifingi kopyala"
                  title="Kopyala"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {research.notice ? (
              <div className="rounded-lg border border-amber-400/15 bg-amber-400/[0.04] px-3 py-2 text-[9.5px] leading-relaxed text-amber-200/70">
                {research.notice}
              </div>
            ) : null}

            <div className="rounded-xl border border-white/[0.07] bg-[#0d0d12] p-3.5">
              <RichText content={research.answer} className="text-[11.5px] text-zinc-300" />
              {!research.sources.length ? (
                <p className="mt-2 flex items-center gap-1.5 text-[9px] text-zinc-600">
                  <Sparkles className="h-3 w-3" /> Bu sorgu için doğrulanabilir kaynak bulunamadı.
                </p>
              ) : null}
            </div>

            {settings.memoryEnabled && research.sources.length ? (
              <p className="flex items-center gap-1.5 px-1 text-[9px] text-zinc-600">
                <BrainCircuit className="h-3 w-3 shrink-0 text-mog-400/70" />
                Bu brifing kısa bir özet olarak hafızaya kaydedildi; sonraki konuşmalarda kullanabilirim.
              </p>
            ) : null}

            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">Kaynaklar</span>
                <span className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-700">
                  dış bağlantılar
                </span>
              </div>
              <div className="mt-2 space-y-1.5">
                {research.sources.map((source, index) => (
                  <button
                    key={source.url}
                    onClick={() => void openUrl(source.url, source.title)}
                    className="group w-full rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-left transition hover:border-mog-500/25 hover:bg-white/[0.035]"
                  >
                    <div className="flex items-start gap-2">
                      <span className="mt-px font-mono-ui text-[8px] text-mog-400/75">{String(index + 1).padStart(2, "0")}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="line-clamp-1 text-[10.5px] font-medium text-zinc-300 group-hover:text-zinc-100">
                            {source.title}
                          </p>
                          <ArrowUpRight className="h-3 w-3 shrink-0 text-zinc-600 group-hover:text-mog-400" />
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[9px] leading-relaxed text-zinc-600">{source.snippet}</p>
                        <span className="mt-1 inline-block font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-700">
                          {source.provider}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
