# MOG AI — Proje Durumu

Son güncelleme: 30.11.2026
Sürüm: 3.3.0 (web + yerel servis + masaüstü) · masaüstü köprüsü v3.3.0 · EXE **88.065.047 bayt**, SHA-256 `0d6067f95217e9a9ac6c770399857a6eaee…` (tam: `0D6067F95217E9A9AC6C770399857A6EAEEDC958218C47EC1079BF5126F14C88`)

## 7.1 güncellemesi — Komut motoru, doğal sohbet ve ses hattı düzeltmeleri

### 1. Kök neden: alt-dize eşleşmesi sohbeti komut sanıyordu
- Eski `matchLocalIntent` `/(aç|başlat|kıs|yap|ram)/` gibi **alt-dize** aramaları kullanıyordu. Sonuç: “bana chrome hakkında kısa bir **açıklama** yaz” Chrome'u açıyor, “discord'da **sesim** gitmiyor ne **yapmalıyım**” ses seviyesi onayı istiyor, “bana bir **program** öner” sistem durumu döndürüyordu. MOG'un “söylediğimi yanlış anlaması”nın ana nedeni buydu.
- Yeni motor **tam sözcük** eşleşmesi kullanır (`hasWord`/`hasTurkishWord`): Türkçe harfler sözcük karakteri olduğu için `\b` yerine `\p{L}`/`\p{N}` sınırları kullanılır ve ek alan tanımalar (“spotifyı”) tolere edilir.
- Uygulama/site açma artık **açık bir emir kipi** ister (`aç/ac/açsana/açar mısın/başlat/çalıştır/gir/open/launch/start`), olumsuzluk (`açma`, `kapat`) ve bilgi sorusu (“Spotify'ı nasıl açarım?”) komut sayılmaz.
- Yardım/liste yanıtları yalnızca kısa ve doğrudan isteklerde devreye girer; gerçek sohbet yapay zekâya gider.

### 2. Komut → Windows modülü bağlantısı
- “Google'ı aç”, “Spotify'ı başlat”, “Discord'u aç”, “youtube'a gir”, “Hesap makinesini aç”, “chrome uygulamasını aç”, “müzik aç” artık katalog + site tablosundan çözülür.
- Türkçe STT yazımları için takma adlar: `yutub/yutup`, `vatsap`, `instegram`, `diskor`, `istim`, `krom`, `spotifi`; siteler seslendirmede düzgün adla anılır (“YouTube açılıyor”).
- Katalogda olmayan uygulamalar için “X'i aç/başlat” kalıbı Start Menü indeksine gider; **zayıf eşleşme artık uygulama açmaz** (`indexer.cjs` ≥300 skor eşiği) ve bulunamazsa “Bunu mu demek istedin: …” önerisi sunulur.
- Yerel uygulama bulunamazsa web sürümü gerçekten açılır ve sonuç dürüstçe bildirilir; başarısız işlem başarılı gibi anlatılmaz.
- `ALLOWED_APPS` / yerel servis yollarına kullanıcı kurulumu Chrome ve klasik Spotify yolları eklendi.
- Yapay zekâ sistem promptuna gerçek yerel işlem kaydı (son 3 işlem) verilir; model ancak gerçekten olduysa “açtım” diyebilir.

### 3. Ses hattı
- Web Speech masaüstünde “otomatik” modda hiç başlatılmaz (Google anahtarı yok); kullanıcı **açıkça** Web Speech seçerse motor çalıştırılır ve gerçek hatası gösterilir.
- “AI sağlayıcımdan doldur” düğmesi artık `sttConsent`ı da açar; önceki durumda adres/anahtar kopyalanıyor ama motor “hazır değil” kalıyordu.
- Whisper (VAD) modunda segment eşiği kısaltıldı (250 ms / 1,2 KB): tek başına söylenen “MOG” uyandırma sözcüğü artık düşmüyor.
- Transkripsiyon istekleri **sıraya** girer; hızlı iki cümlede ikinci segment kaybolmaz.
- Uyandırma sözcüğü beklenirken sessizce yutulmak yerine arayüzde ipucu gösterilir. Otomatik dinleme açık ama motor yoksa tek seferlik yönlendirme bildirimi çıkar.

### 4. Sohbet kalitesi ve hız
- Konuşma geçmişi 16 → 24 mesaj; hafıza + son işlem bağlamı birlikte gönderilir.
- Streaming sırasında görsel metin ~60 ms'de bir toplu güncellenir (her token'da tüm arayüz yeniden çizilmiyor); seslendirme yine cümle tamamlandıkça anında başlar.

### Doğrulama
- [x] `npm run test:intent` (yeni `scripts/test-intent.ts`, esbuild ile derlenir) → **44/44**: 24 gerçek komut doğru eyleme dönüşüyor, 20 günlük sohbet cümlesi komut sayılmıyor.
- [x] `npx tsc --noEmit` → 0 hata. `npm run build` → 654 kB tek dosya.
- [x] `node --check` (main/preload/indexer/local-server/stt) → temiz. `desktop/scripts/test-file-ops.cjs` → 10/10. `desktop/scripts/test-local-service.cjs` → SERVICE OK.
- [ ] Gerçek mikrofonla Türkçe tanıma doğruluğu bu ortamda ölçülemedi (ses aygıtı yok); masaüstü EXE'nin bu kaynakla yeniden derlenmesi gerekir (`npm run build:win`).

## 7.0 güncellemesi — Araştırmayı hatırlama, tüm bilgisayarı tanıma ve dosya işlemleri

### 1. Araştırma → kalıcı hafıza
- [x] Başarılı her araştırma `Araştırma · <konu>: <150 karakterlik özet>` biçiminde `fact` kategorisinde hafızaya yazılır (`MogContext.runResearch`). Hafıza kapalıysa yazılmaz; kaynak bulunamadıysa özet uydurulmaz.
- [x] Kayıtlar mevcut 80 kayıt sınırına ve yinelenen metin filtresine tabidir; Hafıza sekmesinden düzenlenebilir/silinebilir.
- [x] Araştırma sekmesinde brifingin hafızaya özetlendiği bilgisi gösterilir.
- [x] “X araştır” (sondaki fiil) kalıbı da araştırma niyeti olarak tanınır.

### 2. Bilgisayarı tamamen tanıma ve derin arama
- [x] `desktop/indexer.cjs` → `availableDrives()` (Windows'ta C:…Z:, A/B atlanır) ve `drives()`.
- [x] `deepSearch()`: önbellek indeksinde sonuç yoksa izinli köklerde canlı arama; 6 sn / 9.000 öğe bütçesi, sembolik bağ ve dışlamalar korunur, bulunanlar indekse eklenir.
- [x] Yeni uçlar: `GET /api/index/deep-search`, `GET /api/index/drives`; IPC `mog:index-deep-search`, `mog:index-drives`.
- [x] **“Tüm diskleri ekle ve tara”** (Dosyalar) ve **“tüm diskleri tara / bilgisayarımı tamamen tara”** komutu: onay penceresi → diskler kök olarak eklenir, `maxFiles` 60.000'e çıkar, tarama başlar. Sistem/kimlik klasörleri değişmez biçimde hariçtir.

### 3. Dosya işlemleri ve program kurma
- [x] `createFolder`, `writeTextFile` (≤40 KB), `copy`, `rename`, `install` indeksleyicide; tümü `assertSafeTarget` + tek yol parçası doğrulaması (`safeChildName`; `..`, ayırıcı, ayrılmış Windows adları reddedilir).
- [x] `install`: izinli kökteki `.exe/.msi/.msix/.appx` → kurulum sihirbazı; aksi halde `winget install --name <paket> --silent --accept-* --disable-interactivity` **kabuksuz ve sabit argümanlarla**. Tırnak/`;|&<>` enjeksiyonu reddedilir.
- [x] Yeni uçlar: `/api/index/create-folder`, `/write-file`, `/copy`, `/rename`, `/install`; IPC karşılıkları ve `preload` köprüsü.
- [x] Sohbet niyetleri: “X klasörü oluştur”, “not oluştur başlık: içerik”, “X dosyasını D:\hedef klasörüne kopyala”, “X dosyasının adını Y yap”, “X dosyasını sil”, “X kur/yükle”. Hepsi onay ister; silme geri dönüşüm kutusuna taşır.
- [x] Dosyalar modülünde hızlı işlemler: yeni klasör oluştur, kopyala, yeniden adlandır, “tüm diskler”.

### 4. Doğrulama
- [x] `npm --prefix desktop run test:file-ops` → **10/10 FILE OPS OK** (oluştur/yaz/kopyala/adlandır/derin arama, yol kaçışı ve kök dışı reddi, köprüsüz kurulum reddi).
- [x] `npm --prefix desktop run test:service` → **22/22 SERVICE OK** (yeni uçlar, kök yapılandırma, disk listesi, dosya işlemleri, derin arama, kurulum reddi dahil).
- [x] `npx tsc --noEmit` → 0 hata; `npm run build` → başarılı (649 KB tek dosya).
- [x] Niyet testi (esbuild ile gerçek `matchLocalIntent`): 11/11 komut doğru eyleme çözüldü.
- [ ] Gerçek mikrofonla sesli doğrulama ve gerçek `winget` kurulumu bu ortamda çalıştırılmadı; saha testi gerekir.


## 6.1 güncellemesi — Ses algılama düzeltmesi, bilgisayar kontrolü ve akıllı hafıza

### 1. Mikrofon ve doğal sohbet (kök neden + düzeltme)
- [x] **Kök neden 1 — Electron izin işleyicisi:** Mikrofon izni yalnızca *arka plan ses penceresi* açıldığında kuruluyordu. `backgroundVoice` kapalıyken hiçbir `setPermissionRequestHandler` yoktu ve paketlenmiş Chromium ses isteğini reddedebiliyordu. Artık `desktop/main.cjs` içindeki `allowAudioPermissions()` **her zaman** `session.defaultSession` için kuruluyor; yalnızca MOG'un kendi kaynaklarına (`http://127.0.0.1:<port>`, dev URL, `file://`) **ses** izni veriyor, kamera reddediliyor. Arka plan ses penceresi de aynı işleyiciyi kullanıyor.
- [x] **Kök neden 2 — paketlenmiş Electron'da Web Speech yok:** Resmî Electron dağıtımı Google konuşma anahtarı içermediği için `webkitSpeechRecognition` çoğu kez çalışmaz; eski kod `supported`u buna bağladığı için mikrofon düğmesi tamamen kilitleniyordu. Yeni **`desktop/stt.cjs`** köprüsü, kullanıcının onayladığı OpenAI uyumlu `/audio/transcriptions` ucuna kısa ses parçaları gönderiyor (https zorunlu, loopback istisnası, özel ağ SSRF reddi, 8 MB sınır, 30 s zaman aşımı, diske yazma yok).
- [x] **Kök neden 3 — sessiz hata yutma:** `startMicCapture` başarısız olsa bile `recognition.start()` çağrılıyordu. Artık mikrofon alınamazsa dinleme başlamıyor ve kullanıcıya Windows izin adımlarını söyleyen açık bir mesaj gösteriliyor.
- [x] **Motor seçimi:** `Settings.sttEngine` = `auto | webspeech | openai`. "Otomatik" önce Web Speech'i dener, yoksa Whisper köprüsüne düşer. Durum Ayarlar'da "hazır / hazır değil" olarak görünür; Sohbet sekmesinde de yönlendirme kartı çıkar.
- [x] **Mikrofon cihazı seçimi:** `enumerateDevices()` ile giriş cihazları listelenir, `micDeviceId` ile `deviceId: { exact }` kullanılır; cihaz kaybolursa varsayılana düşer ve bilgi verir. Cihaz değişince aktif oturum otomatik yeniden başlar.
- [x] **Mikrofon testi + canlı seviye:** "Mikrofon testi" düğmesi tanıma motorundan **bağımsız** çalışır (tanıma kapalıyken de canlı RMS/eşik metresi çalışır).
- [x] **Whisper modunda VAD:** Aynı kalibre edilmiş konuşma eşiği (`max(hassasiyet tabanı, gürültü × 1.9)`) ile `MediaRecorder` segmentleri kesilir (≥450 ms, 900 ms sessizlikte kapanır, en fazla 12 s). TTS konuşurken **kayıt yapılmaz** (yankı önleme).
- [x] **Uyandırma:** "MOG" hem Web Speech ara sonucunda hem Whisper metninde algılanır; uyandırma çanı iki yolda da çalar, oturum 5 dakika açık kalır.
- [x] **Kök neden 4 — sessiz Web Speech döngüsü (ölçüldü):** Paketlenmiş EXE'de `SpeechRecognition` nesnesi var ama Google servis anahtarı yok; oturum hiç `onerror` üretmeden `www.google.com`'a saniyede ~2 istek atıyor, Chromium `chunked_data_pipe_upload_data_stream … Error: -2` logluyordu. Chromium net-log ile doğrulandı (6 sn'de 16 google.com isteği). Düzeltme: **masaüstü köprüsünde Web Speech hiç başlatılmaz** (`resolveSttEngine` → yalnızca tarayıcıda), ayrıca tarayıcıda da `network`/`service-not-allowed` hatasında yeniden başlatma en fazla 1 kez denenir ve motor "bozuk" işaretlenir. Yeni derlemede net-log'da **0 google.com isteği**, konsolda hata yok.
- [x] **Kolay kurulum:** Ayarlar'da "AI sağlayıcımdan doldur" düğmesi Whisper adresi/anahtarını mevcut sağlayıcıdan kopyalar.

### 2. Bilgisayar kontrolü
- [x] **Kurulu oyun indeksi:** `desktop/indexer.cjs` Steam (`libraryfolders.vdf` + `appmanifest_*.acf`, tüm kütüphaneler) ve Epic (`ProgramData/Epic/.../Manifests/*.item`) manifestlerini okur — yalnızca ad/kurulum klasörü meta verisi. 5 dakikalık önbellek. Doğrulama: bu makinede **11 Steam + 1 Epic** oyunu bulundu; "counter" araması Counter-Strike 2'yi döndürdü.
- [x] **Oyun başlatma:** `openGame()` `steam://rungameid/<id>` veya Epic launcher URI'si kullanır (serbest komut yok). "X'i aç" kataloğu bulamazsa otomatik olarak oyun dizinine düşer.
- [x] **Yeni uçlar:** `GET /api/games?q=`, `POST /api/open-game`; IPC `mog:games-list`, `mog:open-game`; köprü `listGames/openGame`.
- [x] **İndeks durumu** artık `games` ve `music` (ses dosyası) sayılarını da döndürür.

### 3. Akıllı hafıza ve kişiselleştirme
- [x] **`desktop/usage.cjs` — yerel, isteğe bağlı kullanım öğrenimi (varsayılan KAPALI):** yalnızca **görünür ana penceresi olan** süreçler sayılır (`Get-Process | MainWindowTitle`), servisler/session 0 elenir. Pencere başlıkları **saklanmaz** (yalnızca "görünür pencere var mı" için kullanılır), böylece belge adları veri dosyasına girmez. Dosya/mesaj/tuş kaydı okunmaz, ağ yok. 60 gün, gün başına 120 uygulama sınırı; `%APPDATA%\MOG AI\mog-usage.json`.
- [x] **Performans düzeltmesi:** `tasklist /v` bu makinede **15,2 s** sürüyordu; 9 s zaman aşımı yüzünden hiç veri gelmiyordu. Yeni yol ~0,5 s ve dakikada bir kez çalışır.
- [x] **Onaylı hafıza kaydı:** Hafıza sekmesinde öğrenilen uygulamalar ve kurulu oyunlar listelenir; `+` düğmesi yalnızca kullanıcı bastığında "… oyununu seviyorum / … uygulamasını sık kullanıyorum" kaydı ekler.
- [x] **Hafıza düzenleme:** kayıtlar artık düzenlenebilir (`updateMemory`), sabitlenebilir ve silinebilir; tümü yerel.
- [x] **Yeni uçlar:** `GET/DELETE /api/usage`, `POST /api/usage/configure`; IPC `mog:usage-get`, `mog:usage-configure`, `mog:usage-reset`.

### 4. Güvenlik ve performans
- [x] STT köprüsü https dışı adresleri, kimlik bilgisi içeren URL'leri, özel ağa çözümlenen host'ları ve 8 MB üzeri sesi reddeder; yönlendirme izlemez.
- [x] Kullanım öğrenimi varsayılan kapalı; kapatınca zamanlayıcı durur, veri tek düğmeyle silinir.
- [x] `stt-key` Windows `safeStorage` kasasına yazılır (ai-key/tts-key ile aynı yol), `resetAll` temizler.
- [x] Riskli işlemler (dosya taşıma/silme, ses seviyesi, klasör açma) onay istemeye devam eder.
- [x] Arka plan yoklaması azaltıldı: kullanım dakikada bir, indeks izleme olay güdümlü, ses döngüsü yalnızca dinlerken.

### Doğrulama
- [x] `npx tsc --noEmit` → 0 hata. `npm run build` → 0.
- [x] `node desktop/scripts/verify-packaging.cjs` → tüm dosyalar hazır (yeni `stt.cjs`, `usage.cjs` eklendi).
- [x] **Yeni canlı servis testi** `desktop/scripts/test-local-service.cjs` (`npm --prefix desktop run test:service`): health, capabilities (`stt/games/usage`), token enjeksiyonu, 401, oyun listesi/arama, STT köprüsü (gerçek multipart gönderimi + model alanı + metin), https dışı red, kullanım açma/rapor/silme, indeks durumu/arama → **SERVICE OK**.
- [x] Yeni derleme gerçek Electron ile gizli başlatıldı: `ready — tray=true … service=http://127.0.0.1:47821`; `/api/capabilities` → `stt=True games=True usage=True`.
- [x] **Kurulum testi:** `npm run dist:win` → exit 0, NSIS sessiz kurulum (`/S`) → exit 0, kurulan uygulama `v3.3.0`, `/api/health` OK. `npm run smoke:local -- "release/win-unpacked/MOG AI.exe"` → **SMOKE OK** (mikrofon aç/kapat, 167 kısayol, 12 oyun, STT güvenlik reddi dahil).
- [x] **Ağ gürültüsü denetimi:** Chromium net-log ile yeni derlemede google.com isteği **0**; yalnızca yerel API ve yazı tipi CDN'i görüldü.
- [ ] Gerçek mikrofonla Türkçe tanıma doğruluğu ve Whisper/Edge ses kalitesi bu ortamda ölçülemedi (sesli girdi yok); Ayarlar'daki canlı metre ve motor durumu ile saha testi gerekir.

## 6.0 güncellemesi — JARVIS tarzı masaüstü deneyimi (v3.2.0)

### 1. Doğal sohbet ve ses
- [x] **`src/components/DigitalFace.tsx` (yeni):** Canvas ile çizilen fütüristik dijital yüz. Gözler, alın ışık çubuğu, HUD yayları, spektrum tikleri, yörünge parçacıkları ve **gerçek sesle açılıp kapanan ağız** (iç ağızda 18 bantlık dalga). Veri kaynağı `bands.spectrum/low/mid/high/pulse` + `levelRef`; konuşma, dinleme, düşünme ve bekleme durumlarına göre renk/enerji geçişi. `DesktopScene` içinde enerji küresinin üstünde çizilir.
- [x] **Yanıt hızı:** `useVoice` ara (interim) sonucu 850 ms kararlılıkla doğrudan gönderir; aynı cümlenin final sonucu kelime örtüşmesiyle elenir (çift mesaj yok). Final sonuç birincil yol olarak korunur.
- [x] **Ses akıcılığı:** Yanıt ~150 karakterlik doğal noktalardan (`, ; : boşluk`) bölünerek TTS kuyruğuna girer; **sonraki cümle önceki çalarken sentezlenir** (`synthCacheRef`, en fazla 8 kayıt, iptalde temizlenir). Edge ve ElevenLabs aynı yolu kullanır.
- [x] **Edge Neural hız/ton:** `desktop/main.cjs` SSML prosody artık arayüzdeki `rate`/`pitch` değerlerini kullanır (önceden sabit `+2%`/`-1Hz` idi).
- [x] Konuşma geçmişi, hafıza ve doğal üslup korunur; robotik kalıplar aynı sistem promptu ile engellenir.

### 2. Masaüstü uygulaması
- [x] **Tarayıcı açılmıyor:** `bootstrap()` artık `shell.openExternal` çağırmaz; `createWindow()` ile gömülü Electron penceresi açılır. Tepside ayrı **“Tarayıcıda aç”** maddesi var. `showMog()` masaüstü penceresini öne getirir.
- [x] **Tepsi:** “MOG'u aç”, “Tarayıcıda aç”, **“Sağ paneli aç / kapat”** (`Ctrl+B`), mikrofon durumu maddesi (“Mikrofon: açık — tamamen kapat” / “Mikrofon: kapalı — tekrar aç”), “Dinlemeyi başlat / durdur” (`Ctrl+Shift+M`), arka plan sesi, otomatik başlatma, her zaman üstte, ayarlar, tanılama günlüğü, kaldırma.
- [x] **“Kendini kapat” kill-switch:** `mic-off`/`mic-on` yerel niyetleri ve `setMicEnabled()` (context) eklendi. Kapatınca tanıma `abort()`, `getUserMedia` izleri `stop()`, `AudioContext` kapanır; `mog-prefs.json` içine `micEnabled:false` yazılır ve otomatik dinleme yeniden başlamaz. Geri açma: tepsi maddesi, `Ctrl+Shift+M`, panel düğmesi veya “mikrofonu aç” komutu. Durum `mog:mic-state` ile tüm renderer'lara yayınlanır.
- [x] **Sağ panel** aç/kapa tercihi korunur; tepsi ve `POST /api/panel-toggle` aynı `mog:panel-toggle` olayını tetikler.

### 3. Bilgisayar kontrolü ve indeksleme
- [x] **Kurulu uygulama dizini (`desktop/indexer.cjs`):** `installedApps()` üç güvenli kaynağı birleştirir — (1) iki sabit Başlat menüsü klasöründeki `.lnk` kısayolları (kaldırma kısayolları hariç), (2) `%LOCALAPPDATA%\Microsoft\WindowsApps` App Execution Alias'ları (`cmd/powershell/wt/wsl/python/node` gibi terminal ana bilgisayarları elenir), (3) sabit Windows uygulamaları (Hesap Makinesi, Paint, Not Defteri, Gezgin, Ses Kaydedici, Ekran Alıntısı). Sonuç 60 sn önbelleklenir.
- [x] **Adla açma:** `findInstalledApp()` Türkçe normalizasyon + takma ad sözlüğü ile skorlar (“hesap” → Hesap Makinesi, “gezgin” → Dosya Gezgini, “vs code” → Visual Studio Code) ve `openInstalledApp()` öğeyi `shell.openPath` ile açar — serbest komut yok.
- [x] **Yeni IPC:** `mog:open-app-name`, `mog:apps-list`; **yeni HTTP:** `POST /api/open-app-name`, `GET /api/apps?q=`. `openApp()` bilinen yol bulunamazsa otomatik olarak ada göre açmayı dener.
- [x] **Doğal komut:** “X'i aç / başlat / çalıştır” kalıbı katalogda yoksa `app-open-name` eylemine dönüşür (Türkçe iyelik eki `Spotify'ı` temizlenir).
- [x] **Kontrol modülü:** “Kurulu uygulamalar” bölümü (Başlat menüsü · N) aranabilir çipler hâlinde gerçek kısayolları listeler.
- [x] Yeni dosya algılama (`fs.watch`) ve meta veri indeksi aynen korunur; indeksleme tek seferlik/arka plandır.

### 4. Yetkilendirme ve güvenlik
- [x] Tüm yeni kanallar `trustedSender` doğrulaması ve jeton (`X-MOG-Token`) gerektirir; jetonsuz istek 401 (canlı test edildi).
- [x] Yalnızca sabit/izinli yollar ve Windows'a devredilen kısayol açma; serbest terminal, `exec` ve kullanıcı metninden komut üretimi yok.
- [x] Hassas dosya/klasör dışlamaları ve `.lnk` filtresi korunur; hiçbir dosya adı/yolu internete gönderilmez.
- [x] EXE `requestedExecutionLevel: asInvoker` (normal kullanıcı yetkisi); yönetici onayı yalnızca gerektiğinde NSIS/UAC tarafından istenir.

### 5. Paketleme ve doğrulama (gerçek çalıştırma)
- [x] `desktop/scripts/make-installer-assets.cjs` (yeni): `assets/installer/wizard.bmp` (164×314) ve `header.bmp` (150×57) dosyalarını **bağımlılıksız** üretir; `--verify`/`--force`. `dist:win`/`dist:dir` ve workflow preflight'ına bağlandı (eksikse build düşmez).
- [x] `better-sqlite3` → **optionalDependencies**. Python/node-gyp olmayan makinede bile `npm install` tamamlanır; SQLite yoksa JSON hafıza yedeği kullanılır ve build düşmez.
- [x] `desktop/scripts/smoke-local.cjs` (yeni): paketlenmiş EXE'yi gizli başlatıp `/api/health`, jeton enjeksiyonu, `/api/apps`, `/api/mic` (kapat → kalıcılık → aç), jetonsuz istek reddi ve `/api/stats` doğrular; `npm run smoke:local`. Workflow'a **“Desktop endpoint smoke test”** adımı eklendi.
- [x] `verify-installer.cjs` asar eşiği 500 KB → 150 KB (SQLite artık pakette yok; asıl kontrol `REQUIRED_ASAR` + `statFile` çapraz doğrulaması).
- [x] **Gerçek Windows build (bu makine):** `npm run dist:win` → exit 0. `desktop/release/MOG-AI-Setup.exe` **88.049.972 bayt**, PE `MZ`, SHA-256 `790e0e73…`. asar 40 girdi; `main/preload/local-server/indexer/edge-tts`, `renderer/index.html` (584 KB), `icon.ico`/`icon.png`, `app-update.yml`, sihirbaz BMP'leri doğrulandı.
- [x] **Gerçek çalışma testi:** gizli başlatma `health v3.2.0`; görünür başlatma `window — masaüstü penceresi açılıyor` (tarayıcı açılmadı); **167 kurulu uygulama** bulundu; `POST /api/open-app-name {"name":"hesap makinesi"}` → `{"ok":true,…,"path":"C:\\WINDOWS\\System32\\calc.exe"}` ve `CalculatorApp` süreci başladı; mikrofon kill-switch kalıcı; jetonsuz istek 401; `/api/stats` gerçek CPU.
- [x] `npx tsc --noEmit` temiz, `npm run build` başarılı (598 KB tek dosya), tüm `.cjs` dosyaları `node --check` temiz.
- [ ] Bu makinede **Geliştirici Modu** kapalı olduğu için `electron-builder`'ın winCodeSign arşivi çıkarılamadı (macOS sembolik bağlantıları). Build, önceden çıkarılmış ve `darwin` klasörü ayıklanmış dizinle (`%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0`) tamamlandı; bu yalnızca yerel ortam workaround'ıdır, depo/CI'yı etkilemez.
- [ ] Bu EXE GitHub Release'e **henüz yüklenmedi**; yayın için `.github/workflows/windows-build.yml` çalıştırılmalı (site o zamana kadar önceki asset'i indirir).
- [ ] İmzalama sertifikası yok; SmartScreen uyarısı beklenir.
- [ ] Gerçek Türkçe mikrofon + Web Speech doğruluğu ve Edge Neural ses kalitesi bu ortamda ölçülemedi (mikrofon/servis yok).



## 5.0 güncellemesi — Discord/Spotify benzeri kurulum ve açılmama düzeltmeleri (v3.1.0)

- [x] **Markalı NSIS sihirbazı:** MOG logolu sol panel (`assets/installer/wizard.bmp`), üst başlık (`header.bmp`), uygulama ikonu, kurulum konumu seçimi, ilerleme çubuğu, masaüstü + Başlat menüsü kısayolları, "Run MOG AI" onayı.
- [x] **Kurulum sihirbazı gerçekten çalıştı:** Wine/Xvfb altında kurulum ekranları açıldı, ilerleme ve bitiş sayfaları görüntülendi. Sessiz `/S` kurulum exit 0.
- [x] **Kurulum sonuçları doğrulandı:** `%LOCALAPPDATA%\Programs\MOG AI\MOG AI.exe`, `Uninstall MOG AI.exe`, `resources/renderer/index.html`, masaüstü `MOG AI.lnk`, Başlat menüsü `MOG AI.lnk`, `HKCU\...\Run` `--hidden` kaydı ve kaldırma kaydı (`DisplayName`, `UninstallString`).
- [x] **Kaldırma testi:** sessiz kaldırıcı çalıştı, ardından yeniden kurulum başarılı. `customUnInstall` Run kayıtlarını temizler; kullanıcı verileri korunur.
- [x] **Açılmama düzeltmeleri (`desktop/main.cjs`):**
  - çift örnek artık sessizce çıkmıyor; mevcut MOG'u 47821–47828 üzerinden bulup tarayıcıda açar, bulamazsa pencereyi açar;
  - Windows'ta varsayılan olarak `app.disableHardwareAcceleration()` (Canvas 2D yeterli; `MOG_ENABLE_GPU=1` ile açılır);
  - görünür splash, `app.setName("MOG AI")`, `setAppUserModelId("ai.mog.desktop")`;
  - yerel servis için 20 sn timeout + `/api/health` yoklaması; sağlıksızsa gömülü pencere;
  - `did-fail-load` / `render-process-gone` / uncaught hatalar için tanılama penceresi ve `%APPDATA%\MOG AI\mog-startup.log`;
  - 25 sn watchdog: ne servis ne pencere açıldıysa hata penceresi;
  - Tepsi: tarayıcıda aç, gömülü pencere, mikrofon, arka plan sesi, otomatik başlatma, tanılama günlüğü, kurulum klasörü, kaldırma aracı, çıkış.
- [x] **Otomatik başlatma:** NSIS `customInstall` `--hidden` kaydı; çift kayıt üreten ilk-çalıştırma kodu kaldırıldı.
- [x] **Render indirme butonu:** doğrudan `https://github.com/simsekemirhan/MOG-AI/releases/latest/download/MOG-AI-Setup.exe`; sunucu `/download/windows` yalnızca doğrulanmış 302 döndürür, yerel/yeniden paketleme yok, `*.exe` SPA fallback engelli.
- [x] **Linux Electron bootstrap testi:** splash → yerel servis `http://127.0.0.1:47821` → `/api/health` `{"ok":true,"mog":true}` → renderer servis edildi → tray hazır → hazır log. SQLite native modülü olmadığında JSON hafıza yedeğine düştü.
- [x] **Windows smoke testi workflow'a eklendi:** kur → `--hidden` başlat → health → HTML → kapat → sessiz kaldır → exe/Run kaydı temizliği doğrula. 16 adım, YAML + actionlint temiz.
- [x] **Yeni kurulum dosyası:** **87.280.755 bayt**, PE `MZ`, SHA-256 `f087f539ce2a432d23a5e1b6a25d70327d63dc557224cd76680f21d9a7e23456`. asar içinde main/preload/local-server/indexer/edge-tts; renderer HTML, ikonlar ve `app-update.yml` doğrulandı.
- [x] `npm run build`, `npx tsc --noEmit`, tüm PowerShell adımları ayrıştırma, actionlint temiz. AI proxy model listesi + SSE streaming smoke testi geçti.
- [ ] **Gerçek Windows makinede son kullanıcı testi yapılmadı.** Eski 86 MB asset Wine altında Chromium çökmesi verdi (Wine kısıtı); yeni pakette GPU kapatma, hata penceresi ve smoke test eklendi. Kesin kurulum/başlatma doğrulaması GitHub Actions `windows-latest` smoke adımının sonucudur.
- [ ] **Yeni 3.1.0 EXE henüz GitHub Release'e yüklenmedi.** Mevcut `latest` asset eski 3.0.0 (90.637.731 bayt / `910c3f27…`) olabilir. Yeni dosyanın yayınlanması için workflow çalıştırılmalıdır; site o zamana kadar eski sürümü indirebilir. Bu, EXE'nin kendisinde değil yayın adımındadır. Yeni yerel kurulum: 87.280.755 bayt / `f087f539…`.
- [ ] İmzalama sertifikası yok; SmartScreen uyarısı beklenir.

## 4.0 güncellemesi — 581 KB HTML indirme sorunu ve doğrudan GitHub yönlendirmesi

- **Kök neden:** UI varsayılan indirme adresi `/downloads/MOG-AI-Setup.exe` idi; depoda yerel EXE kalmadığı için statik/SPA sunucu bu yolu `index.html` (581 KB) ile 200 döndürüyordu. Ayrıca Render sunucusu yerel dosya varsa onu akıtıyordu.
- [x] `src/lib/release.ts`: yerel `/downloads/...` varsayılanı kaldırıldı. API'deki `directUrl` (GitHub asset) önceliklidir; statik durumda varsayılan `https://github.com/simsekemirhan/MOG-AI/releases/latest/download/MOG-AI-Setup.exe`.
- [x] `src/components/DownloadModal.tsx`: indirme bağlantısı doğrudan GitHub Releases asset'ine gider (`target=_blank`); boyut ve SHA-256 gösterilir. Yerel `/downloads/` bağlantısı yoktur.
- [x] `index.html`: statik/SPA fallback HTML'si `*.exe` veya `/download/windows` yolunda yüklenirse erken `location.replace` ile doğrudan GitHub asset'ine yönlendirme. Playwright ile doğrulandı: indirme olayı `MOG-AI-Setup.exe` olarak tetiklendi, HTML kaydedilmedi.
- [x] `server/web-server.mjs`: yerel installer akışı **tamamen kaldırıldı**. `/api/version` GitHub API'sinden asset adı/boyut/digest/browser_download_url alır. `/download/windows` yalnızca API + HEAD doğrulaması başarılıysa **302** ile doğrudan GitHub'a yönlendirir. HTML/yanlış içerik tipi, <40 MB, boyut uyuşmazlığı veya kendine yönlendirme reddedilir; hata **503 JSON**. `/download/windows/sha256` GitHub digest'ini döner. `*.exe` ve `/downloads/*` statik SPA fallback'ine düşmez, **404 JSON** döner.
- [x] `MOG_EXE_URL` yalnızca https + gerçek ikili (>40 MB, HTML değil) ise kullanılır; geçersiz/eski değerde uyarı loglanır ve kanonik GitHub asset'ine düşülür. Varsayılan repo `simsekemirhan/MOG-AI` (`MOG_GITHUB_REPO`/`RENDER_GIT_REPO_SLUG` ile override).
- [x] `server/verify-download.cjs`: `/api/version`, 302, doğrudan GitHub HEAD, yerel EXE 404; `--download` ile **sitenin `/download/windows` endpoint'inden** indirip GitHub digest'iyle bayt/SHA-256 karşılaştırması. Son çalıştırma: 87.280.755 bayt, SHA-256 eşleşti.
- [x] **Gerçek test:** GitHub Release asset'i **87.280.755 bayt (83,24 MiB)**, SHA-256 `f087f539ce2a432d23a5e1b6a25d70327d63dc557224cd76680f21d9a7e23456`. `/download/windows` üzerinden indirilen dosya **87.280.755 bayt**, SHA-256 **birebir eşleşti**; GitHub `SHA256SUMS.txt` içeriği de aynı.
- [x] Negatif testler: geçersiz repo → 503 JSON; `MOG_EXE_URL` HTML → 503 JSON; `/downloads/MOG-AI-Setup.exe` → 404 JSON; `/foo.exe` → 404 JSON; SPA `/settings` → 200 HTML (normal).
- [x] Playwright: Node sunucusunda ve statik Vite preview'de indirme bağlantısı doğrudan `https://github.com/simsekemirhan/MOG-AI/releases/...` oldu; `/downloads/` bağlantısı yok.
- [x] `npm run build`, `npx tsc --noEmit`, YAML/actionlint temiz.
- [ ] Render'da gerçek deploy sonrası son kontrol kullanıcı tarafından yapılmalı; servis **Node web service** olmalıdır (statik site değil). UI statik durumda da doğrudan GitHub'a gider.
- [ ] EXE imzasız; SmartScreen uyarısı beklenir.

## 3.8 güncellemesi — ICO ve eksik dosya hatalarının kalıcı çözümü

- [x] **`desktop/assets/icon.ico` yeniden üretildi** (MOG logosu; 256/128/64/48/32/16, geçerli `00 00 01 00` başlığı). 32 px önizleme görsel olarak doğrulandı.
- [x] **`desktop/scripts/make-icon.cjs`** eklendi: PNG'yi bağımlılıksız çözer (zlib + PNG filtreleri), çok boyutlu BMP tabanlı ICO üretir, `--verify` ve `--force` destekler. ICO eksik/bozuksa CI'da otomatik üretir.
- [x] **`desktop/scripts/verify-packaging.cjs`** eklendi: tüm zorunlu kaynak/yapılandırma dosyalarını, `files` ve `extraResources` yollarını, `repository`/`version`/`--publish never` ve `publish/channel` alanlarını tek seferde denetler; eksikleri toplu raporlar; ICO'yu gerektiğinde üretir.
- [x] `desktop/package.json`: `prepare:icon`, `verify:packaging` eklendi; `dist:win`/`dist:dir` artık sırasıyla ikon doğrulama + paketleme ön kontrolü + electron-builder çalıştırır.
- [x] `.github/workflows/windows-build.yml`: `Preflight — verify all required files` adımı eklendi; bağımlılıklardan önce kaynak kontrolü ve ICO doğrulama, build sonrasında tam kontrol yapar. 15 adım, YAML + actionlint temiz.
- [x] **Yerel build (tarihsel):** `npm run dist:win` → exit 0; paket içeriği doğrulandı. Kanonik yayın artık GitHub Actions asset'idir. Paket içinde `MOG AI.exe`, `app.asar` (main/preload/local-server/indexer/edge-tts), `renderer/index.html`, `assets/icon.png + icon.ico`, `app-update.yml`, `latest.yml` doğrulandı.
- [x] Eksik dosya testi: `indexer.cjs` ve `edge-tts.cjs` geçici olarak kaldırıldığında doğrulayıcı ikisini de **tek çıktıda** listeledi ve exit 1 verdi; geri konunca exit 0.
- [x] Render indirme testi: `/download/windows` 200, 87.016.625 bayt, attachment; indirilen dosyanın SHA-256'sı eşleşti. `/api/version` `available:true`, `/download/windows/sha256` doğru.
- [x] `npm ci` (kök + desktop), `npm run build`, `npx tsc --noEmit`, YAML/actionlint temiz.
- [ ] Kurulum gerçek Windows makinede çalıştırılmadı; depodaki EXE Linux'ta üretildi, SQLite ABI'si nedeniyle JSON hafıza yedeği kullanılır. Windows-native sürüm GitHub Actions çıktısıdır.
- [ ] Kod imzalama sertifikası yok; SmartScreen uyarısı beklenir.

## 3.7 güncellemesi — Uçtan uca EXE build ve yayın doğrulaması

- [x] `desktop/assets/icon.ico` (16–256 px) oluşturuldu; eksik ikon build hatası giderildi.
- [x] `desktop/package.json`: sürüm 3.0.0 (v3.1.0 kurulum deneyimiyle yükseltildi); `repository`=`https://github.com/simsekemirhan/MOG-AI.git`, homepage/bugs/author; `dist:win` ve `dist:dir` → `--publish never`; postinstall artık fatal değil.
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
