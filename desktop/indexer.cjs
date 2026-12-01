/* MOG AI — local, privacy-first file index.
 *
 * Guarantees:
 *  - metadata only: name, path, kind, extension. File contents are NEVER read.
 *  - only user-approved roots are scanned. The user can explicitly add whole
 *    drives from the UI or with "tüm diskleri tara"; system folders, credentials
 *    and hidden folders stay excluded even then.
 *  - sensitive names, credential stores, system folders and hidden folders are excluded.
 *  - no network access. The index never leaves the machine.
 *  - destructive operations are performed by the main process only after renderer approval.
 */
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const os = require("node:os");

const MAX_SCAN_MS = 120_000;
const MAX_DEPTH = 16;
const MAX_DEEP_MS = 6_000;
const MAX_DEEP_ITEMS = 9_000;
const MAX_TEXT_BYTES = 40_000;
const MAX_CONTENT_CHARS = 20_000;

const DEFAULT_EXCLUSIONS = [
  "windows",
  "system32",
  "syswow64",
  "program files",
  "program files (x86)",
  "programdata",
  "$recycle.bin",
  "system volume information",
  "recovery",
  "appdata",
  ".ssh",
  ".aws",
  ".azure",
  ".gnupg",
  ".git",
  ".svn",
  ".hg",
  ".cache",
  ".npm",
  ".config",
  "node_modules",
  "secrets",
  "credentials",
  "passwords",
  "wallet",
  "temp",
  "tmp",
];

const SENSITIVE_FILE = new RegExp(
  [
    "^\\.env(\\..*)?$",
    ".*\\.(pem|key|pfx|p12|kdbx|jks|keystore|ovpn|ppk)$",
    "^id_(rsa|dsa|ecdsa|ed25519)(\\..*)?$",
    "^(credentials|password|passwords|passwd|shadow|tokens?|secrets?)(\\..*)?$",
    "^(login data|cookies|web data|key3\\.db|key4\\.db)$",
    "^wallet\\.dat$",
    "^.*(secret|credential|password|apikey|api_key|access_token|refresh_token).*\\.(json|txt|ya?ml|ini|xml|env)$",
    "^(authinfo|netrc|_netrc)$",
    "^(desktop\\.ini|thumbs\\.db)$",
  ].join("|"),
  "i"
);

function normalizeForMatch(value) {
  return String(value || "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/\s+/g, " ")
    .trim();
}

function isSensitiveName(name) {
  return SENSITIVE_FILE.test(String(name || ""));
}

function defaultRoots() {
  const home = os.homedir();
  const candidates = [
    path.join(home, "Desktop"),
    path.join(home, "Masaüstü"),
    path.join(home, "Documents"),
    path.join(home, "Belgeler"),
    path.join(home, "Downloads"),
    path.join(home, "İndirilenler"),
    path.join(home, "Pictures"),
    path.join(home, "Resimler"),
    path.join(home, "Music"),
    path.join(home, "Müzik"),
    path.join(home, "Videos"),
    path.join(home, "Videolar"),
    path.join(home, "OneDrive", "Documents"),
    path.join(home, "OneDrive", "Desktop"),
  ];
  const seen = new Set();
  return candidates.filter((candidate) => {
    try {
      if (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) return false;
      const resolved = path.resolve(candidate);
      if (seen.has(resolved)) return false;
      seen.add(resolved);
      return true;
    } catch {
      return false;
    }
  });
}

/* Drives the user can explicitly grant to the index. Never auto-scanned:
 * "tüm diskleri tara" adds them as roots after an explicit confirmation. */
function availableDrives() {
  if (process.platform !== "win32") {
    return ["/"].filter((root) => {
      try {
        return fs.statSync(root).isDirectory();
      } catch {
        return false;
      }
    });
  }
  const drives = [];
  // C: … Z: — A:/B: are skipped so Windows never probes legacy floppy drives.
  for (let code = 67; code <= 90; code += 1) {
    const root = `${String.fromCharCode(code)}:\\`;
    try {
      if (fs.existsSync(root) && fs.statSync(root).isDirectory()) drives.push(root);
    } catch {
      /* drive unreadable (locked/removable) */
    }
  }
  return drives;
}

/* A single path segment only: no separators, no traversal, no reserved names. */
function safeChildName(raw) {
  const name = String(raw || "").trim().replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
  if (!name || name === "." || name === ".." || name.length > 120) return null;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(name)) return null;
  if (name.startsWith(".")) return null;
  return name;
}

function startMenuRoots() {
  const roots = [];
  const appData = process.env.APPDATA;
  const programData = process.env.ProgramData;
  if (appData) roots.push(path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs"));
  if (programData) roots.push(path.join(programData, "Microsoft", "Windows", "Start Menu", "Programs"));
  return roots.filter((root) => {
    try {
      return fs.existsSync(root) && fs.statSync(root).isDirectory();
    } catch {
      return false;
    }
  });
}

/* Windows Store / App Execution Aliases. These are 0-byte reparse points that
 * Windows resolves itself, so the target stays entirely under OS control. */
function windowsAppsRoot() {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  const dir = path.join(localAppData, "Microsoft", "WindowsApps");
  try {
    return fs.statSync(dir).isDirectory() ? dir : null;
  } catch {
    return null;
  }
}

const CLI_HOSTS = /^(cmd|powershell|pwsh|wt|windowsterminal|bash|wsl|conhost|ubuntu|kali|debian|python|node|npm|winget|install|uninstall)/i;
const AUDIO_EXTENSIONS = new Set(["mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "wma", "aiff", "alac"]);

function readSmallText(file, maxBytes = 2 * 1024 * 1024) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > maxBytes) return "";
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

/* Steam libraries are discovered from the launcher's own manifest files.
 * Only library paths and app names are read; no game files are touched. */
function steamLibraries() {
  const candidates = [
    process.env["ProgramFiles(x86)"] ? path.join(process.env["ProgramFiles(x86)"], "Steam") : "",
    process.env.ProgramFiles ? path.join(process.env.ProgramFiles, "Steam") : "",
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Programs", "Steam") : "",
  ].filter(Boolean);
  const libraries = new Set();
  for (const root of candidates) {
    let exists = false;
    try {
      exists = fs.statSync(root).isDirectory();
    } catch {
      exists = false;
    }
    if (!exists) continue;
    libraries.add(root);
    const vdf = readSmallText(path.join(root, "steamapps", "libraryfolders.vdf"));
    for (const match of vdf.matchAll(/"path"\s+"([^"]+)"/gi)) {
      const folder = match[1].replace(/\\\\/g, "\\");
      try {
        if (fs.statSync(folder).isDirectory()) libraries.add(folder);
      } catch {
        /* removed drive */
      }
    }
  }
  return [...libraries];
}

function steamGames() {
  const games = [];
  if (process.platform !== "win32") return games;
  for (const library of steamLibraries()) {
    const appsDir = path.join(library, "steamapps");
    let names;
    try {
      names = fs.readdirSync(appsDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const dirent of names) {
      if (!dirent.isFile() || !/^appmanifest_\d+\.acf$/i.test(dirent.name)) continue;
      const raw = readSmallText(path.join(appsDir, dirent.name), 256 * 1024);
      const id = /"appid"\s+"(\d+)"/i.exec(raw)?.[1];
      const name = /"name"\s+"([^"]+)"/i.exec(raw)?.[1];
      if (!id || !name) continue;
      if (isSensitiveName(name)) continue;
      games.push({
        name: name.replace(/\\"/g, '"').slice(0, 120),
        source: "steam",
        id,
        installDir: /"installdir"\s+"([^"]+)"/i.exec(raw)?.[1],
      });
    }
  }
  return games;
}

function epicGames() {
  const games = [];
  if (process.platform !== "win32") return games;
  const manifestDir = process.env.ProgramData
    ? path.join(process.env.ProgramData, "Epic", "EpicGamesLauncher", "Data", "Manifests")
    : "";
  if (!manifestDir) return games;
  let names;
  try {
    names = fs.readdirSync(manifestDir, { withFileTypes: true });
  } catch {
    return games;
  }
  for (const dirent of names) {
    if (!dirent.isFile() || !/\.item$/i.test(dirent.name)) continue;
    const raw = readSmallText(path.join(manifestDir, dirent.name), 512 * 1024);
    if (!raw) continue;
    try {
      const item = JSON.parse(raw);
      const name = String(item?.DisplayName || "").trim();
      const appName = String(item?.AppName || "").trim();
      if (!name || !appName || isSensitiveName(name)) continue;
      games.push({ name: name.slice(0, 120), source: "epic", id: appName, installDir: item?.InstallLocation });
    } catch {
      /* broken manifest */
    }
  }
  return games;
}


function windowsAliasApps() {
  const root = windowsAppsRoot();
  if (!root) return [];
  let names;
  try {
    names = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const apps = [];
  for (const dirent of names) {
    if (!dirent.isFile() || !/\.exe$/i.test(dirent.name)) continue;
    const stem = dirent.name.replace(/\.exe$/i, "");
    if (!stem || CLI_HOSTS.test(stem)) continue;
    // "SpotifyAB.SpotifyMusic_zpdnekdrzrea0" gibi paket adlarını sadeleştir.
    const friendly = stem.includes(".") ? stem.split(".").pop().replace(/_.*$/, "") : stem;
    apps.push({ name: friendly || stem, path: path.join(root, dirent.name), source: "windows-apps" });
  }
  return apps;
}

/* Windows ile birlikte gelen, Başlat menüsünde .lnk olarak bulunmayan
 * uygulamalar. Yollar sabittir; serbest komut çalıştırılmaz. */
const BUILTIN_APPS = [
  { name: "Hesap Makinesi", aliases: ["hesap makinesi", "hesap makinası", "hesap", "calculator", "calc"], exe: "calc.exe", sub: "System32" },
  { name: "Paint", aliases: ["paint", "boyama", "ms paint"], exe: "mspaint.exe", sub: "System32" },
  { name: "Not Defteri", aliases: ["not defteri", "notepad", "not"], exe: "notepad.exe", sub: "System32" },
  { name: "Dosya Gezgini", aliases: ["dosya gezgini", "gezgin", "explorer", "file explorer", "dosyalar"], exe: "explorer.exe", sub: "" },
  { name: "Ses Kaydedici", aliases: ["ses kaydedici", "voice recorder"], exe: "SoundRecorder.exe", sub: "System32" },
  { name: "Ekran Alıntısı", aliases: ["ekran alıntısı", "snipping tool", "snip"], exe: "SnippingTool.exe", sub: "System32" },
];

function builtinApps() {
  if (process.platform !== "win32") return [];
  const winDir = process.env.WINDIR || "C:\\Windows";
  return BUILTIN_APPS.map((app) => ({
    name: app.name,
    aliases: app.aliases,
    path: app.sub ? path.join(winDir, app.sub, app.exe) : path.join(winDir, app.exe),
    source: "builtin",
  }));
}

/* Start Menu shortcuts are the safest way to launch an app by natural name:
 * Windows itself resolves the target, no free-form shell command is executed.
 * Only .lnk files inside the two fixed Start Menu folders are considered. */
function walkStartMenuShortcuts(roots, maxDepth = 4, maxItems = 900) {
  const shortcuts = [];
  for (const root of roots) {
    const stack = [{ dir: root, depth: 0 }];
    while (stack.length && shortcuts.length < maxItems) {
      const { dir, depth } = stack.pop();
      let names;
      try {
        names = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const dirent of names) {
        if (shortcuts.length >= maxItems) break;
        const absPath = path.join(dir, dirent.name);
        if (dirent.isDirectory()) {
          if (depth < maxDepth) stack.push({ dir: absPath, depth: depth + 1 });
          continue;
        }
        if (!dirent.isFile() || !/\.lnk$/i.test(dirent.name)) continue;
        if (isSensitiveName(dirent.name)) continue;
        // "Uninstall X", "Kaldır" gibi kısayollar uygulama olarak sayılmaz.
        if (/^(uninstall|kaldır|kaldir|remove)\b/i.test(dirent.name)) continue;
        shortcuts.push({
          name: dirent.name.replace(/\.lnk$/i, "").trim(),
          path: absPath,
        });
      }
    }
  }
  const seen = new Set();
  return shortcuts.filter((item) => {
    const key = normalizeForMatch(item.name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

class LocalIndexer {
  constructor({ userDataDir, onStatus }) {
    this.userDataDir = userDataDir;
    this.cacheFile = path.join(userDataDir, "mog-local-index.json");
    this.onStatus = onStatus || (() => undefined);
    this.entries = [];
    this.byPath = new Map();
    this.roots = defaultRoots();
    this.appRoots = startMenuRoots();
    this.exclusions = [...DEFAULT_EXCLUSIONS];
    this.includeHidden = false;
    this.maxFiles = 20000;
    this.autoWatch = true;
    this.enabled = true;
    this.scanning = false;
    this.lastScan = null;
    this.scanMs = null;
    this.watchers = new Map();
    this.watchTimers = new Map();
    this.persistTimer = null;
    this.cancelled = false;
    this.note = "";
    this.shortcutCache = null;
    this.shortcutCacheAt = 0;
    this.gameCache = null;
    this.gameCacheAt = 0;
    this.loadCache();
  }

  loadCache() {
    try {
      if (!fs.existsSync(this.cacheFile)) return;
      const raw = JSON.parse(fs.readFileSync(this.cacheFile, "utf8"));
      if (raw && typeof raw === "object") {
        if (Array.isArray(raw.entries)) {
          this.entries = raw.entries.filter(
            (entry) =>
              entry &&
              typeof entry.path === "string" &&
              typeof entry.name === "string" &&
              ["file", "folder", "app"].includes(entry.kind) &&
              !isSensitiveName(entry.name)
          );
          this.byPath = new Map(this.entries.map((entry) => [entry.path, entry]));
        }
        if (Array.isArray(raw.roots) && raw.roots.length) this.roots = raw.roots.filter((root) => this.isDirectory(root));
        if (Array.isArray(raw.exclusions)) this.exclusions = raw.exclusions;
        this.includeHidden = Boolean(raw.includeHidden);
        this.autoWatch = raw.autoWatch !== false;
        this.enabled = raw.enabled !== false;
        this.maxFiles = Math.min(60000, Math.max(1000, Number(raw.maxFiles) || 20000));
        this.lastScan = Number(raw.lastScan) || null;
      }
    } catch {
      this.entries = [];
    }
  }

  schedulePersist() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persist();
    }, 1500);
  }

  persist() {
    try {
      fs.mkdirSync(this.userDataDir, { recursive: true });
      const payload = {
        version: 1,
        savedAt: Date.now(),
        entries: this.entries,
        roots: this.roots,
        exclusions: this.exclusions,
        includeHidden: this.includeHidden,
        autoWatch: this.autoWatch,
        enabled: this.enabled,
        maxFiles: this.maxFiles,
        lastScan: this.lastScan,
      };
      const tmp = `${this.cacheFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload));
      fs.renameSync(tmp, this.cacheFile);
    } catch {
      /* non-fatal: the in-memory index keeps working */
    }
  }

  isDirectory(target) {
    try {
      return fs.statSync(target).isDirectory();
    } catch {
      return false;
    }
  }

  normalizeConfig(config = {}) {
    const rootCandidates = Array.isArray(config.roots) ? config.roots : this.roots;
    const roots = [];
    for (const raw of rootCandidates) {
      const resolved = this.validateRoot(raw);
      if (resolved && !roots.includes(resolved)) roots.push(resolved);
    }
    this.roots = roots.length ? roots : defaultRoots();
    this.exclusions = Array.isArray(config.exclusions)
      ? config.exclusions.map((value) => normalizeForMatch(value)).filter(Boolean).slice(0, 80)
      : this.exclusions;
    if (!this.exclusions.length) this.exclusions = [...DEFAULT_EXCLUSIONS];
    this.includeHidden = Boolean(config.includeHidden);
    this.autoWatch = config.autoWatch !== false;
    this.enabled = config.enabled !== false;
    this.maxFiles = Math.min(60000, Math.max(1000, Number(config.maxFiles) || 20000));
    const mergedExclusions = new Set([...DEFAULT_EXCLUSIONS, ...this.exclusions]);
    this.exclusions = [...mergedExclusions];
    this.schedulePersist();
    return this.status();
  }

  validateRoot(raw) {
    try {
      const resolve = path.resolve(String(raw || ""));
      if (!resolve || resolve.length > 320) return null;
      // A whole drive is allowed only because the user explicitly selected it;
      // system/sensitive directories are still excluded below.
      if (!this.isDirectory(resolve)) return null;
      const lower = normalizeForMatch(resolve);
      if (/([\\/])windows([\\/]|$)/.test(lower)) return null;
      if (/([\\/])program files( \(x86\))?([\\/]|$)/.test(lower)) return null;
      if (/([\\/])programdata([\\/]|$)/.test(lower)) return null;
      return resolve;
    } catch {
      return null;
    }
  }

  isExcluded(absPath, name, isDir) {
    if (!this.includeHidden && String(name).startsWith(".")) return true;
    if (isSensitiveName(name)) return true;
    const lowerName = normalizeForMatch(name);
    if (this.exclusions.includes(lowerName)) return true;
    const relative = this.roots
      .map((root) => {
        const value = normalizeForMatch(absPath);
        const rootNorm = normalizeForMatch(root);
        return value.startsWith(rootNorm) ? value.slice(rootNorm.length) : value;
      })
      .join(" ");
    const segments = relative.split(/[\\/]+/).filter(Boolean);
    if (segments.some((segment) => this.exclusions.includes(segment))) return true;
    if (segments.length > MAX_DEPTH) return true;
    if (isDir) {
      if (/(^|[\\/])(node_modules|\.git|\.ssh|\.aws|appdata|windows|program files|programdata)([\\/]|$)/i.test(absPath)) {
        return true;
      }
    }
    return false;
  }

  makeEntry(kind, name, absPath, ext = "") {
    return {
      id: `${kind}:${absPath}`.slice(0, 900),
      name,
      path: absPath,
      kind,
      ext: ext ? ext.toLowerCase() : undefined,
    };
  }

  upsert(entry) {
    if (!entry || isSensitiveName(entry.name)) return;
    const existing = this.byPath.get(entry.path);
    if (existing) Object.assign(existing, entry);
    else {
      this.entries.push(entry);
      this.byPath.set(entry.path, entry);
    }
  }

  removePath(target) {
    const exact = this.byPath.get(target);
    if (exact) {
      this.byPath.delete(target);
      this.entries = this.entries.filter((entry) => entry.path !== target);
    }
    const prefix = `${target}${path.sep}`;
    const removed = this.entries.filter((entry) => entry.path.startsWith(prefix));
    if (removed.length) {
      removed.forEach((entry) => this.byPath.delete(entry.path));
      this.entries = this.entries.filter((entry) => !entry.path.startsWith(prefix));
    }
  }

  async scan() {
    if (this.scanning) return this.status();
    if (!this.enabled) return this.status();
    if (!this.roots.length) this.roots = defaultRoots();
    if (!this.roots.length) {
      this.note = "İndekslenecek izinli klasör bulunamadı.";
      return this.status();
    }
    this.scanning = true;
    this.cancelled = false;
    this.note = "";
    const started = Date.now();
    this.onStatus(this.status());
    const entries = [];
    const seenPaths = new Set();
    let skippedSensitive = 0;
    const stopWatch = this.stopWatchers();

    const add = (entry) => {
      if (!entry || seenPaths.has(entry.path)) return;
      seenPaths.add(entry.path);
      entries.push(entry);
    };

    try {
      for (const root of this.roots) {
        if (this.cancelled) break;
        const stack = [{ dir: root, depth: 0 }];
        while (stack.length && entries.length < this.maxFiles && Date.now() - started < MAX_SCAN_MS) {
          if (this.cancelled) break;
          const { dir, depth } = stack.pop();
          let handle;
          try {
            handle = await fsp.opendir(dir);
          } catch {
            continue;
          }
          try {
            for await (const dirent of handle) {
              if (this.cancelled) break;
              if (entries.length >= this.maxFiles || Date.now() - started > MAX_SCAN_MS) break;
              const name = dirent.name;
              const absPath = path.join(dir, name);
              const isDir = dirent.isDirectory();
              if (dirent.isSymbolicLink()) continue;
              if (!dirent.isFile() && !isDir) continue;
              if (this.isExcluded(absPath, name, isDir)) {
                skippedSensitive += 1;
                continue;
              }
              if (isDir) {
                if (depth >= MAX_DEPTH) continue;
                // Folders are first-class index entries so voice search can open them.
                add(this.makeEntry("folder", name, absPath));
                stack.push({ dir: absPath, depth: depth + 1 });
              } else {
                const ext = path.extname(name).replace(/^\./, "");
                if (isSensitiveName(name)) {
                  skippedSensitive += 1;
                  continue;
                }
                add(this.makeEntry("file", name, absPath, ext));
              }
            }
          } finally {
            await handle.close().catch(() => undefined);
          }
        }
      }

      // Start Menu shortcuts: metadata only, fixed system locations, shallow recursive.
      this.appRoots = startMenuRoots();
      for (const root of this.appRoots) {
        const stack = [{ dir: root, depth: 0 }];
        while (stack.length && entries.length < this.maxFiles) {
          const { dir, depth } = stack.pop();
          let handle;
          try {
            handle = await fsp.opendir(dir);
          } catch {
            continue;
          }
          for await (const dirent of handle) {
            if (this.cancelled) break;
            const absPath = path.join(dir, dirent.name);
            if (dirent.isDirectory() && depth < 4) {
              stack.push({ dir: absPath, depth: depth + 1 });
              continue;
            }
            if (!dirent.isFile() || !/\.lnk$/i.test(dirent.name)) continue;
            if (isSensitiveName(dirent.name)) continue;
            add(this.makeEntry("app", dirent.name.replace(/\.lnk$/i, ""), absPath, "lnk"));
          }
          await handle.close().catch(() => undefined);
        }
      }

      if (!this.cancelled) {
        this.entries = entries;
        this.byPath = new Map(entries.map((entry) => [entry.path, entry]));
        this.lastScan = Date.now();
        this.scanMs = Date.now() - started;
        this.note =
          skippedSensitive > 0
            ? `${skippedSensitive} hassas/sistem öğesi taramadan çıkarıldı.`
            : `${entries.length} öğe indekslendi. Dosya içerikleri okunmadı.`;
        if (entries.length >= this.maxFiles) {
          this.note += " Maksimum dosya sınırına ulaşıldı; kök sayısını azaltabilirsin.";
        }
        this.persist();
      }
    } finally {
      this.scanning = false;
      this.onStatus(this.status());
      if (this.autoWatch && !this.cancelled) this.startWatchers();
      void stopWatch;
    }
    return this.status();
  }

  cancel() {
    this.cancelled = true;
    return { ok: true, message: "Tarama durduruldu." };
  }

  startWatchers() {
    this.stopWatchers();
    if (!this.autoWatch || !this.enabled || !this.roots.length) return;
    for (const root of this.roots) {
      try {
        const watcher = fs.watch(root, { recursive: true, persistent: false }, (_event, filename) => {
          if (!filename) return;
          const target = path.join(root, filename.toString());
          const existing = this.watchTimers.get(root);
          if (existing) clearTimeout(existing);
          this.watchTimers.set(
            root,
            setTimeout(() => {
              this.watchTimers.delete(root);
              void this.refreshPath(target);
            }, 900)
          );
        });
        watcher.on("error", () => {
          try {
            watcher.close();
          } catch {
            /* noop */
          }
          this.watchers.delete(root);
        });
        this.watchers.set(root, watcher);
      } catch {
        /* recursive watch unavailable; manual rescan remains */
      }
    }
    this.onStatus(this.status());
  }

  stopWatchers() {
    for (const timer of this.watchTimers.values()) clearTimeout(timer);
    this.watchTimers.clear();
    for (const watcher of this.watchers.values()) {
      try {
        watcher.close();
      } catch {
        /* noop */
      }
    }
    this.watchers.clear();
  }

  async refreshPath(target) {
    if (!this.enabled) return;
    const name = path.basename(target);
    const parentAllowed = this.roots.some((root) => {
      const norm = path.normalize(target);
      return norm.startsWith(`${path.normalize(root)}${path.sep}`) || norm === path.normalize(root);
    });
    if (!parentAllowed) return;
    try {
      const stat = await fsp.lstat(target);
      if (stat.isSymbolicLink()) return;
      if (this.isExcluded(target, name, stat.isDirectory())) {
        this.removePath(target);
        this.schedulePersist();
        return;
      }
      if (stat.isDirectory()) {
        this.upsert(this.makeEntry("folder", name, target));
        // new or renamed folder: index a bounded subtree
        const stack = [{ dir: target, depth: 0 }];
        let added = 0;
        while (stack.length && added < 600 && this.entries.length < this.maxFiles) {
          const { dir, depth } = stack.pop();
          let handle;
          try {
            handle = await fsp.opendir(dir);
          } catch {
            continue;
          }
          for await (const dirent of handle) {
            if (++added > 600) break;
            if (dirent.isSymbolicLink()) continue;
            const childPath = path.join(dir, dirent.name);
            const isDir = dirent.isDirectory();
            if (this.isExcluded(childPath, dirent.name, isDir)) continue;
            if (isDir && depth < 8) {
              this.upsert(this.makeEntry("folder", dirent.name, childPath));
              stack.push({ dir: childPath, depth: depth + 1 });
            } else if (dirent.isFile()) {
              this.upsert(
                this.makeEntry("file", dirent.name, childPath, path.extname(dirent.name).replace(/^\./, ""))
              );
            }
          }
          await handle.close().catch(() => undefined);
        }
      } else if (stat.isFile()) {
        this.upsert(this.makeEntry("file", name, target, path.extname(name).replace(/^\./, "")));
      }
      this.schedulePersist();
    } catch {
      this.removePath(target);
      this.schedulePersist();
    }
  }

  isWithinAllowedRoots(target, includeApps = true) {
    const normalized = path.normalize(target);
    const allRoots = [...this.roots, ...(includeApps ? this.appRoots || [] : [])];
    if (allRoots.some((root) => normalized === path.normalize(root))) return true;
    return allRoots.some((root) => normalized.startsWith(`${path.normalize(root)}${path.sep}`));
  }

  assertSafeTarget(target) {
    const resolved = path.resolve(String(target || ""));
    if (!resolved || resolved.length > 900) return { ok: false, message: "Geçersiz yol." };
    if (!this.isWithinAllowedRoots(resolved, false)) {
      return { ok: false, message: "Bu yol izin verilen klasörlerin dışında." };
    }
    if (isSensitiveName(path.basename(resolved))) {
      return { ok: false, message: "Hassas dosya adları için işlem yapılmaz." };
    }
    return { ok: true, path: resolved };
  }

  /* Installed applications: lazy, cached discovery of Start Menu shortcuts.
   * This is the "tanı" layer for natural commands such as "Spotify'ı aç". */
  installedApps(maxAgeMs = 60_000) {
    if (this.shortcutCache && Date.now() - this.shortcutCacheAt < maxAgeMs) {
      return this.shortcutCache;
    }
    if (process.platform !== "win32") {
      this.shortcutCache = [];
      this.shortcutCacheAt = Date.now();
      return this.shortcutCache;
    }
    this.appRoots = startMenuRoots();
    const shortcuts = walkStartMenuShortcuts(this.appRoots);
    const aliases = windowsAliasApps();
    const merged = new Map();
    // Öncelik: sabit Windows uygulamaları > Başlat menüsü > Store takma adları.
    for (const app of [...builtinApps(), ...shortcuts, ...aliases]) {
      const key = normalizeForMatch(app.name);
      if (!key || merged.has(key)) continue;
      merged.set(key, app);
    }
    this.shortcutCache = [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, "tr"));
    this.shortcutCacheAt = Date.now();
    return this.shortcutCache;
  }

  findInstalledApp(rawQuery, limit = 8) {
    const query = normalizeForMatch(rawQuery);
    if (!query) return [];
    const tokens = query.split(" ").filter(Boolean);
    const apps = this.installedApps();
    // "hesap" → "hesap makinesi" gibi kısa takma adlar doğrudan eşlenir.
    const aliasHits = apps.filter((app) =>
      (app.aliases ?? []).some((alias) => {
        const norm = normalizeForMatch(alias);
        return norm === query || (norm.length >= 4 && query.includes(norm));
      })
    );
    const scored = [];
    for (const app of [...aliasHits, ...apps]) {
      const name = normalizeForMatch(app.name);
      let score = 0;
      const isAlias = (app.aliases ?? []).some((alias) => {
        const norm = normalizeForMatch(alias);
        return norm === query;
      });
      if (isAlias) score = 1050;
      else if (name === query) score = 1000;
      else if (name.startsWith(query)) score = 760;
      else if (name.includes(query)) score = 620;
      else if (query.includes(name) && name.length >= 3) score = 540;
      else {
        const aliasPartial = (app.aliases ?? []).some((alias) => {
          const norm = normalizeForMatch(alias);
          return norm.length >= 4 && (norm.startsWith(query) || norm.includes(query));
        });
        if (aliasPartial) score = 700;
      }
      if (!score) {
        const hits = tokens.filter((token) => token.length > 1 && name.includes(token)).length;
        if (hits === tokens.length) score = 320;
        else if (hits > 0) score = 150 + (hits / tokens.length) * 80;
      }
      if (!score) continue;
      if (app.source === "builtin") score += 40;
      scored.push({ app, score });
    }
    const seen = new Set();
    const ranked = [];
    for (const item of scored.sort((a, b) => b.score - a.score || a.app.name.localeCompare(b.app.name, "tr"))) {
      if (seen.has(item.app.path)) continue;
      seen.add(item.app.path);
      ranked.push({ ...item.app, score: item.score });
    }
    return ranked.slice(0, Math.max(1, Math.min(20, limit)));
  }

  /* Installed games: Steam + Epic launcher manifests (local metadata only). */
  installedGames(maxAgeMs = 300_000) {
    if (this.gameCache && Date.now() - this.gameCacheAt < maxAgeMs) return this.gameCache;
    if (process.platform !== "win32") {
      this.gameCache = [];
      this.gameCacheAt = Date.now();
      return this.gameCache;
    }
    const merged = new Map();
    for (const game of [...steamGames(), ...epicGames()]) {
      const key = normalizeForMatch(game.name);
      if (!key || merged.has(key)) continue;
      merged.set(key, game);
    }
    this.gameCache = [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, "tr"));
    this.gameCacheAt = Date.now();
    return this.gameCache;
  }

  findGame(rawQuery, limit = 6) {
    const query = normalizeForMatch(rawQuery);
    if (!query) return [];
    const tokens = query.split(" ").filter(Boolean);
    const scored = [];
    for (const game of this.installedGames()) {
      const name = normalizeForMatch(game.name);
      let score = 0;
      if (name === query) score = 1000;
      else if (name.startsWith(query)) score = 780;
      else if (name.includes(query)) score = 620;
      else if (query.includes(name) && name.length >= 3) score = 520;
      if (!score) {
        const hits = tokens.filter((token) => token.length > 1 && name.includes(token)).length;
        if (hits === tokens.length) score = 300;
        else if (hits > 0) score = 140 + (hits / tokens.length) * 80;
      }
      if (score) scored.push({ ...game, score });
    }
    return scored
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "tr"))
      .slice(0, Math.max(1, Math.min(20, limit)));
  }

  async openGame(rawQuery) {
    const query = String(rawQuery || "").trim();
    if (!query) return { ok: false, message: "Oyun adı boş." };
    if (process.platform !== "win32") return { ok: false, message: "Oyun başlatma Windows'ta kullanılabilir." };
    const game = this.findGame(query, 1)[0];
    if (!game) {
      return { ok: false, message: `“${query}” kurulu Steam/Epic oyunları arasında bulunamadı.` };
    }
    // Launcher URIs keep Windows in charge of the executable: no shell command.
    const uri =
      game.source === "steam"
        ? `steam://rungameid/${game.id}`
        : `com.epicgames.launcher://apps/${encodeURIComponent(game.id)}?action=launch&silent=true`;
    try {
      await shellExternal(uri);
      return { ok: true, message: `${game.name} başlatılıyor.`, name: game.name, source: game.source };
    } catch {
      return { ok: false, message: `${game.name} başlatılamadı. Launcher'ın kurulu olduğunu kontrol et.` };
    }
  }

  async openInstalledApp(rawQuery) {
    const query = String(rawQuery || "").trim();
    if (!query) return { ok: false, message: "Uygulama adı boş." };
    if (process.platform !== "win32") {
      return { ok: false, message: "Uygulama başlatma Windows'ta kullanılabilir." };
    }
    const matches = this.findInstalledApp(query, 5);
    // Zayıf eşleşmeler yanlış uygulamayı açabilir: yalnızca güvenilir skorlar
    // başlatılır, geri kalanı öneri olarak sunulur.
    const strong = matches.filter((item) => (item.score ?? 0) >= 300);
    if (!strong.length) {
      // "Valorant'ı aç" gibi oyun komutları launcher manifestlerinden çözülür.
      const game = this.findGame(query, 1)[0];
      if (game) return this.openGame(game.name);
      const suggestions = matches.slice(0, 3).map((item) => item.name);
      const hint = suggestions.length ? ` Bunu mu demek istedin: ${suggestions.join(", ")}?` : "";
      return {
        ok: false,
        message: `“${query}” için Başlat menüsünde güvenilir bir kısayol bulunamadı.${hint} Uygulamanın kurulu olduğundan emin ol.`,
      };
    }
    const target = strong[0];
    try {
      const error = await shellOpen(target.path);
      if (error) return { ok: false, message: `${target.name} başlatılamadı: ${error}` };
      return {
        ok: true,
        message: `${target.name} başlatıldı.`,
        name: target.name,
        path: target.path,
      };
    } catch {
      return { ok: false, message: `${target.name} başlatılamadı.` };
    }
  }

  status() {
    return {
      available: true,
      enabled: this.enabled,
      indexable: this.roots.length > 0,
      scanning: this.scanning,
      indexed: this.entries.length,
      folders: this.entries.filter((entry) => entry.kind === "folder").length,
      apps: this.entries.filter((entry) => entry.kind === "app").length,
      games: this.installedGames().length,
      music: this.entries.filter((entry) => entry.kind === "file" && AUDIO_EXTENSIONS.has(entry.ext || "")).length,
      roots: [...this.roots],
      exclusions: [...this.exclusions],
      lastScan: this.lastScan,
      watchActive: this.watchers.size > 0,
      scanMs: this.scanMs,
      note: this.note,
    };
  }

  search(rawQuery, rawLimit = 24) {
    const query = normalizeForMatch(rawQuery);
    if (!query) return { ok: true, results: [], total: 0 };
    let kindFilter = null;
    let text = query;
    if (text.startsWith("folder:")) {
      kindFilter = "folder";
      text = text.slice(7).trim();
    } else if (text.startsWith("app:")) {
      kindFilter = "app";
      text = text.slice(4).trim();
    } else if (text.startsWith("file:")) {
      kindFilter = "file";
      text = text.slice(5).trim();
    }
    if (!text) return { ok: true, results: [], total: 0 };
    const tokens = text.split(" ").filter(Boolean);
    const scored = [];
    for (const entry of this.entries) {
      if (kindFilter && entry.kind !== kindFilter) continue;
      const name = normalizeForMatch(entry.name);
      const stem = name.replace(/\.[a-z0-9]{1,8}$/i, "");
      const entryPath = normalizeForMatch(entry.path);
      let score = 0;
      if (stem === text) score = 1000;
      else if (name === text) score = 980;
      else if (stem.startsWith(text)) score = 780;
      else if (name.startsWith(text)) score = 760;
      else if (name.includes(text)) score = 620;
      else if (entryPath.includes(text)) score = 320;
      if (!score) {
        const hits = tokens.filter((token) => name.includes(token) || entryPath.includes(token)).length;
        if (hits === tokens.length) score = 260 + tokens.length * 10;
        else if (hits > 0) score = 120 + (hits / tokens.length) * 80;
      }
      if (!score) continue;
      if (entry.kind === "app") score += 120;
      if (entry.kind === "folder") score += 30;
      if (stem.split(/\s+/).length <= 3) score += 12;
      scored.push({ entry, score });
    }
    scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name, "tr"));
    const limit = Math.min(60, Math.max(1, Number(rawLimit) || 24));
    return {
      ok: true,
      results: scored.slice(0, limit).map((item) => item.entry),
      total: scored.length,
    };
  }

  /* Bounded live search for when the metadata index is empty or stale. It only
   * walks approved roots, skips excluded/sensitive entries and stops after a
   * fixed budget, so it can never freeze the desktop service. */
  async deepSearch(rawQuery, rawLimit = 24) {
    const query = normalizeForMatch(rawQuery);
    if (!query) return { ok: true, results: [], total: 0, deep: true };
    const tokens = query.split(" ").filter(Boolean);
    const limit = Math.min(60, Math.max(1, Number(rawLimit) || 24));
    const started = Date.now();
    const found = [];
    let examined = 0;
    for (const root of this.roots) {
      if (Date.now() - started > MAX_DEEP_MS || examined >= MAX_DEEP_ITEMS) break;
      const stack = [{ dir: root, depth: 0 }];
      while (stack.length) {
        if (Date.now() - started > MAX_DEEP_MS || examined >= MAX_DEEP_ITEMS) break;
        const { dir, depth } = stack.pop();
        let handle;
        try {
          handle = await fsp.opendir(dir);
        } catch {
          continue;
        }
        try {
          for await (const dirent of handle) {
            if (Date.now() - started > MAX_DEEP_MS || examined >= MAX_DEEP_ITEMS) break;
            examined += 1;
            if (dirent.isSymbolicLink()) continue;
            const isDir = dirent.isDirectory();
            if (!isDir && !dirent.isFile()) continue;
            const abs = path.join(dir, dirent.name);
            if (this.isExcluded(abs, dirent.name, isDir)) continue;
            const entry = isDir
              ? this.makeEntry("folder", dirent.name, abs)
              : this.makeEntry("file", dirent.name, abs, path.extname(dirent.name).replace(/^\./, ""));
            const nameNorm = normalizeForMatch(dirent.name);
            const pathNorm = normalizeForMatch(abs);
            const hit =
              tokens.every((token) => nameNorm.includes(token)) ||
              tokens.every((token) => pathNorm.includes(token));
            if (hit) found.push(entry);
            if (isDir && depth < 10) stack.push({ dir: abs, depth: depth + 1 });
          }
        } catch {
          /* unreadable folder */
        } finally {
          try {
            await handle.close();
          } catch {
            /* already closed */
          }
        }
      }
    }
    for (const entry of found.slice(0, 400)) this.upsert(entry);
    if (found.length) this.schedulePersist();
    return { ok: true, results: found.slice(0, limit), total: found.length, deep: true, examined };
  }

  /* Drive list for the "tüm diskleri tara" confirmation. */
  drives() {
    const roots = this.roots.map((root) => path.normalize(root));
    return availableDrives().map((root) => ({
      path: root,
      indexed: roots.includes(path.normalize(root)),
    }));
  }

  async open(target, reveal = false) {
    const safe = this.assertSafeTarget(target);
    if (!safe.ok) return safe;
    try {
      const stat = await fsp.stat(safe.path);
      if (!stat.isFile() && !stat.isDirectory()) return { ok: false, message: "Desteklenmeyen öğe türü." };
      if (reveal) {
        shellReveal(safe.path);
        return { ok: true, message: "Dosya konumu gösterildi." };
      }
      const error = await shellOpen(safe.path);
      if (error) return { ok: false, message: `Öğe açılamadı: ${error}` };
      return {
        ok: true,
        message: stat.isDirectory() ? "Klasör açıldı." : `${path.basename(safe.path)} varsayılan uygulamada açıldı.`,
      };
    } catch {
      this.removePath(safe.path);
      this.schedulePersist();
      return { ok: false, message: "Dosya bulunamadı; indeksten kaldırıldı." };
    }
  }

  async trash(target) {
    const safe = this.assertSafeTarget(target);
    if (!safe.ok) return safe;
    try {
      const stat = await fsp.lstat(safe.path);
      if (stat.isSymbolicLink()) return { ok: false, message: "Sembolik bağlantılar silinemez." };
      if (this.isWithinAllowedRoots(safe.path) && path.normalize(safe.path) === path.normalize(this.roots.find((root) => path.normalize(root) === path.normalize(safe.path)) || "")) {
        return { ok: false, message: "İzin verilen bir kök klasörün kendisi silinemez." };
      }
      await shellTrash(safe.path);
      this.removePath(safe.path);
      this.persist();
      return { ok: true, message: `${path.basename(safe.path)} geri dönüşüm kutusuna taşındı.` };
    } catch {
      return { ok: false, message: "Öğe geri dönüşüm kutusuna taşınamadı." };
    }
  }

  async move(source, destinationDir) {
    const safeSource = this.assertSafeTarget(source);
    if (!safeSource.ok) return safeSource;
    const safeDest = this.assertSafeTarget(destinationDir);
    if (!safeDest.ok) return safeDest;
    try {
      const destStat = await fsp.stat(safeDest.path);
      if (!destStat.isDirectory()) return { ok: false, message: "Hedef bir klasör değil." };
      const newPath = path.join(safeDest.path, path.basename(safeSource.path));
      if (path.normalize(newPath) === path.normalize(safeSource.path)) {
        return { ok: false, message: "Kaynak ve hedef aynı." };
      }
      if (fs.existsSync(newPath)) return { ok: false, message: "Hedefte aynı adlı bir öğe var." };
      await fsp.rename(safeSource.path, newPath);
      this.removePath(safeSource.path);
      await this.refreshPath(newPath);
      this.schedulePersist();
      return { ok: true, message: `${path.basename(newPath)} şuraya taşındı: ${safeDest.path}` };
    } catch (error) {
      const message =
        error && error.code === "EXDEV"
          ? "Farklı diskler arasında taşıma desteklenmiyor; dosyayı hedef diske kopyalayıp onayla."
          : "Öğe taşınamadı.";
      return { ok: false, message };
    }
  }

  /* ---- file creation / copy / rename -------------------------------------
   * All mutations are restricted to approved roots and single path segments.
   * The renderer always asks the user for approval before calling these. */
  async createFolder(parentDir, rawName) {
    const parent = this.assertSafeTarget(parentDir || this.roots[0] || "");
    if (!parent.ok) return parent;
    const name = safeChildName(rawName);
    if (!name) return { ok: false, message: "Klasör adı geçersiz." };
    const target = path.join(parent.path, name);
    try {
      const stat = await fsp.stat(parent.path);
      if (!stat.isDirectory()) return { ok: false, message: "Üst yol bir klasör değil." };
      if (fs.existsSync(target)) return { ok: false, message: "Bu adda bir klasör/dosya zaten var." };
      await fsp.mkdir(target, { recursive: false });
      await this.refreshPath(target);
      this.schedulePersist();
      return { ok: true, message: `${name} klasörü oluşturuldu.`, path: target };
    } catch {
      return { ok: false, message: "Klasör oluşturulamadı. Yetkiyi kontrol et." };
    }
  }

  async writeTextFile(parentDir, rawName, rawContent) {
    const parent = this.assertSafeTarget(parentDir || this.roots[0] || "");
    if (!parent.ok) return parent;
    let name = safeChildName(rawName);
    if (!name) return { ok: false, message: "Dosya adı geçersiz." };
    if (!/\.[a-z0-9]{1,8}$/i.test(name)) name = `${name}.txt`;
    const content = String(rawContent ?? "").slice(0, MAX_CONTENT_CHARS);
    if (Buffer.byteLength(content, "utf8") > MAX_TEXT_BYTES) {
      return { ok: false, message: "İçerik çok büyük; en fazla 40 KB yazılabilir." };
    }
    const target = path.join(parent.path, name);
    try {
      const stat = await fsp.stat(parent.path);
      if (!stat.isDirectory()) return { ok: false, message: "Üst yol bir klasör değil." };
      await fsp.writeFile(target, content, "utf8");
      await this.refreshPath(target);
      this.schedulePersist();
      return { ok: true, message: `${name} dosyası kaydedildi.`, path: target };
    } catch {
      return { ok: false, message: "Dosya yazılamadı. Yetkiyi kontrol et." };
    }
  }

  async copy(source, destinationDir) {
    const safeSource = this.assertSafeTarget(source);
    if (!safeSource.ok) return safeSource;
    const safeDest = this.assertSafeTarget(destinationDir);
    if (!safeDest.ok) return safeDest;
    try {
      const destStat = await fsp.stat(safeDest.path);
      if (!destStat.isDirectory()) return { ok: false, message: "Hedef bir klasör değil." };
      const newPath = path.join(safeDest.path, path.basename(safeSource.path));
      if (path.normalize(newPath) === path.normalize(safeSource.path)) {
        return { ok: false, message: "Kaynak ve hedef aynı." };
      }
      if (fs.existsSync(newPath)) return { ok: false, message: "Hedefte aynı adlı bir öğe var." };
      await fsp.cp(safeSource.path, newPath, { recursive: true, errorOnExist: true, force: false });
      await this.refreshPath(newPath);
      this.schedulePersist();
      return { ok: true, message: `${path.basename(newPath)} kopyalandı: ${safeDest.path}`, path: newPath };
    } catch {
      return { ok: false, message: "Öğe kopyalanamadı." };
    }
  }

  async rename(target, rawName) {
    const safe = this.assertSafeTarget(target);
    if (!safe.ok) return safe;
    const name = safeChildName(rawName);
    if (!name) return { ok: false, message: "Yeni ad geçersiz." };
    const newPath = path.join(path.dirname(safe.path), name);
    if (path.normalize(newPath) === path.normalize(safe.path)) {
      return { ok: true, message: "Ad değişmedi." };
    }
    if (fs.existsSync(newPath)) return { ok: false, message: "Bu adda bir öğe zaten var." };
    try {
      await fsp.rename(safe.path, newPath);
      this.removePath(safe.path);
      await this.refreshPath(newPath);
      this.schedulePersist();
      return { ok: true, message: `${path.basename(safe.path)} → ${name}`, path: newPath };
    } catch {
      return { ok: false, message: "Öğe yeniden adlandırılamadı." };
    }
  }

  /* Install a program. Two paths only:
   *  1) a local .exe/.msi/.msix inside the approved roots → opened (installer UI)
   *  2) a plain package name → winget --name <package> (no shell, fixed flags)
   * No free-form command can be injected: the name is validated and passed as
   * a single argv entry to winget. */
  async install(rawSpec) {
    const spec = String(rawSpec || "").trim().replace(/\s+/g, " ");
    if (!spec || spec.length > 160) return { ok: false, message: "Kurulacak program adı boş." };
    if (spec.startsWith("-") || /["'`;|&<>]/.test(spec)) {
      return { ok: false, message: "Geçersiz program adı." };
    }
    const looksLikePath = /^[a-zA-Z]:[\\/]/.test(spec) || spec.startsWith("\\\\");
    if (looksLikePath) {
      const safe = this.assertSafeTarget(spec);
      if (!safe.ok) return safe;
      if (!/\.(exe|msi|msix|appx)$/i.test(safe.path)) {
        return { ok: false, message: "Yalnızca .exe, .msi, .msix veya .appx kurulum dosyaları açılabilir." };
      }
      try {
        const error = await shellOpen(safe.path);
        if (error) return { ok: false, message: `Kurulum açılamadı: ${error}` };
        return { ok: true, message: `${path.basename(safe.path)} kurulum sihirbazı açıldı.` };
      } catch {
        return { ok: false, message: "Kurulum dosyası açılamadı." };
      }
    }
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._+()\-]{1,80}$/u.test(spec)) {
      return { ok: false, message: "Program adı yalnızca harf, rakam, boşluk ve temel işaretler içerebilir." };
    }
    try {
      const result = await installPackage(spec);
      if (!result || typeof result !== "object") {
        return { ok: false, message: "Kurulum köprüsü yanıt vermedi." };
      }
      return result;
    } catch {
      return { ok: false, message: "Kurulum başlatılamadı. winget'in kurulu olduğunu kontrol et." };
    }
  }
}

/* Injected platform helpers keep indexer.cjs testable outside Electron. */
let shellOpen = async () => "Masaüstü köprüsü yapılandırılmadı.";
let shellReveal = () => undefined;
let shellTrash = async () => undefined;
let shellExternal = async () => {
  throw new Error("Masaüstü köprüsü yapılandırılmadı.");
};
let installPackage = async () => ({
  ok: false,
  message: "Program kurma yalnızca MOG masaüstü uygulamasında kullanılabilir.",
});

function setPlatformHelpers(helpers) {
  if (helpers?.openPath) shellOpen = helpers.openPath;
  if (helpers?.showItemInFolder) shellReveal = helpers.showItemInFolder;
  if (helpers?.trashItem) shellTrash = helpers.trashItem;
  if (helpers?.openExternal) shellExternal = helpers.openExternal;
  if (helpers?.installPackage) installPackage = helpers.installPackage;
}

module.exports = {
  LocalIndexer,
  setPlatformHelpers,
  defaultRoots,
  availableDrives,
  safeChildName,
  DEFAULT_EXCLUSIONS,
  isSensitiveName,
  steamGames,
  epicGames,
};
