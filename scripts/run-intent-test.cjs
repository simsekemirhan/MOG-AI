/* MOG AI — yerel komut motoru testini derleyip çalıştırır.
 * `npm run test:intent`
 * esbuild Vite ile birlikte gelir; ek bağımlılık gerekmez. */
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const source = path.join(__dirname, "test-intent.ts");
const output = path.join(__dirname, ".intent-test.mjs");

async function main() {
  const esbuild = require("esbuild");
  esbuild.buildSync({
    entryPoints: [source],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: output,
    alias: { "@": path.join(__dirname, "..", "src") },
  });
  await import(pathToFileURL(output).href);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
