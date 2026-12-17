// Generate the extension icons (16/48/128 PNG) with zero dependencies.
// Drawing: two text columns on a blue rounded square, one row highlighted
// red on the left and green on the right — a miniature side-by-side diff.
// Run once and commit the PNGs; not part of the package step.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { crc32 } from "./package.mjs";

const COLORS = {
  bg: [31, 111, 235, 255],
  line: [255, 255, 255, 255],
  removed: [248, 81, 73, 255],
  added: [63, 185, 80, 255],
  transparent: [0, 0, 0, 0],
};

function pixelAt(x, y, size) {
  const u = x / size;
  const v = y / size;
  // Rounded-square background.
  const r = 0.18;
  const dx = Math.max(r - u, u - (1 - r), 0);
  const dy = Math.max(r - v, v - (1 - r), 0);
  if (dx * dx + dy * dy > r * r) return COLORS.transparent;

  // Two columns of "text lines"; the third row is the changed row.
  const inColumn = (start, end) => u >= start && u <= end;
  const rows = [0.24, 0.42, 0.6, 0.78];
  const rowHeight = 0.09;
  for (let i = 0; i < rows.length; i++) {
    if (v >= rows[i] && v <= rows[i] + rowHeight) {
      if (inColumn(0.14, 0.44)) return i === 2 ? COLORS.removed : COLORS.line;
      if (inColumn(0.56, 0.86)) return i === 2 ? COLORS.added : COLORS.line;
    }
  }
  return COLORS.bg;
}

function pngChunk(type, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, "ascii");
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}

function encodePng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  let offset = 0;
  for (let y = 0; y < size; y++) {
    raw[offset++] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixelAt(x, y, size);
      raw[offset++] = r;
      raw[offset++] = g;
      raw[offset++] = b;
      raw[offset++] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(join(root, "icons"), { recursive: true });
for (const size of [16, 48, 128]) {
  const png = encodePng(size);
  writeFileSync(join(root, "icons", `icon${size}.png`), png);
  console.log(`icons/icon${size}.png (${png.length} bytes)`);
}
