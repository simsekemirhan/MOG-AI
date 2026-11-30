import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppWindow,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Eye,
  File,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  Lock,
  MoveRight,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useMog } from "@/state/MogContext";
import { formatRelative, type LocalIndexEntry } from "@/lib/mog";
import { cn } from "@/utils/cn";

const EXT_ICONS: Array<{ test: RegExp; icon: typeof File }> = [
  { test: /^(pdf|docx?|txt|md|rtf|odt)$/i, icon: FileText },
  { test: /^(png|jpe?g|gif|webp|svg|bmp|avif)$/i, icon: FileImage },
  { test: /^(mp4|mkv|mov|avi|webm)$/i, icon: FileVideo },
  { test: /^(mp3|wav|flac|m4a|ogg)$/i, icon: FileAudio },
  { test: /^(exe|lnk|msi|bat|app)$/i, icon: AppWindow },
];

function iconFor(entry: LocalIndexEntry) {
  if (entry.kind === "folder") return Folder;
  if (entry.kind === "app") return AppWindow;
  return EXT_ICONS.find((item) => item.test.test(entry.ext ?? ""))?.icon ?? File;
}

function compactPath(value: string): string {
  if (value.length <= 58) return value;
  return `…${value.slice(-56)}`;
}

export function FilesTab() {
  const {
    settings,
    bridge,
    indexInfo,
    indexBusy,
    indexError,
    scanIndex,
    stopIndexScan,
    chooseIndexRoots,
    configureIndex,
    searchIndex,
    openIndexed,
    revealIndexed,
    proposeIndexTrash,
    proposeIndexMove,
    proposeIndexCreateFolder,
    proposeIndexCopy,
    proposeIndexRename,
    indexAllDrives,
    searchIndexDeep,
    notify,
    setTab,
  } = useMog();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocalIndexEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selected, setSelected] = useState<LocalIndexEntry | null>(null);
  const [destination, setDestination] = useState("");
  const [newName, setNewName] = useState("");
  const [newFolder, setNewFolder] = useState("");
  const [exclusion, setExclusion] = useState("");
  const [exclusions, setExclusions] = useState<string[]>(settings.indexExclusions);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    setExclusions(settings.indexExclusions);
  }, [settings.indexExclusions]);

  const runSearch = useCallback(
    async (value: string) => {
      const clean = value.trim();
      if (!clean) {
        setResults([]);
        setTotal(0);
        setSearchError("");
        return;
      }
      setSearching(true);
      setSearchError("");
      const response = await searchIndex(clean, 40);
      let nextResults = response.results;
      let nextTotal = response.total ?? response.results.length;
      // Index has no cached match yet: search the approved roots live so MOG
      // can still find a file the user just created or copied.
      if (response.ok && !nextResults.length) {
        const deep = await searchIndexDeep(clean, 40);
        if (deep.results.length) {
          nextResults = deep.results;
          nextTotal = deep.total ?? deep.results.length;
        }
      }
      setResults(nextResults);
      setTotal(nextTotal);
      if (!response.ok) setSearchError(response.message ?? "Yerel indeks kullanılamıyor.");
      setSearching(false);
    },
    [searchIndex, searchIndexDeep]
  );

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => void runSearch(query), 240);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [query, runSearch]);

  const scanning = indexBusy || Boolean(indexInfo?.scanning);
  const roots = indexInfo?.roots ?? settings.indexRoots;
  const stats = useMemo(
    () => [
      { label: "öğe", value: indexInfo?.indexed ?? 0 },
      { label: "klasör", value: indexInfo?.folders ?? 0 },
      { label: "uygulama", value: indexInfo?.apps ?? 0 },
    ],
    [indexInfo]
  );

  const startScan = () => {
    if (!bridge) {
      notify("Yerel disk taraması MOG masaüstü uygulamasında etkin.", "info");
      return;
    }
    void scanIndex().then(() => void runSearch(query));
  };

  const removeRoot = async (root: string) => {
    if (roots.length <= 1) {
      notify("En az bir izinli klasör kalmalı.", "error");
      return;
    }
    await configureIndex({ indexRoots: roots.filter((item) => item !== root) });
    notify("Klasör izin listesinden çıkarıldı. Yeni sınırlarla tarama önerilir.", "info");
  };

  const addExclusion = async () => {
    const value = exclusion.trim();
    if (!value) return;
    if (exclusions.includes(value)) {
      notify("Bu klasör zaten hariç tutuluyor.", "info");
      return;
    }
    const next = [...exclusions, value].slice(0, 60);
    setExclusions(next);
    setExclusion("");
    await configureIndex({ indexExclusions: next });
    notify(`${value} artık taranmayacak.`, "success");
  };

  const removeExclusion = async (value: string) => {
    const next = exclusions.filter((item) => item !== value);
    setExclusions(next);
    await configureIndex({ indexExclusions: next });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-white/[0.055] px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono-ui text-[8px] uppercase tracking-[0.18em] text-mog-400/90">Yerel indeks</span>
              <span
                className={cn(
                  "flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono-ui text-[7px] uppercase tracking-[0.08em]",
                  bridge
                    ? "border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300/70"
                    : "border-amber-400/15 bg-amber-400/[0.05] text-amber-300/70"
                )}
              >
                <span className={cn("h-1 w-1 rounded-full", bridge ? "bg-emerald-400" : "bg-amber-400")} />
                {bridge ? "meta veri · cihazda" : "masaüstü gerekli"}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-[19px] font-normal tracking-[-0.02em] text-zinc-100">
              Bilgisayarını tanı
            </h2>
            <p className="mt-1 text-[10.5px] leading-relaxed text-zinc-500">
              Yalnızca izin verdiğin klasörlerde dosya adı ve yol indekslenir. İçerik okunmaz.
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-mog-500/20 bg-mog-500/[0.05]">
            <FolderOpen className="h-4 w-4 text-mog-400/80" />
          </div>
        </div>

        <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0f0f15] p-1.5 transition focus-within:border-mog-500/35">
          <Search className="ml-1.5 h-3.5 w-3.5 shrink-0 text-zinc-600" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Dosya, klasör veya uygulama ara…"
            className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-[12px] text-zinc-100 outline-none placeholder:text-zinc-600"
            maxLength={120}
            aria-label="Yerel indekste ara"
          />
          {query ? (
            <button
              onClick={() => setQuery("")}
              className="rounded p-1 text-zinc-600 transition hover:text-zinc-200"
              aria-label="Aramayı temizle"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
          {searching ? <Loader2 className="mr-1 h-3 w-3 animate-spin text-mog-400" /> : null}
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {stats.map((item) => (
              <span key={item.label} className="font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-zinc-600">
                <span className="text-zinc-300">{item.value.toLocaleString("tr-TR")}</span> {item.label}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={chooseIndexRoots}
              disabled={!bridge}
              className="flex h-6 items-center gap-1 rounded border border-white/[0.07] px-1.5 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-zinc-400 transition hover:border-mog-500/30 hover:text-white disabled:opacity-40"
              title="Taranacak klasör ekle"
            >
              <FolderPlus className="h-2.5 w-2.5" /> klasör
            </button>
            <button
              onClick={() => void indexAllDrives()}
              disabled={!bridge}
              className="flex h-6 items-center gap-1 rounded border border-white/[0.07] px-1.5 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-zinc-400 transition hover:border-mog-500/30 hover:text-white disabled:opacity-40"
              title="Tüm sürücüleri indekse ekle ve tara"
            >
              <HardDrive className="h-2.5 w-2.5" /> tüm diskler
            </button>
            {scanning ? (
              <button
                onClick={() => void stopIndexScan()}
                className="flex h-6 items-center gap-1 rounded border border-mog-500/30 bg-mog-500/[0.08] px-1.5 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-mog-300"
              >
                <Square className="h-2.5 w-2.5 fill-current" /> durdur
              </button>
            ) : (
              <button
                onClick={startScan}
                disabled={!bridge || !settings.indexEnabled}
                className="flex h-6 items-center gap-1 rounded border border-white/[0.07] px-1.5 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-zinc-400 transition hover:border-mog-500/30 hover:text-white disabled:opacity-40"
                title="İndeksi yenile"
              >
                <RefreshCw className="h-2.5 w-2.5" /> tara
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!bridge ? (
          <div className="mb-3 rounded-xl border border-amber-400/15 bg-amber-400/[0.04] p-3">
            <div className="flex items-center gap-2">
              <HardDrive className="h-3.5 w-3.5 text-amber-400" />
              <p className="text-[10.5px] font-medium text-amber-100/90">Tarayıcı diske erişemez</p>
            </div>
            <p className="mt-1.5 text-[9.5px] leading-relaxed text-amber-200/60">
              Yerel indeks yalnızca Windows masaüstü uygulamasında çalışır. Bu ekran sahte bir dosya listesi üretmez.
              Electron uygulamasını başlattığında izin verdiğin klasörleri tarayabilirsin.
            </p>
            <button
              onClick={() => setTab("settings")}
              className="mt-2 text-[9.5px] font-medium text-amber-200/80 underline decoration-amber-400/30 underline-offset-2"
            >
              Kurulum ve güvenlik bilgisi
            </button>
          </div>
        ) : null}

        {indexError ? (
          <p className="mb-2 rounded-lg border border-mog-500/20 bg-mog-500/[0.05] px-2.5 py-2 text-[9.5px] text-mog-200/75">
            {indexError}
          </p>
        ) : null}

        {query.trim() ? (
          <>
            <div className="flex items-center justify-between">
              <span className="font-mono-ui text-[8px] uppercase tracking-[0.14em] text-zinc-500">
                {searching ? "aranıyor…" : `${total} sonuç`}
              </span>
              <span className="font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-700">meta veri</span>
            </div>
            {searchError ? (
              <p className="mt-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-4 text-[10px] leading-relaxed text-zinc-500">
                {searchError}
              </p>
            ) : !results.length && !searching ? (
              <div className="mt-3 rounded-xl border border-dashed border-white/[0.08] bg-white/[0.012] px-3 py-7 text-center">
                <Search className="mx-auto h-4 w-4 text-zinc-700" />
                <p className="mt-2 text-[10.5px] text-zinc-400">Eşleşme bulunamadı.</p>
                <p className="mx-auto mt-1 max-w-[250px] text-[9px] leading-relaxed text-zinc-600">
                  İndeks boş olabilir ya da dosya hassas bir klasörde. “Tara” ile yenileyebilirsin.
                </p>
              </div>
            ) : (
              <div className="mt-2 space-y-1.5">
                {results.map((entry) => {
                  const Icon = iconFor(entry);
                  const active = selected?.path === entry.path;
                  return (
                    <div
                      key={entry.id}
                      className={cn(
                        "rounded-lg border bg-white/[0.02] p-2.5 transition",
                        active ? "border-mog-500/35 bg-mog-500/[0.045]" : "border-white/[0.06] hover:border-white/[0.12]"
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/[0.07] bg-black/25 text-zinc-400">
                          <Icon className="h-3 w-3" />
                        </span>
                        <button
                          onClick={() => {
                            setSelected(active ? null : entry);
                            setDestination("");
                            setNewName("");
                          }}
                          className="min-w-0 flex-1 text-left"
                          aria-label={`${entry.name} ayrıntıları`}
                        >
                          <p className="truncate text-[11px] font-medium text-zinc-200">{entry.name}</p>
                          <p className="truncate font-mono-ui text-[8px] text-zinc-600" title={entry.path}>
                            {compactPath(entry.path)}
                          </p>
                          <div className="mt-1 flex items-center gap-1.5 font-mono-ui text-[6.5px] uppercase tracking-[0.08em] text-zinc-600">
                            <span className="rounded bg-white/[0.04] px-1 py-0.5">{entry.kind}</span>
                            {entry.ext ? <span>.{entry.ext}</span> : null}
                            {entry.root ? <span className="truncate">{compactPath(entry.root)}</span> : null}
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            onClick={() => {
                              void openIndexed(entry).then((result) => {
                                if (!result.ok) notify(result.message ?? "Açılamadı.", "error");
                              });
                            }}
                            className="flex h-6 w-6 items-center justify-center rounded text-zinc-500 transition hover:bg-white/[0.06] hover:text-mog-300"
                            aria-label={`${entry.name} aç`}
                            title="Aç"
                          >
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => {
                              void revealIndexed(entry).then((result) => {
                                if (!result.ok) notify(result.message ?? "Gösterilemedi.", "error");
                              });
                            }}
                            className="flex h-6 w-6 items-center justify-center rounded text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
                            aria-label={`${entry.name} konumunu göster`}
                            title="Klasörde göster"
                          >
                            <Eye className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {active ? (
                        <div className="mt-2.5 space-y-2 border-t border-white/[0.06] pt-2.5">
                          <p className="break-all font-mono-ui text-[8.5px] leading-relaxed text-zinc-500">{entry.path}</p>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => {
                                void openIndexed(entry).then((result) => {
                                  notify(result.message ?? (result.ok ? "Açıldı." : "Açılamadı."), result.ok ? "success" : "error");
                                });
                              }}
                              className="rounded-md bg-mog-600 px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-white transition hover:bg-mog-500"
                            >
                              aç
                            </button>
                            <button
                              onClick={() => proposeIndexTrash(entry)}
                              className="flex items-center gap-1 rounded-md border border-mog-500/25 px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-mog-300/80 transition hover:bg-mog-500/[0.08]"
                            >
                              <Trash2 className="h-2.5 w-2.5" /> çöp kutusuna taşı
                            </button>
                          </div>
                          <div className="flex gap-1">
                            <input
                              value={destination}
                              onChange={(event) => setDestination(event.target.value)}
                              placeholder="Hedef klasör yolu (izleme listesinde olmalı)"
                              className="min-w-0 flex-1 rounded-md border border-white/[0.07] bg-black/25 px-2 py-1.5 font-mono-ui text-[8.5px] text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-mog-500/30"
                              aria-label="Taşıma hedef klasörü"
                              spellCheck={false}
                            />
                            <button
                              onClick={() => proposeIndexMove(entry, destination)}
                              disabled={!destination.trim()}
                              className="flex items-center gap-1 rounded-md border border-white/[0.08] px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-zinc-400 transition hover:text-white disabled:opacity-40"
                            >
                              <MoveRight className="h-2.5 w-2.5" /> taşı
                            </button>
                            <button
                              onClick={() => proposeIndexCopy(entry, destination)}
                              disabled={!destination.trim()}
                              className="flex items-center gap-1 rounded-md border border-white/[0.08] px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-zinc-400 transition hover:text-white disabled:opacity-40"
                            >
                              <Copy className="h-2.5 w-2.5" /> kopyala
                            </button>
                          </div>
                          <div className="flex gap-1">
                            <input
                              value={newName}
                              onChange={(event) => setNewName(event.target.value)}
                              placeholder="Yeni ad (ör. rapor-2026.pdf)"
                              className="min-w-0 flex-1 rounded-md border border-white/[0.07] bg-black/25 px-2 py-1.5 font-mono-ui text-[8.5px] text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-mog-500/30"
                              aria-label="Yeni öğe adı"
                              spellCheck={false}
                              maxLength={120}
                            />
                            <button
                              onClick={() => {
                                proposeIndexRename(entry, newName);
                                setNewName("");
                              }}
                              disabled={!newName.trim()}
                              className="flex items-center gap-1 rounded-md border border-white/[0.08] px-2 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-zinc-400 transition hover:text-white disabled:opacity-40"
                            >
                              <Pencil className="h-2.5 w-2.5" /> adlandır
                            </button>
                          </div>
                          <p className="text-[7.5px] leading-relaxed text-zinc-700">
                            Taşıma, kopyalama, yeniden adlandırma ve silme yalnızca onay penceresinden sonra uygulanır.
                            Silme geri dönüşüm kutusuna taşır.
                          </p>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/[0.065] bg-white/[0.02] p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-mono-ui text-[8px] uppercase tracking-[0.14em] text-zinc-500">
                  <FolderOpen className="h-3 w-3 text-zinc-600" /> İzinli klasörler
                </span>
                <span className="font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-600">{roots.length}</span>
              </div>
              <div className="mt-2 space-y-1">
                {roots.length ? (
                  roots.map((root) => (
                    <div
                      key={root}
                      className="group flex items-center gap-1.5 rounded border border-white/[0.05] bg-black/20 px-2 py-1.5"
                    >
                      <Folder className="h-2.5 w-2.5 shrink-0 text-zinc-600" />
                      <span className="min-w-0 flex-1 truncate font-mono-ui text-[8.5px] text-zinc-400" title={root}>
                        {root}
                      </span>
                      <button
                        onClick={() => void removeRoot(root)}
                        className="rounded p-0.5 text-zinc-700 transition hover:text-mog-300"
                        aria-label={`${root} iznini kaldır`}
                        title="İzni kaldır"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="py-2 text-[9px] leading-relaxed text-zinc-600">
                    Henüz klasör izni verilmedi. “Klasör” düğmesiyle yalnızca istediğin klasörleri ekle. Varsayılan olarak
                    Belgeler, İndirilenler, Masaüstü, Resimler, Müzik ve Videolar önerilir.
                  </p>
                )}
              </div>
              <button
                onClick={chooseIndexRoots}
                disabled={!bridge}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-mog-500/20 bg-mog-500/[0.05] py-1.5 text-[9.5px] font-medium text-mog-200/80 transition hover:bg-mog-500/[0.1] disabled:opacity-40"
              >
                <FolderPlus className="h-3 w-3" /> İzinli klasör ekle
              </button>
              <button
                onClick={() => void indexAllDrives()}
                disabled={!bridge}
                className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] py-1.5 text-[9.5px] font-medium text-zinc-300 transition hover:bg-white/[0.05] disabled:opacity-40"
              >
                <HardDrive className="h-3 w-3" /> Tüm diskleri ekle ve tara
              </button>
              <div className="mt-2 flex gap-1">
                <input
                  value={newFolder}
                  onChange={(event) => setNewFolder(event.target.value)}
                  placeholder="Yeni klasör adı"
                  className="min-w-0 flex-1 rounded-md border border-white/[0.07] bg-black/25 px-2 py-1 font-mono-ui text-[8.5px] text-zinc-300 outline-none placeholder:text-zinc-700 focus:border-mog-500/30"
                  aria-label="Yeni klasör adı"
                  maxLength={80}
                  spellCheck={false}
                />
                <button
                  onClick={() => {
                    proposeIndexCreateFolder(newFolder);
                    setNewFolder("");
                  }}
                  disabled={!newFolder.trim() || !bridge}
                  className="rounded-md border border-white/[0.08] px-2 py-1 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-zinc-400 transition hover:text-white disabled:opacity-40"
                >
                  oluştur
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.06] bg-white/[0.018] p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono-ui text-[8px] uppercase tracking-[0.14em] text-zinc-500">Hariç tutulanlar</span>
                <Lock className="h-3 w-3 text-zinc-700" />
              </div>
              <p className="mt-1 text-[8.5px] leading-relaxed text-zinc-600">
                Windows, Program Files, AppData, .ssh, .git, node_modules ve şifre/anahtar dosyaları her zaman taranmaz.
              </p>
              {exclusions.length ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {exclusions.slice(0, 12).map((item) => (
                    <span
                      key={item}
                      className="flex items-center gap-1 rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono-ui text-[7px] text-zinc-500"
                    >
                      {item}
                      <button
                        onClick={() => void removeExclusion(item)}
                        className="text-zinc-600 hover:text-mog-300"
                        aria-label={`${item} hariç tutmayı kaldır`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="mt-2 flex gap-1">
                <input
                  value={exclusion}
                  onChange={(event) => setExclusion(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void addExclusion();
                  }}
                  placeholder="Klasör adı ekle"
                  className="min-w-0 flex-1 rounded-md border border-white/[0.07] bg-black/25 px-2 py-1 font-mono-ui text-[8.5px] text-zinc-300 outline-none placeholder:text-zinc-700 focus:border-mog-500/30"
                  aria-label="Hariç tutulacak klasör"
                  maxLength={60}
                />
                <button
                  onClick={() => void addExclusion()}
                  disabled={!exclusion.trim() || !bridge}
                  className="rounded-md border border-white/[0.08] px-2 py-1 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-zinc-400 transition hover:text-white disabled:opacity-40"
                >
                  ekle
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-400/10 bg-emerald-400/[0.025] p-3">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3 w-3 text-emerald-400/70" />
                <span className="font-mono-ui text-[8px] uppercase tracking-[0.12em] text-emerald-200/70">
                  Gizlilik sözleşmesi
                </span>
              </div>
              <ul className="mt-2 space-y-1 text-[8.5px] leading-relaxed text-zinc-600">
                <li className="flex gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-2.5 w-2.5 shrink-0 text-emerald-400/50" />
                  Dosya içerikleri okunmaz, yalnızca ad ve yol tutulur.
                </li>
                <li className="flex gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-2.5 w-2.5 shrink-0 text-emerald-400/50" />
                  İndeks hiçbir API'ye gönderilmez; cihazda kalır.
                </li>
                <li className="flex gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-2.5 w-2.5 shrink-0 text-emerald-400/50" />
                  Şifre, API anahtarı ve sistem dosyaları dışlanır.
                </li>
              </ul>
              {indexInfo?.lastScan ? (
                <p className="mt-2 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-700">
                  son tarama {formatRelative(indexInfo.lastScan, settings.language)}
                  {indexInfo.watchActive ? " · canlı izleme açık" : ""}
                </p>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
