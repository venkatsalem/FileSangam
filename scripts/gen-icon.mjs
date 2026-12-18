import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const SIZE = 1024;
const pixels = Buffer.alloc(SIZE * SIZE * 4, 0);

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function blendPixel(x, y, r, g, b, a) {
  if (a <= 0 || x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
  const idx = (y * SIZE + x) * 4;
  const srcA = a > 1 ? 1 : a;
  if (srcA >= 0.9999) {
    pixels[idx] = Math.round(r);
    pixels[idx + 1] = Math.round(g);
    pixels[idx + 2] = Math.round(b);
    pixels[idx + 3] = 255;
    return;
  }
  const dstA = pixels[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA > 0) {
    pixels[idx] = Math.round((r * srcA + pixels[idx] * dstA * (1 - srcA)) / outA);
    pixels[idx + 1] = Math.round((g * srcA + pixels[idx + 1] * dstA * (1 - srcA)) / outA);
    pixels[idx + 2] = Math.round((b * srcA + pixels[idx + 2] * dstA * (1 - srcA)) / outA);
    pixels[idx + 3] = Math.round(outA * 255);
  }
}

/** Signed distance to rounded rectangle (negative inside, positive outside). */
function sdRoundedBox(px, py, rx, ry, rw, rh, rad) {
  const cx = rx + rw * 0.5;
  const cy = ry + rh * 0.5;
  const hx = rw * 0.5 - rad;
  const hy = rh * 0.5 - rad;
  const dx = Math.abs(px - cx) - hx;
  const dy = Math.abs(py - cy) - hy;
  const ox = dx > 0 ? dx : 0;
  const oy = dy > 0 ? dy : 0;
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - rad;
}

/** Signed distance to line segment (for round-capped strokes). */
function sdSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const lenSq = vx * vx + vy * vy || 1;
  const t = clamp01((wx * vx + wy * vy) / lenSq);
  return Math.hypot(wx - t * vx, wy - t * vy);
}

/** Signed distance to the folder back + top-left tab silhouette. */
function sdFolderBack(px, py) {
  // Base folder body: x 196..828, y 312..754
  const dBody = sdRoundedBox(px, py, 196, 312, 632, 442, 74);
  // Top-left folder tab extending past flap top so left edge stays completely straight
  const dTab = sdRoundedBox(px, py, 196, 250, 294, 220, 52);
  // Smooth diagonal bridge between tab right edge and body top
  const dShoulder = sdSegment(px, py, 446, 286, 514, 344) - 36;
  return Math.min(dBody, dTab, dShoulder);
}

function drawSdfShape(minX, maxX, minY, maxY, sdfFn, colorFn) {
  const x0 = Math.max(0, Math.floor(minX));
  const x1 = Math.min(SIZE - 1, Math.ceil(maxX));
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(SIZE - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = sdfFn(x + 0.5, y + 0.5);
      const cov = clamp01(0.5 - d);
      if (cov > 0) {
        const [r, g, b, a = 1] = colorFn(x + 0.5, y + 0.5, d);
        blendPixel(x, y, r, g, b, cov * a);
      }
    }
  }
}

function drawSdfShadow(minX, maxX, minY, maxY, sdfFn, blur, maxAlpha, rgb = [15, 23, 42]) {
  const x0 = Math.max(0, Math.floor(minX - blur));
  const x1 = Math.min(SIZE - 1, Math.ceil(maxX + blur));
  const y0 = Math.max(0, Math.floor(minY - blur));
  const y1 = Math.min(SIZE - 1, Math.ceil(maxY + blur));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = sdfFn(x + 0.5, y + 0.5);
      if (d < blur) {
        const t = clamp01(1 - Math.max(0, d) / blur);
        const alpha = maxAlpha * t * t * (3 - 2 * t);
        blendPixel(x, y, rgb[0], rgb[1], rgb[2], alpha);
      }
    }
  }
}

// 1. Soft macOS Dock ambient shadow under the tile
const TILE_X = 76;
const TILE_Y = 66;
const TILE_W = 872;
const TILE_H = 872;
const TILE_R = 200;

drawSdfShadow(
  TILE_X,
  TILE_X + TILE_W,
  TILE_Y + 14,
  TILE_Y + TILE_H + 14,
  (x, y) => sdRoundedBox(x, y, TILE_X, TILE_Y + 14, TILE_W, TILE_H, TILE_R),
  32,
  0.18
);

// 2. Porcelain Light macOS squircle tile + subtle 1.5px edge stroke
drawSdfShape(
  TILE_X - 2,
  TILE_X + TILE_W + 2,
  TILE_Y - 2,
  TILE_Y + TILE_H + 2,
  (x, y) => sdRoundedBox(x, y, TILE_X, TILE_Y, TILE_W, TILE_H, TILE_R),
  (x, y, d) => {
    const t = clamp01((y - TILE_Y) / TILE_H);
    let r = lerp(255, 226, t);
    let g = lerp(255, 232, t);
    let b = lerp(255, 240, t);
    // Subtle outer border ring for contrast against light wallpapers/taskbar
    if (d > -2.5) {
      const borderWeight = clamp01((d + 2.5) / 2.5) * 0.14;
      r = lerp(r, 15, borderWeight);
      g = lerp(g, 23, borderWeight);
      b = lerp(b, 42, borderWeight);
    }
    return [r, g, b, 1];
  }
);

// 3. Soft shadow under the Windows Explorer folder
drawSdfShadow(
  180,
  844,
  240,
  780,
  (x, y) => sdFolderBack(x, y - 12),
  28,
  0.16,
  [120, 53, 15]
);

// 4. Folder back plate + tab (rich Fluent amber)
drawSdfShape(190, 834, 244, 760, sdFolderBack, (_x, y) => {
  const t = clamp01((y - 250) / 504);
  return [lerp(245, 180, t), lerp(158, 83, t), lerp(11, 9, t), 1];
});

// 5. Folder front flap (warm golden gradient + crisp top rim highlight)
const FLAP_X = 196;
const FLAP_Y = 372;
const FLAP_W = 632;
const FLAP_H = 382;
const FLAP_R = 78;

drawSdfShadow(
  FLAP_X,
  FLAP_X + FLAP_W,
  FLAP_Y - 4,
  FLAP_Y + FLAP_H,
  (x, y) => sdRoundedBox(x, y, FLAP_X, FLAP_Y - 2, FLAP_W, FLAP_H, FLAP_R),
  14,
  0.16,
  [120, 53, 15]
);

drawSdfShape(
  FLAP_X - 2,
  FLAP_X + FLAP_W + 2,
  FLAP_Y - 2,
  FLAP_Y + FLAP_H + 2,
  (x, y) => sdRoundedBox(x, y, FLAP_X, FLAP_Y, FLAP_W, FLAP_H, FLAP_R),
  (_x, y, d) => {
    const t = clamp01((y - FLAP_Y) / FLAP_H);
    let r = lerp(253, 217, t);
    let g = lerp(218, 119, t);
    let b = lerp(82, 6, t);
    if (d > -3) {
      const topFade = clamp01(1 - (y - FLAP_Y) / 90);
      const hi = clamp01((d + 3) / 3) * 0.45 * topFade;
      r = lerp(r, 255, hi);
      g = lerp(g, 255, hi);
      b = lerp(b, 255, hi);
    }
    return [r, g, b, 1];
  }
);

// 6. Corner Terminal Pill Badge (white sticker border + obsidian terminal + >_)
const PILL_X = 532;
const PILL_Y = 510;
const PILL_W = 324;
const PILL_H = 248;
const PILL_R = 60;
const BORDER = 22;

drawSdfShadow(
  PILL_X - BORDER,
  PILL_X + PILL_W + BORDER,
  PILL_Y - BORDER + 10,
  PILL_Y + PILL_H + BORDER + 12,
  (x, y) =>
    sdRoundedBox(
      x,
      y,
      PILL_X - BORDER,
      PILL_Y - BORDER + 10,
      PILL_W + BORDER * 2,
      PILL_H + BORDER * 2,
      PILL_R + BORDER
    ),
  24,
  0.22
);

// White pill cutout frame
drawSdfShape(
  PILL_X - BORDER - 2,
  PILL_X + PILL_W + BORDER + 2,
  PILL_Y - BORDER - 2,
  PILL_Y + PILL_H + BORDER + 2,
  (x, y) =>
    sdRoundedBox(
      x,
      y,
      PILL_X - BORDER,
      PILL_Y - BORDER,
      PILL_W + BORDER * 2,
      PILL_H + BORDER * 2,
      PILL_R + BORDER
    ),
  () => [255, 255, 255, 1]
);

// Dark obsidian terminal interior
drawSdfShape(
  PILL_X - 2,
  PILL_X + PILL_W + 2,
  PILL_Y - 2,
  PILL_Y + PILL_H + 2,
  (x, y) => sdRoundedBox(x, y, PILL_X, PILL_Y, PILL_W, PILL_H, PILL_R),
  (_x, y) => {
    const t = clamp01((y - PILL_Y) / PILL_H);
    return [lerp(36, 20, t), lerp(36, 20, t), lerp(42, 24, t), 1];
  }
);

// Terminal prompt chevron `>` in mint green (#34d399)
drawSdfShape(
  588,
  692,
  572,
  698,
  (x, y) =>
    Math.min(
      sdSegment(x, y, 610, 594, 666, 634),
      sdSegment(x, y, 666, 634, 610, 674)
    ) - 13.5,
  () => [52, 211, 153, 1]
);

// Terminal underscore `_` in crisp white (#f8fafc)
drawSdfShape(
  676,
  786,
  654,
  698,
  (x, y) => sdSegment(x, y, 696, 674, 764, 674) - 13.5,
  () => [248, 250, 252, 1]
);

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
  rawRows[rowStart] = 0;
  pixels.copy(rawRows, rowStart + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;
ihdr[9] = 6;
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
