/* MOG AI — yerel komut motoru doğrulama testi.
 *
 * Çalıştırma:
 *   node -e "require('esbuild').buildSync({entryPoints:['scripts/test-intent.ts'],bundle:true,platform:'node',format:'esm',outfile:'scripts/.intent-test.mjs',alias:{'@':'./src'}})" && node scripts/.intent-test.mjs
 *
 * Amaç: günlük sohbet cümlelerinin yanlışlıkla bilgisayar komutu sayılmadığını
 * ve gerçek komutların doğru eyleme dönüştüğünü doğrulamak.
 */
import { matchLocalIntent, type LocalAction, type LocalContext } from "@/lib/mog";

const context: LocalContext = {
  language: "tr-TR",
  bridge: true,
  memoryCount: 3,
  providerLabel: "Evren AI",
  stats: null,
  userName: "Emirhan",
  internetResearch: true,
  indexReady: true,
  indexedCount: 1200,
};

interface Case {
  input: string;
  /** Beklenen eylem türü; null = sohbet olarak yapay zekâya gitmeli. */
  action: LocalAction["kind"] | null;
  detail?: string;
}

const cases: Case[] = [
  { input: "Google'ı aç", action: "open-url", detail: "google" },
  { input: "google ac", action: "open-url", detail: "google" },
  { input: "MOG, google'ı aç", action: "open-url", detail: "google" },
  { input: "Spotify'ı başlat", action: "open-app", detail: "spotify" },
  { input: "spotify ac", action: "open-app", detail: "spotify" },
  { input: "Discord'u aç", action: "open-app", detail: "discord" },
  { input: "discordu aç", action: "open-app", detail: "discord" },
  { input: "Steam'i başlatır mısın", action: "open-app", detail: "steam" },
  { input: "müzik aç", action: "open-app", detail: "spotify" },
  { input: "youtube'a gir", action: "open-url", detail: "youtube" },
  { input: "chrome uygulamasını aç", action: "open-app", detail: "chrome" },
  { input: "Hesap makinesini aç", action: "open-app", detail: "calculator" },
  { input: "Dosya gezginini aç", action: "open-app", detail: "explorer" },
  { input: "photoshop'u aç", action: "app-open-name", detail: "photoshop" },
  { input: "blenderi başlat", action: "app-open-name", detail: "blender" },
  // Gerçek STT çıktıları (Türkçe tanıma hatalarıyla birlikte):
  { input: "mogu ac ve spotify calistir", action: "open-app", detail: "spotify" },
  { input: "mog google ac", action: "open-url", detail: "google" },
  { input: "spotify calistir", action: "open-app", detail: "spotify" },
  { input: "discordu baslat", action: "open-app", detail: "discord" },
  { input: "yutubu ac", action: "open-url", detail: "youtube" },
  { input: "MOG, spotify'ı başlat", action: "open-app", detail: "spotify" },
  { input: "Teşekkürler", action: null },
  { input: "bugün hava nasıl", action: null },
  { input: "rapor.pdf dosyasını aç", action: "file-open" },
  { input: "bütçe klasörünü aç", action: "file-open" },
  { input: "sesi 40 yap", action: "volume" },
  { input: "sesi yükselt", action: "volume" },
  { input: "indeksi tara", action: "scan-index" },
  { input: "kuantum bilgisayarları araştır", action: "research" },
  { input: "kendini kapat", action: "mic-off" },
  { input: "mikrofonu aç", action: "mic-on" },
  { input: "uyu", action: "sleep" },
  // ---- günlük sohbet: hiçbiri komut olmamalı -------------------------------
  { input: "bana chrome hakkında kısa bir açıklama yaz", action: null },
  { input: "discord'da sesim gitmiyor ne yapmalıyım", action: null },
  { input: "bugün çok uyudum, kendimi yorgun hissediyorum", action: null },
  { input: "bana bir e-posta yazmamda yardım et", action: null },
  { input: "bana bir program öner", action: null },
  { input: "sesimi duyuyor musun", action: null },
  { input: "sesin biraz kısık geliyor", action: null },
  { input: "spotify'ı nasıl açacağım", action: null },
  { input: "ışıkları aç", action: null },
  { input: "programı kapat", action: null },
  { input: "bugün hava çok güzel, sence ne yapmalıyım", action: null },
  { input: "yazdığım kodda bir hata var mı", action: null },
];

let failed = 0;
for (const testCase of cases) {
  const intent = matchLocalIntent(testCase.input, context);
  const kind = intent?.action?.kind ?? null;
  const ok = kind === testCase.action;
  if (!ok) failed += 1;
  const action = intent?.action as (LocalAction & { app?: { id: string }; name?: string; label?: string }) | undefined;
  const detail = action?.app?.id ?? action?.name ?? action?.label ?? "";
  const detailOk = !testCase.detail || detail.toLowerCase().includes(testCase.detail.toLowerCase());
  if (!detailOk) failed += 1;
  console.log(
    `${ok && detailOk ? "PASS" : "FAIL"}  ${JSON.stringify(testCase.input)} → ${kind ?? "chat"}${detail ? ` (${detail})` : ""}${
      ok && detailOk ? "" : `  beklenen: ${testCase.action ?? "chat"}${testCase.detail ? ` (${testCase.detail})` : ""}`
    }`
  );
}

console.log(`\n${cases.length - failed}/${cases.length} kontrol geçti.`);
if (failed) process.exitCode = 1;
