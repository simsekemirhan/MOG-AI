import { useEffect, useState, type CSSProperties } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ChevronDown,
  Cloud,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
  Gauge,
  Globe2,
  HardDrive,
  KeyRound,
  Loader2,
  Mic,
  MicOff,
  Orbit,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Waves,
  X,
  Zap,
} from "lucide-react";
import { useMog } from "@/state/MogContext";
import { PROVIDERS, maskKey, providerCapabilities, type ModelInfo, type ProviderId, type ReasoningEffort, type TtsEngine } from "@/lib/mog";
import { voiceQualityLabel } from "@/hooks/useVoice";
import { listModels, testProvider, type ConnectionTestResult } from "@/lib/ai";
import { Field, SectionHeading, StatusDot, Switch, inputClass } from "@/components/ui";
import { cn } from "@/utils/cn";

type TestState =
  | { status: "idle" }
  | { status: "testing" }
  | { status: "success"; message: string; latency: number; result: ConnectionTestResult }
  | { status: "error"; message: string; latency: number; result: ConnectionTestResult };

const PROVIDER_ICONS: Record<ProviderId, typeof Cloud> = {
  evren: Orbit,
  pollinations: Cloud,
  airforce: Zap,
  deepseek: Sparkles,
  openai: Server,
  ollama: HardDrive,
  custom: Globe2,
};

export function SettingsTab() {
  const {
    settings,
    updateSettings,
    setProvider,
    voice,
    clearChat,
    clearMemories,
    resetAll,
    notify,
    bridge,
    providerStatus,
    online,
    memories,
    chat,
    connection,
    reportConnection,
    indexInfo,
    indexBusy,
    indexError,
    scanIndex,
    stopIndexScan,
    configureIndex,
    chooseIndexRoots,
    toggleAutoLaunch,
    setMicEnabled,
  } = useMog();
  const [showKey, setShowKey] = useState(false);
  const [showSttKey, setShowSttKey] = useState(false);
  const [test, setTest] = useState<TestState>({ status: "idle" });
  const [confirmReset, setConfirmReset] = useState(false);
  const [headerName, setHeaderName] = useState("");
  const [headerValue, setHeaderValue] = useState("");
  const [newExclusion, setNewExclusion] = useState("");
  const [newRoot, setNewRoot] = useState("");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [modelsState, setModelsState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [modelsMessage, setModelsMessage] = useState("");
  const provider = PROVIDERS[settings.provider];
  const capabilities = providerCapabilities(settings);
  const headerEntries = Object.entries(settings.customHeaders ?? {});

  useEffect(() => {
    setTest({ status: "idle" });
  }, [
    settings.provider,
    settings.baseUrl,
    settings.model,
    settings.apiKey,
    settings.customHeaders,
    settings.reasoningEffort,
  ]);

  const loadModels = async (): Promise<void> => {
    if (providerStatus !== "online") {
      setModels([]);
      setModelsState("idle");
      setModelsMessage("");
      return;
    }
    setModelsState("loading");
    setModelsMessage("");
    const result = await listModels(settings);
    if (result.ok) {
      setModels(result.models);
      setModelsState("ok");
      setModelsMessage(`${result.models.length} model API’den alındı.`);
      if (settings.provider === "evren" && !settings.model.trim()) {
        updateSettings({ model: PROVIDERS.evren.model });
      }
    } else {
      setModels(result.models ?? []);
      setModelsState("error");
      setModelsMessage(result.message ?? "Model listesi alınamadı.");
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (!settings.apiKey.trim()) {
      setModels([]);
      setModelsState("idle");
      setModelsMessage("");
      return;
    }
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void loadModels();
    }, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Anahtar yazılırken istek gönderilmez; sağlayıcı/adres değişiminde veya
    // anahtar alanından çıkıldığında model listesi yenilenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.provider, settings.baseUrl, settings.customHeaders]);

  useEffect(() => {
    if (!voice.micTestActive) return;
    const stop = () => voice.stopMicTest();
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.micTestActive]);

  const runTest = async () => {
    if (test.status === "testing") return;
    setTest({ status: "testing" });
    const result = await testProvider(settings);
    reportConnection(result.ok);
    if (result.models?.length) {
      setModels(result.models.map((id) => ({ id })));
      setModelsState("ok");
    }
    setTest(
      result.ok
        ? { status: "success", message: result.message, latency: result.latency, result }
        : { status: "error", message: result.message, latency: result.latency, result }
    );
  };

  const voiceOptions = [...voice.voices].sort((a, b) => {
    const aLang = a.lang.toLowerCase().startsWith(settings.language.slice(0, 2)) ? 0 : 1;
    const bLang = b.lang.toLowerCase().startsWith(settings.language.slice(0, 2)) ? 0 : 1;
    return aLang - bLang || a.name.localeCompare(b.name);
  });

  const sample =
    settings.language === "tr-TR"
      ? "Merhaba. Ben MOG. Bu ses tonu ve hızı senin için uygun mu?"
      : "Hello. I'm MOG. Does this voice and pace work for you?";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-white/[0.055] px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono-ui text-[8px] uppercase tracking-[0.18em] text-mog-400/90">Ayarlar</span>
              <span className="flex items-center gap-1 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-600">
                <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400/60" /> otomatik kaydedilir
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-[19px] font-normal tracking-[-0.02em] text-zinc-100">
              MOG'u ayarla
            </h2>
            <p className="mt-1 text-[10.5px] leading-relaxed text-zinc-500">
              Sağlayıcı, ses, hafıza ve gizlilik denetimleri. Değişiklikler bu cihazda saklanır.
            </p>
          </div>
          <span
            className={cn(
              "flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono-ui text-[7px] uppercase tracking-[0.08em]",
              providerStatus === "online" && online
                ? "border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300/70"
                : "border-amber-400/15 bg-amber-400/[0.05] text-amber-300/70"
            )}
          >
            <StatusDot tone={providerStatus === "online" && online ? "online" : "warn"} />
            {providerStatus === "online" ? "hazır" : "kurulum"}
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-4">
        <section className="space-y-3">
          <SectionHeading title="Yapay zekâ sağlayıcısı" hint="OpenAI uyumlu uç noktalar desteklenir." />
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => {
              const preset = PROVIDERS[id];
              const Icon = PROVIDER_ICONS[id];
              const active = settings.provider === id;
              return (
                <button
                  key={id}
                  onClick={() => setProvider(id)}
                  className={cn(
                    "group flex items-center gap-2 rounded-lg border p-2 text-left transition",
                    active
                      ? "border-mog-500/40 bg-mog-500/[0.07]"
                      : "border-white/[0.065] bg-white/[0.018] hover:border-white/[0.13] hover:bg-white/[0.03]",
                    id === "custom" && "col-span-2"
                  )}
                  aria-pressed={active}
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                    style={{
                      color: preset.accent,
                      borderColor: `${preset.accent}30`,
                      backgroundColor: `${preset.accent}0f`,
                    }}
                  >
                    <Icon className="h-3 w-3" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[10.5px] font-medium text-zinc-300">{preset.label}</span>
                    <span className="block truncate font-mono-ui text-[7px] uppercase tracking-[0.06em] text-zinc-600">
                      {preset.badge ?? preset.sublabel}
                    </span>
                  </span>
                  {active ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-mog-500" /> : null}
                </button>
              );
            })}
          </div>

          <div className="rounded-lg border border-white/[0.055] bg-white/[0.014] px-2.5 py-2">
            <p className="text-[8.5px] leading-relaxed text-zinc-600">
              {settings.provider === "evren" ? (
                <>
                  <span className="text-zinc-300">Evren AI:</span> yalnızca <code className="text-zinc-400">evren_llm_…</code> API
                  anahtarını gir. Base URL <code className="text-zinc-400">https://evren-llmapi.ssyz.org.tr/v1</code> ve model{" "}
                  <code className="text-zinc-400">deepseek-v4.1-flash</code> otomatik yapılandırılır. OpenAI uyumlu{" "}
                  <code className="text-zinc-400">/chat/completions</code> ve <code className="text-zinc-400">/models</code> kullanılır.
                  <code className="text-zinc-400"> reasoning_effort</code> bu sağlayıcıda desteklenmediği için istekten otomatik çıkarılır.
                </>
              ) : settings.provider === "ollama" ? (
                <>Yerel ve ücretsiz. Ollama açık olmalı; CORS için OLLAMA_ORIGINS ayarla.</>
              ) : (
                <>
                  OpenAI uyumlu her uç çalışır. Anahtarsız ücretsiz uçlar değişkendir; bağlantı testi gerçek
                  durumu gösterir. Tamamen yerel seçenek: Ollama.
                </>
              )}
            </p>
          </div>

          <div className="space-y-2.5 rounded-xl border border-white/[0.065] bg-white/[0.018] p-3">
            <Field label="Base URL" hint={settings.provider === "evren" ? "otomatik · kilitli" : "OpenAI uyumlu"} htmlFor="base-url">
              <input
                id="base-url"
                value={settings.provider === "evren" ? PROVIDERS.evren.baseUrl : settings.baseUrl}
                onChange={(event) => updateSettings({ baseUrl: event.target.value })}
                placeholder="https://api.deepseek.com/v1"
                readOnly={settings.provider === "evren"}
                aria-readonly={settings.provider === "evren"}
                className={cn(inputClass, "font-mono-ui text-[10.5px]", settings.provider === "evren" && "cursor-not-allowed text-zinc-400 opacity-80")}
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Model" hint={settings.provider === "evren" ? "varsayılan: deepseek-v4.1-flash" : undefined} htmlFor="model-name">
                <input
                  id="model-name"
                  value={settings.model}
                  onChange={(event) => updateSettings({ model: event.target.value })}
                  placeholder={settings.provider === "evren" ? PROVIDERS.evren.model : "model adı"}
                  className={cn(inputClass, "font-mono-ui text-[10.5px]")}
                  spellCheck={false}
                  autoComplete="off"
                  list="mog-model-options"
                />
                <datalist id="mog-model-options">
                  {models.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.label ?? model.id}
                    </option>
                  ))}
                </datalist>
              </Field>
              <Field label="Anahtar" hint={provider.needsKey ? "gerekli" : "opsiyonel"} htmlFor="api-key">
                <div className="relative">
                  <input
                    id="api-key"
                    type={showKey ? "text" : "password"}
                    value={settings.apiKey}
                    onChange={(event) => updateSettings({ apiKey: event.target.value })}
                    onBlur={() => {
                      if (settings.apiKey.trim()) void loadModels();
                    }}
                    placeholder={provider.needsKey ? (settings.provider === "evren" ? "evren_llm_…" : "sk-…") : "gerekmez"}
                    className={cn(inputClass, "pr-8 font-mono-ui text-[10.5px]")}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((value) => !value)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:text-zinc-200"
                    aria-label={showKey ? "Anahtarı gizle" : "Anahtarı göster"}
                  >
                    {showKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </button>
                </div>
              </Field>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-1.5">
                <KeyRound className="mt-0.5 h-3 w-3 shrink-0 text-zinc-600" />
                <div>
                  <p className="text-[9.5px] text-zinc-400">Anahtarı bu cihazda hatırla</p>
                  <p className="mt-0.5 text-[8px] leading-relaxed text-zinc-600">
                    Kapalıysa anahtar yalnızca bu oturumda tutulur.
                  </p>
                </div>
              </div>
              <Switch
                checked={settings.rememberKey}
                onChange={(next) => updateSettings({ rememberKey: next })}
                label="API anahtarını cihazda hatırla"
              />
            </div>
            {settings.apiKey ? (
              <p className="flex items-center gap-1 font-mono-ui text-[7.5px] uppercase tracking-[0.08em] text-zinc-600">
                <ShieldCheck className="h-2.5 w-2.5 text-emerald-400/60" />
                {settings.rememberKey ? "kalıcı kayıt" : "yalnız bu oturum"} · {maskKey(settings.apiKey)}
              </p>
            ) : null}

            <div className="rounded-lg border border-white/[0.055] bg-black/15 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-mono-ui text-[7.5px] uppercase tracking-[0.1em] text-zinc-500">
                  API modelleri
                </span>
                <button
                  type="button"
                  onClick={() => void loadModels()}
                  disabled={modelsState === "loading" || providerStatus !== "online"}
                  className="flex items-center gap-1 rounded border border-white/[0.08] px-1.5 py-1 font-mono-ui text-[6.5px] uppercase tracking-[0.06em] text-zinc-400 transition hover:text-white disabled:opacity-40"
                >
                  {modelsState === "loading" ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <RotateCcw className="h-2.5 w-2.5" />}
                  {modelsState === "loading" ? "getiriliyor" : "yenile"}
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {models.slice(0, 12).map((model) => (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => updateSettings({ model: model.id })}
                    className={cn(
                      "max-w-full truncate rounded border px-1.5 py-0.5 font-mono-ui text-[7.5px] transition",
                      settings.model === model.id
                        ? "border-mog-500/35 bg-mog-500/[0.1] text-mog-200"
                        : "border-white/[0.07] bg-white/[0.02] text-zinc-500 hover:text-zinc-200"
                    )}
                    title={model.id}
                  >
                    {model.id}
                  </button>
                ))}
                {!models.length && modelsState !== "loading" ? (
                  <span className="text-[8px] text-zinc-600">
                    {modelsState === "error" ? "Modeller alınamadı; girilen model kullanılabilir." : "Anahtar girilince modeller getirilir."}
                  </span>
                ) : null}
              </div>
              {modelsMessage ? (
                <p className={cn("mt-1 text-[7.5px] leading-relaxed", modelsState === "error" ? "text-amber-300/65" : "text-zinc-600")}>
                  {modelsMessage.slice(0, 260)}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-zinc-400">Sıcaklık</span>
                  <span className="font-mono-ui text-[9px] text-zinc-500">{settings.temperature.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={settings.temperature}
                  onChange={(event) => updateSettings({ temperature: Number(event.target.value) })}
                  className="mog-range mt-2 w-full"
                  style={{ "--fill": `${(settings.temperature / 1.5) * 100}%` } as CSSProperties}
                  aria-label="Model sıcaklığı"
                />
              </div>
              <Field label="Reasoning effort" hint={capabilities.reasoning ? "destekleniyor" : "otomatik ayıklanır"}>
                <div className="relative">
                  <select
                    value={settings.reasoningEffort}
                    onChange={(event) =>
                      updateSettings({ reasoningEffort: event.target.value as ReasoningEffort })
                    }
                    disabled={!capabilities.reasoning}
                    title={capabilities.reasoning ? "Reasoning effort" : "Bu sağlayıcı/model reasoning_effort parametresini desteklemiyor; istekten otomatik çıkarılır."}
                    className={cn(inputClass, "appearance-none pr-7 py-1.5 font-mono-ui text-[10px]", !capabilities.reasoning && "cursor-not-allowed opacity-55")}
                    aria-label="Reasoning effort"
                  >
                    <option value="none">none · kapalı</option>
                    <option value="low">low · hızlı</option>
                    <option value="medium">medium · dengeli</option>
                    <option value="high">high · derin</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                </div>
              </Field>
            </div>
            {!capabilities.reasoning ? (
              <p className="-mt-1 text-[7.5px] leading-relaxed text-zinc-600">
                {settings.provider === "evren"
                  ? "Evren AI reasoning_effort alanını desteklemiyor. MOG bu parametreyi istek gövdesine eklemez; 400 dönen desteklenmeyen alanlar otomatik ayıklanır."
                  : "Seçili sağlayıcı/model için reasoning_effort gönderilmez. İstek sade Model, mesajlar ve stream alanlarıyla sınırlandırılır."}
              </p>
            ) : null}

            <div className="rounded-lg border border-white/[0.055] bg-black/15 p-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[9.5px] text-zinc-400">
                  <Server className="h-3 w-3 text-zinc-600" />
                  Custom headers
                </span>
                <span className="font-mono-ui text-[6.5px] uppercase tracking-[0.07em] text-zinc-600">
                  {headerEntries.length} başlık
                </span>
              </div>
              {headerEntries.length ? (
                <div className="mt-1.5 space-y-1">
                  {headerEntries.map(([name]) => (
                    <div
                      key={name}
                      className="flex items-center gap-1.5 rounded border border-white/[0.055] bg-white/[0.025] px-2 py-1"
                    >
                      <span className="max-w-[110px] truncate font-mono-ui text-[8px] text-mog-300/80">{name}</span>
                      <span className="min-w-0 flex-1 truncate font-mono-ui text-[8px] text-zinc-600">••••••</span>
                      <button
                        onClick={() => {
                          const next = { ...settings.customHeaders };
                          delete next[name];
                          updateSettings({ customHeaders: next });
                        }}
                        className="text-zinc-600 transition hover:text-mog-300"
                        aria-label={`${name} başlığını kaldır`}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="mt-1.5 flex gap-1">
                <input
                  value={headerName}
                  onChange={(event) => setHeaderName(event.target.value)}
                  placeholder="X-Header"
                  className={cn(inputClass, "min-w-0 flex-1 px-2 py-1 font-mono-ui text-[9px]")}
                  aria-label="Custom header adı"
                  spellCheck={false}
                />
                <input
                  value={headerValue}
                  onChange={(event) => setHeaderValue(event.target.value)}
                  placeholder="değer"
                  type="password"
                  className={cn(inputClass, "min-w-0 flex-1 px-2 py-1 font-mono-ui text-[9px]")}
                  aria-label="Custom header değeri"
                  spellCheck={false}
                />
                <button
                  onClick={() => {
                    const name = headerName.trim();
                    if (!name || !headerValue.trim()) return;
                    if (/^(host|content-length|connection|cookie|origin|authorization)$/i.test(name)) {
                      notify("Bu başlık güvenlik nedeniyle kullanıcı tarafından değiştirilemez.", "error");
                      return;
                    }
                    updateSettings({
                      customHeaders: { ...settings.customHeaders, [name]: headerValue.trim() },
                    });
                    setHeaderName("");
                    setHeaderValue("");
                  }}
                  disabled={!headerName.trim() || !headerValue.trim()}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.08] text-zinc-400 transition hover:text-mog-300 disabled:opacity-40"
                  aria-label="Custom header ekle"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              <p className="mt-1 text-[7px] leading-relaxed text-zinc-700">
                Authorization, Host ve çerez başlıkları korunur. Değerler istek dışında gösterilmez.
              </p>
            </div>

            <button
              onClick={() => void runTest()}
              disabled={test.status === "testing"}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.085] bg-white/[0.035] py-2 text-[10px] font-medium text-zinc-300 transition hover:border-mog-500/30 hover:text-white disabled:opacity-60"
            >
              {test.status === "testing" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
              {test.status === "testing" ? "Gerçek istek gönderiliyor…" : "Gerçek API isteğiyle doğrula"}
            </button>
            <p className="flex items-center gap-1.5 font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-600">
              <span
                className={cn(
                  "h-1 w-1 rounded-full",
                  connection === "verified" ? "bg-emerald-400" : connection === "failed" ? "bg-mog-500" : "bg-amber-400"
                )}
              />
              {connection === "verified"
                ? "bağlantı doğrulandı"
                : connection === "failed"
                  ? "son test başarısız"
                  : "bu oturumda henüz test edilmedi"}
            </p>
            {test.status === "success" || test.status === "error" ? (
              <div
                className={cn(
                  "rounded-lg border px-2.5 py-2",
                  test.status === "success" ? "border-emerald-400/15 bg-emerald-400/[0.045]" : "border-mog-500/25 bg-mog-500/[0.045]"
                )}
              >
                <div className="flex items-start gap-1.5">
                  {test.status === "success" ? (
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-mog-400" />
                  )}
                  <p className={cn("text-[9px] leading-relaxed", test.status === "success" ? "text-emerald-200/75" : "text-mog-200/75")}>
                    {test.message}
                    {test.status === "success" ? <span className="font-mono-ui text-emerald-300/50"> · {test.latency} ms</span> : null}
                  </p>
                </div>
                {test.result.checks ? (
                  <div className="mt-1.5 grid grid-cols-4 gap-1">
                    {([
                      ["kimlik", test.result.checks.auth],
                      ["endpoint", test.result.checks.endpoint],
                      ["modeller", test.result.checks.models],
                      ["streaming", test.result.checks.streaming],
                    ] as const).map(([label, value]) => (
                      <span
                        key={label}
                        className={cn(
                          "rounded border px-1 py-0.5 text-center font-mono-ui text-[6px] uppercase tracking-[0.04em]",
                          value === "ok" || value === "unsupported"
                            ? "border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300/70"
                            : value === "fail"
                              ? "border-mog-500/25 bg-mog-500/[0.06] text-mog-300/80"
                              : "border-white/[0.06] text-zinc-500"
                        )}
                        title={`${label}: ${value}`}
                      >
                        {label} · {value === "unsupported" ? "yok" : value}
                      </span>
                    ))}
                  </div>
                ) : null}
                {test.result.model ? (
                  <p className="mt-1.5 font-mono-ui text-[6.5px] uppercase tracking-[0.05em] text-zinc-600">
                    model · {test.result.model} · yol · {test.result.route ?? (bridge ? "yerel köprü" : "sunucu proxy")}
                  </p>
                ) : null}
              </div>
            ) : null}

            {!bridge ? (
              <p className="text-[8px] leading-relaxed text-zinc-700">
                Tarayıcıda API anahtarı donanımsal kasada saklanamaz. Electron sürümü Windows <code className="text-zinc-600">safeStorage</code> ile
                şifreler. Ollama için CORS ortam değişkenini README'de bulabilirsin.
              </p>
            ) : (
              <p className="text-[8px] leading-relaxed text-zinc-700">
                Masaüstü köprüsü anahtarı işletim sistemi kasasına emanet eder; web katmanı anahtarı okuyamaz.
              </p>
            )}
          </div>
        </section>

        <section className="space-y-2.5">
          <SectionHeading title="Ses ve mikrofon" hint="Tarayıcının gerçek konuşma motorları kullanılır." />

          <div className="space-y-2 rounded-xl border border-white/[0.065] bg-white/[0.018] p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10.5px] text-zinc-300">Mikrofon erişimi</p>
                <p className="mt-0.5 text-[8px] text-zinc-600">
                  {voice.supported ? "Web Speech tanıma destekleniyor" : "Tarayıcı konuşma tanımayı desteklemiyor"}
                </p>
              </div>
              <Switch
                checked={settings.micEnabled}
                onChange={(next) => {
                  void setMicEnabled(next);
                }}
                label="Mikrofon erişimini aç"
              />
            </div>
            <p className="text-[8px] leading-relaxed text-zinc-600">
              “Kendini kapat” dediğinde MOG mikrofonu tamamen bırakır. Bu anahtar, tepsi menüsü veya klavyeden
              <code className="mx-1 text-zinc-500">Ctrl+Shift+M</code> ile tekrar açabilirsin.
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => {
                  if (voice.micTestActive) voice.stopMicTest();
                  else void voice.startMicTest();
                }}
                disabled={!settings.micEnabled}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg border px-1.5 py-1.5 text-[9px] font-medium transition",
                  voice.micTestActive
                    ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-200"
                    : "border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:border-emerald-400/25 disabled:cursor-not-allowed disabled:text-zinc-600"
                )}
              >
                {voice.micTestActive ? <MicOff className="h-3 w-3" /> : <Gauge className="h-3 w-3" />}
                {voice.micTestActive ? "Testi bitir" : "Mikrofon testi"}
              </button>
              <button
                onClick={() => {
                  if (voice.listening) voice.stopListening();
                  else void voice.startListening();
                }}
                disabled={!settings.micEnabled || !voice.supported}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg border px-1.5 py-1.5 text-[9px] font-medium transition",
                  voice.listening
                    ? "border-mog-500/35 bg-mog-500/10 text-mog-300"
                    : "border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:border-mog-500/25 disabled:cursor-not-allowed disabled:text-zinc-600"
                )}
              >
                {voice.listening ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                {voice.listening ? "Dinlemeyi durdur" : "Dinlemeyi başlat"}
              </button>
              <button
                onClick={() => {
                  if (voice.speaking) voice.stopSpeaking();
                  else voice.speak(sample);
                }}
                disabled={!settings.ttsEnabled}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-1.5 py-1.5 text-[9px] text-zinc-300 transition hover:border-mog-500/25 disabled:cursor-not-allowed disabled:text-zinc-600"
              >
                {voice.speaking ? <Square className="h-2.5 w-2.5 fill-current" /> : <Play className="h-3 w-3" />}
                {voice.speaking ? "Durdur" : "Önizle"}
              </button>
            </div>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] text-zinc-400">Mikrofon cihazı</span>
                <button
                  onClick={() => void voice.refreshMicDevices()}
                  className="flex items-center gap-1 font-mono-ui text-[7px] uppercase tracking-[0.08em] text-zinc-500 transition hover:text-zinc-200"
                >
                  <RefreshCw className="h-2.5 w-2.5" /> yenile
                </button>
              </div>
              <div className="relative">
                <select
                  value={settings.micDeviceId}
                  onChange={(event) => updateSettings({ micDeviceId: event.target.value })}
                  className={cn(inputClass, "appearance-none pr-7 text-[10px]")}
                  aria-label="Mikrofon cihazı seç"
                >
                  <option value="">Windows varsayılan mikrofonu</option>
                  {voice.micDevices.map((device) => (
                    <option key={device.deviceId || device.label} value={device.deviceId}>
                      {device.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
              </div>
              <p className="text-[7.5px] leading-relaxed text-zinc-600">
                {voice.micDevices.length
                  ? `${voice.micDevices.length} ses girişi bulundu. Cihaz adları mikrofon izni verildikten sonra dolar.`
                  : "Ses girişleri henüz listelenmedi. “Mikrofon testi”ne basıp Windows izin istemini onayla."}
              </p>
            </div>
            {voice.voiceError ? (
              <p className="rounded border border-amber-400/15 bg-amber-400/[0.04] px-2 py-1.5 text-[8.5px] leading-relaxed text-amber-200/70">
                {voice.voiceError}
              </p>
            ) : null}
          </div>

          <div className="space-y-2 rounded-xl border border-white/[0.065] bg-white/[0.018] p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10.5px] text-zinc-300">Konuşma tanıma motoru</p>
                <p className="mt-0.5 text-[8px] text-zinc-600">{voice.sttEngineLabel}</p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded border px-1.5 py-0.5 font-mono-ui text-[6.5px] uppercase tracking-[0.08em]",
                  voice.sttResolved === "none"
                    ? "border-amber-400/20 bg-amber-400/[0.05] text-amber-300/70"
                    : "border-emerald-400/20 bg-emerald-400/[0.05] text-emerald-300/70"
                )}
              >
                {voice.sttResolved === "none" ? "hazır değil" : "hazır"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "auto" as const, label: "Otomatik" },
                  { id: "webspeech" as const, label: "Web Speech" },
                  { id: "openai" as const, label: "Whisper API" },
                ]
              ).map((option) => (
                <button
                  key={option.id}
                  onClick={() => updateSettings({ sttEngine: option.id })}
                  className={cn(
                    "rounded-lg border py-1.5 text-[9px] font-medium transition",
                    settings.sttEngine === option.id
                      ? "border-mog-500/40 bg-mog-500/[0.08] text-mog-200"
                      : "border-white/[0.06] bg-white/[0.018] text-zinc-400 hover:border-white/[0.12]"
                  )}
                  aria-pressed={settings.sttEngine === option.id}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="text-[7.5px] leading-relaxed text-zinc-600">
              Windows EXE içinde Google konuşma anahtarı yoktur; “Otomatik” modu bu yüzden Whisper uyumlu servise düşer.
              Tarayıcı sürümünde Web Speech kullanılır.
            </p>
            {settings.sttEngine !== "webspeech" ? (
              <div className="space-y-2 rounded-lg border border-white/[0.05] bg-black/20 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-600">whisper köprüsü</span>
                  <button
                    type="button"
                    onClick={() => {
                      const base = settings.baseUrl.trim().replace(/\/+$/, "");
                      const host = (() => {
                        try {
                          return new URL(base).hostname;
                        } catch {
                          return "";
                        }
                      })();
                      const known = /(^|\.)openai\.com$/.test(host) || /(^|\.)deepseek\.com$/.test(host);
                      updateSettings({
                        sttBaseUrl: base || settings.sttBaseUrl,
                        sttModel: known ? "whisper-1" : settings.sttModel,
                        sttApiKey: settings.apiKey || settings.sttApiKey,
                        // Kullanıcı bu düğmeye bastığında ses gönderimine açıkça
                        // izin vermiş olur; aksi halde motor "hazır değil" kalırdı.
                        sttConsent: Boolean(settings.apiKey || settings.sttApiKey) || settings.sttConsent,
                      });
                      notify(
                        known
                          ? "Sağlayıcı adresi ve anahtarı konuşma motoruna kopyalandı; ses gönderimi açıldı."
                          : "AI sağlayıcı adresi kopyalandı; ses modeli sunucuda yoksa modeli elle değiştir.",
                        "info"
                      );
                    }}
                    className="rounded border border-white/[0.08] px-1.5 py-0.5 font-mono-ui text-[6.5px] uppercase tracking-[0.08em] text-zinc-500 transition hover:text-zinc-200"
                  >
                    AI sağlayıcımdan doldur
                  </button>
                </div>
                <Field label="Servis adresi" hint="OpenAI uyumlu">
                  <input
                    value={settings.sttBaseUrl}
                    onChange={(event) => updateSettings({ sttBaseUrl: event.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className={cn(inputClass, "font-mono-ui text-[9.5px]")}
                    spellCheck={false}
                    aria-label="Konuşma tanıma servis adresi"
                  />
                </Field>
                <Field label="Model" hint="whisper-1 / gpt-4o-mini-transcribe">
                  <input
                    value={settings.sttModel}
                    onChange={(event) => updateSettings({ sttModel: event.target.value })}
                    placeholder="whisper-1"
                    className={cn(inputClass, "font-mono-ui text-[9.5px]")}
                    spellCheck={false}
                    aria-label="Konuşma tanıma modeli"
                  />
                </Field>
                <Field label="API anahtarı" hint="yerel kasada saklanır">
                  <div className="relative">
                    <input
                      type={showSttKey ? "text" : "password"}
                      value={settings.sttApiKey}
                      onChange={(event) => updateSettings({ sttApiKey: event.target.value })}
                      placeholder="sk-… (yerel servislerde boş bırak)"
                      className={cn(inputClass, "pr-8 font-mono-ui text-[9.5px]")}
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Konuşma tanıma API anahtarı"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSttKey((value) => !value)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:text-zinc-200"
                      aria-label={showSttKey ? "Anahtarı gizle" : "Anahtarı göster"}
                    >
                      {showSttKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>
                  </div>
                </Field>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[9.5px] text-zinc-300">Sesimi bu servise gönder</p>
                    <p className="mt-0.5 text-[7.5px] leading-relaxed text-zinc-600">
                      Onay vermeden hiçbir ses parçası cihazdan çıkmaz. Kayıtlar diske yazılmaz.
                    </p>
                  </div>
                  <Switch
                    checked={settings.sttConsent}
                    onChange={(next) => updateSettings({ sttConsent: next })}
                    label="Ses gönderimine izin ver"
                  />
                </div>
                <p className="text-[7.5px] leading-relaxed text-zinc-700">
                  Ücretsiz yerel seçenek: Ollama yanında bir whisper.cpp / faster-whisper sunucusu çalıştırıp
                  <code className="mx-1 text-zinc-500">http://127.0.0.1:port/v1</code> adresini gir.
                </p>
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">Yanıtları seslendir</p>
              <p className="mt-0.5 text-[8px] text-zinc-600">{voice.engineLabel} · streaming cümle cümle okunur</p>
            </div>
            <Switch checked={settings.ttsEnabled} onChange={(next) => updateSettings({ ttsEnabled: next })} label="Yanıtları seslendir" />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: "system" as TtsEngine, label: "Sistem", hint: "çevrimdışı", icon: Volume2 },
                { id: "edge" as TtsEngine, label: "Edge Neural", hint: "doğal erkek", icon: Waves },
                { id: "elevenlabs" as TtsEngine, label: "ElevenLabs", hint: "premium", icon: Sparkles },
              ]
            ).map((option) => {
              const Icon = option.icon;
              const active = settings.ttsEngine === option.id;
              return (
                <button
                  key={option.id}
                  onClick={() => {
                    updateSettings({ ttsEngine: option.id });
                    if (option.id === "edge" && !bridge) {
                      notify("Edge Neural masaüstü köprüsünde çalışır; şimdilik sistem sesi kullanılır.", "info");
                    }
                  }}
                  className={cn(
                    "flex flex-col items-start rounded-lg border p-2 text-left transition",
                    active
                      ? "border-mog-500/40 bg-mog-500/[0.075]"
                      : "border-white/[0.06] bg-white/[0.018] hover:border-white/[0.12]"
                  )}
                  aria-pressed={active}
                >
                  <Icon className={cn("h-3.5 w-3.5", active ? "text-mog-400" : "text-zinc-500")} />
                  <span className="mt-1.5 text-[9.5px] font-medium text-zinc-300">{option.label}</span>
                  <span className="font-mono-ui text-[6.5px] uppercase tracking-[0.06em] text-zinc-600">
                    {option.hint}
                  </span>
                </button>
              );
            })}
          </div>

          {settings.ttsEngine === "edge" ? (
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.018] p-2.5">
              <Field label="Edge nöral sesi" hint={bridge ? "windows köprüsü" : "masaüstü gerekli"}>
                <div className="relative">
                  <select
                    value={settings.edgeVoice}
                    onChange={(event) => updateSettings({ edgeVoice: event.target.value })}
                    className={cn(inputClass, "appearance-none pr-7 font-mono-ui text-[9.5px]")}
                    aria-label="Edge nöral sesi seç"
                  >
                    <option value="tr-TR-AhmetNeural">Türkçe · Ahmet (tok erkek)</option>
                    <option value="tr-TR-EmelNeural">Türkçe · Emel (kadın)</option>
                    <option value="en-US-GuyNeural">English · Guy (erkek)</option>
                    <option value="en-GB-RyanNeural">English · Ryan (erkek)</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                </div>
              </Field>
              <p className="mt-1.5 text-[7.5px] leading-relaxed text-zinc-600">
                {bridge
                  ? "Edge Neural sesi Electron köprüsünde sentezlenir; şablon doğrudan Microsoft Edge okuma servisine gönderilir."
                  : "Tarayıcı Edge Neural'i doğrudan çağıramaz. MOG masaüstü uygulamasında etkinleşir; şimdilik sistem sesine düşer."}
              </p>
            </div>
          ) : null}

          {settings.ttsEngine === "elevenlabs" ? (
            <div className="space-y-2 rounded-lg border border-white/[0.06] bg-white/[0.018] p-2.5">
              <Field label="ElevenLabs API anahtarı" hint="xi-api-key">
                <div className="relative">
                  <input
                    type={showKey ? "text" : "password"}
                    value={settings.elevenApiKey}
                    onChange={(event) => updateSettings({ elevenApiKey: event.target.value })}
                    placeholder="xi-…"
                    className={cn(inputClass, "pr-8 font-mono-ui text-[10.5px]")}
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="ElevenLabs API anahtarı"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((value) => !value)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:text-zinc-200"
                    aria-label={showKey ? "ElevenLabs anahtarını gizle" : "ElevenLabs anahtarını göster"}
                  >
                    {showKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  </button>
                </div>
              </Field>
              <Field label="Voice ID" hint="multilingual v2">
                <input
                  value={settings.elevenVoiceId}
                  onChange={(event) => updateSettings({ elevenVoiceId: event.target.value })}
                  placeholder="pNInz6obpgDQGcFmaJgB"
                  className={cn(inputClass, "font-mono-ui text-[9.5px]")}
                  spellCheck={false}
                  aria-label="ElevenLabs Voice ID"
                />
              </Field>
              <p className="text-[7.5px] leading-relaxed text-zinc-600">
                Varsayılan Adam (tok erkek) sesi. Türkçe için çok dilli model etkin. Anahtar yalnızca hatırlama
                açıksa güvenli kasada saklanır.
              </p>
            </div>
          ) : null}

          <Field label="Seslendirme dili" hint="tanıma + yanıt">
            <div className="relative">
              <select
                value={settings.language}
                onChange={(event) => updateSettings({ language: event.target.value === "en-US" ? "en-US" : "tr-TR" })}
                className={cn(inputClass, "appearance-none pr-8 text-[11px]")}
                aria-label="Dil seçimi"
              >
                <option value="tr-TR">Türkçe (TR) · sesli sohbet</option>
                <option value="en-US">English (US) · voice chat</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
            </div>
          </Field>

          {settings.ttsEngine === "system" ? (
            <Field label="Sistem sesi" hint={`${voiceOptions.length} ses bulundu`}>
              <div className="relative">
                <select
                  value={settings.ttsVoiceURI}
                  onChange={(event) => updateSettings({ ttsVoiceURI: event.target.value })}
                  className={cn(inputClass, "appearance-none pr-8 text-[10.5px]")}
                  aria-label="Seslendirme sesi seç"
                >
                  <option value="">Otomatik · kaliteli erkek sesi</option>
                  {voiceOptions.map((option) => (
                    <option key={option.voiceURI} value={option.voiceURI}>
                      {option.name} · {option.lang} · {voiceQualityLabel(option)}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
              </div>
            </Field>
          ) : null}
          <p className="-mt-1 text-[8px] leading-relaxed text-zinc-700">
            {voice.preferredVoiceName
              ? `Aktif ses: ${voice.preferredVoiceName}. Windows'ta Microsoft Tolga doğal erkek Türkçe sesi önerilir.`
              : "İşletim sisteminde yüklü bir ses bulunamadı. Windows Ayarlar → Zaman ve Dil → Konuşma'dan ses paketi ekleyebilirsin."}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Hız" hint={`${settings.ttsRate.toFixed(1)}×`}>
              <input
                type="range"
                min={0.6}
                max={1.4}
                step={0.05}
                value={settings.ttsRate}
                onChange={(event) => updateSettings({ ttsRate: Number(event.target.value) })}
                className="mog-range w-full"
                style={{ "--fill": `${((settings.ttsRate - 0.6) / 0.8) * 100}%` } as CSSProperties}
                aria-label="Seslendirme hızı"
              />
            </Field>
            <Field label="Ton" hint={`${settings.ttsPitch.toFixed(2)}`}>
              <input
                type="range"
                min={0.6}
                max={1.3}
                step={0.01}
                value={settings.ttsPitch}
                onChange={(event) => updateSettings({ ttsPitch: Number(event.target.value) })}
                className="mog-range w-full"
                style={{ "--fill": `${((settings.ttsPitch - 0.6) / 0.7) * 100}%` } as CSSProperties}
                aria-label="Seslendirme tonu"
              />
            </Field>
          </div>
        </section>

        <section className="space-y-2.5">
          <SectionHeading title="Ses algılama" hint="Türkçe uyandırma, gürültü kapısı ve yankı önleme." />
          <div className="rounded-xl border border-white/[0.065] bg-white/[0.018] p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10.5px] text-zinc-300">Butonsuz eller serbest başlat</p>
                <p className="mt-0.5 text-[8px] leading-relaxed text-zinc-600">
                  MOG açıldığında mikrofon izinliyse kendiliğinden dinlemeye başlar. “MOG” demen yeterli.
                </p>
              </div>
              <Switch
                checked={settings.autoStartListening}
                onChange={(next) => updateSettings({ autoStartListening: next })}
                label="Butonsuz eller serbest başlat"
              />
            </div>
            <div className="my-2.5 h-px bg-white/[0.05]" />
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-zinc-400">Mikrofon hassasiyeti</span>
              <span className="font-mono-ui text-[9px] text-zinc-500">{settings.micSensitivity}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={95}
              step={1}
              value={settings.micSensitivity}
              onChange={(event) => updateSettings({ micSensitivity: Number(event.target.value) })}
              className="mog-range mt-2 w-full"
              style={{ "--fill": `${((settings.micSensitivity - 20) / 75) * 100}%` } as CSSProperties}
              aria-label="Mikrofon hassasiyeti"
            />
            <MicMeter thresholdRef={voice.thresholdRef} levelRef={voice.levelRef} />
            <p className="mt-1.5 text-[7.5px] leading-relaxed text-zinc-600">
              Kırmızı çizgi, ortam gürültüsünden öğrenilen konuşma eşiğidir. Hassasiyeti yükseltmek eşiği düşürür. Mikrofonu
              kapatıp açtığında MOG 0,7 saniyelik sessizlik kalibrasyonu yapar.
            </p>
            <div className="my-2.5 h-px bg-white/[0.05]" />
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] text-zinc-300">Yankı önleme</p>
                <p className="mt-0.5 text-[8px] text-zinc-600">MOG'un sesini mikrofondan geri duymasını engeller.</p>
              </div>
              <Switch
                checked={settings.echoCancellation}
                onChange={(next) => updateSettings({ echoCancellation: next })}
                label="Yankı önleme"
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] text-zinc-300">Gürültü bastırma</p>
                <p className="mt-0.5 text-[8px] text-zinc-600">Klavye, fan ve oyun seslerini konuşmadan ayırır.</p>
              </div>
              <Switch
                checked={settings.noiseSuppression}
                onChange={(next) => updateSettings({ noiseSuppression: next })}
                label="Gürültü bastırma"
              />
            </div>
            <button
              onClick={() => {
                if (voice.listening) voice.stopListening();
                window.setTimeout(() => void voice.startListening(), 350);
              }}
              disabled={!voice.supported || !settings.micEnabled}
              className="mt-2.5 w-full rounded-lg border border-mog-500/20 bg-mog-500/[0.05] py-1.5 text-[9.5px] font-medium text-mog-200/80 transition hover:bg-mog-500/[0.1] disabled:opacity-40"
            >
              Mikrofonu yeniden kalibre et
            </button>
            {!voice.listening && settings.autoStartListening ? (
              <p className="mt-1.5 text-[8px] leading-relaxed text-amber-300/60">
                Otomatik başlatma bu tarayıcıda izin bekliyor olabilir. Mikrofon düğmesine bir kez basıp izin ver.
              </p>
            ) : null}
          </div>
        </section>

        <section className="space-y-2.5">
          <SectionHeading title="Uyandırma ve sohbet" hint="Eller serbest, doğal diyalog." />
          <div className="rounded-xl border border-white/[0.065] bg-white/[0.018] p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10.5px] text-zinc-300">Uyandırma sözcüğü gerekli</p>
                <p className="mt-0.5 text-[8px] text-zinc-600">Kapatırsan her konuşma doğrudan MOG'a gider.</p>
              </div>
              <Switch checked={settings.wakeRequired} onChange={(next) => updateSettings({ wakeRequired: next })} label="Uyandırma sözcüğü gerekli" />
            </div>
            <div className="my-2.5 h-px bg-white/[0.05]" />
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10.5px] text-zinc-300">Sürekli sohbet</p>
                <p className="mt-0.5 text-[8px] text-zinc-600">Uyandıktan sonra 5 dakikalık sessizliğe kadar sözcüğü tekrarlamazsın.</p>
              </div>
              <Switch
                checked={settings.continuousMode}
                onChange={(next) => updateSettings({ continuousMode: next })}
                label="Sürekli sohbet modu"
              />
            </div>
            <div className="my-2.5 h-px bg-white/[0.05]" />
            <Field label="Uyandırma sözcüğü" hint="küçük harf" htmlFor="wake-word">
              <input
                id="wake-word"
                value={settings.wakeWord}
                onChange={(event) =>
                  updateSettings({ wakeWord: event.target.value.toLocaleLowerCase("tr-TR").replace(/[^\p{L}\s]/gu, "").slice(0, 16) || "mog" })
                }
                className={cn(inputClass, "font-mono-ui text-[11px]")}
                maxLength={16}
                spellCheck={false}
              />
            </Field>
            <p className="mt-2 text-[8px] leading-relaxed text-zinc-700">
              Cümle başında söylenirse oturum açılır. MOG kendi ses çıktısını komut olarak algılamaz; yanıtın içinde geçen
              uyandırma sözcüğü yeni bir komut tetiklemez.
            </p>
          </div>
        </section>

        <section className="space-y-2.5">
          <SectionHeading title="Dosyalar ve yerel indeks" hint="Yalnızca izin verdiğin klasörlerde, yalnızca meta veri." />
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">Yerel indeks</p>
              <p className="mt-0.5 text-[8px] text-zinc-600">
                {bridge
                  ? `${indexInfo?.indexed ?? 0} öğe · ${indexInfo?.folders ?? 0} klasör · ${indexInfo?.apps ?? 0} uygulama`
                  : "Masaüstü uygulamasında etkin"}
              </p>
            </div>
            <Switch
              checked={settings.indexEnabled}
              onChange={(next) => {
                updateSettings({ indexEnabled: next });
                void configureIndex({ indexEnabled: next });
              }}
              label="Yerel indeksi aç"
            />
          </div>

          {!bridge ? (
            <p className="rounded-lg border border-amber-400/15 bg-amber-400/[0.04] px-2.5 py-2 text-[8.5px] leading-relaxed text-amber-200/65">
              Tarayıcı güvenlik modeli diske erişemez. Windows uygulamasında güvenli IPC üzerinden yerel indeks çalışır;
              burada sahte bir dosya listesi gösterilmez.
            </p>
          ) : (
            <>
              <div className="rounded-xl border border-white/[0.065] bg-white/[0.018] p-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-mono-ui text-[8px] uppercase tracking-[0.12em] text-zinc-500">
                    <FolderOpen className="h-3 w-3 text-zinc-600" /> İzinli kökler
                  </span>
                  <span className="font-mono-ui text-[7px] text-zinc-600">{indexInfo?.roots.length ?? 0}</span>
                </div>
                <div className="mt-2 space-y-1">
                  {(indexInfo?.roots ?? []).map((root) => (
                    <div
                      key={root}
                      className="flex items-center gap-1.5 rounded border border-white/[0.05] bg-black/20 px-2 py-1.5"
                    >
                      <Folder className="h-2.5 w-2.5 shrink-0 text-zinc-600" />
                      <span className="min-w-0 flex-1 truncate font-mono-ui text-[8px] text-zinc-400" title={root}>
                        {root}
                      </span>
                      <button
                        onClick={() => {
                          const next = (indexInfo?.roots ?? []).filter((item) => item !== root);
                          updateSettings({ indexRoots: next });
                          void configureIndex({ indexRoots: next });
                        }}
                        className="text-zinc-600 transition hover:text-mog-300"
                        aria-label={`${root} iznini kaldır`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {!(indexInfo?.roots.length ?? 0) ? (
                    <p className="py-1 text-[8.5px] text-zinc-600">Henüz kök yok; varsayılan kullanıcı klasörleri önerilir.</p>
                  ) : null}
                </div>
                <div className="mt-2 flex gap-1">
                  <input
                    value={newRoot}
                    onChange={(event) => setNewRoot(event.target.value)}
                    placeholder="C:\\Projeler (mutlak yol)"
                    className={cn(inputClass, "min-w-0 flex-1 px-2 py-1 font-mono-ui text-[8.5px]")}
                    aria-label="Taranacak klasör yolu"
                    spellCheck={false}
                  />
                  <button
                    onClick={() => {
                      const value = newRoot.trim();
                      if (!value) return;
                      const next = [...new Set([...(indexInfo?.roots ?? settings.indexRoots ?? []), value])].slice(0, 12);
                      setNewRoot("");
                      updateSettings({ indexRoots: next });
                      void configureIndex({ indexRoots: next });
                    }}
                    disabled={!newRoot.trim()}
                    className="rounded-md border border-white/[0.08] px-2 py-1 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-zinc-400 transition hover:text-white disabled:opacity-40"
                  >
                    ekle
                  </button>
                  <button
                    onClick={() => void chooseIndexRoots()}
                    className="flex items-center gap-1 rounded-md border border-mog-500/20 bg-mog-500/[0.05] px-2 py-1 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-mog-200/80"
                    aria-label="Klasör seçici ile ekle"
                  >
                    <FolderPlus className="h-2.5 w-2.5" /> seç
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.065] bg-white/[0.018] p-3">
                <span className="font-mono-ui text-[8px] uppercase tracking-[0.12em] text-zinc-500">Hariç tutulan klasörler</span>
                <div className="mt-2 flex flex-wrap gap-1">
                  {settings.indexExclusions.map((item) => (
                    <span
                      key={item}
                      className="flex items-center gap-1 rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono-ui text-[7px] text-zinc-500"
                    >
                      {item}
                      <button
                        onClick={() => {
                          const next = settings.indexExclusions.filter((entry) => entry !== item);
                          updateSettings({ indexExclusions: next });
                          void configureIndex({ indexExclusions: next });
                        }}
                        className="text-zinc-600 hover:text-mog-300"
                        aria-label={`${item} hariç tutmayı kaldır`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {!settings.indexExclusions.length ? (
                    <span className="text-[8px] text-zinc-600">Özel kural yok; hassas varsayılanlar korunuyor.</span>
                  ) : null}
                </div>
                <div className="mt-2 flex gap-1">
                  <input
                    value={newExclusion}
                    onChange={(event) => setNewExclusion(event.target.value)}
                    placeholder="örn. ÖzelGizliKlasör"
                    className={cn(inputClass, "min-w-0 flex-1 px-2 py-1 font-mono-ui text-[8.5px]")}
                    aria-label="Hariç tutulacak klasör adı"
                    maxLength={48}
                  />
                  <button
                    onClick={() => {
                      const value = newExclusion.trim();
                      if (!value) return;
                      const next = [...new Set([...settings.indexExclusions, value])].slice(0, 60);
                      setNewExclusion("");
                      updateSettings({ indexExclusions: next });
                      void configureIndex({ indexExclusions: next });
                    }}
                    disabled={!newExclusion.trim()}
                    className="rounded-md border border-white/[0.08] px-2 py-1 font-mono-ui text-[7px] uppercase tracking-[0.06em] text-zinc-400 transition hover:text-white disabled:opacity-40"
                  >
                    ekle
                  </button>
                </div>
                <p className="mt-1.5 text-[7px] leading-relaxed text-zinc-600">
                  Windows, Program Files, AppData, .ssh, .git, node_modules ve şifre/anahtar dosyaları değiştirilemez
                  biçimde dışlanır. Dosya içerikleri hiçbir zaman okunmaz veya harici API'ye gönderilmez.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.065] bg-white/[0.018] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] text-zinc-400">İndeks sınırı</span>
                  <span className="font-mono-ui text-[8px] text-zinc-500">{settings.indexMaxFiles.toLocaleString("tr-TR")} dosya</span>
                </div>
                <input
                  type="range"
                  min={2000}
                  max={60000}
                  step={1000}
                  value={settings.indexMaxFiles}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    updateSettings({ indexMaxFiles: next });
                  }}
                  onMouseUp={() => void configureIndex({ indexMaxFiles: settings.indexMaxFiles })}
                  onTouchEnd={() => void configureIndex({ indexMaxFiles: settings.indexMaxFiles })}
                  className="mog-range mt-2 w-full"
                  style={{ "--fill": `${((settings.indexMaxFiles - 2000) / 58000) * 100}%` } as CSSProperties}
                  aria-label="Maksimum indeks dosya sayısı"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[8.5px] text-zinc-500">
                    <input
                      type="checkbox"
                      checked={settings.indexAutoWatch}
                      onChange={(event) => {
                        updateSettings({ indexAutoWatch: event.target.checked });
                        void configureIndex({ indexAutoWatch: event.target.checked });
                      }}
                      className="h-3 w-3 accent-mog-500"
                    />
                    Yeni dosyaları otomatik izle
                  </label>
                  <label className="flex items-center gap-1.5 text-[8.5px] text-zinc-500">
                    <input
                      type="checkbox"
                      checked={settings.indexIncludeHidden}
                      onChange={(event) => {
                        updateSettings({ indexIncludeHidden: event.target.checked });
                        void configureIndex({ indexIncludeHidden: event.target.checked });
                      }}
                      className="h-3 w-3 accent-mog-500"
                    />
                    Gizli öğeler
                  </label>
                </div>
                <div className="mt-2 flex gap-1.5">
                  {indexBusy || indexInfo?.scanning ? (
                    <button
                      onClick={() => void stopIndexScan()}
                      className="flex-1 rounded-lg border border-mog-500/25 bg-mog-500/[0.07] py-1.5 text-[9px] font-medium text-mog-200"
                    >
                      Taramayı durdur
                    </button>
                  ) : (
                    <button
                      onClick={() => void scanIndex()}
                      disabled={!settings.indexEnabled}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-mog-500/20 bg-mog-500/[0.05] py-1.5 text-[9px] font-medium text-mog-200/85 transition hover:bg-mog-500/[0.1] disabled:opacity-40"
                    >
                      <RefreshCw className="h-3 w-3" />
                      İndeksi şimdi tara
                    </button>
                  )}
                </div>
                {indexInfo?.lastScan ? (
                  <p className="mt-1.5 font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-600">
                    {indexInfo.indexed.toLocaleString("tr-TR")} öğe · {indexInfo.watchActive ? "canlı izleme açık" : "izleme kapalı"}
                    {indexError ? ` · ${indexError}` : ""}
                  </p>
                ) : indexError ? (
                  <p className="mt-1.5 text-[8px] text-mog-300/70">{indexError}</p>
                ) : null}
              </div>
            </>
          )}
        </section>

        <section className="space-y-2.5">
          <SectionHeading title="Windows entegrasyonu" hint="Tepsi, açılışta başlatma ve oyun dostu kaynak kullanımı." />
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[10px] text-zinc-300">Yerel servis</p>
              <span className={cn("rounded border px-1.5 py-0.5 font-mono-ui text-[6.5px] uppercase tracking-[0.07em]", bridge ? "border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-300/70" : "border-amber-400/15 text-amber-300/70")}>
                {bridge ? "127.0.0.1 · bağlı" : "bağlı değil"}
              </span>
            </div>
            <p className="mt-1 text-[8px] leading-relaxed text-zinc-600">
              {bridge
                ? "Arayüz, jetonla korunan loopback servis üzerinden bilgisayar kontrolü yapıyor. Farklı Origin'ler reddedilir, dosya işlemleri onaya sunulur."
                : "Bilgisayar kontrolü için Windows uygulamasını kur; MOG arayüzü 127.0.0.1 üzerinden otomatik açılır."}
            </p>
            {!bridge ? (
              <button
                onClick={() => window.dispatchEvent(new Event("mog:download"))}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-mog-500/25 bg-mog-500/[0.07] py-1.5 text-[9px] font-medium text-mog-200/85 transition hover:bg-mog-500/[0.12]"
              >
                <Download className="h-3 w-3" /> Windows kurulumunu indir
              </button>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">Windows açılışında başlat</p>
              <p className="mt-0.5 text-[8px] text-zinc-600">
                {bridge ? "Tepside başlar; eller serbest dinleme açık kalır." : "Electron uygulamasında etkin"}
              </p>
            </div>
            <Switch
              checked={settings.autoLaunch}
              onChange={(next) => void toggleAutoLaunch(next)}
              label="Windows açılışında başlat"
              disabled={!bridge}
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">Arka planda sesli aktivasyon</p>
              <p className="mt-0.5 text-[8px] leading-relaxed text-zinc-600">Pencere gizlenince dinleme sürer. Arka plan ses penceresini tercihen tarayıcı sekmesi kapalıyken kullan.</p>
            </div>
            <span className="rounded border border-emerald-400/15 bg-emerald-400/[0.05] px-1.5 py-0.5 font-mono-ui text-[6.5px] uppercase tracking-[0.07em] text-emerald-300/70">
              {bridge ? "etkin" : "masaüstü"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">Oyun / performans modu</p>
              <p className="mt-0.5 text-[8px] text-zinc-600">Küre parçacıklarını ve HUD efektlerini azaltır; indeks taraması arka planda yavaşlar.</p>
            </div>
            <Switch
              checked={settings.performanceMode}
              onChange={(next) => updateSettings({ performanceMode: next })}
              label="Performans modu"
            />
          </div>
        </section>

        <section className="space-y-2.5">
          <SectionHeading title="Hafıza ve internet" hint="Veri senin kontrolünde." />
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">Hafıza</p>
              <p className="mt-0.5 text-[8px] text-zinc-600">{memories.length} kayıt · {bridge ? "SQLite köprüsü" : "yerel tarayıcı"}</p>
            </div>
            <Switch checked={settings.memoryEnabled} onChange={(next) => updateSettings({ memoryEnabled: next })} label="Hafızayı aç" />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">Kullanım öğrenimi</p>
              <p className="mt-0.5 text-[8px] leading-relaxed text-zinc-600">
                İzin verdiğin pencerelerden ilgi alanlarını öğrenir. Dosya, mesaj ve tuş kaydı okunmaz.
              </p>
            </div>
            <Switch
              checked={settings.usageLearning}
              onChange={(next) => {
                updateSettings({ usageLearning: next });
                if (!window.mogAPI?.setUsageLearning) {
                  notify("Kullanım öğrenimi yalnızca masaüstü uygulamasında çalışır.", "info");
                  return;
                }
                void window.mogAPI
                  .setUsageLearning(next)
                  .then((result) =>
                    notify(
                      result.message ?? (next ? "Kullanım öğrenimi açıldı." : "Kullanım öğrenimi kapatıldı."),
                      result.ok ? "success" : "error"
                    )
                  )
                  .catch(() => notify("Kullanım öğrenimi ayarlanamadı.", "error"));
              }}
              label="Kullanım öğrenimini aç"
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">İnternet araştırması</p>
              <p className="mt-0.5 text-[8px] text-zinc-600">Gerçek kaynak taramasına izin ver</p>
            </div>
            <Switch
              checked={settings.internetResearch}
              onChange={(next) => updateSettings({ internetResearch: next })}
              label="İnternet araştırmasını aç"
            />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5">
            <div>
              <p className="text-[10px] text-zinc-300">Her zaman üstte</p>
              <p className="mt-0.5 text-[8px] text-zinc-600">{bridge ? "Windows penceresine uygulanır" : "Electron penceresinde etkin"}</p>
            </div>
            <Switch
              checked={settings.alwaysOnTop}
              onChange={(next) => updateSettings({ alwaysOnTop: next })}
              label="Pencereyi her zaman üstte tut"
            />
          </div>
        </section>

        <section className="space-y-2.5">
          <SectionHeading title="Veri ve gizlilik" hint="Kayıtlar cihazından çıkmaz." />
          <div className="space-y-1.5">
            <button
              onClick={() => {
                clearChat();
              }}
              className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5 text-left transition hover:border-white/[0.12]"
            >
              <span className="flex items-center gap-2 text-[10px] text-zinc-400">
                <RotateCcw className="h-3 w-3 text-zinc-600" />
                Konuşma geçmişini temizle
              </span>
              <span className="font-mono-ui text-[7.5px] text-zinc-600">{chat.filter((m) => m.action !== "welcome").length} mesaj</span>
            </button>
            <button
              onClick={() => {
                clearMemories();
              }}
              disabled={!memories.length}
              className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.018] px-3 py-2.5 text-left transition hover:border-white/[0.12] disabled:opacity-50"
            >
              <span className="flex items-center gap-2 text-[10px] text-zinc-400">
                <Trash2 className="h-3 w-3 text-zinc-600" />
                Hafıza kayıtlarını sil
              </span>
              <span className="font-mono-ui text-[7.5px] text-zinc-600">{memories.length} kayıt</span>
            </button>
          </div>
          <div className="flex items-start gap-2 rounded-lg border border-white/[0.055] bg-white/[0.015] p-2.5">
            <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400/70" />
            <p className="text-[8.5px] leading-relaxed text-zinc-600">
              {bridge
                ? "Güvenli IPC köprüsü yalnızca doğrulanmış eylemleri kabul eder. API anahtarları Windows güvenli depolamasında tutulur."
                : "Bu önizlemede anahtarlar tarayıcı deposundadır. Üretimde masaüstü köprüsü ve Windows safeStorage/DPAPI kullanılmalıdır; README kurulum adımlarını içerir."}
            </p>
          </div>

          {confirmReset ? (
            <div className="rounded-xl border border-mog-500/25 bg-mog-500/[0.05] p-3">
              <p className="text-[10.5px] font-medium text-zinc-200">MOG tamamen sıfırlansın mı?</p>
              <p className="mt-1 text-[8.5px] leading-relaxed text-zinc-500">
                Konuşmalar, hafıza, tercihler ve API anahtarı bu cihazdan silinir. Bu işlem geri alınamaz.
              </p>
              <div className="mt-2 flex gap-1.5">
                <button
                  onClick={() => {
                    resetAll();
                    setConfirmReset(false);
                  }}
                  className="rounded-md bg-mog-600 px-2.5 py-1 font-mono-ui text-[7.5px] uppercase tracking-[0.07em] text-white"
                >
                  sıfırla
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className="rounded-md border border-white/10 px-2.5 py-1 text-[9px] text-zinc-400"
                >
                  Vazgeç
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setConfirmReset(true)}
              className="w-full rounded-lg border border-mog-500/20 py-2 font-mono-ui text-[8px] uppercase tracking-[0.1em] text-mog-400/80 transition hover:bg-mog-500/[0.06]"
            >
              tüm verileri sıfırla
            </button>
          )}
        </section>

        <div className="flex items-center justify-between border-t border-white/[0.05] pt-3 pb-1">
          <span className="font-mono-ui text-[7px] uppercase tracking-[0.1em] text-zinc-700">MOG AI · çekirdek 3.0.0</span>
          <button
            onClick={() => notify("Ayarlar otomatik olarak kaydedildi.", "success")}
            className="text-[8px] text-zinc-600 transition hover:text-zinc-300"
          >
            değişiklikler kaydedildi
          </button>
        </div>
      </div>
    </div>
  );
}

function MicMeter({
  levelRef,
  thresholdRef,
}: {
  levelRef: React.MutableRefObject<number>;
  thresholdRef: React.MutableRefObject<number>;
}) {
  const [level, setLevel] = useState(0);
  const [threshold, setThreshold] = useState(0.035);

  useEffect(() => {
    let frame = 0;
    let last = 0;
    const tick = (time: number) => {
      if (time - last > 70) {
        last = time;
        setLevel(Math.min(1, levelRef.current));
        setThreshold(thresholdRef.current);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [levelRef, thresholdRef]);

  const levelPercent = Math.min(100, level * 155);
  const thresholdPercent = Math.min(98, Math.max(2, (threshold / 0.11) * 100));

  return (
    <div className="mt-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1 font-mono-ui text-[7px] uppercase tracking-[0.09em] text-zinc-600">
          <Gauge className="h-2.5 w-2.5" /> canlı giriş
        </span>
        <span className="font-mono-ui text-[7px] uppercase tracking-[0.07em] text-zinc-700">
          eşik {(threshold * 100).toFixed(1)}
        </span>
      </div>
      <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-full border border-white/[0.055] bg-black/40">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500/70 via-mog-500/80 to-mog-400 transition-[width] duration-75"
          style={{ width: `${levelPercent}%` }}
        />
        <div
          className="absolute inset-y-0 w-[2px] bg-red-200/80 shadow-[0_0_6px_rgba(255,49,73,0.8)]"
          style={{ left: `${thresholdPercent}%` }}
          title="Konuşma eşiği"
        />
      </div>
      <div className="mt-1 flex justify-between font-mono-ui text-[6.5px] uppercase tracking-[0.08em] text-zinc-700">
        <span>sessiz</span>
        <span className={level > threshold ? "text-mog-300/80" : ""}>{level > threshold ? "konuşma algılandı" : "beklemede"}</span>
        <span>yüksek</span>
      </div>
    </div>
  );
}
