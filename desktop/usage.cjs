/* MOG AI — local, opt-in usage learning.
 *
 * Privacy model:
 *  - OFF by default. Only starts after the user enables "Kullanım öğrenimi".
 *  - reads window titles with `tasklist` (local OS command) once a minute
 *  - aggregates seconds per app per day into %APPDATA%\MOG AI\mog-usage.json
 *  - never reads file contents, messages or keystrokes; no network access
 *  - the user can view and delete everything from the Memory tab
 */
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SAMPLE_MS = 60_000;
const MAX_DAYS = 60;
const MAX_APPS_PER_DAY = 120;

// Shells, MOG itself and Windows chrome are not personal interests.
const IGNORED = new Set([
  "mog ai",
  "electron",
  "explorer",
  "tasklist",
  "conhost",
  "cmd",
  "powershell",
  "pwsh",
  "windowsterminal",
  "openconsole",
  "searchhost",
  "shellexperiencehost",
  "startmenuexperiencehost",
  "textinputhost",
  "applicationframehost",
  "runtimebroker",
  "dllhost",
  "svchost",
  "backgroundtaskhost",
  "lockapp",
  "useroobebroker",
  "widgetservice",
  "systemsettings",
  "csrss",
  "winlogon",
  "wininit",
  "services",
  "smss",
  "lsass",
  "lsaiso",
  "registry",
  "fontdrvhost",
  "dwm",
  "sihost",
  "shellhost",
  "taskhostw",
  "ctfmon",
  "seelen-ui",
  "nvdisplay.container",
  "nvcontainer",
  "nvsphelper64",
  "nvidia overlay",
  "controlcenter",
  "dsatray",
  "securityhealthsystray",
  "smartscreen",
  "crashpad_handler",
  "copilot-runtime",
  "memory compression",
]);

const DISPLAY_NAMES = {
  code: "Visual Studio Code",
  chrome: "Google Chrome",
  msedge: "Microsoft Edge",
  firefox: "Firefox",
  spotify: "Spotify",
  discord: "Discord",
  steam: "Steam",
  steamwebhelper: "Steam",
  epicgameslauncher: "Epic Games",
  valorant: "Valorant",
  valorantwin64shippingexe: "Valorant",
  riotclientservices: "Riot Client",
  leagueclient: "League of Legends",
  leagueoflegends: "League of Legends",
  cs2: "Counter-Strike 2",
  gta5: "GTA V",
  rocketleague: "Rocket League",
  minecraft: "Minecraft",
  javaw: "Minecraft",
  obs64: "OBS Studio",
  photoshop: "Adobe Photoshop",
  illustrator: "Adobe Illustrator",
  figma: "Figma",
  notepad: "Not Defteri",
  notepadpp: "Notepad++",
  winword: "Microsoft Word",
  excel: "Microsoft Excel",
  powerpnt: "Microsoft PowerPoint",
  teams: "Microsoft Teams",
  zoom: "Zoom",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  vlc: "VLC",
  foobar2000: "foobar2000",
};

const dayKey = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function parseCsvLine(line) {
  const out = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        value += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      out.push(value);
      value = "";
    } else {
      value += ch;
    }
  }
  out.push(value);
  return out;
}

/* Only processes with a visible main window are counted. That is exactly
 * "what the user is doing right now" and avoids polluting insights with
 * Windows services. `tasklist /v` (titles) takes 15+ seconds on a busy
 * machine, so Process.MainWindowTitle via PowerShell is used instead
 * (~0.5 s, once a minute) with a plain tasklist fallback.
 * Window titles are used only to detect a visible window; they are NOT stored,
 * so document names never end up in the usage file. */
function visibleWindowProcesses() {
  try {
    const result = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "Get-Process | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle.Trim().Length -gt 0 } | ForEach-Object { $_.ProcessName } | Sort-Object -Unique",
      ],
      { timeout: 9000, windowsHide: true, encoding: "utf8", maxBuffer: 1 * 1024 * 1024 }
    );
    const raw = String(result.stdout || "");
    if (!raw.trim()) return null;
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim().toLowerCase().replace(/\.exe$/, ""))
      .filter(Boolean);
  } catch {
    return null;
  }
}

function fallbackProcesses() {
  try {
    const result = spawnSync("tasklist", ["/fo", "csv", "/nh"], {
      timeout: 8000,
      windowsHide: true,
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
    });
    const raw = String(result.stdout || "");
    if (!raw) return [];
    const out = [];
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line.startsWith('"')) continue;
      const cells = parseCsvLine(line);
      if (cells.length < 4) continue;
      const sessionName = String(cells[2] || "").trim();
      const sessionNumber = String(cells[3] || "").trim();
      if (/^services$/i.test(sessionName) || sessionNumber === "0") continue;
      const exe = String(cells[0] || "").replace(/\.exe$/i, "").trim().toLowerCase();
      if (exe) out.push(exe);
    }
    return out;
  } catch {
    return [];
  }
}

function runningWindows() {
  if (process.platform !== "win32") return [];
  const debug = process.env.MOG_USAGE_DEBUG === "1";
  const names = visibleWindowProcesses() ?? fallbackProcesses();
  const seen = new Map();
  for (const name of names) {
    if (!name) continue;
    if (IGNORED.has(name) || IGNORED.has(`${name}.exe`)) continue;
    if (!seen.has(name)) seen.set(name, { name, title: DISPLAY_NAMES[name] || name });
  }
  if (debug) console.error(`[usage] pencere süreçleri=${names.length} sayılan=${seen.size}`);
  return [...seen.values()];
}
class UsageTracker {
  constructor({ userDataDir, enabled = false, sampleMs = SAMPLE_MS } = {}) {
    this.userDataDir = userDataDir;
    this.file = path.join(userDataDir, "mog-usage.json");
    this.sampleMs = Math.max(30_000, Number(sampleMs) || SAMPLE_MS);
    this.enabled = Boolean(enabled);
    this.timer = null;
    this.samples = 0;
    this.startedAt = 0;
    this.data = this.load();
    this.data.enabled = this.enabled;
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (raw && typeof raw === "object" && raw.days && typeof raw.days === "object") {
        return {
          version: 1,
          days: raw.days,
          labels: raw.labels && typeof raw.labels === "object" ? raw.labels : {},
          updatedAt: Number(raw.updatedAt) || 0,
          enabled: raw.enabled === true,
        };
      }
    } catch {
      /* first run */
    }
    return { version: 1, days: {}, labels: {}, updatedAt: 0, enabled: false };
  }

  persist() {
    try {
      fs.mkdirSync(this.userDataDir, { recursive: true });
      const payload = { ...this.data, enabled: this.enabled, updatedAt: Date.now() };
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload));
      fs.renameSync(tmp, this.file);
    } catch {
      /* usage learning is best effort and never blocks the app */
    }
  }

  prune(now = Date.now()) {
    const cutoff = now - MAX_DAYS * 24 * 60 * 60 * 1000;
    for (const key of Object.keys(this.data.days)) {
      const parts = key.split("-").map(Number);
      const at = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1).getTime();
      if (!Number.isFinite(at) || at < cutoff) delete this.data.days[key];
    }
  }

  sample() {
    if (!this.enabled) return;
    const windows = runningWindows();
    if (!windows.length) return;
    const key = dayKey();
    const bucket = this.data.days[key] || (this.data.days[key] = {});
    const seconds = Math.round(this.sampleMs / 1000);
    for (const item of windows) {
      bucket[item.name] = Math.min(86_400, (Number(bucket[item.name]) || 0) + seconds);
      this.data.labels[item.name] = item.title;
    }
    // Bound a single day: keep the heaviest apps only.
    const entries = Object.entries(bucket);
    if (entries.length > MAX_APPS_PER_DAY) {
      entries.sort((a, b) => Number(b[1]) - Number(a[1]));
      this.data.days[key] = Object.fromEntries(entries.slice(0, MAX_APPS_PER_DAY));
    }
    this.samples += 1;
    this.prune();
    this.persist();
  }

  start() {
    this.enabled = true;
    this.startedAt = Date.now();
    this.persist();
    if (this.timer) return this.status();
    // Delay the first sample so startup is never slowed down.
    const first = setTimeout(() => this.sample(), 5000);
    first.unref?.();
    this.timer = setInterval(() => this.sample(), this.sampleMs);
    this.timer.unref?.();
    return this.status();
  }

  stop() {
    this.enabled = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.persist();
    return this.status();
  }

  setEnabled(enabled) {
    return enabled ? this.start() : this.stop();
  }

  report(limit = 20) {
    const totals = new Map();
    for (const [day, bucket] of Object.entries(this.data.days)) {
      const parts = day.split("-").map(Number);
      const at = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1).getTime();
      for (const [name, seconds] of Object.entries(bucket || {})) {
        const value = Number(seconds) || 0;
        if (value <= 0) continue;
        const current = totals.get(name) || { name, seconds: 0, days: 0, lastAt: 0 };
        current.seconds += value;
        current.days += 1;
        current.lastAt = Math.max(current.lastAt, at);
        totals.set(name, current);
      }
    }
    const insights = [...totals.values()]
      .map((item) => ({
        ...item,
        label: DISPLAY_NAMES[item.name] || this.data.labels[item.name] || item.name,
      }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, Math.max(1, Math.min(50, limit)));
    return {
      enabled: this.enabled,
      backend: "local-json",
      updatedAt: Number(this.data.updatedAt) || 0,
      samples: this.samples,
      insights,
      note: this.enabled
        ? "Yalnızca pencere başlıkları yerel olarak sayılır; dosya, mesaj ve tuş kaydı okunmaz."
        : "Kullanım öğrenimi kapalı. Açtığında ilgi alanları yalnızca bu bilgisayarda hesaplanır.",
    };
  }

  reset() {
    this.data = { version: 1, days: {}, labels: {}, updatedAt: 0, enabled: this.enabled };
    this.persist();
    return { ok: true, message: "Kullanım verileri bu bilgisayardan silindi." };
  }

  status() {
    return {
      enabled: this.enabled,
      samples: this.samples,
      startedAt: this.startedAt,
      updatedAt: Number(this.data.updatedAt) || 0,
    };
  }
}

module.exports = { UsageTracker, runningWindows };


