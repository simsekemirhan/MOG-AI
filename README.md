# MOG AI — Kişisel Yapay Zekâ Asistanı (v3.0)

MOG, Windows masaüstünün sağ tarafında çalışan; sesli/yazılı sohbet eden, gerçek internet kaynaklarıyla araştırma yapan, izin verdiği uygulamaları açan ve tercihlerini hatırlayan JARVIS tarzı bir kişisel asistandır.

**Evren AI bağlantı düzeltmesi:** Tek anahtar ile otomatik Base URL/model, gerçek `/models` keşfi, model seçici, `reasoning_effort` otomatik ayıklama, 4 kademeli istek sadeleştirme, 401/403/404/429/DNS için ayrıntılı Türkçe nedenler, Render AI proxy ve masaüstü köprü desteği, anahtar redaksiyonu.

**Dağıtım/ses iyileştirmeleri (uygulama v3.0.0):** `MOG-AI-Setup.exe` sabit adı, doğrulanmış ve SHA-256 üretimli `.github/workflows/windows-build.yml` otomatik GitHub Release hattı; Render'da `RENDER_GIT_REPO_SLUG` otomatik algılama ve gerçek indirme doğrulaması; gerçek mikrofon ve TTS spektrumuna bağlı enerji küresi; düşünme/dinleme/konuşma geçişleri; Chrome bağlamsal uyandırma ipuçları; Edge nöral seste hız/ton eşleme.

**3.0 yenilikleri:** Render üzerinde yayınlanabilir web dağıtımı ve gerçek Windows EXE indirme akışı; kurulumdan sonra arayüzün varsayılan tarayıcıda **yerel loopback servis** üzerinden açılması; açılıp kapanabilen sağ panel; anlık (interim) konuşma metni; geliştirilmiş Türkçe uyandırma/telaffuz normalizasyonu.

**2.7 yenilikleri:** Türkçe uyandırma varyantları ve eller serbest otomatik mikrofon, ortam gürültüsüne göre kalibre edilen konuşma eşiği, yankı/gürültü denetimleri, izinli klasörlerde **meta veri tabanlı yerel dosya indeksi**, sesli dosya/klasör açma, onaylı silme/taşınma, Windows açılışında tepside başlatma ve oyun dostu performans modu.

Teknoloji: **Electron + React 19 + TypeScript + Vite + Tailwind CSS 4 + Canvas**. Arayüz siyah–kırmızı kontrol paneli ve gerçek mikrofon seviyesine bağlı enerji küresi üzerine kuruludur.

---

## 1. Hızlı başlangıç (web arayüzü)

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # tek dosya üretim çıktısı: dist/index.html
npm run preview
```

> Sesli komut için **Chrome veya Edge** kullanın. Sayfa mikrofon izni ister; izin verilmezse MOG bunu açıkça bildirir, sahte bir "dinliyorum" durumu göstermez.

## 2. GitHub → Render yayını (adım adım)

### 2.1 GitHub'a yükleme

Depo kökünde `.gitignore` hazırdır: `node_modules/`, `dist/`, `desktop/release/`, `.env*` (örnek hariç), anahtarlar, veritabanları ve loglar hariç tutulur. `.env.example` commit edilir, gerçek `.env` asla.

```bash
git init
git add .
git commit -m "MOG AI v3.0"
git branch -M main
git remote add origin https://github.com/<KULLANICI>/<REPO>.git
git push -u origin main
```

### 2.2 Windows EXE — GitHub Actions

Depo: **`simsekemirhan/MOG-AI`** · Sürüm: **3.0.0** · Kurulum: **`MOG-AI-Setup.exe`** · Platform: **Windows 10/11 x64**
Workflow: **`.github/workflows/windows-build.yml`** ("Windows Build & Release")

Çalıştırma:

1. GitHub → **Actions** → **Windows Build & Release** → **Run workflow**.
2. `version` alanını **boş bırak** (varsayılan `desktop/package.json` = 3.0.0) veya `3.0.0` yaz.
3. `publish` = **true**.
4. Workflow sırası:
   - Depoyu ve etiketleri çeker, sürümü doğrular.
   - `Check release tag safety` yalnızca **bilgilendiricidir**; her durumda `exit 0` ile build'e devam eder.
   - `npm ci && npm run build` ile arayüzü üretir.
   - `desktop` bağımlılıklarını `npm ci --ignore-scripts` ile kurar; `electron-builder install-app-deps` ile native modülleri dener (başarısız olsa da JSON hafıza yedeğiyle build sürer).
   - Sürümü Node ile `desktop/package.json`'a yazar; `repository` ve `publish/channel` ayarlarını doğrular; ikon/servis dosyalarının varlığını denetler.
   - `electron-builder --win nsis --x64 --config electron-builder.yml --publish never` ile **EXE üretir**. Build adımında `GH_TOKEN` yoktur; kazara yayın olmaz.
   - PE `MZ`, >40 MB boyut, `MOG AI.exe`, `app.asar` (>500 KB), `renderer/index.html`, asar içindeki `main.cjs`/`preload.cjs`/`local-server.cjs`/`indexer.cjs`/`edge-tts.cjs` doğrulanır.
   - SHA-256 üretilir (`SHA256SUMS.txt`), artifact yüklenir (30 gün).
   - `Publish GitHub Release` adımı: etiket yoksa oluşturur; varsa **çakışma build'i durdurmaz**, mevcut Release kullanılır. Release yoksa `gh release create --latest`, sonra `gh release upload --clobber` ile EXE + SHA256 yüklenir. Son olarak asset'lerin varlığı ve EXE boyutu API'den doğrulanır.

Etiketle otomatik build:

```bash
git tag v3.0.0
git push origin v3.0.0
```

**Etiket/çıkış kodu davranışı:** etiket yokluğu normaldir. `git ls-remote` ve `rev-parse --quiet` stderr'e hata yazmadan kontrol edilir; başarılı yollarda `exit 0` verilir. Aynı `v3.0.0` etiketi farklı commit'te olsa bile workflow durmaz; yalnızca uyarı verir ve asset güncellenir. Release notlarına build commit SHA'sı eklenir. Bu, aynı uygulama sürümünün yeni build'lerini yayınlamayı engelleyen yapay bir kilit oluşturmaz.

**Repository/channel hataları:** `desktop/package.json` içinde `repository` = `https://github.com/simsekemirhan/MOG-AI.git`; `desktop/electron-builder.yml` içinde `publish: { provider: github, owner: simsekemirhan, repo: MOG-AI, releaseType: release, channel: latest }`, `npmRebuild: false`. Bu üçlü `.git/config` olmasa da "Cannot detect repository" ve `null.channel` hatalarını önler.

**Gerekli dosyaların tek seferde doğrulanması:** `desktop/scripts/verify-packaging.cjs` kök ve masaüstü projedeki tüm zorunlu dosyaları, `desktop/package.json` repository/sürüm/`--publish never` ayarlarını, `electron-builder.yml` içindeki `files`/`extraResources`/`win.icon`/`publish` alanlarını ve `dist/index.html` çıktısını denetler. Eksikleri **tek seferde** listeler. Workflow'da `Preflight — verify all required files` adımı `--allow-missing-dist` ile bağımlılıklardan önce; build sonrasında ise tam modda çalışır.

**Windows ICO:** `desktop/assets/icon.ico` depodadır (256/128/64/48/32/16, MOG enerji küresi logosu). ICO eksik veya bozuksa `desktop/scripts/make-icon.cjs` PNG logodan **harici bağımlılık olmadan** yeniden üretir (`node scripts/make-icon.cjs --force`). `npm run dist:win` önce ikonu doğrular/üretir, sonra paketleme kontrolünü çalıştırır. ICO üretimi Windows runner'da da aynı script ile yapılır; binary dosya kaybolsa bile build durmaz.

**Windows yol normalizasyonu:** Electron Builder'ın asar API'si Windows'ta `\main.cjs`, POSIX'te `/main.cjs` döndürür. `desktop/scripts/verify-installer.cjs` tüm girdileri normalize eder (`\` → `/`, baştaki eğik çizgiler, küçük harf) ve `listPackage` + `statFile + extractFile` ile iki kez doğrular. `--simulate-windows` ters eğik çizgi regresyonunu, `--self-test` 9 yol biçimini sınar. Workflow ayrıca renderer HTML'ini (`id="root"`, `<script>`, MOG içeriği, inline JS), `assets/icon.ico/png` ve `app-update.yml` dosyalarını denetler. Doğrulama **kaldırılmadı**; eksik asar/ikon/boş HTML negatif testlerinde exit 1 verir.

**Gerçek EXE:** depoda `public/downloads/MOG-AI-Setup.exe` bulunur (NSIS x64, **87.016.625 bayt**, SHA-256 `5201771251dfb4cfca1e328b03d8b3c580ff5773f90acb6bc70022893428f33d`). İçinde Electron runtime, `app.asar`, `renderer/index.html`, yerel servis ve gerekli dosyalar doğrulandı. Render bu dosyayı hemen sunar; GitHub Release yayınlandığında site otomatik olarak Release asset'ini tercih eder. **Not:** Bu yerel paket Linux'ta üretildiği için içindeki `better-sqlite3` ikilisi Windows ABI'sine uygun değildir; uygulama otomatik JSON hafıza yedeğine geçer. Windows-native SQLite içeren sürüm GitHub Actions runner'ında üretilir.

### 2.3 Render

1. Render → **New → Blueprint** → `simsekemirhan/MOG-AI` deposunu bağla. `render.yaml` okunur.
2. **Node web service** (static site değil).
3. Build: `npm ci && npm run build` · Start: `node server/web-server.mjs` · Health: `/healthz`.
4. Ortam değişkenleri:
   - **`MOG_GITHUB_REPO` gerekli değildir.** Render, aynı depodan deploy edildiğinde `RENDER_GIT_REPO_SLUG` ile `simsekemirhan/MOG-AI` deposunu otomatik algılar.
   - Fork/özel CDN için `MOG_GITHUB_REPO=simsekemirhan/MOG-AI` veya `MOG_EXE_URL=https://…` tanımlanabilir.
   - `MOG_ALLOW_LOCAL_AI=0` (üretim).
   - `PORT` Render tarafından verilir.
5. `/download/windows`: GitHub Release asset'i varsa 302 ile oraya; yoksa depodaki gerçek `MOG-AI-Setup.exe` dosyasına **200 + attachment** olarak yönlendirir. `/download/windows/sha256` SHA-256 metnini döner. Sahte/boş dosya üretilmez.

**AI proxy kötüye kullanım koruması:** Yapay zekâ uçları yalnızca aynı origin'den gelen `Origin` başlıklı istekleri kabul eder. IP/örnek başına dakikada **30 istek**, eşzamanlı **4 akış**, **1,5 MB** gövde sınırı vardır; aşımda `429` + `Retry-After` döner. `X-Forwarded-For` güvenilmez.

## 3. Windows kurulumu ve ilk çalıştırma

Kullanıcı akışı:

1. Siteden `MOG-AI-Setup.exe` indirilir, çift tıklanır, kurulum sihirbazı tamamlanır (yönetici gerekmez, masaüstü + Başlat menüsü kısayolu).
2. Kurulum sonunda uygulama açılır; **tek örnek kilidi** ikinci kopyayı engeller.
3. MOG, arayüzü yalnızca `127.0.0.1` üzerindeki güvenli yerel servisten sunar ve **varsayılan tarayıcıda otomatik açar**.
4. Bilgisayar kontrolü, dosyalar, AI streaming ve nöral ses bu yerel servis üzerinden çalışır.
5. Tepside çalışmaya devam eder; `--hidden` ile açılışta gizli başlar. Kapatma düğmesi pencereyi gizler.

Kurulumdan sonra Ayarlar → Windows entegrasyonundan **Windows açılışında başlat**, **performans modu** ve **arka planda sesli dinleme** yönetilir. Sesli dinleme için tarayıcı sekmesi veya tepsi ses penceresi açık olmalıdır; Web Speech motoru tarayıcı sürecine bağlıdır.

## 4. Kaynaktan Windows uygulaması (geliştirici)

Masaüstü köprüsü `desktop/` klasöründedir. Kök proje web arayüzünü üretir, masaüstü kabuk bu çıktıyı yükler.

```bash
# 1) Arayüzü üret
npm install
npm run build

# 2) Masaüstü bağımlılıklarını kur (Windows'ta yönetici gerekmeyebilir)
cd desktop
npm install

# 3) Geliştirme: Vite sunucusu açıkken
#    (kök klasörde ayrı terminalde: npm run dev)
npm run start:dev

# veya derlenmiş arayüzle:
npm start

# 4) Windows kurulum dosyası (NSIS)
npm run dist:win
# Çıktı: desktop/release/MOG-AI-Setup.exe
```

- Kök `package.json` bilinçli olarak değiştirilmedi; Electron bağımlılıkları kendi `desktop/package.json` dosyasında tutulur.
- `better-sqlite3` Electron ABI'si için `postinstall` sırasında `electron-builder install-app-deps` ile yeniden derlenir. Windows'ta Visual Studio Build Tools gerekebilir; hazır binding bulunamazsa hata mesajı görünür.
- Üretilen EXE **imzasızdır**; Windows SmartScreen uyarabilir. Kurumsal dağıtım için kod imzalama sertifikası ekleyin.
- MOG tepside çalışmaya devam eder. Kapatma düğmesi pencereyi gizler; tam kapatma tepsi menüsündedir.
- Kısayollar: `Ctrl+Shift+M` mikrofonu aç/kapat, `Ctrl+Shift+Space` pencereyi göster/gizle.
- Masaüstü köprü **Windows'ta bu geliştirme ortamında çalıştırılarak test edilmedi**. Arayüz, köprü yokken masaüstü eylemlerini başarılı göstermez; dürüst hata mesajı verir. Ayrıntılar `PROJECT_STATUS.md` içinde.

## 5. Yapay zekâ sağlayıcıları

**Ayarlar → Yapay zekâ sağlayıcısı** bölümünde Base URL, model ve API anahtarı düzenlenebilir. “Bağlantıyı gerçekten test et” düğmesi sağlayıcıya gerçek bir istek atar ve yanıtı/latency'yi gösterir.

| Sağlayıcı | Base URL | Model örneği | Anahtar | Not |
|---|---|---|---|---|
| **Evren AI** | `https://evren-llmapi.ssyz.org.tr/v1` | `deepseek-v4.1-flash` | `evren_llm_…` | Varsayılan. Streaming + reasoning. Koşullar hesapta kabul edilmeli |
| Ollama (yerel) | `http://localhost:11434/v1` | `llama3.2` | gerekmez | Tamamen çevrimdışı; önce Ollama kurulmalı |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | gerekli | OpenAI uyumlu |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | gerekli | Hesabınızda kredi olmalı |
| Pollinations | `https://gen.pollinations.ai/v1` | `openai/gpt-5.4-nano` | gerekli | Anahtarsız 401 (28.11.2026) |
| Airforce | `https://api.airforce/v1` | `gpt-oss-20b` | gerekli | Ücretsiz kota/hesap; yoğunlukta 429 |
| Özel | Kendi uç noktanız | — | isteğe bağlı | OpenAI `/chat/completions` biçimi |

### Evren AI (otomatik yapılandırma)

- **Tek adım:** Sağlayıcı olarak **Evren AI**’yı seç, yalnızca `evren_llm_…` API anahtarını gir. Base URL (`https://evren-llmapi.ssyz.org.tr/v1`) ve varsayılan model (`deepseek-v4.1-flash`) otomatik ve kilitlidir; elle değiştirilmesi gerekmez.
- **OpenAI uyumlu istek:** `POST {base}/chat/completions` ve model keşfi için `GET {base}/models`. Kimlik doğrulama `Authorization: Bearer <anahtar>` başlığıyla yapılır; anahtar URL’ye, DOM’a veya loglara yazılmaz.
- **Model listesi:** Anahtar girildikten sonra modeller gerçek API’den getirilir (Ayarlar → API Modelleri). Listeden seçim yapılabilir; liste alınamazsa girilen/varsayılan model kullanılır.
- **Parametreler:** Evren AI `reasoning_effort` alanını desteklemez; MOG bu parametreyi **istek gövdesine hiç eklemez** ve alanı Ayarlar’da devre dışı gösterir. Sağlayıcı yine de 400/422 dönerse desteklenmeyen alanlar otomatik ayıklanır: tam gövde → `max_completion_tokens` → sade gövde → `stream:false`.
- **Streaming:** `stream:true` ile SSE. İlk token süresi ölçülür; yanıt cümle sınırında seslendirilir.
- **Bağlantı doğrulama:** “Gerçek API isteğiyle doğrula” gerçek `/models` ve `/chat/completions` çağrıları yapar; kimlik, endpoint, modeller ve streaming durumlarını ayrı ayrı gösterir. Sahte başarı üretilmez.
- **Türkçe hata eşlemesi:**
  - **401:** Anahtar eksik/geçersiz; `evren_llm_` öneki, kopyalama boşlukları ve süre kontrolü belirtilir.
  - **403:** Model/uç nokta yetkisi yok. `terms_not_accepted` ise kullanım koşullarının hesapta kabul edilmesi gerektiği açıkça söylenir; MOG otomatik kabul etmez.
  - **404:** Denenen tam endpoint ve model kimliği gösterilir; Evren için doğru Base URL hatırlatılır.
  - **429:** Varsa `Retry-After` süresi, günlük/dakikalık token-istek limitleri açıklanır.
  - **DNS / ağ / 5xx:** Proxy veya DNS’e ulaşılamadığı, 《HTTPS zorunluluğu》 ve SSRF reddi ayrı mesajlarla belirtilir.
- **Render:** Tarayıcıdan Evren’e doğrudan istek CORS nedeniyle engellenir (gateway yanıtlarında `Access-Control-Allow-Origin` yok). Render sunucusu `POST /api/ai/stream` ve `/api/ai/models` ile aynı origin üzerinden şeffaf proxy sağlar. Anahtar yalnızca istek gövdesinde, bellekte taşınır; sunucuda saklanmaz/loglanmaz. Proxy yalnızca aynı origin’den çağrılabilir, SSRF/DNS rebinding korumaları ve https zorunluluğu vardır.
- **Masaüstü:** Aynı istekler Electron ana sürecindeki güvenli köprüden (`mog:ai-models`, `mog:ai-stream`) geçer; anahtar `safeStorage`/DPAPI ile saklanır. Yerel servis `/api/ai/stream` ve `/api/ai/models` uçlarını aynı jeton korumasıyla sunar.

### Anahtar güvenliği

- **Masaüstü:** anahtar renderer'a kalıcı yazılmaz; Electron ana sürecinde `safeStorage` (Windows'ta DPAPI) ile `userData/mog-secret.bin` içinde saklanır. “Anahtarı hatırla” kapalıysa yalnızca `sessionStorage`'da tutulur.
- **Web önizleme:** tarayıcı `localStorage`/`sessionStorage` kullanır; bu bir üretim kasası değildir. Hero/README'de belirtilir.
- Anahtarlar hafıza çıkarımına, dışa aktarma dosyasına veya etkinlik kaydına asla eklenmez.

## 6. Sesli iletişim

- **Tanıma:** Tarayıcının Web Speech API'si (Chrome/Edge). Dil Türkçe (`tr-TR`) veya İngilizce (`en-US`).
- **Butonsuz başlatma:** “Butonsuz eller serbest başlat” açıkken (varsayılan) MOG açılışta kendiliğinden dinler. Tarayıcılar ilk kullanımda mikrofon izni ister; bir kez izin verildikten sonra sonraki açılışlarda otomatik başlar. Manuel olarak kapatılan mikrofon kendiliğinden açılmaz.
- **Türkçe uyandırma:** `MOG` yanında `mok, mag, mug, moc, moh, möğ` ve yapışık biçimler (`mogaç`) tanınır. Uyandırma kelimesi cümle başında veya “hey/merhaba MOG” biçiminde algılanır. Kısa bir onay çınlaması oturumun açıldığını bildirir; konuşma boyunca sözcük tekrar gerekmez.
- **Oturum:** Uyandıktan sonra 5 dakikalık hareketsizliğe kadar açık kalır. “Sürekli sohbet” kapatılırsa her komut için uyandırma gerekir.
- **Hassasiyet ve kalibrasyon:** Mikrofon her açılışta 0,7 saniyelik ortam gürültüsünü ölçer ve konuşma eşiğini `max(hassasiyet tabanı, gürültü × 1.9)` olarak belirler. Ayarlar'daki canlı metre eşiği gösterir. “Mikrofonu yeniden kalibre et” ölçümü tekrarlar.
- **Yankı/gürültü:** `echoCancellation`, `noiseSuppression`, `autoGainControl` Ayarlar'dan denetlenir. MOG konuşurken kendi son çıktısıyla kelime örtüşmesi yüksek olan tanımalar komut sayılmaz; “dur/sus/kes” veya yeni bir cümle sesi keser.
- **Gecikme:** Yanıt streaming olarak cümle sınırında seslendirilir; “MOG” kısmi tanımada dahi yakalanır, final sonucu beklenmez.
- **Kendi sesini komut sanmama:** Mikrofon akışı konuşma sırasında filtrelenir; son seslendirilen metinle kelime örtüşmesi yüksek sonuçlar yok sayılır. “dur/sus/kes” gibi açık kesme komutları çalışır.
- **Seslendirme motorları:**
  1. **Sistem (doğal erkek önceliği):** yüklü sesler arasında “Tolga/Ahmet/Daniel/natural” tercih edilir; hız ve ton ayarlanabilir.
  2. **Edge Neural:** `tr-TR-AhmetNeural` gibi nöral sesler. Electron ana sürecinde Edge okuma WebSocket'i ile MP3 sentezlenir. `ws` bağımlılığı gerekir; bu servis Microsoft tarafından resmî olarak belgelenmemiştir.
  3. **ElevenLabs:** çok dilli nöral ses, varsayılan Adam (tok erkek). API anahtarı ve Voice ID Ayarlar'dan girilir.
- **Önizleme:** Ayarlar → “Önizle” seçili motor ve ses ile Türkçe/İngilizce örnek cümleyi seslendirir.
- **Düşük gecikme:** Streaming yanıt cümle sınırında TTS kuyruğuna eklenir; cevabın tamamı beklenmez. Kuyruk kesilebilir.
- **Görselleştirme:** Mikrofon ve neural MP3 (Edge/ElevenLabs) `AnalyserNode` ile **gerçek frekans bantlarına** bağlanır. Tarayıcı `speechSynthesis` sesini doğrudan yakalamaya izin vermediği için sistem sesinde gerçek `onboundary` kelime zamanlaması nabız olarak kullanılır.
- **Yankı önleme:** `echoCancellation`, `noiseSuppression`, `autoGainControl`; MOG'un konuştuğu metinle yüksek kelime örtüşen tanımalar yok sayılır. “dur/sus/kes” veya yeni bir cümle söylenince ses kesilir.
- **Kayıt:** Mikrofon akışı diske **yazılmaz**. Ses kayıtları varsayılan olarak saklanmaz.
- Tarayıcı konuşma tanıma motoru buluta ses gönderebilir. Bunu istemiyorsanız mikrofonu kapatın; yazılı sohbet ve yerel Ollama metin akışı çalışmaya devam eder.

> **Önemli:** Electron'un resmî dağıtımları Google konuşma tanıma servis anahtarlarını içermez; bu nedenle `webkitSpeechRecognition` paketlenmiş Electron'da çoğu kez çalışmaz. Sesli giriş için en güvenilir yol şimdilik web arayüzünü Edge/Chrome'da açmaktır. Yerel Whisper entegrasyonu yol haritasındadır (bkz. `PROJECT_STATUS.md`).

## 7. İnternet araştırması

- Kaynaklar: **Wikipedia API** (TR → EN yedeği) ve teknoloji sorgularında **Hacker News Algolia API**. Her ikisi de tarayıcıdan CORS ile erişilebilir; 28.11.2026 itibarıyla test edildi.
- Bulunan gerçek pasajlar arayüzde kaynak kartı olarak gösterilir; yapay zekâ yalnızca bu pasajlardan özet çıkarır. Model bağlı değilse **doğrudan kaynak pasajları** gösterilir ve bunun AI özeti olmadığı yazar.
- Kaynak uydurulmaz. Sonuç yoksa bunu açıkça söyler.
- Gizli/ağ içi adreslere istek atılmaz. Araştırma Ayarlar'dan kapatılabilir.

## 8. Bilgisayar kontrolü ve güvenlik

- Yalnızca **izinli uygulama kataloğu**: Discord, Steam, Valorant, Spotify, VS Code, Chrome, Dosya Gezgini, Hesap Makinesi.
- Sistem sesi ve klasör açma **kullanıcı onayı** ister (`ApprovalModal`). Açık onay olmadan uygulanmaz.
- CPU/RAM/disk yalnızca masaüstü köprüsünde gerçek Windows değerlerinden okunur. Tarayıcıda tahmini yüzde üretilmez; yalnızca gerçek `hardwareConcurrency` ve `deviceMemory` gösterilir.
- Serbest terminal, PowerShell veya `exec` komutu **yoktur**. Uygulamalar sabit yürütülebilir yollarından ve sabit argümanlarla başlatılır. Ses komutu sabit bir PowerShell betiğine yalnızca 0–100 doğrulanmış tamsayı gönderir.
- IPC çağrıları kanal adına göre sabittir; her handler girişini ve gönderen çerçeveyi doğrular. `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.

### Yerel dosya indeksi (Masaüstü)

`desktop/indexer.cjs` izinli köklerde **yalnızca meta veri** indeksler: dosya/klasör adı, mutlak yol, tür ve uzantı. Dosya içeriği hiçbir zaman açılmaz ve indeks hiçbir API'ye gönderilmez.

- **İzinli kökler:** Ayarlar → Dosyalar ve yerel indeks. Klasör seçici veya mutlak yol ile eklenir. Tüm diski seçmek mümkündür; Windows/Program Files/AppData/`.ssh`/`.git`/`node_modules` gibi sistem ve hassas klasörler yine de dışlanır.
- **Her zaman dışlananlar:** `id_rsa`, `.env*`, `*.pem/key/pfx`, `credentials*`, tarayıcı çerez/şifre depoları, `wallet.dat`, Windows, System32, Program Files, ProgramData, AppData, `.ssh`, `.git`, `node_modules`.
- **Otomatik güncelleme:** `fs.watch` (recursive, yalnızca izinli köklerde) yeni/taşınan/silinen öğeleri ~0,9 sn içinde indekse yansıtır. Masaüstü uygulaması kapalıyken değişiklikler bir sonraki taramada alınır.
- **Arama:** Dosya adı, kök adı ve yol üzerinde Türkçe normalizasyonlu skorlu arama. Sesli komutlar: “rapor.pdf dosyasını aç”, “projeler klasörünü aç”, “bütçe nerede”, “dosya ara: sunum”, “indeksi tara”.
- **Açma:** `shell.openFile` / varsayılan uygulama. Yol izinli kök dışındaysa reddedilir.
- **Silme / taşıma:** Her işlem **onay modalı** ister. Silme kalıcı değil, Windows geri dönüşüm kutusuna taşır. Taşıma yalnızca iki izinli kök arasında yapılır; sembolik bağlantılar ve hassas adlar reddedilir.
- **Sınırlar:** Tarama `maxFiles` (varsayılan 20.000) ve 90 saniye ile sınırlıdır. Dosya sistemi izleme yalnızca izinli kökleri kapsar.
- **Oyun modu:** Performans modu küre parçacıklarını, nöral ağ çizimini ve tarama efektini azaltır, HUD'u ~30 FPS'e sınırlar; sistem telemetrisi pencere gizliyken 45 sn'de bir okunur. İndeksleme tek seferlik arka plan işidir, oyun sırasında çalışmaz.

### Yerel loopback servisi (v3.0)

Windows uygulaması, aynı arayüzü **yalnızca `127.0.0.1`** üzerinde `desktop/local-server.cjs` ile sunar. Uygulama açılınca varsayılan tarayıcı bu adrese yönlendirilir. Electron içi arayüz yedek olarak korunur.

Güvenlik önlemleri:
- Her çalışmada **rastgele 48 karakter jeton** üretilir ve yalnızca yerel HTML'e enjekte edilir; `/api/health` dışındaki tüm API çağrıları `X-MOG-Token` ister.
- Jeton, arayüz HTML'ine sunucu tarafında enjekte edilir; `/api/token` ağ üzerinden jeton vermez (410). `Origin: null`, `Sec-Fetch-Site: cross-site/same-site` ve farklı Origin reddedilir.
- `Host` başlığı `127.0.0.1:<port>` / `localhost:<port>` olmalıdır (DNS rebinding koruması). CORS başlığı verilmez.
- AI proxy yalnızca https veya loopback http kabul eder; kullanıcı adı/parola içeren URL, özel ağ adresleri ve yönlendirmeler reddedilir.
- Uygulama/klasör/ses/TTS eylemleri sabit izinli listelerden çalışır; serbest terminal yoktur. Silme/taşınma onay modalına bağlıdır.
- CSP, `X-Content-Type-Options`, `Permissions-Policy`, çerçeve engelleme ve statik yol kaçış koruması uygulanır.
- API anahtarları renderer'a kalıcı yazılmaz; Electron `safeStorage` (Windows DPAPI) ile şifrelenir.

Bu servis yalnızca yerel makineden erişilebilir; Render'daki web sürümü loopback köprüsü olmadığı için dürüst "tarayıcı modu"nda kalır.

## 9. Hafıza ve gizlilik

- Web: `localStorage` (konuşma, tercihler, anılar).
- Masaüstü: `userData/mog.db` içinde **SQLite** (`better-sqlite3`) tabloları: `memories`, `messages`.
- Otomatik anı çıkarımı yalnızca açık ifadelerde çalışır (“seviyorum”, “tercih ederim”, “hatırla”…). API anahtarı/şifre benzeri metinler filtrelenir.
- Hafıza kapatılabilir, tek tek silinebilir, JSON olarak dışa aktarılabilir, tümü temizlenebilir. “Tüm verileri sıfırla” anahtarı ve yerel kayıtları da siler.

## 10. Panel, canlı metin ve arka plan

- Sağ panel sağ üstteki panel düğmesi veya `Ctrl+B` ile açılır/kapanır; tercih kalıcıdır. Kapalıyken ince MOG rayında mikrofon ve servis durumu kalır.
- Konuşma sırasında tanımanın **interim** sonucu sağ panelde ve sol sahnede anlık metin olarak gösterilir; final sonuç gelince mesaj olarak gönderilir.
- Windows'ta pencereyi kapatmak uygulamayı kapatmaz. Tepsi menüsündeki **Arka planda sesli dinleme** gizli bir ses penceresini başlatır ve mikrofon iznini yalnızca yerel kökene verir. Mikrofonu `Ctrl+Shift+M` veya tepsi menüsüyle kapatabilirsin.
- Tarayıcı sekmesi kapatıldığında yerel servis çalışmaya devam eder; ancak tarayıcıdaki Web Speech oturumu sekme ile birlikte kapanır. Arka planda kesintisiz uyandırma için tepsi ses penceresini etkinleştir.

## 11. Klavye

| Kısayol | İşlev |
|---|---|
| `Enter` | Mesajı gönder |
| `Shift+Enter` | Yeni satır |
| `Ctrl/⌘+Shift+M` | Mikrofonu aç/kapat |
| `Ctrl/Shift+Space` (masaüstü) | Pencereyi göster/gizle |
| `Esc` | MOG'un konuşmasını durdur |

## 12. Proje yapısı

```
src/
  App.tsx                 uygulama kabuğu, kısayollar
  state/MogContext.tsx    sağlayıcı, sohbet, eylemler, hafıza, araştırma, ses bağlantısı
  lib/mog.ts              tipler, ayarlar, izinli katalog, yerel niyet motoru, hafıza çıkarımı
  lib/ai.ts               OpenAI uyumlu istemci, bağlantı testi, araştırma sentezi
  lib/research.ts         Wikipedia + Hacker News, çıkarımsal brifing
  lib/httpBridge.ts       yerel HTTP servisi ↔ arayüz köprüsü
  lib/turkish.ts          Türkçe tanıma ve TTS normalizasyonu
  lib/release.ts          EXE/sürüm meta verisi
  hooks/useVoice.ts       mikrofon, tanıma, uyandırma, oturum, TTS, öz-ses filtresi
  components/             sol masaüstü sahnesi, sağ panel, modüller, onay, indirme modalı
server/
  web-server.mjs          Render web servisi (UI + /api/version + /download/windows)
desktop/
  main.cjs                pencere, tepsi, kısayollar, SQLite, safeStorage, IPC
  preload.cjs             sabit contextBridge API
  scripts/set-volume.ps1  Core Audio ses seviyesi (sabit betik)
  electron-builder.yml    Windows NSIS kurulum yapılandırması
```

## 13. Testler ve sınırlar

`PROJECT_STATUS.md` tamamlananları ve test edilmeyenleri dürüstçe listeler. Özet:

- ✅ `npm run build` ve `npx tsc --noEmit` başarılı.
- ✅ Masaüstü/mobil layout, modül geçişleri, gerçek Wikipedia araştırması, ayar/hafıza kalıcılığı, **loopback servis + jeton/Origin/Host güvenliği, gerçek CPU/RAM telemetrisi, AI SSE proxy, dosya indeksi arama/izleme, sağ panel daraltma ve canlı metin** headless Chromium ve Node testleriyle doğrulandı.
- ✅ Evren streaming yolu, mock SSE yanıtıyla tarayıcıda doğrulandı: `stream:true`, `reasoning_effort`, delta birleştirme ve TTS kuyruğu. Gerçek Evren API anahtarı bu ortamda yoktu; 401/CORS davranışı gerçek uçta kontrol edildi.
- ✅ Electron `main.cjs`, `preload.cjs`, `indexer.cjs`, `local-server.cjs`, `edge-tts.cjs`, `server/web-server.mjs` sözdizimi doğrulandı.
- ✅ Loopback servis testleri: jeton yok → 401; farklı Origin → 401; `Sec-Fetch-Site: cross-site` jeton → 403; SSRF/credential URL → 400; AI SSE proxy → parça parça 200; statik UI → 200.
- ✅ Render sunucusu testi: `/healthz` 200 (ağ beklemeden); `/api/version` doğru meta veri; geçerli asset `MOG_EXE_URL` → 302; eksik asset → 503; env yok → 503; `/api/unknown` → 404; `..` yolu → 403; `MOG_GITHUB_REPO` → `releases/latest/download/MOG-AI-Setup.exe` türetimi.
- ✅ `npm ci && npm run build` temiz; `.github/workflows/windows-build.yml`, `render.yaml`, `desktop/electron-builder.yml` YAML olarak ayrıştırıldı; `.gitignore` node_modules/dist/release/.env/DB/log dosyalarını dışlıyor.
- ✅ Yerel SSE: `X-MOG-Token` başlıklı `/api/events` bağlantısı; `index-status` olayı UI'de canlı sayıyı güncelledi; jeton URL'de taşınmıyor.
- ✅ Yerel arayüz Playwright testi: `window.mogAPI.transport === "local-http"`, gerçek `/api/stats`, "Yerel servis · bağlı" göstergesi, panel daraltma/açma, indirme modalı masaüstü durumu, 390px'te taşma yok.
- ✅ Dosya indeksi Node testi: `.ssh`, `.env`, `id_rsa`, `node_modules` dışlandı; klasör indekslendi; arama/taşıma/kök dışı ret/canlı izleme/persist doğrulandı.
- ✅ Türkçe uyandırma normalizasyonu: `MOG`, `mok`, `möğ`, `mogaç`, `Moc ...` eşleşti; alakasız cümle eşleşmedi.
- ⚠️ Windows Electron paketi ve kullanıcının gerçek mikrofonu bu Linux sandbox'ta çalıştırılamadı. Yerel servis Node üzerinde uçtan uca test edildi; Windows EXE için GitHub Actions workflow hazır. IPC AI proxy, Edge TTS, uygulama yolları, PowerShell ses betiği, SQLite ve safeStorage Windows'ta saha testi bekliyor.
- ⚠️ Tarayıcıda Evren/Cline benzeri uçlar CORS engeline takılabilir; masaüstü köprüsü bunu çözer.
- ✅ Workflow ile Windows-native EXE üretimi: `electron-builder --win nsis --x64`, PE/size/asar doğrulaması, `SHA256SUMS.txt`, artifact ve GitHub Release adımları tanımlı.
- ✅ Render indirme ucu: `MOG_GITHUB_REPO`/`MOG_EXE_URL` veya `RENDER_GIT_REPO_SLUG` ile 302, yayın yokken/doğrulanamazken 503; sahte dosya yok. Yerel `public/downloads` fallback’i opsiyoneldir. YAML + actionlint temiz.
- ✅ AI proxy origin/rate limit: header’sız istek reddi; aynı origin kabulü; 30 istekten sonra 31 → `429` ve `Retry-After`; mock SSE streaming.
- ✅ Evren AI varsayılanları UI testi: Base URL kilitli `https://evren-llmapi.ssyz.org.tr/v1`, model `deepseek-v4.1-flash`, reasoning alanı devre dışı.
- ✅ Mock OpenAI sağlayıcısıyla: gerçek `/models` listesi, SSE streaming, başarılı sohbet, TTS (cümle bazlı), 401/403/404/429 Türkçe mesajları, `reasoning_effort` gönderilmediği ve anahtarın DOM’da görünmediği doğrulandı.
- ✅ Gerçek Evren AI uç noktasına sahte anahtarla istek: gerçek **401** alındı ve ekranda ayrıntılı “API anahtarı eksik veya geçersiz” mesajı gösterildi.
- ✅ Render `/api/capabilities`, `/api/ai/models`, `/api/ai/stream` proxy testleri: model listesi, parça parça SSE, DNS/HTTPS/SSRF/cross-site reddi; masaüstü yerel servisinde aynı uçlar jeton korumasıyla çalıştı.
- ✅ API anahtarı yanıt/log/DOM’da maskelendi (`Bearer [anahtar gizlendi]`).
- ⚠️ 28.11.2026 itibarıyla anahtarsız ücretsiz bulut LLM uçları güvenilir değil (401/429). Hiçbir sağlayıcı “çalışıyor” gibi gösterilmez; bağlantı testi gerçek sonucu verir.
- ⚠️ Gerçek Evren anahtarı bu ortamda bulunmadığı için başarılı canlı yanıt testi mock sağlayıcıyla yapıldı; kullanıcı kendi anahtarını girdiğinde test ekranı gerçek sonucu gösterecektir.
- ⚠️ Paketlenmiş Electron'da tarayıcı konuşma tanıma kısıtlıdır (yukarıya bakın).
- ⚠️ Edge Neural, Microsoft'un resmî olmayan Edge okuma uç noktasını kullanır; servis değişirse sistem sesine düşer.
