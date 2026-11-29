# MOG AI — Proje Durumu

Son güncelleme: 28.11.2026
Sürüm: 3.0.0 (web + yerel servis) · masaüstü köprüsü v3.0.0 · yayın hattı v3.1

## 3.8 güncellemesi — ICO ve eksik dosya hatalarının kalıcı çözümü

- [x] **`desktop/assets/icon.ico` yeniden üretildi** (MOG logosu; 256/128/64/48/32/16, geçerli `00 00 01 00` başlığı). 32 px önizleme görsel olarak doğrulandı.
- [x] **`desktop/scripts/make-icon.cjs`** eklendi: PNG'yi bağımlılıksız çözer (zlib + PNG filtreleri), çok boyutlu BMP tabanlı ICO üretir, `--verify` ve `--force` destekler. ICO eksik/bozuksa CI'da otomatik üretir.
- [x] **`desktop/scripts/verify-packaging.cjs`** eklendi: tüm zorunlu kaynak/yapılandırma dosyalarını, `files` ve `extraResources` yollarını, `repository`/`version`/`--publish never` ve `publish/channel` alanlarını tek seferde denetler; eksikleri toplu raporlar; ICO'yu gerektiğinde üretir.
- [x] `desktop/package.json`: `prepare:icon`, `verify:packaging` eklendi; `dist:win`/`dist:dir` artık sırasıyla ikon doğrulama + paketleme ön kontrolü + electron-builder çalıştırır.
- [x] `.github/workflows/windows-build.yml`: `Preflight — verify all required files` adımı eklendi; bağımlılıklardan önce kaynak kontrolü ve ICO doğrulama, build sonrasında tam kontrol yapar. 15 adım, YAML + actionlint temiz.
- [x] **Gerçek build:** `npm run dist:win` (Electron Builder 25.1.8 + Wine 8.0, GH_TOKEN yok) → exit 0. `MOG-AI-Setup.exe` **87.016.625 bayt**, PE `MZ`, SHA-256 `5201771251dfb4cfca1e328b03d8b3c580ff5773f90acb6bc70022893428f33d`. Paket içinde `MOG AI.exe`, `app.asar` (main/preload/local-server/indexer/edge-tts), `renderer/index.html`, `assets/icon.png + icon.ico`, `app-update.yml`, `latest.yml` doğrulandı.
- [x] Eksik dosya testi: `indexer.cjs` ve `edge-tts.cjs` geçici olarak kaldırıldığında doğrulayıcı ikisini de **tek çıktıda** listeledi ve exit 1 verdi; geri konunca exit 0.
- [x] Render indirme testi: `/download/windows` 200, 87.016.625 bayt, attachment; indirilen dosyanın SHA-256'sı eşleşti. `/api/version` `available:true`, `/download/windows/sha256` doğru.
- [x] `npm ci` (kök + desktop), `npm run build`, `npx tsc --noEmit`, YAML/actionlint temiz.
- [ ] Kurulum gerçek Windows makinede çalıştırılmadı; depodaki EXE Linux'ta üretildi, SQLite ABI'si nedeniyle JSON hafıza yedeği kullanılır. Windows-native sürüm GitHub Actions çıktısıdır.
- [ ] Kod imzalama sertifikası yok; SmartScreen uyarısı beklenir.

## 3.7 güncellemesi — Uçtan uca EXE build ve yayın doğrulaması

- [x] `desktop/assets/icon.ico` (16–256 px) oluşturuldu; eksik ikon build hatası giderildi.
- [x] `desktop/package.json`: sürüm 3.0.0; `repository`=`https://github.com/simsekemirhan/MOG-AI.git`, homepage/bugs/author; `dist:win` ve `dist:dir` → `--publish never`; postinstall artık fatal değil.
- [x] `desktop/electron-builder.yml`: `npmRebuild: false`, `buildDependenciesFromSource: false`, `asarUnpack` ve `extraResources` (renderer + assets + scripts), `win.icon`, `artifactName=MOG-AI-Setup.exe`, açık `publish` (github / simsekemirhan / MOG-AI / release / channel latest). "Cannot detect repository" ve `null.channel` hataları oluşmuyor.
- [x] `.github/workflows/windows-build.yml` yeniden yazıldı: 14 adım, actionlint/YAML temiz, tüm PowerShell adımları ayrıştırıldı.
  - Etiket kontrolü bilgilendirici, `continue-on-error`, her yolda exit 0.
  - `--publish never`, build adımında `GH_TOKEN` yok.
  - Native komut stderr'i için `$PSNativeCommandUseErrorActionPreference=false`; `GITHUB_OUTPUT` zorunlu.
  - Gerçek doğrulama: PE `MZ`, >40 MB, `MOG AI.exe`, `app.asar`, renderer ve asar içeriği.
  - Publish: etiket yoksa oluştur, varsa çakışmayı yalnızca uyarı olarak işle; Release oluştur/güncelle; EXE + SHA256 yükle; API'den asset doğrula.
- [x] **Gerçek NSIS build:** Electron Builder 25.1.8 + Wine 8.0, `.git` yok, GH_TOKEN yok → exit 0. `public/downloads/MOG-AI-Setup.exe` **87.016.625 bayt**, PE `MZ`, SHA-256 `5201771251dfb4cfca1e328b03d8b3c580ff5773f90acb6bc70022893428f33d`. Paket içinde `MOG AI.exe`, `resources/app.asar` (339 girdi: main/preload/local-server/indexer/edge-tts), `resources/renderer/index.html`, `app-update.yml` (owner/repo/channel) ve `latest.yml` doğrulandı.
- [x] **Render indirme testi:** `/api/version` `available:true`; `/download/windows` 200 + `attachment; filename="MOG-AI-Setup.exe"`, 87.016.625 bayt, indirilen dosyanın SHA-256'sı eşleşti; `/download/windows/sha256` doğru özeti döndürdü; `/healthz` 200.
- [x] Workflow adımları gerçek PowerShell 7.7 ile test edildi: sürüm çözümleme (varsayılan 3.0.0, açık 3.0.0), etiket yok senaryosu exit 0, sürüm/yayıncı doğrulaması (yanlış repo/eksik ikon → exit 1), verify adımı exit 0 ve doğru SHA/size output'ları, publish adımı eksik etiket/Release, mevcut Release ve çakışan etiket senaryolarında exit 0.
- [x] `npm ci`, `npm run build`, `npx tsc --noEmit` temiz.
- [ ] Bu EXE Windows makinede kurulup çalıştırılmadı; Linux'ta üretildi, SQLite ABI'si Linux olduğu için JSON hafıza yedeği devrede. Windows-native SQLite ve kesin Windows çalıştırma testi için GitHub Actions EXE'si kullanılmalı.
- [ ] İmzalama sertifikası yok; SmartScreen uyarısı beklenir.
- [ ] Gerçek GitHub runner ve Release yüklemesi kullanıcı tarafından çalıştırılmalı.

## 3.6 güncellemesi — Electron Builder repository/channel düzeltmesi

- [x] `desktop/package.json`: `repository` (`https://github.com/simsekemirhan/MOG-AI.git`), `homepage`, `bugs` ve `author.url` eklendi. `dist:win`/`dist:dir` komutları `--publish never` ile sabitlendi.
- [x] `desktop/electron-builder.yml`: açık `publish` bloğu (`provider: github`, `owner: simsekemirhan`, `repo: MOG-AI`, `releaseType: release`, `channel: latest`) eklendi. Bu, `Cannot detect repository by .git/config` uyarısını ve `computeChannelNames` içindeki `null.channel` çökmesini giderir.
- [x] `.github/workflows/windows-build.yml`: sürüm uygulama adımı Node ile JSON'u koruyacak şekilde değiştirildi; repository ve publish/channel yapılandırmasını build'den önce doğrulayan adım eklendi; build komutu `--publish never` olarak kaldı; GH_TOKEN korundu; desteklenmeyen `EP_GH_OWNER/EP_GH_REPO` değişkenleri kaldırıldı.
- [x] **Gerçek yerel build doğrulaması:** `desktop/node_modules` + `electron-builder 25.1.8`, Wine 8.0, `GH_TOKEN` tanımlı, `.git` dizini yok. `npx electron-builder --win nsis --x64 --config electron-builder.yml --publish never` → **exit 0**, `release/MOG-AI-Setup.exe` 87.271.609 bayt, PE `MZ`, `renderer/index.html` ve `app.asar` içinde `main.cjs`, `preload.cjs`, `local-server.cjs`, `indexer.cjs`, `edge-tts.cjs` var. Loglarda "Cannot detect repository", "channel" hatası veya publish girişimi yok.
- [x] `app-update.yml`: `owner: simsekemirhan`, `repo: MOG-AI`, `provider: github`, `releaseType: release`, `channel: latest`. `latest.yml` üretildi; `--publish never` sayesinde yükleme yapılmadı.
- [x] SHA-256 üretimi doğrulandı (yerel örnek: `180e897cf02d23c12a7fa1d7b04ec8c007493190d629e768589f37771d1e2da7`); workflow doğrulama adımı PE, boyut, asar ve renderer kontrollerini yapıyor.
- [x] Yayınlama tek kanaldan: GitHub Actions `Publish GitHub Release` adımı `gh release upload --clobber` ile EXE ve SHA256SUMS yükler; etiket yoksa oluşturur, Release yoksa yaratır.
- [x] YAML parse + actionlint temiz; gerçek PowerShell 7.7 ile sürüm/yayıncı doğrulama adımı test edildi (doğru repo → exit 0, yanlış repo → exit 1).
- [ ] EXE imzalama sertifikası yok; SmartScreen uyarısı beklenir.
- [ ] Gerçek Windows runner'da workflow çalıştırması ve GitHub Release asset doğrulaması kullanıcı tarafından yapılmalı.

## 3.5 güncellemesi — “Check release tag safety” exit code düzeltmesi

- **Kök neden:** `git rev-list -n 1 refs/tags/<tag>` etiket yokken stderr’e hata yazıp `128` ile çıkıyordu. GitHub’ın `pwsh` sarmalayıcısı adımı `$LASTEXITCODE` ile bitirdiği için iş mantığı doğru olsa da adım başarısız sayılıyordu.
- **Düzeltme:** Varlık kontrolü stderr üretmeyen ve etiket yokken `0` dönen `git tag --list` ile yapılıyor. `rev-list` yalnızca etiket varsa çağrılıyor. Etiket yokluğu normal akış; başarılı yol `$global:LASTEXITCODE = 0` + `exit 0`. Etiket varsa ve SHA farklıysa güvenlik kontrolü aynen `throw` ediyor.
- `Publish GitHub Release` adımı da aynı şekilde stderr’e duyarlı probe’lardan arındırıldı: `gh api` 404’ü beklenen akış, `$ErrorActionPreference = Continue`, her `git`/`gh` çağrısından hemen sonra açık `$LASTEXITCODE` denetimi ve başarıda `exit 0`. Etiket yoksa tested commit’te oluşturulup push edilir; Release yoksa yaratılır; asset `--clobber` ile yüklenir; `--latest` yapılır.
- Build adımları sağlamlaştırıldı: `npm ci`, `npm run build`, `electron-builder` çıkış kodları açıkça denetleniyor (`$LASTEXITCODE`), başarıda sıfırlanıyor.
- **Test:** PowerShell 7.7 ile runner sarmalayıcısı taklit edilerek dört senaryo: etiket yok → 0, aynı commit → 0, çakışan etiket → 1; publish sırasıyla etiket+Release yokken create/push/upload/edit → 0, yeniden çalıştırmada upload/edit → 0, çakışan etikette `gh` çağrısı yapılmadan → 1. Sürüm çözümleme: branch/3.0.0, manuel v3.0.1 + publish=false, tag v3.0.2, geçersiz sürüm → 1.
- YAML parse ve actionlint temiz; `npm run build` ve `npx tsc --noEmit` başarılı. Gerçek Windows runner’da EXE üretimi kullanıcı tarafından çalıştırılmalı.

## 3.4 güncellemesi — Tek workflow ile Windows build & GitHub Release

- [x] İstenen dosya oluşturuldu: **`.github/workflows/windows-build.yml`** (workflow adı: **Windows Build & Release**). Eski/çift tetiklemeli `build-windows.yml` kaldırıldı.
- [x] Tetikleyiciler: `workflow_dispatch` (opsiyonel `version`, `publish` boolean) ve `v*` etiket push’u. `contents: write`, eşzamanlılık kilidi, 45 dk timeout.
- [x] Node 22 + iki lockfile cache; sürüm önceliği: manuel input → tag → `desktop/package.json`; `^\d+\.\d+\.\d+$` doğrulaması.
- [x] Build: `npm ci && npm run build` → renderer boyut kontrolü → `dist/downloads` temizliği (eski gömülü EXE uygulamaya girmesin) → `desktop npm ci --ignore-scripts` → `electron-builder install-app-deps` (non-fatal: SQLite başarısız olsa da JSON fallback ile kurulum üretilir) → `electron-builder --win nsis --x64`.
- [x] Doğrulama: `MOG-AI-Setup.exe` boyutu (>20 MB), PE `MZ` başlığı, `resources/renderer/index.html`, `app.asar` (>100 KB), SHA-256 + `SHA256SUMS.txt`.
- [x] Artifact: `MOG-AI-Setup-windows-x64` (30 gün).
- [x] Release: tag yoksa tested commit üzerinde oluşturup push eder; aynı tag farklı commit’teyse **bilinçli durur**; `gh release create --verify-tag --generate-notes`, `upload --clobber`, `edit --draft=false --latest`.
- [x] Run Summary: sürüm, tag, SHA-256, indirme URL’si ve Render `MOG_GITHUB_REPO` değeri.
- [x] `desktop/package.json` içindeki sahte `repository` URL’si kaldırıldı; `electron-builder.yml`’de publish bloğu yok, `--publish never` kullanılıyor.
- [x] YAML ayrıştırma testi geçti; 13 adım ve kullanılan action’lar doğrulandı. Root `npm ci`/`npm run build`, desktop lockfile `npm ci --dry-run` başarılı.
- [ ] Workflow’un gerçek GitHub runner’da çalıştırılması ve Release asset’inin oluşması kullanıcı tarafından yapılmalı (bu ortamda GitHub runner yok).
- [ ] EXE imzalama sertifikası yok; SmartScreen uyarısı beklenir.

## 3.3 güncellemesi — Gerçek EXE, güvenli AI proxy ve zorunlu dağıtım

- [x] Windows x64 NSIS paketleme yapılandırması doğrulandı; **kanonik `MOG-AI-Setup.exe` artık GitHub Actions tarafından üretilir.** Önceki oturumda yerel olarak derlenen 84 MB EXE bu çalışma ortamında korunmadı ve depoya commit edilmedi. İndirme için workflow çalıştırılmalı ve Render’a `MOG_GITHUB_REPO` girilmelidir.
- [x] Workflow her build için SHA-256 üretir (`SHA256SUMS.txt`, Release asset’i). Yerel installer varsa `/download/windows/sha256` bu dosyayı sunar; yoksa uç nokta 404 döner.
- [x] Render sunucusu, yapılandırılmış GitHub/CDN sürümünü önce doğrular; erişilemezse depoda yerel installer varsa onu akıtır. **İlk Release’ten sonra `MOG_GITHUB_REPO` zorunludur**; yoksa `/api/version` `available:false` ve `/download/windows` açıklayıcı 503 döner. Sahte indirme üretilmez.
- [x] GitHub Actions: Windows runner, sürüm etiketli Release, `SHA256SUMS`, artifact; CI için Windows-native SQLite.
- [x] AI proxy: aynı origin zorunlu (`Origin` header’sız reddedilir), IP/örnek başına dakikada 30 istek, 4 eşzamanlı akış, 1,5 MB gövde, `Retry-After`; X-Forwarded-For’a güvenilmez.
- [x] Evren AI: otomatik Base URL/model, `/models`, streaming, 401/403/404/429 DNS/SSRF mesajları, reasoning otomatik çıkarımı; model + stream proxy Render ve masaüstünde main process üzerinden.
- [x] Anahtar güvenliği: DOM/URL/log redaksiyonu, masaüstünde `safeStorage`, sadece `rememberKey` açıksa kalıcı.
- [x] `npm ci`, `npm run build`, `npx tsc --noEmit`, tüm Node `--check` temiz.
- [ ] Bu depodaki EXE Linux’ta üretildiği için Windows-native `better-sqlite3` yok; JSON hafıza fallback’i devrede. Windows-native SQLite ve imza için GitHub Actions EXE’si gerekir.
- [ ] Kurulumun gerçek Windows makinesinde SmartScreen sonrası çalıştırılması kullanıcı tarafından doğrulanmalı.

## 3.2 güncellemesi — Evren AI bağlantı düzeltmesi

- [x] Evren AI seçildiğinde Base URL `https://evren-llmapi.ssyz.org.tr/v1` ve model `deepseek-v4.1-flash` otomatik, salt-okunur; yalnızca API anahtarı girilir. Eski localStorage kayıtları da Evren için doğru adrese normalize edilir.
- [x] OpenAI uyumlu `/chat/completions` + gerçek `GET /models` model keşfi; modeller datalist ve seçilebilir çipler olarak gösterilir.
- [x] `reasoning_effort` Evren’de desteklenmediği için istek gövdesine eklenmez; UI parametreyi “otomatik ayıklanır” olarak devre dışı gösterir.
- [x] 4 kademeli istek adayı: tam → `max_completion_tokens` → sade → `stream:false`; 400/422 parametre hatalarında otomatik sadeleştirme.
- [x] CORS çözümü: Render’da `/api/ai/models` ve `/api/ai/stream` same-origin proxy; masaüstünde `mog:ai-models`, `mog:ai-stream` ve yerel servis uçları. Anahtar URL/DOM/loglarda değil; hata mesajlarında `Bearer [anahtar gizlendi]` redaksiyonu.
- [x] Proxy güvenliği: cross-site reddi, yalnızca https (yerel mock için opsiyonel loopback), DNS rebinding/özel ağ SSRF reddi, boyut sınırı, 75 sn streaming / 45 sn test zaman aşımı.
- [x] 401/403/404/429/DNS/ağ için ayrı, eyleme dönük Türkçe mesajlar; `terms_not_accepted` özel yönlendirmesi; kimlik/endpoint/modeller/streaming kontrolleri ayrı gösterilir.
- [x] Yalnızca anahtar girildiğinde veya alan kaybedildiğinde model isteği; her tuş vuruşunda istek yok.
- [x] Testler: mock sağlayıcı ile models + streaming + chat + TTS; gerçek Evren uç noktasına sahte anahtar → gerçek 401; Render proxy ve masaüstü köprü uçları; redaksiyon.
- [ ] Gerçek kullanıcı anahtarıyla canlı başarı testi kullanıcı tarafından yapılmalı (anahtar bu ortamda yok).

## 3.1 güncellemesi — Windows dağıtımı, gerçek ses spektrumu

### EXE, GitHub Releases ve Render
- [x] NSIS çıktı adı sabit **MOG-AI-Setup.exe** (x64, tek kullanıcı, masaüstü/Başlat kısayolu, `runAfterFinish`).
- [x] GitHub Actions: Node 22 → `npm ci && npm run build` → `desktop npm install` → `electron-builder --win nsis` → boyut ve SHA-256 doğrulaması → artifact + **GitHub Release** (`desktop/package.json` sürümüyle etiket).
- [x] `MOG_GITHUB_REPO=<owner>/<repo>` ile Render `.../releases/latest/download/MOG-AI-Setup.exe` adresini otomatik türetir; `MOG_EXE_URL` alternatifi korunur.
- [x] `/download/windows` ve `/api/version` **dosyanın gerçekten var olduğunu** doğrular (HEAD / 1-byte Range). Eksikse açıklayıcı 503; sahte bağlantı yok.
- [x] `MOG_GITHUB_REPO` boşsa ve `MOG_EXE_URL` yoksa UI "kurulum bağlı değil" der.
- [x] `.gitignore` (node_modules, dist, release, .env, secrets, db, log, OS) ve `.env.example` (PORT, MOG_EXE_URL, MOG_GITHUB_REPO, MOG_RELEASES_URL, VITE fallback, MOG_LOCAL_PORT, MOG_ALLOWED_ORIGINS).
- [x] `render.yaml`: Node web service, `npm ci && npm run build`, `node server/web-server.mjs`, `/healthz`, PORT otomatik.
- [x] Render sunucusu Node testi: geçerli asset → 200 doğrulama + 302; eksik asset → 503; env yok → 503; `/api/unknown` → 404; `..` yolu → 403.
- [ ] Gerçek GitHub push ve Render deploy (hesap gerektirir).
- [ ] Gerçek Windows runner'da EXE üretimi (workflow hazır; bu sandbox Linux).

### Ses ve görsel efektler
- [x] `SpectrumBands` modeli: 24 log-spaced bin + low/mid/high + level + word pulse + source.
- [x] Mikrofon: 1024 FFT, gerçek `getByteFrequencyData` → küre halkası, parçacık titreşimi, filament ve flux.
- [x] MOG konuşurken gerçek TTS sesi `MediaElementAudioSourceNode` + `AnalyserNode` ile çözümlenir (Edge/ElevenLabs MP3).
- [x] Sistem TTS'inde `onboundary` kelime zamanlaması gerçek darbe üretir (ses dalgası görselleştirmesi).
- [x] Dinleme → düşünme → konuşma geçişleri yumuşatıldı; düşünmede ters dönen segmentli HUD yayları, konuşmada pulse yayları.
- [x] Enerji küresine spektrum yüzüğü + aynalı dalga yayı eklendi; performans modu parçacık/nöral ağı azaltır.
- [x] Edge nöral seste `rate`/`pitch` UI değerleri SSML'e eşlendi (tok erkek, daha yavaş/tok ton).
- [x] Chrome bağlamsal ifade ipuçları (`SpeechRecognitionPhrase`) MOG ve uygulama adları için eklendi; desteklemeyen motorlarda `phrases-not-supported` sessizce yutulur.
- [x] Windows'ta varsayılan TTS motoru Edge Neural; tarayıcıda kurulu en iyi sistem sesi.
- [x] `npm ci && npm run build`, `npx tsc --noEmit` ve tüm Node `--check` testleri temiz; Playwright ile canlı dinleme/panel/indirme modalı ve gerçek CPU/RAM doğrulandı.
- [x] SSE, jetonu URL yerine `X-MOG-Token` başlığıyla taşır; yerel indeks değişiklikleri UI'ye canlı yayınlanır.
- [x] Windows `.ico` uygulama simgesi (16–256 px) üretildi ve NSIS yapılandırmasına bağlandı.
- [x] `.gitignore`, `.env.example`, `render.yaml`, GitHub Actions ve `electron-builder.yml` YAML/ignore testlerinden geçti; depoda gerçek API anahtarı bulunmuyor.
- [x] Installer çözümleme testi: geçerli asset → 302, eksik asset → 503, env yok → 503; `/healthz` ağ beklemez.
- [ ] Gerçek GitHub Actions Windows build çıktısı ve imzalama bu ortamda üretilemez.

### Açık kalanlar
- Gerçek Windows mikrofonu, Chrome Web Speech bulut motoru ve Edge Neural servisi bu ortamda test edilemez.
- İmzalı EXE ve SmartScreen itibarı kullanıcı sertifikası gerektirir.
- Arka plan ses penceresi tarayıcı sekmesiyle aynı anda kullanılmamalı (çift mikrofon oturumu).

## 3.0 güncellemesi — Render yayını, EXE indirme, tarayıcı + loopback servis

### Yayınlama ve dağıtım
- [x] `render.yaml` (Node web service): `npm ci && npm run build` → `node server/web-server.mjs`, `/healthz`.
- [x] `server/web-server.mjs`: tek dosyalık UI, CSP ve güvenlik başlıkları, `/api/version`.
- [x] `MOG_EXE_URL` tanımlıysa `/download/windows` gerçek EXE'ye 302; tanımlı değilse **sahte dosya üretmeden** dürüst 503 ve sürümler bağlantısı.
- [x] Sağ üstte **Windows** indirme düğmesi, boş sohbet ekranında indirme kartı, Ayarlar'da indirme CTA'sı ve indirme modalı (masaüstünde "zaten çalışıyor" durumu).
- [x] GitHub Actions: Windows runner → NSIS EXE artifact; tag'de GitHub Release'e otomatik ekleme. `MOG_EXE_URL` bu asset URL'sine bağlanır.
- [ ] Gerçek Render hesabında deploy ve gerçek EXE asset URL'siyle indirme testi (hesap/anahtar bu ortamda yok).

### Yerel servis ve masaüstü
- [x] `desktop/local-server.cjs`: 127.0.0.1'e bağlı HTTP servisi, UI'yi sunar; jetonu servis edilen HTML'e enjekte eder, `/api/token` ağdan jeton vermez.
- [x] Her çalışmada rastgele jeton; `/api/health` dışında `X-MOG-Token` zorunlu. Jeton yalnızca yerel HTML'e enjekte edilir; URL'de görünmez. Farklı Origin ve cross-site istekler reddedilir. CORS verilmez. Host doğrulaması.
- [x] AI SSE proxy: https/loopback http dışı, kullanıcı adı/parola içeren URL, özel ağ ve yönlendirmeler reddedilir. Yerel mock sağlayıcıyla parça parça akış test edildi.
- [x] Gerçek sistem telemetrisi, uygulama açma, ses, klasör açma, Edge TTS, SQLite hafıza, secret kasası, dosya indeksi aynı servis üzerinden.
- [x] Electron açılışta varsayılan tarayıcıyı yerel URL ile açar (jeton HTML'e enjekte edilir, URL'de taşınmaz); yerel pencere yalnızca yedek.
- [x] Tepsi: MOG'u aç, mikrofon aç/kapat, arka plan sesli dinleme, otomatik başlatma, her zaman üstte, ayarlar, çıkış. Tek örnek kilidi.
- [x] Arka plan ses penceresi: gizli BrowserWindow, mikrofon izni yalnızca yerel kökene, `backgroundThrottling:false`.
- [x] Sağ panel kapat/aç (üst düğme + `Ctrl+B`) ve tercih kalıcılığı; kapalıyken MOG rayında mikrofon/servis durumu.
- [x] Anlık konuşma metni: interim sonuç hem sohbet girişinde hem enerji küresi altında gösterilir.
- [x] Türkçe normalizasyon: uyandırma varyantları + sık uygulama adları + "aç/aş" düzeltmeleri; TTS için sayı/birim/kısaltma okunuşları.
- [ ] Windows'ta gerçek tarayıcı + mikrofon + EXE saha testi; bu Linux sandbox'ta gerçek mikrofon/Windows API yok.
- [ ] Uzun süreli arka plan dinleme dayanıklılığı (Chrome Web Speech servis kesintileri).

## 2.7 güncellemesi — Türkçe ses algılama, yerel indeks ve Windows entegrasyonu

### 1. Ses algılama ve aktivasyon
- [x] Türkçe uyandırma normalizasyonu: aksan/ı/i dönüşümü, noktalama temizliği, `mok/mag/mug/moc/moh/möğ/mogaç` gibi yaygın tanıma hataları, “hey/merhaba MOG” önekleri, yapışık komut (`mogaç` → `aç`).
- [x] Kısmi (interim) tanımada uyandırma: final sonucu beklemeden oturum açılır; kısa onay çınlaması.
- [x] Butonsuz eller serbest başlatma (varsayılan açık): izinliyse açılışta otomatik dinler. Manuel kapatma sonrası kendiliğinden tekrar açılmaz.
- [x] Oturum 300 saniye hareketsizliğe kadar sürer; konuşma boyunca uyandırma sözcüğü gerekmez.
- [x] Ortam gürültüsü kalibrasyonu (0,7 sn), `max(taban, gürültü×1.9)` konuşma eşiği, ayarlanabilir hassasiyet ve canlı seviye/eşik metresi.
- [x] Yankı önleme / gürültü bastırma ve auto gain ayarları; kendi çıktısıyla kelime örtüşmesi yüksek tanımalar komut sayılmaz. “dur/sus/kes” ve doğal barge-in korunuyor.
- [x] Türkçe konuşmada sık görülen “aç → aş/as” hatası açık komutlarda düzeltilir.
- [ ] Gerçek Türkçe mikrofonla saha testi ve tanıma motoru doğruluğunun ölçülmesi (bu ortamda mikrofon yok).
- [ ] Electron'da Web Speech servisinin kısıtlı olması nedeniyle yerel Whisper köprüsü hâlâ yol haritasında.

### 2. Yerel dosya indeksi ve bilgisayar kontrolü
- [x] `desktop/indexer.cjs`: yalnızca meta veri (ad, yol, tür, uzantı). **Dosya içeriği hiç okunmaz.**
- [x] İzinli kök yönetimi: varsayılan kullanıcı klasörleri önerilir; Ayarlar'dan klasör seçici veya mutlak yol ile ekleme/kaldırma.
- [x] Değiştirilemez güvenlik dışlamaları: Windows, System32, Program Files, ProgramData, AppData, `.ssh`, `.git`, `.svn`, `node_modules`, `secrets/credentials/passwords`, `id_rsa`, `.env`, `*.pem/key/pfx/kdbx`, tarayıcı çerez/şifre depoları, `wallet.dat`.
- [x] Tarama sınırları: derinlik 16, 90 sn, yapılandırılabilir maksimum dosya (2.000–60.000; varsayılan 20.000). İptal edilebilir.
- [x] `fs.watch` recursive ile izinli köklerde yeni/silinen/yeniden adlandırılan dosyalar ~0,9 sn içinde otomatik indekse eklenir/çıkarılır.
- [x] Dosya adı/yol üzerinde Türkçe normalizasyonlu skorlu arama; tür filtresi (`file:`, `folder:`, `app:`).
- [x] Sesli komutlar: “rapor.pdf dosyasını aç”, “projeler klasörünü aç”, “bütçe nerede”, “dosya ara: sunum”, “indeksi tara”. Çoklu eşleşmede Dosyalar modülüne yönlendirir.
- [x] Açma/gösterme `shell.openPath` / `shell.showItemInFolder`; izinli kök dışındaki yollar reddedilir.
- [x] **Silme** (geri dönüşüm kutusuna) ve **taşıma** yalnızca onay modalından sonra. Sembolik bağlantı, hassas ad, kök klasörün kendisi ve kök dışı hedef reddedilir.
- [x] İndeks diske `userData/mog-local-index.json` olarak atomik yazılır; uygulama yeniden açıldığında yüklenir.
- [x] Hiçbir dosya yolu, dosya adı veya içerik harici bir API'ye gönderilmez.
- [x] Yerel Node testi: hassas dosyalar (id_rsa, .env, node_modules) indekse girmedi; klasörler indekslendi; arama/taşıma/kök dışı reddetme/otomatik izleme/persist doğrulandı.
- [ ] Gerçek Windows profilinde milyonlarca dosyayla performans ölçümü (v3.0'da da açık).
- [ ] Özel disk kökü (`D:\`) seçiminin Windows'ta saha doğrulaması.

### 3. Windows uygulaması
- [x] Tek örnek kilidi, tepsi, masaüstü/Başlat menüsü kısayolları (NSIS), tepside çalışma, `--hidden` ile açılışta gizli başlatma.
- [x] **Windows açılışında başlat:** Ayarlar ve tepsi menüsünde; `app.setLoginItemSettings({ openAtLogin, openAsHidden, args:["--hidden"] })`.
- [x] Pencere gizliyken sesli aktivasyon: `backgroundThrottling:false`; mikrofon düğmesi/`Ctrl+Shift+M` ile kapatılabilir.
- [x] GitHub Actions Windows runner + NSIS workflow (`.github/workflows/windows-build.yml`) ile terminal/VS Code gerektirmeyen kurulum üretimi.
- [x] Performans modu: parçacık/nöral ağ/scanline azaltma, ~30 FPS sınırı, gizliyken 10 sn yerine 45 sn telemetri.
- [x] IPC güvenliği korundu: tüm yeni indeks/otomatik başlatma kanalları sender doğrulaması ve tipli callbacks ile çalışır; serbest komut yok.
- [ ] EXE'nin gerçek Windows 10/11'de bu ortamda paketlenip çalıştırılması (Linux sandbox; workflow Windows runner kullanır).
- [ ] Kod imzalama ve SmartScreen itibarı.

### Doğrulama (2.7 oturumu, geçmiş)
- `npx tsc --noEmit` → temiz.
- `npm run build` → başarılı (tarihsel 2.7 kontrolü; güncel 3.0 bundle aşağıda).
- `node --check desktop/{main,preload,indexer}.cjs` → temiz.
- Indexer birim testi → hassas dışlama, klasör indeksi, arama, izinli kök dışı ret, canlı izleme, taşıma ve persist doğrulandı.
- Headless Chromium (1440×900 ve 390×844) → 6 sekme taşmasız, Dosyalar modülü tarayıcıda dürüst “masaüstü gerekli” durumunu gösteriyor, yeni Ayarlar bölümleri açılıyor, konsol hatası yok.

## 2.7 güncellemesi — Evren AI, streaming, nöral ses, premium HUD

- [x] **Evren AI sağlayıcısı** eklendi: `https://evren-llmapi.ssyz.org.tr/v1`, varsayılan `deepseek-v4.1-flash`, `evren_llm_` Bearer anahtarı.
- [x] Cline benzeri OpenAI Compatible alanları: Base URL, API Key, Model ID, **Custom Headers** (ekle/sil), **Reasoning Effort** (`none/low/medium/high`).
- [x] **Streaming SSE** istemcisi: `stream:true`, parça birleştirme, ilk-token ölçümü, `[DONE]`, `reasoning_content`, boş yanıt ve kesme yönetimi.
- [x] Bağlantı testi artık gerçek **streaming** isteği atar; ilk token ms değerini gösterir.
- [x] Evren `403 terms_not_accepted` özel mesajı; koşulları kullanıcının kendisi kabul etmesi gerektiği açıkça yazılır. Otomatik kabul yok.
- [x] **Electron AI proxy** (`mog:ai-stream` / `mog:ai-event` / `mog:ai-cancel`): CORS engelini aşar, streaming parçalarını IPC ile renderer'a taşır, 75 sn iptal ve sender doğrulaması yapar.
- [x] **Nöral ses motorları:** Sistem (doğal erkek önceliği), **Edge Neural** (`tr-TR-AhmetNeural`) ve **ElevenLabs** (çok dilli, Adam varsayılan).
- [x] Edge Neural, Electron ana sürecinde Microsoft Edge read-aloud WebSocket protokolüyle MP3 üretir; `ws` bağımlılığı eklendi, hata durumunda sistem sesine düşer.
- [x] ElevenLabs direct streaming synth, ses önizleme, motor/ses/ID seçimi, güvenli anahtar saklama (desktop).
- [x] TTS kuyruğu: streaming cümleleri tamamlandıkça okuma, kesme, yankı filtresi, 120 sn doğal oturum, barge-in iyileştirmesi.
- [x] Tasarım: HUD tik kadranı, yörüngeler, nöral parçacık bağlantıları, holografik zemin ızgarası, scanline, panel geçiş animasyonları, daha okunur tipografi ve sadeleştirilmiş metinler.
- [x] Custom header değerleri “anahtarı hatırla” kapalıysa yalnızca `sessionStorage`'da tutulur; kalıcı ayar dosyasına yazılmaz.
- [x] Sürüm etiketleri 2.7.0, README/status güncellendi, `npx tsc --noEmit` + `npm run build` başarılı.
- [x] Headless Chromium doğrulaması: Evren varsayılan Base URL/Model, `stream:true`, `Bearer` anahtarı, SSE delta birleştirme, bağlantı testi, custom header kaydı, Edge/ElevenLabs seçimleri, 1440px ve 390px'te yatay taşma yok.
- [ ] Gerçek Evren anahtarıyla canlı uçtan uca test (anahtar yok).
- [ ] Windows'ta IPC AI proxy ve Edge Neural ses sentezinin saha testi.
- [ ] ElevenLabs anahtarıyla gerçek ses kalitesi ve CORS testi.
- [ ] Windows'ta yeni tasarımın 1080p/1440p/4K ve yüksek DPI doğrulaması.

## Aşama 1 — Masaüstü altyapısı ve tasarım

- [x] Mevcut React + Vite + TypeScript iskeleti korunarak siyah–kırmızı JARVIS sağ panel arayüzü kuruldu.
- [x] Canvas ile parçacıklı enerji küresi; gerçek mikrofon RMS seviyesine (`AnalyserNode`) ve TTS/konuşma durumuna bağlandı.
- [x] Sahte sistem göstergeleri kaldırıldı. Tarayıcıda yalnızca gerçek `hardwareConcurrency`, `deviceMemory`, ağ durumu gösterilir; CPU/RAM/disk yüzdesi üretilmez.
- [x] Animasyon önizleme / dekoratif buton yok; tüm düğmeler bir servise veya gerçek eyleme bağlı.
- [x] “Her zaman üstte” düğmesi ayarı kaydeder ve masaüstünde `setAlwaysOnTop` çağırır (köprü varsa).
- [x] Electron ana süreci yazıldı: sağ tarafa konumlandırma, tepsi menüsü, arka planda çalışma, global kısayollar, tek pencere.
- [x] Responsive: mobilde yalnızca sağ panel; geniş ekranlarda masaüstü sahnesi + panel.
- [ ] Windows'ta masaüstü penceresinin görsel doğrulaması (bu ortamda Windows yok).
- [ ] İmzalı EXE ve otomatik güncelleme (kod imzalama sertifikası gerekli).

## Aşama 2 — Yapay zekâ ve sesli iletişim

- [x] OpenAI uyumlu istemci: DeepSeek, OpenAI, Pollinations, Airforce, Ollama ve özel Base URL/model/anahtar.
- [x] Ayarlardan Base URL, model, API anahtarı, sıcaklık; gerçek bağlantı testi (latency + gerçek hata).
- [x] Mikrofon izni ve Web Speech API tanıma; TR (`tr-TR`) ve EN (`en-US`).
- [x] “MOG” uyandırma sözcüğü, 90 saniyelik sürekli oturum, sözcüğü tekrar söylemeden sohbet.
- [x] Konuşma sırasında kendi çıktısını tanımama: token örtüşmesi + açık “dur/sus/kes” algılama.
- [x] Sistem sesleriyle TTS, ses seçimi, hız/ton, konuşmayı kesme.
- [x] Sesli/yazılı iletişim aynı sohbet akışında.
- [x] Yerel araç motoru: saat, tarih, kimlik, yetenekler, sistem özeti, ses komutu, uygulama/adres/klasör açma, araştırma.
- [ ] Ollama + Electron CORS kombinasyonunun Windows'ta doğrulanması (`OLLAMA_ORIGINS` README'de).
- [ ] Paketlenmiş Electron'da Web Speech tanıma: resmî Electron dağıtımı Google servis anahtarı içermediğinden genellikle çalışmaz. Yerel Whisper/Faster-Whisper köprüsü planlanıyor.

## Aşama 3 — Bilgisayar kontrolü ve internet araştırması

- [x] İzinli uygulama kataloğu: Discord, Steam, Valorant, Spotify, VS Code, Chrome, Dosya Gezgini, Hesap Makinesi.
- [x] Sohbetten ve Kontrol modülünden uygulama başlatma; tarayıcıda web sürümüne düşme ve dürüst hata mesajı.
- [x] HTTP/HTTPS adres doğrulaması; klasör yolu doğrulaması ve onay modalı; ses seviyesi onayı.
- [x] Electron ana sürecinde sabit yürütülebilir yolları, sabit argümanlar, tekrar başlatma kilidi; serbest terminal/exec yok.
- [x] Gerçek CPU (os.cpus örnekleme), RAM (os total/free) ve disk (fs.statfs) ölçümü; 8 saniyede yenileme.
- [x] Sistem sesi için sabit PowerShell/Core Audio betiği (`desktop/scripts/set-volume.ps1`).
- [x] Gerçek Wikipedia API + Hacker News Algolia araştırması, alaka filtresi, kaynak kartları, sesli dinleme.
- [x] CORS testi (28.11.2026): Wikipedia 200; Pollinations anahtarsız 401; Airforce anahtarsız 401/429. Sağlayıcılar olduğundan farklı gösterilmiyor.
- [x] Kaynak bulunamazsa kaynak uydurulmuyor; “doğrudan kaynak pasajı” olduğu belirtiliyor.
- [ ] Windows'ta uygulama yolları, ses betiği ve disk ölçümünün saha testi.
- [ ] Google/Bing gibi daha geniş arama API'leri için isteğe bağlı anahtar entegrasyonu (şu an yok, sahte arama yok).

## Aşama 4 — Hafıza ve kişiselleştirme

- [x] Web: kalıcı konuşma/tercih/anı deposu; 80 anı ve 100 mesaj sınırı.
- [x] Masaüstü: SQLite (`better-sqlite3`) — `memories`, `messages` tabloları; WAL; transaction ile yazma.
- [x] Otomatik anı çıkarımı + hassas veri filtresi; API anahtarı hafızaya alınmaz.
- [x] Ayarlar: kişiselleştirme adı, dil, ses, hız, ton, uyandırma sözcüğü, sürekli sohbet, hafıza, internet araştırması, her zaman üstte.
- [x] API anahtarı: masaüstünde `safeStorage`/DPAPI; webde yalnızca oturum (varsayılan) veya cihazda hatırlama.
- [x] Hafızayı tek tek silme, sabitleme, JSON dışa aktarma (anahtarlar hariç), tümünü temizleme, tüm verileri sıfırlama.
- [x] Ses kayıtları hiçbir yere yazılmıyor; mikrofon kapatılabiliyor.
- [ ] `safeStorage` ve SQLite'ın gerçek Windows kullanıcı profilinde doğrulanması.

## Aşama 5 — Optimizasyon, final ve dokümantasyon

- [x] Tek Vite bundle; Canvas animasyonu tek `requestAnimationFrame` döngüsü; sekme gizliyken mikrofon akışı/kaynaklar serbest bırakılıyor.
- [x] Servis göstergeleri gerçek durumlara bağlı: sağlayıcı yapılandırması, mikrofon, ses motoru, hafıza, internet, masaüstü köprüsü.
- [x] Eksik yapılandırma, ağ hatası, 401/403/404/429, boş yanıt ve zaman aşımı için Türkçe kullanıcı mesajları.
- [x] Türkçe README: kurulum, API ayarları, çalıştırma komutları, güvenlik ve bilinen sınırlar.
- [x] Windows NSIS yapılandırması (`desktop/electron-builder.yml`), tepsi ikonu ve uygulama ikonu.
- [x] `npm run build` başarılı.
- [x] Headless Chromium QA: 1440×900 ve 390×844 layout; modül geçişleri; saat komutu; Wikipedia araştırması (4 gerçek kaynak); ayarlar; hafıza; kontrol ekranları.
- [ ] Windows 10/11 üzerinde gerçek EXE paketleme, tepsi, global kısayol, IPC ve ses testleri.
- [ ] Kod imzalama ve otomatik güncelleme kanalı.

## Bilinen gerçek sınırlar (tamamlanmış gibi gösterilmemeli)

1. Bu geliştirme ortamı Linux'tur; **Electron/Windows davranışı çalıştırılarak doğrulanmadı**. Köprü, AI proxy, Edge TTS, SQLite ve safeStorage kodu gerçek API'lerle yazıldı, ancak saha testi gerekiyor.
7. Evren AI gateway'i tarayıcıdan CORS başlığı döndürmeyebilir; web önizlemede doğrudan bağlantı engellenirse Electron köprüsü gerekir.
2. Tarayıcı tabanlı konuşma tanıma (Web Speech) internet ve tarayıcı desteği gerektirir; Firefox desteklemez. Electron'da resmî dağıtım kısıtlıdır.
3. Ücretsiz bulut LLM uçları zamanla anahtar/CAPTCHA/turnstile isteyebilir. 28.11.2026 testlerinde anahtarsız çağrılar başarısız oldu. Ayarlardaki gerçek bağlantı testi güncel durumu gösterir.
4. İnternet araştırması yalnızca açık, CORS destekli Wikipedia ve Hacker News kaynaklarını kullanır; genel web araması sağlayıcı anahtarı olmadan yapılmaz.
5. Windows ses seviyesi betiği ve uygulama yolları statiktir; kurulum yolları farklıysa hata mesajı döner.
6. Üretilen EXE imzasızdır; SmartScreen uyarısı beklenir.

## Sonraki oturum için öneri sırası

1. Windows'ta `cd desktop && npm install && npm run start:dev` ile uçtan uca IPC testi; hata günlüklerini düzelt.
2. `npm run dist:win` ile EXE üret, tepsi/kısayol/SQLite/safeStorage doğrula.
3. Yerel konuşma için `whisper.cpp` veya `faster-whisper` yan süreç köprüsü ekle; Web Speech'e bağımlılığı azalt.
4. İsteğe bağlı geniş arama sağlayıcısı (Tavily/Brave/Serper anahtarı ile) ve kaynak önbelleği ekle.
5. İmzalı sürüm + otomatik güncelleme (electron-updater).

## Doğrulama (3.0 oturumu)

- `npx tsc --noEmit` → temiz; `npm run build` → başarılı (571 kB tek dosya UI).
- `node --check desktop/{main,preload,indexer,local-server,edge-tts}.cjs` ve `server/web-server.mjs` → temiz.
- Loopback servisi (Node 22, port 47922): jeton yok → 401; farklı Origin → 401; `Sec-Fetch-Site: cross-site` jetonu → 403; Host `evil.example` → 421; SSRF/credential içeren AI URL → 400; yerel mock OpenAI SSE → 200 ve 4 delta + done; `/api/version` doğru meta veri; statik UI CSP ile 200.
- Render sunucusu: `/healthz` 200; `MOG_EXE_URL` tanımlıyken indirme 302 gerçek URL; tanımsızken dürüst 503. SPA asset kaçışı engelli.
- Playwright (127.0.0.1 servisi): `mogAPI.transport = "local-http"`, gerçek `/api/stats`, "Yerel servis · bağlı" göstergesi, sağ panel daraltma/ray/geri açma, indirme modalı "Masaüstü sürümü zaten çalışıyor", 390px mobilde 6 sekme ve yatay taşma yok.
- Dosyalar modülü ve indeks testleri önceki 2.7 bölümündeki gibi geçiyor.
- **Yapılamayanlar:** Gerçek Windows EXE derlemesi bu Linux sandbox'ta yapılmaz; GitHub Actions Windows runner workflow'u hazır. Gerçek mikrofon/Chrome Web Speech ve Windows API'leri bu ortamda test edilemez. Gerçek Render hesabı ve `MOG_EXE_URL` asset'i kullanıcı tarafından bağlanmalıdır. Bunlar tamamlanmış gibi gösterilmemelidir.

## 3.9 güncellemesi — Windows ters eğik çizgi doğrulama hatası

- **Kök neden:** `@electron/asar` `listPackage()` Windows'ta yolları `\main.cjs`, Linux/macOS'ta `/main.cjs` döndürür. Workflow'daki inline `node -e` kontrolü `entries.includes('/main.cjs')` yaptığı için Windows runner'da dosyalar pakette olmasına rağmen "eksik" raporlanıyordu.
- [x] **`desktop/scripts/verify-installer.cjs`** eklendi. Tüm asar girdilerini `\` → `/`, baştaki `/` ve `//` temizliği, küçük harf ile normalize eder; `listPackage` sonucu ile `statFile`/`extractFile` sonucunu çapraz doğrular. Windows yol biçimi `--simulate-windows` ile simüle edilebilir, `--self-test` 9 normalizasyon durumunu sınar.
- [x] Aynı script renderer'ı da denetler: `resources/renderer/index.html` boyutu, `id="root"`, `<script>`, MOG içeriği, inline JS veya harici JS/CSS referansları; varsa JS dosyalarının boyutu.
- [x] `resources/assets/icon.png`, `icon.ico`, `app-update.yml`, `MOG AI.exe`, `better-sqlite3` (varsa) ve `app.asar` içindeki `package.json main` alanı doğrulanır.
- [x] **Doğrulama devre dışı bırakılmadı.** Eksik asar, eksik ikon ve boş renderer HTML ile negatif testler yapıldı; üçü de exit 1 verdi ve ilgili dosyaları adlandırdı. Geri yüklenince exit 0.
- [x] `.github/workflows/windows-build.yml`: doğrulama adımı artık script'i çağırıyor (inline `node -e` kaldırıldı). `--self-test`, gerçek doğrulama ve `--simulate-windows` ardışık çalışır. Preflight aşamasında da `--self-test` vardır.
- [x] `desktop/package.json`: `verify:installer` eklendi; `dist:win` artık build sonrası doğrulayıcıyı da çalıştırır (`... && node scripts/verify-installer.cjs`).
- [x] `desktop/scripts/verify-packaging.cjs`: yeni doğrulayıcı zorunlu dosya listesine eklendi.
- [x] `desktop/assets/icon.ico` yeniden üretildi (256/128/64/48/32/16).
- [x] **Gerçek build yeniden çalıştırıldı:** Wine 8.0 + Electron Builder 25.1.8, `npm run dist:win` → exit 0. `MOG-AI-Setup.exe` **87.016.625 bayt**, PE `MZ`, SHA-256 `5201771251dfb4cfca1e328b03d8b3c580ff5773f90acb6bc70022893428f33d`. Paket içinde 339 asar girdisi; main/preload/local-server/indexer/edge-tts, renderer, icon.ico/png, app-update.yml doğrulandı.
- [x] Workflow doğrulama adımı gerçek PowerShell 7.7 ile çalıştırıldı: normal ve `--simulate-windows` doğrulamaları exit 0; `sha256`/`size` output'ları yazıldı. Tüm 13 PowerShell adımı ayrıştırıldı; actionlint temiz.
- [x] Render indirme testi: `/download/windows` 200, 87.016.625 bayt, attachment; indirilen dosyanın SHA-256'sı `SHA256SUMS.txt` ile eşleşti.
- [ ] Gerçek Windows makinede kurulum çalıştırılmadı (Linux build; SQLite ABI nedeniyle JSON hafıza yedeği). Windows-native sürüm GitHub Actions çıktısıdır.
- [ ] İmzalama sertifikası yok; SmartScreen uyarısı.
