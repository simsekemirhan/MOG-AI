#!/usr/bin/env node
/*
 * MOG AI — NSIS sihirbaz görsellerini bağımlılıksız üretir.
 *
 * electron-builder.yml `installerHeader` ve `installerSidebar` alanları
 * assets/installer/header.bmp (150×57) ve wizard.bmp (164×314) bekler.
 * Bu dosyalar yoksa build "file not found" ile düşer. Betik 24-bit BMP'leri
 * saf Node ile (harici paket/font olmadan) yeniden üretir.
 *
 * Kullanım:
 *   node scripts/make-installer-assets.cjs          # eksikse üret
 *   node scripts/make-installer-assets.cjs --force  # her zaman üret
 *   node scripts/make-installer-assets.cjs --verify # yalnızca doğrula
 */
const fs = require("node:fs");
const path = require("node:path");

const desktop = path.resolve(__dirname, "..");
const outDir = path.join(desktop, "assets", "installer");
const force = process.argv.includes("--force");
const verifyOnly = process.argv.includes("--verify");

const GLYPHS = {
  M: ["10001", "10001", "11011", "10101", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
};

function createCanvas(width, height) {
  const pixels = Buffer.alloc(width * height * 3, 0);
  const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
  const canvas = {
    width,
    height,
    pixels,
    set(x, y, r, g, b, alpha = 1) {
      const px = Math.round(x);
      const py = Math.round(y);
      if (px < 0 || py < 0 || px >= width || py >= height) return;
      const index = (py * width + px) * 3;
      const a = Math.max(0, Math.min(1, alpha));
      pixels[index] = clamp(pixels[index] * (1 - a) + r * a);
      pixels[index + 1] = clamp(pixels[index + 1] * (1 - a) + g * a);
      pixels[index + 2] = clamp(pixels[index + 2] * (1 - a) + b * a);
    },
  };
  return canvas;
}

function paintBackground(canvas) {
  for (let y = 0; y < canvas.height; y += 1) {
    const t = y / Math.max(1, canvas.height - 1);
    for (let x = 0; x < canvas.width; x += 1) {
      canvas.set(x, y, 8 + t * 10, 6 + t * 3, 11 + t * 5, 1);
    }
  }
}

function paintGlow(canvas, cx, cy, radius, strength = 1) {
  for (let y = 0; y < canvas.height; y += 1) {
    for (let x = 0; x < canvas.width; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > radius) continue;
      const falloff = 1 - distance / radius;
      canvas.set(x, y, 220, 34, 56, Math.pow(falloff, 2.1) * 0.55 * strength);
    }
  }
}

function paintRings(canvas, cx, cy, base, strength = 1) {
  for (let ring = 0; ring < 3; ring += 1) {
    const radius = base * (1 + ring * 0.34);
    const start = ring === 1 ? Math.PI * 0.15 : ring === 2 ? Math.PI * 0.6 : 0;
    const span = ring === 2 ? Math.PI * 0.9 : Math.PI * 1.35;
    for (let angle = start; angle <= start + span; angle += 0.004) {
      for (let offset = 0; offset < 1.6; offset += 0.4) {
        canvas.set(cx + Math.cos(angle) * (radius + offset), cy + Math.sin(angle) * (radius + offset), 255, 88, 106, 0.32 * strength);
      }
    }
  }
}

function paintSphere(canvas, cx, cy, radius) {
  for (let y = Math.floor(cy - radius); y <= cy + radius; y += 1) {
    for (let x = Math.floor(cx - radius); x <= cx + radius; x += 1) {
      const dx = (x - cx) / radius;
      const dy = (y - cy) / radius;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > 1) continue;
      const light = Math.max(0, 1 - Math.sqrt((dx + 0.32) ** 2 + (dy + 0.36) ** 2) / 1.35);
      const rim = Math.pow(distance, 3);
      canvas.set(x, y, 90 + light * 165 + rim * 120, 10 + light * 78 + rim * 30, 24 + light * 62 + rim * 44, 0.55 + light * 0.45);
      if (distance > 0.965) canvas.set(x, y, 255, 150, 160, 0.6);
    }
  }
}

function paintText(canvas, text, startX, startY, scale, color = [244, 236, 240]) {
  let cursor = startX;
  for (const char of text) {
    const glyph = GLYPHS[char];
    if (!glyph) {
      cursor += 3 * scale;
      continue;
    }
    for (let row = 0; row < glyph.length; row += 1) {
      for (let col = 0; col < glyph[row].length; col += 1) {
        if (glyph[row][col] !== "1") continue;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            canvas.set(cursor + col * scale + sx, startY + row * scale + sy, color[0], color[1], color[2], 0.94);
          }
        }
      }
    }
    cursor += (glyph[0].length + 2) * scale;
  }
  return cursor - startX;
}

function writeBmp(file, canvas) {
  const { width, height, pixels } = canvas;
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const pixelData = Buffer.alloc(rowSize * height, 0);
  for (let y = 0; y < height; y += 1) {
    // BMP satırları aşağıdan yukarıya yazılır.
    const sourceRow = height - 1 - y;
    for (let x = 0; x < width; x += 1) {
      const src = (sourceRow * width + x) * 3;
      const dst = y * rowSize + x * 3;
      pixelData[dst] = pixels[src + 2];
      pixelData[dst + 1] = pixels[src + 1];
      pixelData[dst + 2] = pixels[src];
    }
  }
  const header = Buffer.alloc(54);
  header.write("BM", 0, "ascii");
  header.writeUInt32LE(54 + pixelData.length, 2);
  header.writeUInt32LE(54, 10);
  header.writeUInt32LE(40, 14);
  header.writeInt32LE(width, 18);
  header.writeInt32LE(height, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(24, 28);
  header.writeUInt32LE(pixelData.length, 34);
  header.writeInt32LE(2835, 38);
  header.writeInt32LE(2835, 42);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([header, pixelData]));
  return 54 + pixelData.length;
}

function makeWizard() {
  const canvas = createCanvas(164, 314);
  paintBackground(canvas);
  paintGlow(canvas, 82, 118, 150, 1.1);
  paintRings(canvas, 82, 118, 34, 1.1);
  paintSphere(canvas, 82, 118, 24);
  paintText(canvas, "MOG", 82 - 29, 196, 4);
  for (let x = 26; x < 138; x += 1) {
    canvas.set(x, 244, 255, 90, 108, 0.35);
    canvas.set(x, 245, 150, 30, 44, 0.2);
  }
  paintText(canvas, "MOG", 82 - 14, 262, 1, [255, 120, 136]);
  return writeBmp(path.join(outDir, "wizard.bmp"), canvas);
}

function makeHeader() {
  const canvas = createCanvas(150, 57);
  paintBackground(canvas);
  paintGlow(canvas, 118, 28, 96, 0.95);
  paintRings(canvas, 118, 28, 16, 1);
  paintSphere(canvas, 118, 28, 12);
  paintText(canvas, "MOG", 14, 24, 2);
  return writeBmp(path.join(outDir, "header.bmp"), canvas);
}

function bmpInfo(file) {
  try {
    const buffer = fs.readFileSync(file);
    if (buffer.length < 54 || buffer.toString("ascii", 0, 2) !== "BM") return null;
    return { width: buffer.readInt32LE(18), height: buffer.readInt32LE(22) };
  } catch {
    return null;
  }
}

const targets = [
  { file: path.join(outDir, "wizard.bmp"), width: 164, height: 314, build: makeWizard },
  { file: path.join(outDir, "header.bmp"), width: 150, height: 57, build: makeHeader },
];

let ok = true;
for (const target of targets) {
  const existing = bmpInfo(target.file);
  const valid = Boolean(existing && existing.width === target.width && existing.height === target.height);
  const relative = path.relative(desktop, target.file);
  if (verifyOnly) {
    if (!valid) {
      console.error(`✖ ${relative} eksik veya geçersiz.`);
      ok = false;
    } else {
      console.log(`✔ ${relative} — ${existing.width}×${existing.height}`);
    }
    continue;
  }
  if (valid && !force) {
    console.log(`• ${relative} mevcut (${existing.width}×${existing.height}), atlandı.`);
    continue;
  }
  const bytes = target.build();
  console.log(`✔ ${relative} üretildi — ${target.width}×${target.height}, ${bytes} bayt`);
}

process.exit(ok ? 0 : 1);
