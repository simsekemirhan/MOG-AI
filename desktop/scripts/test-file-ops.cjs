/* MOG AI — offline verification for the new local file operations.
 * Creates a throwaway folder tree under the user profile, runs create/write/
 * copy/rename/deep-search against the real indexer, then removes everything.
 * Run: node desktop/scripts/test-file-ops.cjs
 */
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { LocalIndexer } = require("../indexer.cjs");

(async () => {
  const base = path.join(os.homedir(), `mog-file-ops-test-${Date.now()}`);
  const rootA = path.join(base, "A");
  const rootB = path.join(base, "B");
  const data = path.join(base, "data");
  const checks = [];
  let idx = null;
  const check = (name, ok, detail) => {
    checks.push({ name, ok: Boolean(ok), detail });
    if (!ok) console.error(`FAIL ${name}: ${JSON.stringify(detail)}`);
  };
  try {
    fs.mkdirSync(path.join(rootA, "sub"), { recursive: true });
    fs.mkdirSync(rootB, { recursive: true });
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(rootA, "a.txt"), "a");
    fs.writeFileSync(path.join(rootA, "sub", "document.pdf"), "pdf");

    const idxImpl = new LocalIndexer({ userDataDir: data });
    idx = idxImpl;
    idxImpl.normalizeConfig({ roots: [rootA, rootB], exclusions: [], autoWatch: false, includeHidden: false, maxFiles: 2000 });
    const scanned = await idxImpl.scan();
    check("scan finds metadata", scanned.indexed >= 3, scanned.indexed);
    check("search finds nested file", idxImpl.search("document").results.some((r) => r.name === "document.pdf"));

    const folder = await idxImpl.createFolder(rootA, "Yedekler");
    check("create folder", folder.ok && fs.existsSync(path.join(rootA, "Yedekler")), folder);

    const note = await idxImpl.writeTextFile(rootA, "plan", "yarin toplanti var");
    check(
      "write text file adds .txt",
      note.ok && fs.readFileSync(path.join(rootA, "plan.txt"), "utf8") === "yarin toplanti var",
      note
    );

    const copy = await idxImpl.copy(path.join(rootA, "a.txt"), rootB);
    check("copy file", copy.ok && fs.existsSync(path.join(rootB, "a.txt")), copy);

    const renamed = await idxImpl.rename(path.join(rootB, "a.txt"), "b.txt");
    check("rename file", renamed.ok && fs.existsSync(path.join(rootB, "b.txt")), renamed);

    fs.writeFileSync(path.join(rootB, "deep-only.md"), "x");
    const deep = await idxImpl.deepSearch("deep-only");
    check("deep search finds unindexed file", deep.results.some((r) => r.name === "deep-only.md"), deep);

    const blocked = await idxImpl.createFolder(rootA, "..\\..\\escape");
    check("rejects path traversal name", !blocked.ok, blocked);

    const outside = await idxImpl.writeTextFile(os.homedir(), "escape.txt", "x");
    check("rejects parent outside roots", !outside.ok, outside);

    const install = await idxImpl.install("7zip");
    check("install without desktop bridge is refused", install.ok === false, install);

    const failed = checks.filter((c) => !c.ok);
    console.log(`${checks.length - failed.length}/${checks.length} checks passed`);
    if (failed.length) process.exitCode = 1;
    else console.log("FILE OPS OK");
  } finally {
    try {
      if (idx?.persistTimer) clearTimeout(idx.persistTimer);
      fs.rmSync(base, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
