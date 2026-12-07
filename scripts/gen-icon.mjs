import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const SIZE = 1024;
const pixels = Buffer.alloc(SIZE * SIZE * 4, 0);

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
  const idx = (y * SIZE + x) * 4;
  if (a === 255) {
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    pixels[idx + 3] = 255;
  } else if (a > 0) {
    const srcA = a / 255;
    const dstA = pixels[idx + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA > 0) {
      pixels[idx] = Math.round((r * srcA + pixels[idx] * dstA * (1 - srcA)) / outA);
      pixels[idx + 1] = Math.round((g * srcA + pixels[idx + 1] * dstA * (1 - srcA)) / outA);
      pixels[idx + 2] = Math.round((b * srcA + pixels[idx + 2] * dstA * (1 - srcA)) / outA);
      pixels[idx + 3] = Math.round(outA * 255);
    }
  }
}

function insideRoundedRect(x, y, rx, ry, rw, rh, rad) {
  if (x < rx || x >= rx + rw || y < ry || y >= ry + rh) return false;
  const dx = Math.max(rx + rad - x, 0, x - (rx + rw - 1 - rad));
  const dy = Math.max(ry + rad - y, 0, y - (ry + rh - 1 - rad));
  return dx * dx + dy * dy <= rad * rad;
}

function fillRoundedRect(rx, ry, rw, rh, rad, colorFn) {
  for (let y = ry; y < ry + rh; y++) {
    for (let x = rx; x < rx + rw; x++) {
      if (insideRoundedRect(x, y, rx, ry, rw, rh, rad)) {
        const [r, g, b, a = 255] = colorFn(x, y);
        setPixel(x, y, r, g, b, a);
      }
    }
  }
}

function drawThickSegment(x1, y1, x2, y2, thickness, r, g, b) {
  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - thickness));
  const maxX = Math.min(SIZE - 1, Math.ceil(Math.max(x1, x2) + thickness));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - thickness));
  const maxY = Math.min(SIZE - 1, Math.ceil(Math.max(y1, y2) + thickness));
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy || 1;
  const rSq = thickness * thickness;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const t = Math.max(0, Math.min(1, ((x - x1) * vx + (y - y1) * vy) / lenSq));
      const px = x1 + t * vx;
      const py = y1 + t * vy;
      const distSq = (x - px) * (x - px) + (y - py) * (y - py);
      if (distSq <= rSq) {
        setPixel(x, y, r, g, b, 255);
      }
    }
  }
}

// 1. Background rounded tile (deep slate-indigo gradient)
fillRoundedRect(64, 64, 896, 896, 196, (x, y) => {
  const t = (x + y - 128) / 1792;
  const r = Math.round(18 + t * 18);
  const g = Math.round(28 + t * 44);
  const b = Math.round(64 + t * 88);
  return [r, g, b, 255];
});

// 2. Folder tab (warm amber-gold)
fillRoundedRect(172, 236, 300, 140, 44, () => [245, 158, 11, 255]);

// 3. Folder back plate
fillRoundedRect(172, 290, 680, 480, 64, () => [217, 119, 6, 255]);

// 4. Folder front body (vibrant teal-cyan gradient)
fillRoundedRect(172, 344, 680, 444, 64, (x, y) => {
  const t = (y - 344) / 444;
  const r = Math.round(14 + t * 12);
  const g = Math.round(165 - t * 35);
  const b = Math.round(233 - t * 45);
  return [r, g, b, 255];
});

// 5. Embedded dark terminal window card inside the folder
fillRoundedRect(244, 418, 536, 304, 42, () => [15, 23, 42, 245]);

// 6. Terminal prompt chevron `>_` in crisp mint-green / white
drawThickSegment(328, 514, 408, 570, 22, 52, 211, 153);
drawThickSegment(408, 570, 328, 626, 22, 52, 211, 153);
drawThickSegment(456, 626, 566, 626, 22, 226, 232, 240);

// Encode RGBA PNG
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const rawRows = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (1 + SIZE * 4);
  rawRows[rowStart] = 0; // filter None
  pixels.copy(rawRows, rowStart + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(rawRows, { level: 9 });
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  makeChunk("IHDR", ihdr),
  makeChunk("IDAT", idat),
  makeChunk("IEND", Buffer.alloc(0)),
]);

const outPath = path.resolve("scripts/app-icon.png");
fs.writeFileSync(outPath, png);
console.log(`Generated ${outPath} (${png.length} bytes)`);
