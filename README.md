# MOG AI — Kişisel Yapay Zekâ Asistanı (v3.3)

MOG, Windows masaüstünde **bağımsız Electron uygulaması** olarak çalışan; sesli/yazılı sohbet eden, konuşurken yüzü ve ağzı sesle senkronize hareket eden, gerçek internet kaynaklarıyla araştırma yapan, bilgisayarındaki uygulamaları ve izin verdiğin dosyaları tanıyan JARVIS tarzı bir kişisel asistandır.

**v3.4 yenilikleri (bu sürüm):**
- **Araştırma artık hafızaya işlenir:** Tamamlanan her araştırma kısa bir özet olarak (`Araştırma · <konu>: …`) hafızaya kaydedilir ve sonraki konuşmalarda bağlam olarak kullanılır. Hafıza kapatılırsa kayıt yapılmaz. Araştırma sekmesinde bunun bilgisi gösterilir.
- **Bilgisayarı tamamen tanıma:** Dosyalar modülündeki **“Tüm diskleri ekle ve tara”** düğmesi veya **“tüm diskleri tara / bilgisayarımı tamamen tara”** komutu, sabit sürücüleri onayınla indekse ekler (60.000 öğeye kadar). Windows, Program Files, ProgramData, AppData, kimlik ve hassas dosyalar yine otomatik hariçtir.
- **Her dosyayı bulma:** Önbellek indeksinde sonuç yoksa MOG izinli köklerde **sınırlı canlı derin arama** yapar (6 sn / 9.000 öğe bütçesi) ve bulduklarını indekse ekler. Sohbette ve Dosyalar modülünde otomatik devreye girer.
- **Dosya işlemleri:** Klasör oluştur, metin dosyası/not oluştur, kopyala, yeniden adlandır, geri dönüşüm kutusuna taşı. Tümü yalnızca izin verilen köklerde ve **onay penceresinden sonra** çalışır; adlar tek yol parçası olarak doğrulanır (`..`, ayırıcı, ayrılmış adlar reddedilir).
- **Program kurma:** Yerel `.exe/.msi/.msix/.appx` kurulum dosyası izinli klasördeyse sihirbaz açılır; aksi halde `winget install --name <paket>` **kabuksuz, sabit argümanlarla** ve onayla arka planda başlatılır. `winget` yoksa açık hata verilir.
- **Sesli + yazılı komut:** Aynı niyet motoru hem klavye hem mikrofon girdisini işler: “yedekler klasörü oluştur”, “not oluştur plan: yarın toplantı var”, “rapor.pdf dosyasını D:\yedek klasörüne kopyala”, “rapor.pdf dosyasının adını rapor-2026 yap”, “eski.pdf dosyasını sil”, “Notepad++ kur”, “tüm diskleri tara”, “kuantum bilgisayarları araştır”.
- **Doğrulama:** `npm --prefix desktop run test:file-ops` → 10/10; `npm --prefix desktop run test:service` → 22/22 (**SERVICE OK**).

**v3.3 yenilikleri (bu sürüm):**
- **Mikrofon düzeltmesi (kök neden):** Ses izni artık **her zaman** ana pencere için de tanımlı (`allowAudioPermissions` → `session.defaultSession`); yalnızca MOG'un kendi kaynaklarına ses izni verilir, kamera reddedilir. Eskiden izin yalnızca arka plan ses penceresi açıldığında kuruluyordu.
- **Paketlenmiş EXE'de konuşma tanıma:** Resmî Electron dağıtımında Google Web Speech anahtarı yoktur, bu yüzden mikrofon düğmesi sessizce kilitlenebiliyordu. Yeni **Whisper uyumlu STT köprüsü** (`desktop/stt.cjs`, onaylı OpenAI uyumlu `/audio/transcriptions`) ile sesli sohbet EXE'de de çalışır. Motor seçimi: Otomatik / Web Speech / Whisper API.
- **Mikrofon ayarları:** cihaz seçimi (`enumerateDevices`), hassasiyet, bağımsız **mikrofon testi** ve canlı ses seviyesi göstergesi (eşik çizgili).
- **Doğal sohbet:** MOG yanıtlarken söylediklerin sıraya alınır ve yanıt bitince otomatik işlenir; "MOG" uyandırması her iki motorda da çalışır, yankı/yankı kesme korunur.
- **Bilgisayar kontrolü:** Steam (`libraryfolders.vdf` + `appmanifest_*.acf`) ve Epic manifestlerinden kurulu oyunlar indekslenir; "Valorant'ı aç" gibi komutlar `steam://` / Epic launcher URI'siyle başlatılır. İndeks durumu oyun ve müzik sayılarını da bildirir.
- **Akıllı hafıza (isteğe bağlı):** Yalnızca **görünür penceresi olan** uygulamalar sayılarak ilgi alanları öğrenilir (servisler elenir, pencere başlıkları saklanmaz). Varsayılan kapalı; Hafıza sekmesinde görüntülenir, `+` ile onayınla kalıcı hafızaya eklenir, tek düğmeyle silinir. Hafıza kayıtları artık düzenlenebilir.
- **Güvenlik:** STT https dışı adresleri, kimlik bilgili URL'leri, özel ağ SSRF'ini ve 8 MB üzeri sesi reddeder; anahtarlar Windows kasasında; riskli işlemler onay ister.
- **Performans:** Kullanım örneklemesi dakikada bir ve `Get-Process` (~0,5 s); eski `tasklist /v` yolu 15 s sürüyordu. Öğrenme kapalıyken hiç çalışmaz.

**v3.2 yenilikleri:**
- **Yalnızca masaüstü:** Uygulama artık tarayıcı sekmesi açmaz; gömülü Electron penceresi ana yüzeydir. Tarayıcı yalnızca tepsi menüsünden isteğe bağlı açılır.
- **Fütüristik dijital yüz:** Canvas ile çizilen yüz; göz/ışık halkaları, kelime darbeleri ve **gerçek TTS/mikrofon spektrumuna** bağlı ağız hareketi (`src/components/DigitalFace.tsx`).
- **“Kendini kapat” mikrofon kill-switch:** Mikrofon tamamen bırakılır (`getUserMedia` durdurulur), otomatik yeniden açılmaz. Tepsi menüsü, `Ctrl+Shift+M`, arayüz düğmesi veya “mikrofonu aç” komutuyla manuel geri açılır. Durum `mog-prefs.json` ile kalıcıdır.
- **Kurulu uygulamaları tanıma:** Başlat menüsü kısayolları + Windows Store takma adları + sabit Windows uygulamaları (Hesap Makinesi, Paint, Not Defteri, Gezgin…) taranır. “Photoshop'u aç”, “Hesap makinesini aç” gibi **katalogda olmayan** uygulamalar da açılır. Kontrol modülünde aranabilir liste vardır.
- **Hızlı ve akıcı ses:** Kararlı ara sonuç (interim) metni 0,85 sn içinde gönderilir; yanıt cümleleri ~150 karakterde doğal noktalardan bölünür ve **sonraki cümle konuşma sürerken sentezlenir** (önbellekli). İlk ses gecikmesi belirgin şekilde düşer.
- **Edge Neural hız/ton:** Arayüzdeki `rate`/`pitch` değerleri SSML prosody'ye gerçekten eşlenir.
- **Tepsi:** “Sağ paneli aç/kapat”, “MOG'u aç”, “Tarayıcıda aç”, mikrofon durumu (açık/kapalı) ve dinlemeyi başlat/durdur ayrı maddeler.
- **Sağlam paketleme:** NSIS sihirbaz görselleri (`wizard.bmp`, `header.bmp`) artık depoda/CI'da bağımlılıksız betikle üretilir; `better-sqlite3` **isteğe bağlı** bağımlılık oldu, SQLite derlenemezse JSON hafıza yedeği kullanılır ve build düşmez.

**Kurulum düzeltmesi (v3.1.0):** MOG markalı NSIS sihirbazıyla kurulur; splash → yerel servis sağlık kontrolü akışı çalışır. Açılmama nedenleri (çift örnek, GPU, servis gecikmesi, bozuk renderer) için görünür hata ve kurtarma eklendi.

**İndirme düzeltmesi:** Render'ın 581 KB `index.html` dosyasını EXE olarak sunması engellendi. `/download/windows` artık GitHub Releases asset'ini API + HEAD ile doğrulayıp yalnızca 302 yönlendirme yapıyor; UI doğrudan GitHub URL'sini kullanıyor. Yeni v3.1.0 kurulumu 87.280.755 bayt (83,24 MiB), SHA-256 `f087f539…`; indirme yönlendirmesi ve kurulum ayrı ayrı doğrulandı.

**Evren AI bağlantı düzeltmesi:** Tek anahtar ile otomatik Base URL/model, gerçek `/models` keşfi, model seçici, `reasoning_effort` otomatik ayıklama, 4 kademeli istek sadeleştirme, 401/403/404/429/DNS için ayrıntılı Türkçe nedenler, Render AI proxy ve masaüstü köprü desteği, anahtar redaksiyonu.

**Dağıtım/ses iyileştirmeleri (geçmiş):** `MOG-AI-Setup.exe` sabit adı, doğrulanmış ve SHA-256 üretimli `.github/workflows/windows-build.yml` otomatik GitHub Release hattı; Render'da `RENDER_GIT_REPO_SLUG` otomatik algılama ve gerçek indirme doğrulaması; gerçek mikrofon ve TTS spektrumuna bağlı enerji küresi; düşünme/dinleme/konuşma geçişleri; Chrome bağlamsal uyandırma ipuçları; Edge nöral seste hız/ton eşleme.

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

Depo: **`simsekemirhan/MOG-AI`** · Sürüm: **3.2.0** · Kurulum: **`MOG-AI-Setup.exe`** · Platform: **Windows 10/11 x64**
Workflow: **`.github/workflows/windows-build.yml`** ("Windows Build & Release")

Çalıştırma:

1. GitHub → **Actions** → **Windows Build & Release** → **Run workflow**.
2. `version` alanını **boş bırak** (varsayılan `desktop/package.json` = 3.2.0) veya `3.2.0` yaz.
3. `publish` = **true**.
4. Workflow sırası:
   - Depoyu ve etiketleri çeker, sürümü doğrular.
   - `Check release tag safety` yalnızca **bilgilendiricidir**; her durumda `exit 0` ile build'e devam eder.
   - `npm ci && npm run build` ile arayüzü üretir.
   - `desktop` bağımlılıklarını `npm ci --ignore-scripts` ile kurar; `electron-builder install-app-deps` ile native modülleri dener (başarısız olsa da JSON hafıza yedeğiyle build sürer).
   - Preflight: kaynaklar, ICO ve **NSIS sihirbaz görselleri** doğrulanır/üretilir; `verify-installer --self-test` yol normalizasyonunu sınar.
   - Sürümü Node ile `desktop/package.json`'a yazar; `repository` ve `publish/channel` ayarlarını doğrular; ikon/servis dosyalarının varlığını denetler.
   - `electron-builder --win nsis --x64 --config electron-builder.yml --publish never` ile **EXE üretir**. Build adımında `GH_TOKEN` yoktur; kazara yayın olmaz.
   - **Yerel servis smoke testi:** paketlenmiş EXE gizli başlatılır; `/api/health`, HTML'e enjekte edilen jeton, `/api/apps` (kurulu uygulamalar), `/api/mic` kill-switch (kapat → kalıcı → aç), jetonsuz istek reddi ve `/api/stats` doğrulanır (`desktop/scripts/smoke-local.cjs`).
   - PE `MZ`, >40 MB boyut, `MOG AI.exe`, `app.asar` (>150 KB), `renderer/index.html`, asar içindeki `main.cjs`/`preload.cjs`/`local-server.cjs`/`indexer.cjs`/`edge-tts.cjs` doğrulanır.
   - SHA-256 üretilir (`SHA256SUMS.txt`), artifact yüklenir (30 gün).
   - `Publish GitHub Release` adımı: etiket yoksa oluşturur; varsa **çakışma build'i durdurmaz**, mevcut Release kullanılır. Release yoksa `gh release create --latest`, sonra `gh release upload --clobber` ile EXE + SHA256 yüklenir. Son olarak asset'lerin varlığı ve EXE boyutu API'den doğrulanır.

Etiketle otomatik build:

```bash
git tag v3.1.0
git push origin v3.1.0
```

**Etiket/çıkış kodu davranışı (v3.1.0):** etiket yokluğu normaldir. `git ls-remote` ve `rev-parse --quiet` stderr'e hata yazmadan kontrol edilir; başarılı yollarda `exit 0` verilir. Aynı `v3.0.0` etiketi farklı commit'te olsa bile workflow durmaz; yalnızca uyarı verir ve asset güncellenir. Release notlarına build commit SHA'sı eklenir. Bu, aynı uygulama sürümünün yeni build'lerini yayınlamayı engelleyen yapay bir kilit oluşturmaz.

**Repository/channel hataları:** `desktop/package.json` içinde `repository` = `https://github.com/simsekemirhan/MOG-AI.git`; `desktop/electron-builder.yml` içinde `publish: { provider: github, owner: simsekemirhan, repo: MOG-AI, releaseType: release, channel: latest }`, `npmRebuild: false`. Bu üçlü `.git/config` olmasa da "Cannot detect repository" ve `null.channel` hatalarını önler.

**Gerekli dosyaların tek seferde doğrulanması:** `desktop/scripts/verify-packaging.cjs` kök ve masaüstü projedeki tüm zorunlu dosyaları, `desktop/package.json` repository/sürüm/`--publish never` ayarlarını, `electron-builder.yml` içindeki `files`/`extraResources`/`win.icon`/`publish` alanlarını ve `dist/index.html` çıktısını denetler. Eksikleri **tek seferde** listeler. Workflow'da `Preflight — verify all required files` adımı `--allow-missing-dist` ile bağımlılıklardan önce; build sonrasında ise tam modda çalışır.

**Windows ICO:** `desktop/assets/icon.ico` depodadır (256/128/64/48/32/16, MOG enerji küresi logosu). ICO eksik veya bozuksa `desktop/scripts/make-icon.cjs` PNG logodan **harici bağımlılık olmadan** yeniden üretir (`node scripts/make-icon.cjs --force`). `npm run dist:win` önce ikonu doğrular/üretir, sonra paketleme kontrolünü çalıştırır. ICO üretimi Windows runner'da da aynı script ile yapılır; binary dosya kaybolsa bile build durmaz.

**Windows yol normalizasyonu:** Electron Builder'ın asar API'si Windows'ta `\main.cjs`, POSIX'te `/main.cjs` döndürür. `desktop/scripts/verify-installer.cjs` tüm girdileri normalize eder (`\` → `/`, baştaki eğik çizgiler, küçük harf) ve `listPackage` + `statFile + extractFile` ile iki kez doğrular. `--simulate-windows` ters eğik çizgi regresyonunu, `--self-test` 9 yol biçimini sınar. Workflow ayrıca renderer HTML'ini (`id="root"`, `<script>`, MOG içeriği, inline JS), `assets/icon.ico/png` ve `app-update.yml` dosyalarını denetler. Doğrulama **kaldırılmadı**; eksik asar/ikon/boş HTML negatif testlerinde exit 1 verir.

**v3.1.0 kurulum deneyimi:** Discord/Spotify benzeri NSIS sihirbazı — MOG logolu sol panel ve üst başlık, kurulum konumu seçimi, ilerleme çubuğu, masaüstü + Başlat menüsü kısayolları, "Run MOG AI" onaylı otomatik başlatma, tepsi, otomatik başlatma kaydı ve gerçek kaldırıcı. MOG açılışta görünür splash gösterir, yerel servisi `/api/health` ile doğrular ve varsayılan tarayıcıda `http://127.0.0.1:47821` adresini açar. Servis/tarayıcı açılamazsa sessiz kalmaz: gömülü penceresi veya tanılama ekranı açılır. `%APPDATA%\MOG AI\mog-startup.log` tanılama kaydıdır; tepsi menüsünden açılabilir.

**Açılmama düzeltmeleri:** çift örnek çakışması giderildi (ikinci kopya mevcut MOG'u bulup açar), GPU'suz güvenli başlatma, yerel servis için 20 sn zaman aşımı + sağlık probu, 25 sn görünürlük watchdog'u, `did-fail-load`/`render-process-gone` için hata penceresi, NSIS sessiz `--hidden` otomatik başlatma.

**Windows smoke testi:** GitHub Actions EXE'yi kurar → `--hidden` başlatır → 47821–47828 arasında `/api/health` doğrular → arayüz HTML'ini çeker → sessiz kaldırır → exe ve HKCU Run kaydının silindiğini denetler. Windows runner'da çalışır.

**Yerel doğrulama:** kurulum sihirbazı Wine'da açıldı ve markalı sayfaları görüntülendi; sessiz kurulum, masaüstü/Başlat kısayolları,  kaydı ve kaldırıcı kaydı doğrulandı. Gerçek Windows runner'da kurulum/başlatma testi workflow'dadır.

**Gerçek EXE (kanonik):** GitHub Releases asset'i — **87.280.755 bayt (83,24 MiB / 87,28 MB)**, SHA-256 `f087f539ce2a432d23a5e1b6a25d70327d63dc557224cd76680f21d9a7e23456`. Doğrudan adres (her sürümde güncel): `https://github.com/simsekemirhan/MOG-AI/releases/latest/download/MOG-AI-Setup.exe`. Depoda **yerel EXE kopyası tutulmaz**; Render onu paketlemez veya aktarmaz.

**İndirme hattı:** `/api/version` GitHub API'sinden asset adı, boyut, `digest` (sha256) ve `browser_download_url` bilgisini alır. `/download/windows` yalnızca asset HEAD ile **gerçekten ikili (uygulama/x-msdownload veya octet-stream) ve >40 MB** ise **302** ile doğrudan GitHub'a yönlendirir. HTML hata sayfası, SPA `index.html` veya yerel dosya **hiçbir zaman** `.exe` olarak sunulmaz. `/downloads/*.exe` → **404 JSON**; API/HEAD doğrulaması başarısızsa **503 JSON** + Türkçe neden. `MOG_EXE_URL` yalnızca https ve gerçek bir EXE döndürüyorsa kullanılır; doğrulanamazsa uyarı loglanır ve kanonik GitHub asset'ine düşülür. Kendine yönlendiren değerler 503 ile reddedilir. `/download/windows/sha256` GitHub digest'ini döner.

**Doğrulama:** `server/verify-download.cjs` ile uçtan uca test: `/api/version` meta verisi, 302 yönlendirmesi, doğrudan GitHub asset boyutu ve `--download` ile indirilen baytların SHA-256 karşılaştırması. Sonuç: **87.280.755 bayt**, SHA-256 **eşleşti**.

### 2.3 Render

1. Render → **New → Blueprint** → `simsekemirhan/MOG-AI` deposunu bağla. `render.yaml` okunur.
2. **Node web service** (static site değil).
3. Build: `npm ci && npm run build` · Start: `node server/web-server.mjs` · Health: `/healthz`.
4. Ortam değişkenleri:
   - **`MOG_GITHUB_REPO` gerekli değildir.** Render, aynı depodan deploy edildiğinde `RENDER_GIT_REPO_SLUG` ile `simsekemirhan/MOG-AI` deposunu otomatik algılar.
   - Fork/özel CDN için `MOG_GITHUB_REPO=simsekemirhan/MOG-AI` veya `MOG_EXE_URL=https://…` tanımlanabilir.
   - `MOG_ALLOW_LOCAL_AI=0` (üretim).
   - `PORT` Render tarafından verilir.
5. `/download/windows`: GitHub Releases asset'i **doğrulandıysa yalnızca 302** ile doğrudan GitHub'a yönlendirir. Sunucu EXE'yi **hiçbir zaman** akıtmaz/yeniden paketlemez. Doğrulanamazsa JSON `503` döner. `/download/windows/sha256` GitHub digest'ini döner. SPA fallback'i `*.exe` veya `/downloads/*` için devre dışıdır; böylece 581 KB `index.html` dosyası `.exe` olarak inemez.
6. Statik hostingde (Node web service değil) `/api/version` HTML dönebilir; UI bu durumda doğrudan GitHub Releases URL'sini kullanır. Ayrıca `index.html` içindeki erken yönlendirme, `/download/windows`, `/downloads/*.exe` veya herhangi bir `*.exe` yolu SPA fallback ile HTML olarak yüklenirse tarayıcıyı derhâl GitHub asset'ine gönderir. Yine de doğru yapılandırma **Node web service**tir.

**AI proxy kötüye kullanım koruması:** Yapay zekâ uçları yalnızca aynı origin'den gelen `Origin` başlıklı istekleri kabul eder. IP/örnek başına dakikada **30 istek**, eşzamanlı **4 akış**, **1,5 MB** gövde sınırı vardır; aşımda `429` + `Retry-After` döner. `X-Forwarded-For` güvenilmez.

## 3. Windows kurulumu ve ilk çalıştırma

Kullanıcı akışı:

1. Siteden (GitHub Releases) `MOG-AI-Setup.exe` indirilir; MOG logolu sihirbazda kurulum konumu seçilir, ilerleme çubuğu izlenir. Yönetici gerekmez. Masaüstü ve Başlat menüsü kısayolları oluşturulur.
2. "Run MOG AI" işaretliyse kurulum sonunda uygulama açılır. Önce MOG splash görünür; yerel servis `/api/health` ile doğrulanır. **Tek örnek kilidi** ikinci kopyanın yeni bir servis başlatmasını engeller ve mevcut MOG'u öne getirir.
3. MOG, arayüzü yalnızca `127.0.0.1` üzerindeki güvenli yerel servisten yükler ve **kendi Electron penceresinde** gösterir.
4. Bilgisayar kontrolü, dosyalar, AI streaming ve nöral ses bu yerel servis üzerinden çalışır.
5. Tepside çalışmaya devam eder; `--hidden` ile açılışta gizli başlar. Kapatma düğmesi pencereyi gizler. Tarayıcıda açmak istersen tepsi → **Tarayıcıda aç**.

Kurulumdan sonra Ayarlar → Windows entegrasyonundan **Windows açılışında başlat**, **performans modu** ve **arka planda sesli dinleme** yönetilir. Sesli dinleme için ana pencere, tarayıcı sekmesi veya tepsi ses penceresi açık olmalıdır; Web Speech motoru renderer sürecine bağlıdır.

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

# Paketlenmiş uygulamanın yerel servisini uçtan uca doğrula
npm run smoke:local -- "release/win-unpacked/MOG AI.exe"

# Servis uçlarını (STT köprüsü, oyunlar, kullanım, indeks) mock sunucuyla test et
npm --prefix desktop run test:service
```

`npm run dist:win` sırası: `make-installer-assets` (sihirbaz BMP'leri) → `make-icon` (ICO) → `verify-packaging` (tüm dosya/ayar denetimi) → `electron-builder` → `verify-installer` (asar/renderer/EXE içerik doğrulaması).

> Not: `better-sqlite3` artık **optionalDependencies** içindedir. Visual Studio Build Tools/Python yoksa kurulmaz ve MOG otomatik olarak JSON hafıza yedeğini kullanır; build düşmez. `electron-builder` ikililerini (winCodeSign/NSIS) indirirken Windows'ta **Geliştirici Modu** kapalıysa winCodeSign arşivindeki macOS sembolik bağlantıları çıkarılamaz; bu durumda CI (GitHub Actions) kullanın veya Geliştirici Modu'nu açın.

- Kök `package.json` bilinçli olarak değiştirilmedi; Electron bağımlılıkları kendi `desktop/package.json` dosyasında tutulur.
- `better-sqlite3` **optionalDependencies** içindedir; `postinstall` sırasında `electron-builder install-app-deps` ile Electron ABI'sine göre yeniden derlenir. Derlenemezse MOG JSON hafıza yedeğiyle çalışır ve build durmaz.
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
- **Gecikme (v3.2):** Kararlı ara sonuç 0,85 sn sonra doğrudan gönderilir (final beklenmez); aynı cümlenin final sonucu yinelenmez. Yanıt, ~150 karakterlik doğal noktalardan bölünerek kuyruğa girer ve **sonraki cümle önceki ses çalarken sentezlenir** (LRU önbellekli), böylece konuşma kesintisiz akar. “MOG” kısmi tanımada dahi yakalanır.
- **Dijital yüz (v3.2):** `src/components/DigitalFace.tsx` Canvas ile fütüristik bir yüz çizer; göz bebekleri/ışık halkaları, spektrum tikleri ve **ağız açıklığı** gerçek mikrofon veya TTS spektrumundan (`bands.mid/low/level/pulse`) gelir. Konuşma sırasında dudak dalgası ve iç ağız çubukları sesle senkronizedir; performans modunda parçacıklar azalır.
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

- **İzinli uygulama kataloğu** (sabit yollar): Discord, Steam, Valorant, Spotify, VS Code, Chrome, Dosya Gezgini, Hesap Makinesi.
- **Kurulu uygulama keşfi (v3.2):** Katalogda olmayan uygulamalar için iki güvenli kaynak kullanılır: (1) iki sabit Başlat menüsü klasöründeki `.lnk` kısayolları, (2) `%LOCALAPPDATA%\Microsoft\WindowsApps` App Execution Alias'ları ve sabit Windows uygulamaları. Eşleşme Türkçe normalizasyonlu ve takma ad sözlüğüyledir (“hesap” → Hesap Makinesi, “gezgin” → Dosya Gezgini). Açma işlemi `shell.openPath` ile Windows'a devredilir; **serbest komut/metin yürütülmez**. `cmd`, `powershell`, `wt`, `wsl`, `python`, `node` gibi terminal ana bilgisayarları listeden çıkarılır.
- Sistem sesi ve klasör açma **kullanıcı onayı** ister (`ApprovalModal`). Açık onay olmadan uygulanmaz.
- CPU/RAM/disk yalnızca masaüstü köprüsünde gerçek Windows değerlerinden okunur. Tarayıcıda tahmini yüzde üretilmez; yalnızca gerçek `hardwareConcurrency` ve `deviceMemory` gösterilir.
- Serbest terminal, PowerShell veya `exec` komutu **yoktur**. Uygulamalar sabit yürütülebilir yollarından ve sabit argümanlarla başlatılır. Ses komutu sabit bir PowerShell betiğine yalnızca 0–100 doğrulanmış tamsayı gönderir.
- IPC çağrıları kanal adına göre sabittir; her handler girişini ve gönderen çerçeveyi doğrular. `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.

### Sesli sohbet kurulumu (v3.3)

Windows EXE'de Web Speech motoru (Google anahtarı) bulunmadığı için MOG iki motoru destekler ve `Ayarlar → Ses ve mikrofon → Konuşma tanıma motoru` ile seçilir:

| Motor | Ne zaman kullanılır | Gereken |
| --- | --- | --- |
| **Otomatik** (varsayılan) | Önce Web Speech denenir, yoksa Whisper'a düşer | — |
| **Web Speech** | Chrome/Edge tarayıcı sürümü veya Web Speech destekleyen kabuk | Tarayıcı + internet |
| **Whisper API** | Paketlenmiş EXE (önerilen) | OpenAI uyumlu `…/v1` adresi, model, isteğe bağlı anahtar, **“Sesimi bu servise gönder”** onayı |

- **Ücretsiz/yerel seçenek:** `whisper.cpp` sunucusu veya `faster-whisper` çalıştırıp adres olarak `http://127.0.0.1:port/v1` gir. Loopback http kabul edilir, hiçbir veri cihazdan çıkmaz.
- **Gizlilik:** Onay kutusu işaretlenmeden hiçbir ses gönderilmez. Ses parçaları yalnızca bellektedir, diske yazılmaz, 8 MB ile sınırlıdır. Anahtar `safeStorage` kasasında tutulur.
- **Cihaz ve test:** Mikrofon cihazı seçilebilir; “Mikrofon testi” tanıma motorundan bağımsız çalışır ve canlı seviye + konuşma eşiği çizgisini gösterir.
- **Kesme (VAD):** Konuşma eşiği ortam gürültüsünden kalibre edilir (`max(hassasiyet tabanı, gürültü × 1.9)`). Sessizlik 0,9 sn sürdüğünde parça kapatılır, MOG konuşurken kayıt yapılmaz (yankı önleme).
- **İzin:** Electron ana penceresi için de ses izni tanımlıdır; kamera reddedilir. Windows tarafında ayrıca `Ayarlar → Gizlilik → Mikrofon` açık olmalıdır.

### Akıllı hafıza — kullanım öğrenimi (v3.3, isteğe bağlı)

`Ayarlar → Hafıza ve internet → Kullanım öğrenimi` **varsayılan kapalıdır**. Açıldığında:

- Dakikada bir yalnızca **görünür ana penceresi olan** süreçler sayılır (`Get-Process | MainWindowTitle`); Windows servisleri ve session 0 elenir.
- Pencere başlıkları **saklanmaz** — yalnızca "görünür pencere var mı" bilgisi kullanılır, dolayısıyla belge adları veri dosyasına girmez.
- Dosya içerikleri, mesajlar, tuş kayıtları ve ekran görüntüleri okunmaz; ağ erişimi yoktur. Veri `%APPDATA%\MOG AI\mog-usage.json` içinde yerel kalır (60 gün, gün başına 120 uygulama sınırı).
- Hafıza sekmesinde en çok kullanılan uygulamalar listelenir; **`+`** düğmesi yalnızca sen bastığında “X uygulamasını sık kullanıyorum” kaydını kalıcı hafızaya ekler. Kurulu Steam/Epic oyunları da listelenir ve aynı şekilde onayınla kaydedilir.
- “Sıfırla” tüm kullanım verisini siler; öğrenimi kapatmak zamanlayıcıyı durdurur.

### Mikrofon kill-switch (v3.2)

“Kendini kapat”, “mikrofonu kapat”, “mute yourself” gibi komutlar mikrofonu **tamamen** kapatır:

- Web Speech tanıma oturumu `abort()` edilir, `getUserMedia` izleri durdurulur (`track.stop()`), `AudioContext` kapatılır.
- `settings.micEnabled=false` kalıcı tercihe yazılır; otomatik dinleme yeniden başlatılmaz.
- Geri açma: tepsi → “Mikrofon: kapalı — tekrar aç”, `Ctrl+Shift+M`, sağ paneldeki mikrofon düğmesi veya “mikrofonu aç” sesli komutu. Açma işlemi arka plan ses penceresini de yeniden başlatır.
- Tüm renderer'lar `mog:mic-state` yayınıyla senkronize edilir (arayüz + gizli ses penceresi).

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

### Yerel loopback servisi (v3.2)

Windows uygulaması, arayüzü **yalnızca `127.0.0.1`** üzerinde `desktop/local-server.cjs` ile sunar ve arayüzü **gömülü Electron penceresinde** gösterir (v3.2: tarayıcı otomatik açılmaz; tepsideki “Tarayıcıda aç” isteğe bağlıdır).

Yeni uç noktalar (v3.3, hepsi jeton ister):
- `POST /api/stt {baseUrl,apiKey,model,language,mime,audio}` — onaylı OpenAI uyumlu konuşma→metin köprüsü (https zorunlu, loopback istisnası, 8 MB sınır)
- `GET /api/games?q=` / `POST /api/open-game {"name"}` — kurulu Steam/Epic oyunları ve launcher URI'siyle başlatma
- `GET|DELETE /api/usage` / `POST /api/usage/configure {"enabled"}` — yerel kullanım içgörüleri (varsayılan kapalı)
- `GET /api/capabilities` artık `stt`, `games`, `usage` alanlarını bildirir

Yeni uç noktalar (v3.2, hepsi jeton ister):
- `GET /api/apps?q=` — kurulu uygulama dizini / arama
- `POST /api/open-app-name {"name"}` — Başlat menüsü/Windows uygulamasını adıyla aç
- `GET|POST /api/mic` — mikrofon kill-switch durumu ve değiştirme
- `POST /api/panel-toggle` — sağ paneli uzaktan aç/kapat (tepsi ve `Ctrl+B`)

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
  web-server.mjs          Render web servisi (UI + /api/version + GitHub 302)
  verify-download.cjs     İndirme hattı doğrulayıcı (boyut + SHA-256)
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
- ✅ Render indirme ucu: GitHub API + HEAD doğrulaması ile yalnızca 302; geçersiz `MOG_EXE_URL` GitHub'a düşer; yerel EXE yolu 404 JSON. `server/verify-download.cjs --download` ile 87.280.755 bayt ve SHA-256 eşleşmesi doğrulandı. YAML + actionlint temiz.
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
