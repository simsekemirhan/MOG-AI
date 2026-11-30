/* MOG AI — yerel servis uç noktaları için canlı smoke testi.
 * Kullanım: node desktop/scripts/smoke-local.cjs "C:\\...\\MOG AI.exe"
 */
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const exe = process.argv[2];
if (!exe || !fs.existsSync(exe)) {
  console.error("EXE yolu gerekli.");
  process.exit(2);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function health(port) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1200) });
      if (response.ok) return response.json();
    } catch {
      /* starting */
    }
    await wait(400);
  }
  return null;
}

(async () => {
  const child = spawn(exe, ["--hidden"], { detached: false, stdio: "ignore" });
  let failures = 0;
  const check = (label, ok, detail = "") => {
    console.log(`${ok ? "✔" : "✖"} ${label}${detail ? ` — ${detail}` : ""}`);
    if (!ok) failures += 1;
  };
  try {
    const info = await health(47821);
    check("health", Boolean(info && info.mog), info ? `v${info.version}` : "yanıt yok");
    if (!info) throw new Error("servis açılmadı");

    const html = await (await fetch("http://127.0.0.1:47821/")).text();
    const token = /__MOG_LOCAL_TOKEN__="([a-f0-9]{32,})"/.exec(html)?.[1];
    check("token enjeksiyonu", Boolean(token), token ? `${token.slice(0, 8)}…` : "yok");
    const auth = { "Content-Type": "application/json", "X-MOG-Token": token || "" };

    const apps = await (await fetch("http://127.0.0.1:47821/api/apps", { headers: auth })).json();
    check("kurulu uygulama listesi", Array.isArray(apps.apps), `${apps.apps?.length ?? 0} kısayol`);
    if (apps.apps?.length) console.log(`   örnek: ${apps.apps.slice(0, 5).map((a) => a.name).join(", ")}`);

    const found = await (await fetch("http://127.0.0.1:47821/api/apps?q=" + encodeURIComponent("microsoft"), { headers: auth })).json();
    check("uygulama arama", Array.isArray(found.apps), `${found.apps?.length ?? 0} sonuç`);

    const micOff = await (await fetch("http://127.0.0.1:47821/api/mic", { method: "POST", headers: auth, body: JSON.stringify({ enabled: false }) })).json();
    check("mikrofon kapatma", micOff.ok === true && micOff.enabled === false, micOff.message);
    const micState = await (await fetch("http://127.0.0.1:47821/api/mic", { headers: auth })).json();
    check("mikrofon durumu kalıcı", micState.enabled === false, String(micState.enabled));
    const micOn = await (await fetch("http://127.0.0.1:47821/api/mic", { method: "POST", headers: auth, body: JSON.stringify({ enabled: true }) })).json();
    check("mikrofon açma", micOn.ok === true && micOn.enabled === true, micOn.message);

    const unauth = await fetch("http://127.0.0.1:47821/api/apps");
    check("jetonsuz istek reddi", unauth.status === 401, `HTTP ${unauth.status}`);

    const stats = await (await fetch("http://127.0.0.1:47821/api/stats", { headers: auth })).json();
    check("sistem telemetrisi", Number.isFinite(stats.cpu), `CPU %${Math.round(stats.cpu)}`);

    // 3.3: yeni yetenekler canlı süreçte doğrulanır.
    const caps = await (await fetch("http://127.0.0.1:47821/api/capabilities", { headers: auth })).json();
    check("yeni yetenekler (stt/games/usage)", caps.stt === true && caps.games === true && caps.usage === true, `v${caps.version}`);

    const games = await (await fetch("http://127.0.0.1:47821/api/games", { headers: auth })).json();
    check("kurulu oyun indeksi", Array.isArray(games.games), `${games.games?.length ?? 0} oyun`);

    const usage = await (await fetch("http://127.0.0.1:47821/api/usage", { headers: auth })).json();
    check("kullanım raporu ucu", usage.ok === true && Array.isArray(usage.insights), `${usage.insights?.length ?? 0} kayıt · açık=${usage.enabled}`);

    const sttReject = await (
      await fetch("http://127.0.0.1:47821/api/stt", {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ baseUrl: "http://example.com/v1", model: "whisper-1", audio: "AAAA" }),
      })
    ).json();
    check("stt güvenlik reddi", sttReject.ok === false, sttReject.message);
  } catch (error) {
    console.error(`✖ smoke test hatası: ${error.message}`);
    failures += 1;
  } finally {
    try {
      child.kill();
    } catch {
      /* noop */
    }
    await wait(900);
    // Electron alt süreçleri kalabilir; kalıntıyı temizle.
    try {
      const { spawnSync } = require("node:child_process");
      if (process.platform === "win32") {
        spawnSync("taskkill", ["/F", "/T", "/IM", path.basename(exe)], { windowsHide: true });
      }
    } catch {
      /* noop */
    }
    await wait(500);
    console.log(failures === 0 ? "SMOKE OK" : `${failures} sorun`);
    process.exit(failures === 0 ? 0 : 1);
  }
})();
