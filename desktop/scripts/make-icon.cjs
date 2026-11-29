#!/usr/bin/env node
/*
 * MOG AI — PNG → Windows ICO üretici (harici bağımlılık yok).
 *
 * Kullanım:
 *   node scripts/make-icon.cjs                  # assets/icon.png → assets/icon.ico
 *   node scripts/make-icon.cjs --verify         # yalnızca mevcut ICO'yu doğrula
 *   node scripts/make-icon.cjs --force          # var olan ICO'yu yeniden üret
 *
 * Neden gerekli: CI'da binary ICO dosyası eksik/bozuk geldiğinde build'in
 * anlaşılmaz bir hatayla durması yerine logo PNG'sinden geçerli bir ICO
 * üretilir. ICO, Windows Vista+ tarafından desteklenen çok boyutlu (256/128/
 * 64/48/32/16) 32-bit BMP girdilerinden oluşur; rcedit ve electron-builder
 * bu biçimi kabul eder.
 */
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const ASSETS = path.resolve(__dirname, "..", "assets");
const PNG_PATH = path.join(ASSETS, "icon.png");
const ICO_PATH = path.join(ASSETS, "icon.ico");
const SIZES = [256, 128, 64, 48, 32, 16];

function readPng(file) {
  const buffer = fs.readFileSync(file);
  if (buffer.length < 24 || buffer[0] !== 0x89 || buffer.toString("ascii", 1, 4) !== "PNG") {
    throw new Error(`Geçerli PNG değil: ${file}`);
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (!width || !height) throw new Error("PNG boyutları okunamadı.");
  if (bitDepth !== 8 || interlace !== 0 || ![2, 6].includes(colorType)) {
    throw new Error(`Desteklenmeyen PNG biçimi (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}).`);
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const pixels = Buffer.alloc(width * height * 4);
  let previous = Buffer.alloc(stride);
  let position = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[position];
    position += 1;
    const line = Buffer.from(raw.subarray(position, position + stride));
    position += stride;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = previous[x];
      const c = x >= channels ? previous[x - channels] : 0;
      let value = line[x];
      switch (filter) {
        case 0: break;
        case 1: value = (value + a) & 0xff; break;
        case 2: value = (value + b) & 0xff; break;
        case 3: value = (value + ((a + b) >> 1)) & 0xff; break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          value = (value + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
          break;
        }
        default: throw new Error(`Bilinmeyen PNG filtresi: ${filter}`);
      }
      line[x] = value;
    }
    for (let x = 0; x < width; x += 1) {
      const source = x * channels;
      const target = (y * width + x) * 4;
      pixels[target] = line[source];
      pixels[target + 1] = line[source + 1];
      pixels[target + 2] = line[source + 2];
      pixels[target + 3] = channels === 4 ? line[source + 3] : 0xff;
    }
    previous = line;
  }
  return { width, height, pixels };
}

function resize(image, size) {
  const out = Buffer.alloc(size * size * 4);
  const scaleX = image.width / size;
  const scaleY = image.height / size;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const sx = Math.min(image.width - 1, Math.floor((x + 0.5) * scaleX));
      const sy = Math.min(image.height - 1, Math.floor((y + 0.5) * scaleY));
      const source = (sy * image.width + sx) * 4;
      const target = (y * size + x) * 4;
      image.pixels.copy(out, target, source, source + 4);
    }
  }
  return out;
}

function dibEntry(pixels, size) {
  const xorSize = size * size * 4;
  const maskRow = Math.ceil(size / 32) * 4;
  const andSize = maskRow * size;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // XOR + AND yüksekliği
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(0, 16);
  header.writeUInt32LE(xorSize + andSize, 20);
  header.writeInt32LE(0, 24);
  header.writeInt32LE(0, 28);
  header.writeUInt32LE(0, 32);
  header.writeUInt32LE(0, 36);
  // BMP alttan yukarı saklanır; kanallar BGRA.
  const xor = Buffer.alloc(xorSize);
  for (let y = 0; y < size; y += 1) {
    const sourceRow = size - 1 - y;
    for (let x = 0; x < size; x += 1) {
      const s = (sourceRow * size + x) * 4;
      const t = (y * size + x) * 4;
      xor[t] = pixels[s + 2];
      xor[t + 1] = pixels[s + 1];
      xor[t + 2] = pixels[s];
      xor[t + 3] = pixels[s + 3];
    }
  }
  const mask = Buffer.alloc(andSize); // tümü 0: alfa kanalı kullanılır
  return Buffer.concat([header, xor, mask]);
}

function buildIco(png) {
  const image = readPng(png);
  const entries = SIZES.map((size) => ({ size, data: dibEntry(resize(image, size), size) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const directory = Buffer.alloc(16 * entries.length);
  let offset = 6 + 16 * entries.length;
  entries.forEach((entry, index) => {
    const base = index * 16;
    directory[base] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 1] = entry.size >= 256 ? 0 : entry.size;
    directory[base + 2] = 0;
    directory[base + 3] = 0;
    directory.writeUInt16LE(1, base + 4);
    directory.writeUInt16LE(32, base + 6);
    directory.writeUInt32LE(entry.data.length, base + 8);
    directory.writeUInt32LE(offset, base + 12);
    offset += entry.data.length;
  });
  return Buffer.concat([header, directory, ...entries.map((entry) => entry.data)]);
}

function verifyIco(file) {
  if (!fs.existsSync(file)) return { ok: false, reason: `ICO bulunamadı: ${file}` };
  const buffer = fs.readFileSync(file);
  if (buffer.length < 22) return { ok: false, reason: "ICO dosyası çok küçük." };
  if (buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 1) {
    return { ok: false, reason: "ICO başlığı geçersiz (00 00 01 00 bekleniyor)." };
  }
  const count = buffer.readUInt16LE(4);
  if (count < 1) return { ok: false, reason: "ICO içinde görüntü yok." };
  const sizes = [];
  for (let i = 0; i < count; i += 1) {
    const base = 6 + i * 16;
    const width = buffer[base] === 0 ? 256 : buffer[base];
    const length = buffer.readUInt32LE(base + 8);
    const offset = buffer.readUInt32LE(base + 12);
    if (offset + length > buffer.length) return { ok: false, reason: `ICO girdisi ${i} dosya dışına taşıyor.` };
    sizes.push(width);
  }
  if (!sizes.includes(256)) return { ok: false, reason: "ICO 256×256 girdisi içermiyor." };
  return { ok: true, sizes, bytes: buffer.length };
}

const args = new Set(process.argv.slice(2));
try {
  if (args.has("--verify")) {
    const result = verifyIco(ICO_PATH);
    console.log(result.ok ? `ICO geçerli: ${result.sizes.join("/")} · ${result.bytes} bayt` : `ICO geçersiz: ${result.reason}`);
    process.exit(result.ok ? 0 : 1);
  }
  if (!fs.existsSync(PNG_PATH)) throw new Error(`Kaynak logo eksik: ${PNG_PATH}`);
  const existing = verifyIco(ICO_PATH);
  if (existing.ok && !args.has("--force")) {
    console.log(`ICO zaten geçerli: ${existing.sizes.join("/")} · ${existing.bytes} bayt (yeniden üretmek için --force)`);
    process.exit(0);
  }
  const ico = buildIco(PNG_PATH);
  fs.writeFileSync(ICO_PATH, ico);
  const result = verifyIco(ICO_PATH);
  if (!result.ok) throw new Error(result.reason);
  console.log(`ICO üretildi: ${result.sizes.join("/")} · ${result.bytes} bayt → ${ICO_PATH}`);
} catch (error) {
  console.error(`MOG ikon üretimi başarısız: ${error.message}`);
  process.exit(1);
}
