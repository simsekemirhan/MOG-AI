/* MOG AI — real integration test for the desktop local service.
 * Starts the loopback service with the built renderer, exercises the new
 * endpoints (stt, games, usage, index) and a mock transcription server.
 * Usage: node desktop/scripts/test-local-service.cjs
 */
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const { startLocalServer } = require("../local-server.cjs");
const { LocalIndexer } = require("../indexer.cjs");
const { UsageTracker } = require("../usage.cjs");

const root = path.resolve(__dirname, "..", "..");
const rendererDir = path.join(root, "dist");
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "mog-test-"));
let filesRoot = null;
let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "✔" : "✖"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

function mockSttServer() {
  // Mimics an OpenAI-compatible /v1/audio/transcriptions endpoint.
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("latin1");
        const hasModel = /name="model"/.test(body);
        const hasFile = /name="file"; filename="mog-voice\./.test(body);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ text: hasModel && hasFile ? "mogu ac ve spotify calistir" : "eksik form" }));
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

(async () => {
  if (!fs.existsSync(path.join(rendererDir, "index.html"))) {
    console.error("dist/index.html yok; önce npm run build çalıştır.");
    process.exit(2);
  }
  const indexer = new LocalIndexer({ userDataDir });
  const usage = new UsageTracker({ userDataDir, enabled: true });
  const service = await startLocalServer({
    rendererDir,
    userDataDir,
    indexer,
    usage,
    usageSet: (enabled) => usage.setEnabled(enabled),
    portPreferred: 47921,
  });
  if (!service) {
    console.error("Yerel servis başlatılamadı.");
    process.exit(1);
  }
  const base = service.origin;
  const auth = { "Content-Type": "application/json", "X-MOG-Token": service.token, Connection: "close" };
  const mock = await mockSttServer();
  // A blocking `tasklist` sample can outlive an idle keep-alive socket, so the
  // test client always opens a fresh connection (Connection: close above).
  const request = async (pathname, init = {}) => fetch(`${base}${pathname}`, { ...init, headers: { ...auth, ...(init.headers || {}) } });
  const readJson = async (pathname, init) => (await request(pathname, init)).json();
  try {
    const health = await (await fetch(`${base}/api/health`)).json();
    check("health", health.mog === true, `v${health.version}`);

    const caps = await (await fetch(`${base}/api/capabilities`)).json();
    check("capabilities: stt + usage + games", caps.stt === true && caps.games === true && caps.usage === true);

    const html = await (await fetch(`${base}/`)).text();
    check("token enjeksiyonu", /__MOG_LOCAL_TOKEN__="[a-f0-9]{32,}"/.test(html));

    const unauth = await fetch(`${base}/api/games`);
    check("jetonsuz istek reddi", unauth.status === 401, `HTTP ${unauth.status}`);

    const games = await (await fetch(`${base}/api/games`, { headers: auth })).json();
    check("oyun listesi", Array.isArray(games.games) && games.games.length > 0, `${games.games?.length ?? 0} oyun`);
    const gameQuery = await (await fetch(`${base}/api/games?q=counter`, { headers: auth })).json();
    check("oyun arama", Array.isArray(gameQuery.games) && gameQuery.games.length > 0, gameQuery.games?.[0]?.name ?? "-");

    const audio = Buffer.from("0123456789abcdef".repeat(64)).toString("base64");
    const stt = await (
      await fetch(`${base}/api/stt`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          baseUrl: `http://127.0.0.1:${mock.port}/v1`,
          model: "whisper-1",
          language: "tr",
          mime: "audio/webm",
          audio,
        }),
      })
    ).json();
    check("stt köprüsü (form + model + metin)", stt.ok === true && /mogu ac/.test(stt.text || ""), stt.text || stt.message);

    const sttBlocked = await (
      await fetch(`${base}/api/stt`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ baseUrl: "http://example.com/v1", model: "whisper-1", audio }),
      })
    ).json();
    check("stt https dışı adresi reddediyor", sttBlocked.ok === false, sttBlocked.message);

    usage.sample();
    const usageOpen = await readJson("/api/usage/configure", { method: "POST", body: JSON.stringify({ enabled: true }) });
    check("kullanım öğrenimi açma", usageOpen.ok === true && usageOpen.enabled === true);
    const report = await readJson("/api/usage");
    check("kullanım raporu", report.ok === true && Array.isArray(report.insights), `${report.insights?.length ?? 0} kayıt · ${report.samples ?? 0} örnek`);
    const cleared = await readJson("/api/usage", { method: "DELETE" });
    check("kullanım verisini silme", cleared.ok === true);

    const status = await readJson("/api/index/status");
    check("indeks durumu", typeof status.indexed === "number", `${status.indexed} öğe · ${status.games} oyun · ${status.music} müzik`);

    const search = await readJson("/api/index/search?q=desktop");
    check("indeks araması", search.ok === true && Array.isArray(search.results), `${search.total ?? 0} sonuç`);

    /* New v3.4 endpoints: explicit roots, drive list and file operations. */
    filesRoot = fs.mkdtempSync(path.join(os.homedir(), "mog-ops-test-"));
    fs.mkdirSync(path.join(filesRoot, "alt"), { recursive: true });
    fs.writeFileSync(path.join(filesRoot, "kaynak.txt"), "veri");
    const configured = await readJson("/api/index/configure", {
      method: "POST",
      body: JSON.stringify({ enabled: true, roots: [filesRoot], exclusions: [], autoWatch: false, maxFiles: 2000 }),
    });
    check("indeks yapılandırma (özel kök)", configured.indexable === true && configured.roots?.length === 1, configured.roots?.[0]);

    const drives = await readJson("/api/index/drives");
    check("disk listesi ucu", drives.ok === true && Array.isArray(drives.drives), `${drives.drives?.length ?? 0} disk`);

    const mkdir = await readJson("/api/index/create-folder", {
      method: "POST",
      body: JSON.stringify({ parent: filesRoot, name: "Yeni Klasor" }),
    });
    check("klasör oluşturma ucu", mkdir.ok === true && fs.existsSync(path.join(filesRoot, "Yeni Klasor")), mkdir.message);

    const write = await readJson("/api/index/write-file", {
      method: "POST",
      body: JSON.stringify({ parent: filesRoot, name: "not", content: "merhaba" }),
    });
    check("dosya yazma ucu", write.ok === true && fs.existsSync(path.join(filesRoot, "not.txt")), write.message);

    const copy = await readJson("/api/index/copy", {
      method: "POST",
      body: JSON.stringify({ source: path.join(filesRoot, "kaynak.txt"), destination: path.join(filesRoot, "alt") }),
    });
    check("kopyalama ucu", copy.ok === true, copy.message);

    const rename = await readJson("/api/index/rename", {
      method: "POST",
      body: JSON.stringify({ path: path.join(filesRoot, "alt", "kaynak.txt"), name: "kopya.txt" }),
    });
    check("yeniden adlandırma ucu", rename.ok === true && fs.existsSync(path.join(filesRoot, "alt", "kopya.txt")), rename.message);

    const deep = await readJson("/api/index/deep-search?q=kopya");
    check("derin arama ucu", deep.ok === true && deep.deep === true, `${deep.total ?? 0} sonuç`);

    const install = await readJson("/api/index/install", { method: "POST", body: JSON.stringify({ spec: "7zip" }) });
    check("kurulum köprüsü masaüstü yokken reddediyor", install.ok === false, install.message);
  } catch (error) {
    console.error(`✖ test hatası: ${error.message}`);
    failures += 1;
  } finally {
    mock.server.close();
    await service.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
      if (filesRoot) fs.rmSync(filesRoot, { recursive: true, force: true });
    } catch {
      /* noop */
    }
    console.log(failures === 0 ? "SERVICE OK" : `${failures} sorun`);
    process.exit(failures === 0 ? 0 : 1);
  }
})();
