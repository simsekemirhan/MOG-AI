import { useEffect, useState } from "react";
import {
  BrainCircuit,
  Check,
  Database,
  Download,
  Gamepad2,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  VolumeX,
  X,
} from "lucide-react";
import { useMog } from "@/state/MogContext";
import { formatRelative, type GameEntry, type MemoryCategory, type UsageReport } from "@/lib/mog";
import { Switch } from "@/components/ui";
import { cn } from "@/utils/cn";

const CATEGORY_LABEL: Record<MemoryCategory, string> = {
  preference: "tercih",
  fact: "bilgi",
  note: "not",
};

export function MemoryTab() {
  const {
    settings,
    updateSettings,
    memories,
    addMemory,
    updateMemory,
    removeMemory,
    togglePinMemory,
    clearMemories,
    chat,
    clearChat,
    notify,
    bridge,
  } = useMog();
  const [note, setNote] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [usage, setUsage] = useState<UsageReport | null>(null);
  const [games, setGames] = useState<GameEntry[]>([]);
  const conversationCount = chat.filter((message) => message.action !== "welcome").length;

  const loadUsage = async () => {
    if (!window.mogAPI?.getUsageInsights) return;
    try {
      setUsage(await window.mogAPI.getUsageInsights());
    } catch {
      /* insight panel stays empty */
    }
  };

  useEffect(() => {
    if (!settings.usageLearning) return;
    void loadUsage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.usageLearning]);

  useEffect(() => {
    if (!window.mogAPI?.listGames) return;
    void window.mogAPI
      .listGames()
      .then((result) => setGames(result.ok ? result.games.slice(0, 8) : []))
      .catch(() => setGames([]));
  }, []);

  const saveNote = () => {
    const clean = note.trim();
    if (!clean || !settings.memoryEnabled) return;
    addMemory(clean, "note");
    setNote("");
    notify("Not MOG'un hafızasına eklendi.", "success");
  };

  const exportMemory = () => {
    const payload = {
      app: "MOG AI",
      exportedAt: new Date().toISOString(),
      storage: bridge ? "desktop-bridge" : "browser-localStorage",
      preferences: {
        language: settings.language,
        userName: settings.userName,
        wakeWord: settings.wakeWord,
        ttsEnabled: settings.ttsEnabled,
        internetResearch: settings.internetResearch,
      },
      memories,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `mog-hafiza-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    notify("Hafıza dosyası indirildi. API anahtarı dışa aktarılmadı.", "success");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-white/[0.055] px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono-ui text-[8px] uppercase tracking-[0.18em] text-mog-400/90">Hafıza</span>
              <span className="rounded border border-white/[0.07] bg-white/[0.025] px-1.5 py-0.5 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-500">
                {bridge ? "sqlite köprüsü" : "tarayıcı deposu"}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-[19px] font-normal tracking-[-0.02em] text-zinc-100">
              Bağlamı hatırla
            </h2>
            <p className="mt-1 text-[10.5px] leading-relaxed text-zinc-500">
              Tercihlerini ve senin açıkça paylaştığın bilgileri sonraki oturumlara taşırım.
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-mog-500/[0.04]">
            <BrainCircuit className="h-4 w-4 text-mog-400/80" />
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.065] bg-white/[0.02] p-3">
            <div>
              <p className="text-[11px] font-medium text-zinc-300">Kalıcı hafıza</p>
              <p className="mt-0.5 text-[9px] text-zinc-600">Kapalıyken yeni anı kaydedilmez.</p>
            </div>
            <Switch
              checked={settings.memoryEnabled}
              onChange={(next) => updateSettings({ memoryEnabled: next })}
              label="Kalıcı hafızayı aç veya kapat"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.018] p-2.5">
              <p className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-600">kayıt</p>
              <p className="mt-1 font-display text-[16px] text-zinc-200">{memories.length}</p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.018] p-2.5">
              <p className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-600">mesaj</p>
              <p className="mt-1 font-display text-[16px] text-zinc-200">{conversationCount}</p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.018] p-2.5">
              <p className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-600">ses kaydı</p>
              <p className="mt-1 font-display text-[16px] text-zinc-200">0</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.065] bg-white/[0.02] p-3">
          <div className="flex items-center gap-1.5">
            <Plus className="h-3 w-3 text-mog-400/80" />
            <span className="font-mono-ui text-[8px] uppercase tracking-[0.14em] text-zinc-500">MOG'a not bırak</span>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveNote();
            }}
            className="mt-2"
          >
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Örn: Yazılım projelerinde TypeScript'i tercih ederim."
              rows={2}
              maxLength={200}
              disabled={!settings.memoryEnabled}
              className="w-full resize-none rounded-lg border border-white/[0.07] bg-black/25 px-2.5 py-2 text-[10.5px] leading-relaxed text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-mog-500/35 disabled:opacity-50"
              aria-label="Hafızaya not ekle"
            />
            <div className="mt-1.5 flex items-center justify-between">
              <span className="font-mono-ui text-[7.5px] text-zinc-700">{note.length}/200 · hassas veri girmeyin</span>
              <button
                type="submit"
                disabled={!note.trim() || !settings.memoryEnabled}
                className="flex items-center gap-1 rounded-md bg-mog-600 px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-white transition hover:bg-mog-500 disabled:bg-white/[0.05] disabled:text-zinc-600"
              >
                <Plus className="h-2.5 w-2.5" /> kaydet
              </button>
            </div>
          </form>
        </div>

        <section>
          <div className="flex items-center justify-between">
            <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">Kayıtlı anılar</span>
            <div className="flex items-center gap-1">
              <button
                onClick={exportMemory}
                disabled={!memories.length}
                className="flex h-6 items-center gap-1 rounded border border-white/[0.06] px-1.5 font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-500 transition hover:text-zinc-200 disabled:opacity-40"
                title="Hafızayı JSON olarak indir"
              >
                <Download className="h-2.5 w-2.5" /> dışa aktar
              </button>
              <button
                onClick={() => setConfirmClear(true)}
                disabled={!memories.length}
                className="flex h-6 items-center gap-1 rounded border border-white/[0.06] px-1.5 font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-500 transition hover:border-mog-500/25 hover:text-mog-300 disabled:opacity-40"
              >
                <Trash2 className="h-2.5 w-2.5" /> sil
              </button>
            </div>
          </div>

          {confirmClear ? (
            <div className="mt-2 rounded-lg border border-mog-500/25 bg-mog-500/[0.05] p-2.5">
              <p className="text-[10px] text-zinc-300">Tüm hafıza kayıtları kalıcı olarak silinsin mi?</p>
              <div className="mt-2 flex gap-1.5">
                <button
                  onClick={() => {
                    clearMemories();
                    setConfirmClear(false);
                  }}
                  className="rounded-md bg-mog-600 px-2 py-1 text-[9px] font-medium text-white"
                >
                  Evet, sil
                </button>
                <button
                  onClick={() => setConfirmClear(false)}
                  className="rounded-md border border-white/10 px-2 py-1 text-[9px] text-zinc-400"
                >
                  Vazgeç
                </button>
              </div>
            </div>
          ) : null}

          <div className="mt-2 space-y-1.5">
            {!memories.length ? (
              <div className="rounded-xl border border-dashed border-white/[0.08] bg-white/[0.012] px-3 py-6 text-center">
                <Sparkles className="mx-auto h-4 w-4 text-zinc-700" />
                <p className="mt-2 text-[10.5px] text-zinc-500">Henüz kayıtlı anı yok.</p>
                <p className="mx-auto mt-1 max-w-[240px] text-[9px] leading-relaxed text-zinc-700">
                  “Bundan sonra kısa yanıtları tercih ederim” gibi açık ifadeler otomatik hatırlanır. API anahtarları asla
                  hafızaya alınmaz.
                </p>
              </div>
            ) : (
              memories.map((memory) => (
                <div
                  key={memory.id}
                  className={cn(
                    "group rounded-lg border bg-white/[0.02] p-2.5",
                    memory.pinned ? "border-mog-500/20" : "border-white/[0.06]"
                  )}
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded px-1 py-0.5 font-mono-ui text-[6.5px] uppercase tracking-[0.08em]",
                            memory.category === "preference"
                              ? "bg-mog-500/10 text-mog-300/80"
                              : "bg-white/[0.05] text-zinc-500"
                          )}
                        >
                          {CATEGORY_LABEL[memory.category]}
                        </span>
                        <span className="font-mono-ui text-[6.5px] uppercase tracking-[0.06em] text-zinc-700">
                          {formatRelative(memory.at, settings.language)}
                        </span>
                      </div>
                      {editingId === memory.id ? (
                        <div className="mt-1.5 space-y-1.5">
                          <textarea
                            value={editingText}
                            onChange={(event) => setEditingText(event.target.value)}
                            rows={2}
                            maxLength={200}
                            className="w-full resize-none rounded-md border border-mog-500/30 bg-black/30 px-2 py-1.5 text-[10.5px] leading-relaxed text-zinc-200 outline-none"
                            aria-label="Hafıza kaydını düzenle"
                          />
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => {
                                updateMemory(memory.id, editingText);
                                setEditingId(null);
                                setEditingText("");
                              }}
                              className="flex items-center gap-1 rounded-md bg-mog-600 px-2 py-1 text-[8.5px] font-medium text-white"
                            >
                              <Check className="h-2.5 w-2.5" /> kaydet
                            </button>
                            <button
                              onClick={() => {
                                setEditingId(null);
                                setEditingText("");
                              }}
                              className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[8.5px] text-zinc-400"
                            >
                              <X className="h-2.5 w-2.5" /> vazgeç
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[10.5px] leading-relaxed text-zinc-300">{memory.text}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      <button
                        onClick={() => {
                          setEditingId(memory.id);
                          setEditingText(memory.text);
                        }}
                        className="rounded p-1 text-zinc-600 transition hover:bg-white/[0.055] hover:text-zinc-300"
                        aria-label="Anıyı düzenle"
                        title="Düzenle"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                      <button
                        onClick={() => togglePinMemory(memory.id)}
                        className={cn(
                          "rounded p-1 transition hover:bg-white/[0.055]",
                          memory.pinned ? "text-mog-400" : "text-zinc-600 hover:text-zinc-300"
                        )}
                        aria-label={memory.pinned ? "Sabitlemeyi kaldır" : "Anıyı sabitle"}
                        title={memory.pinned ? "Sabitlemeyi kaldır" : "Sabitle"}
                      >
                        {memory.pinned ? <Pin className="h-2.5 w-2.5" /> : <PinOff className="h-2.5 w-2.5" />}
                      </button>
                      <button
                        onClick={() => removeMemory(memory.id)}
                        className="rounded p-1 text-zinc-600 transition hover:bg-white/[0.055] hover:text-mog-300"
                        aria-label="Anıyı sil"
                        title="Sil"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">İlgi alanlarım</span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => void loadUsage()}
                disabled={!settings.usageLearning || !bridge}
                className="flex h-6 items-center gap-1 rounded border border-white/[0.06] px-1.5 font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-500 transition hover:text-zinc-200 disabled:opacity-40"
                title="Kullanım verisini yenile"
              >
                <RefreshCw className="h-2.5 w-2.5" /> yenile
              </button>
              <button
                onClick={() => {
                  if (!window.mogAPI?.resetUsage) {
                    notify("Kullanım verisi yalnızca masaüstü uygulamasında tutulur.", "info");
                    return;
                  }
                  void window.mogAPI
                    .resetUsage()
                    .then((result) => {
                      notify(result.message ?? "Kullanım verisi silindi.", result.ok ? "success" : "error");
                      setUsage((prev) => (prev ? { ...prev, insights: [] } : prev));
                    })
                    .catch(() => notify("Kullanım verisi silinemedi.", "error"));
                }}
                disabled={!settings.usageLearning}
                className="flex h-6 items-center gap-1 rounded border border-white/[0.06] px-1.5 font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-500 transition hover:border-mog-500/25 hover:text-mog-300 disabled:opacity-40"
              >
                <Trash2 className="h-2.5 w-2.5" /> sıfırla
              </button>
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.065] bg-white/[0.02] p-3">
            {!settings.usageLearning ? (
              <p className="text-[9px] leading-relaxed text-zinc-600">
                Kapalı. Açtığında MOG yalnızca açık pencerelerin adını sayar; hangi uygulamaları ve oyunları sevdiğini
                bu bilgisayarda öğrenir. Dosya içerikleri, mesajlar ve tuş kayıtları hiçbir zaman okunmaz.
              </p>
            ) : !bridge ? (
              <p className="text-[9px] leading-relaxed text-zinc-600">
                Kullanım öğrenimi yerel masaüstü köprüsünde çalışır. Tarayıcı sürümünde pencere verisi okunmaz.
              </p>
            ) : usage && usage.insights.length ? (
              <div className="space-y-1.5">
                {usage.insights.slice(0, 6).map((item) => {
                  const hours = item.seconds / 3600;
                  return (
                    <div key={item.name} className="flex items-center justify-between gap-2">
                      <span className="truncate text-[10px] text-zinc-300">{item.label}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-zinc-500">
                          {hours >= 1 ? `${hours.toFixed(1)} sa` : `${Math.round(item.seconds / 60)} dk`} · {item.days} gün
                        </span>
                        <button
                          onClick={() => {
                            addMemory(`${item.label} uygulamasını sık kullanıyorum`, "preference");
                            notify(`${item.label} hafızaya eklendi.`, "success");
                          }}
                          title="Hafızaya ekle (onayınla)"
                          aria-label={`${item.label} bilgisini hafızaya ekle`}
                          className="rounded p-0.5 text-zinc-600 transition hover:text-mog-300"
                        >
                          <Plus className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                <p className="pt-1 text-[7.5px] leading-relaxed text-zinc-700">{usage.note}</p>
              </div>
            ) : (
              <p className="text-[9px] leading-relaxed text-zinc-600">
                Henüz yeterli veri yok. MOG birkaç dakika içinde açık uygulamalardan ilgi alanlarını çıkarmaya başlar.
              </p>
            )}
            {games.length ? (
              <>
                <div className="my-2.5 h-px bg-white/[0.05]" />
                <div className="flex items-center gap-1.5">
                  <Gamepad2 className="h-3 w-3 text-zinc-600" />
                  <span className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-500">
                    {games.length} kurulu oyun bulundu
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {games.map((game) => (
                    <button
                      key={`${game.source}-${game.name}`}
                      onClick={() => {
                        addMemory(`${game.name} oyununu seviyorum`, "preference");
                        notify(`${game.name} hafızaya eklendi.`, "success");
                      }}
                      title="Hafızaya ekle (onayınla)"
                      className="rounded border border-white/[0.06] bg-white/[0.02] px-1.5 py-0.5 text-[8.5px] text-zinc-400 transition hover:border-mog-500/30 hover:text-mog-200"
                    >
                      + {game.name}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        </section>

        <section className="space-y-2">
          <span className="font-mono-ui text-[8px] uppercase tracking-[0.16em] text-zinc-500">Gizlilik ve veriler</span>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.018] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-3 w-3 text-zinc-600" />
                <div>
                  <p className="text-[10px] text-zinc-400">Konuşma geçmişi</p>
                  <p className="text-[8px] text-zinc-600">{conversationCount} mesaj · yerel</p>
                </div>
              </div>
              <button
                onClick={clearChat}
                disabled={!conversationCount}
                className="rounded border border-white/[0.07] px-2 py-1 font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-500 transition hover:text-mog-300 disabled:opacity-40"
              >
                temizle
              </button>
            </div>
            <div className="my-2.5 h-px bg-white/[0.05]" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <VolumeX className="h-3 w-3 text-zinc-600" />
                <div>
                  <p className="text-[10px] text-zinc-400">Ses kayıtları</p>
                  <p className="text-[8px] text-zinc-600">Mikrofon akışı hiçbir zaman diske yazılmaz</p>
                </div>
              </div>
              <span className="rounded border border-emerald-400/15 bg-emerald-400/[0.05] px-1.5 py-0.5 font-mono-ui text-[6.5px] uppercase tracking-[0.07em] text-emerald-300/70">
                kapalı
              </span>
            </div>
            <div className="my-2.5 h-px bg-white/[0.05]" />
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400/70" />
              <p className="text-[8.5px] leading-relaxed text-zinc-600">
                {bridge
                  ? "Masaüstü köprüsü kalıcı hafızayı yerel SQLite veritabanında tutar. API anahtarları işletim sistemi kasasında saklanır."
                  : "Bu web önizlemesinde hafıza tarayıcının yerel deposundadır. Electron sürümünde SQLite ve Windows DPAPI hedeflenir; anahtar yalnızca bu oturumda tutulur (ayarlardan hatırlama açılmadıkça)."}
              </p>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <Database className="h-2.5 w-2.5 text-zinc-700" />
              <span className="font-mono-ui text-[6.5px] uppercase tracking-[0.07em] text-zinc-700">
                {bridge ? "local sqlite" : "localStorage · cihazında"}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
