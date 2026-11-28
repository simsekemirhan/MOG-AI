# MOG AI — Kişisel Yapay Zekâ Asistanı (v3.0)

MOG, Windows masaüstünün sağ tarafında çalışan; sesli/yazılı sohbet eden, gerçek internet kaynaklarıyla araştırma yapan, izin verdiği uygulamaları açan ve tercihlerini hatırlayan JARVIS tarzı bir kişisel asistandır.

**Dağıtım/ses iyileştirmeleri (uygulama v3.0.0):** `MOG-AI-Setup.exe` sabit adı ve SHA-256 doğrulamalı otomatik GitHub Release; Render'da `MOG_GITHUB_REPO` ile gerçek indirme doğrulaması; gerçek mikrofon ve TTS spektrumuna bağlı enerji küresi; düşünme/dinleme/konuşma geçişleri; Chrome bağlamsal uyandırma ipuçları; Edge nöral seste hız/ton eşleme.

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

### 2.2 Windows kurulumu (GitHub Actions)

Actions → **Build Windows installer & Release** → *Run workflow*. İş akışı:

1. `npm ci && npm run build` ile arayüzü derler.
2. `desktop` bağımlılıklarını kurar ve **MOG-AI-Setup.exe** üretir (`desktop/electron-builder.yml`, NSIS x64, tek kullanıcı).
3. Dosya boyutunu ve SHA-256 özetini doğrular.
4. Artifact yükler ve `desktop/package.json` sürümüyle (`v3.0.0`) **GitHub Release** yayınlar.

Etiketle otomatik sürüm:

```bash
git tag v3.0.0
git push origin v3.0.0
```

Release asset adı sabittir: `MOG-AI-Setup.exe`. `desktop/package.json` sürümünü artırıp yeni tag attığında yeni sürüm yayınlanır.

### 2.3 Render

1. Render → **New → Blueprint** → depoyu bağla. `render.yaml` otomatik okunur.
2. Servis türü **Node web service** olmalı (static site değil).
3. Build Command: `npm ci && npm run build`
4. Start Command: `node server/web-server.mjs`
5. Health Check Path: `/healthz`
6. Environment Variables:
   - `MOG_GITHUB_REPO` = `KULLANICI/REPO` → indirme adresi `https://github.com/KULLANICI/REPO/releases/latest/download/MOG-AI-Setup.exe` olur. **Önerilen, tek değişken.**
   - `MOG_EXE_URL` = alternatif doğrudan EXE URL'si (CDN). Tanımlıysa GitHub türetiminden önceliklidir.
   - `MOG_RELEASES_URL` = opsiyonel sürümler sayfası. `MOG_GITHUB_REPO` varken otomatik türetilir.
   - `PORT` Render tarafından verilir; elle tanımlamayın.

`/download/windows` her zaman **önce dosyanın gerçekten erişilebilir olduğunu doğrular** (HEAD, gerekirse 1 baytlık Range). Dosya yoksa sahte indirme yerine açıklayıcı `503` döner. `/api/version` aynı durumu siteye taşır; indirme düğmesi ancak gerçek dosya varsa aktifleşir.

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

### Evren AI (Cline uyumlu bağlantı)

- Base URL ve Model ID alanları Cline'daki “OpenAI Compatible” yapılandırmasıyla aynı işlevi görür.
- `Custom Headers`: isteğe eklenen `Ad: değer` başlıkları. `Authorization` API Key alanından üretilir; `Host`, `Cookie`, `Origin` gibi başlıklar güvenlik için kullanıcı tarafından değiştirilemez.
- `Reasoning Effort`: `none / low / medium / high`. Destekleyen modellerde OpenAI uyumlu `reasoning_effort` alanı gönderilir; desteklemeyen uçlar bu alanı yok sayabilir.
- İstekler `stream: true` ile gönderilir. Yanıt SSE (`text/event-stream`) olarak parça parça işlenir, ilk token gecikmesi ölçülür ve TTS'e cümle tamamlandıkça aktarılır.
- Evren gateway'i tarayıcıdan CORS başlığı döndürmeyebilir. Bu durumda tarayıcı doğrudan bağlanamaz; **masaüstü uygulaması** isteği Electron ana sürecinden geçirerek CORS'u devre dışı bırakır (`mog:ai-stream`). Web önizlemede sağlayıcı hatası açıkça gösterilir.
- Evren anahtarı ilk kullanımda `403 terms_not_accepted` döndürürse kullanım koşullarını `evren.ssyz.org.tr` hesabından **kendin** inceleyip kabul etmelisin. MOG bunu otomatik kabul etmez.
- Gateway limitleri (28.11.2026): 15M token/gün, 2.5M token/5 dk, 32 eşzamanlı istek.

### Ollama (ücretsiz, yerel)

```bash
ollama serve
ollama pull llama3.2
```

Tarayıcıdan bağlanmak için Ollama'ya köken izni verin:

```powershell
# Windows PowerShell — geliştirme kökenleri
setx OLLAMA_ORIGINS "http://localhost:5173,http://localhost:4173"
```

Paketlenmiş Electron uygulaması `file://` üzerinden yüklenir. Yerel Ollama'ya doğrudan tarayıcı isteği CORS tarafından engellenirse:

```powershell
setx OLLAMA_ORIGINS "*"
```

`*` izni yalnızca makinenizdeki güvenilir uygulamalar için kullanın; varsayılan olarak kapalıdır. Ollama ayardan sonra yeniden başlatılmalıdır. **Ollama + Electron kombinasyonu bu ortamda test edilmedi**; bağlantı testi düğmesi gerçek durumu gösterir.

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
- ✅ `npm ci && npm run build` temiz; `.github/workflows/build-windows.yml`, `render.yaml`, `desktop/electron-builder.yml` YAML olarak ayrıştırıldı; `.gitignore` node_modules/dist/release/.env/DB/log dosyalarını dışlıyor.
- ✅ Yerel SSE: `X-MOG-Token` başlıklı `/api/events` bağlantısı; `index-status` olayı UI'de canlı sayıyı güncelledi; jeton URL'de taşınmıyor.
- ✅ Yerel arayüz Playwright testi: `window.mogAPI.transport === "local-http"`, gerçek `/api/stats`, "Yerel servis · bağlı" göstergesi, panel daraltma/açma, indirme modalı masaüstü durumu, 390px'te taşma yok.
- ✅ Dosya indeksi Node testi: `.ssh`, `.env`, `id_rsa`, `node_modules` dışlandı; klasör indekslendi; arama/taşıma/kök dışı ret/canlı izleme/persist doğrulandı.
- ✅ Türkçe uyandırma normalizasyonu: `MOG`, `mok`, `möğ`, `mogaç`, `Moc ...` eşleşti; alakasız cümle eşleşmedi.
- ⚠️ Windows Electron paketi ve kullanıcının gerçek mikrofonu bu Linux sandbox'ta çalıştırılamadı. Yerel servis Node üzerinde uçtan uca test edildi; Windows EXE için GitHub Actions workflow hazır. IPC AI proxy, Edge TTS, uygulama yolları, PowerShell ses betiği, SQLite ve safeStorage Windows'ta saha testi bekliyor.
- ⚠️ Tarayıcıda Evren/Cline benzeri uçlar CORS engeline takılabilir; masaüstü köprüsü bunu çözer.
- ⚠️ 28.11.2026 itibarıyla anahtarsız ücretsiz bulut LLM uçları güvenilir değil (401/429). Hiçbir sağlayıcı “çalışıyor” gibi gösterilmez; bağlantı testi gerçek sonucu verir.
- ⚠️ Paketlenmiş Electron'da tarayıcı konuşma tanıma kısıtlıdır (yukarıya bakın).
- ⚠️ Edge Neural, Microsoft'un resmî olmayan Edge okuma uç noktasını kullanır; servis değişirse sistem sesine düşer.
