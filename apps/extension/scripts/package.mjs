// Package the extension as a zip for manual install / store upload.
// Store-only (no compression) zip written by hand: zero dependencies, works
// on any machine with Node, deterministic bytes (fixed timestamps, sorted
// entries) so two runs of the same tree produce the same file.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PACKAGE_FILES = [
  "manifest.json",
  "background.js",
  "content.js",
  "sidepanel.html",
  "sidepanel.css",
  "sidepanel.js",
  "lib/diff.js",
  "icons/icon16.png",
  "icons/icon48.png",
  "icons/icon128.png",
];

// --- CRC32 (IEEE) -----------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Fixed DOS date/time (2026-01-01 00:00:00) for reproducible archives.
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

/** Build a store-only zip from [{ name, data: Buffer }]. Returns a Buffer. */
export function buildZip(entries) {
  const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name));
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of sorted) {
    const name = Buffer.from(entry.name, "utf8");
    const crc = crc32(entry.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); // local file header signature
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(0, 8); // method: store
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(entry.data.length, 18); // compressed size
    local.writeUInt32LE(entry.data.length, 22); // uncompressed size
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); // extra field length
    chunks.push(local, name, entry.data);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0); // central directory signature
    header.writeUInt16LE(20, 4); // version made by
    header.writeUInt16LE(20, 6); // version needed
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(DOS_TIME, 12);
    header.writeUInt16LE(DOS_DATE, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(entry.data.length, 20);
    header.writeUInt32LE(entry.data.length, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt32LE(offset, 42); // local header offset
    central.push(header, name);

    offset += local.length + name.length + entry.data.length;
  }

  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // end of central directory signature
  end.writeUInt16LE(sorted.length, 8);
  end.writeUInt16LE(sorted.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...chunks, ...central, end]);
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const entries = PACKAGE_FILES.map((name) => ({
    name,
    data: readFileSync(join(root, name)),
  }));
  const zip = buildZip(entries);
  const outDir = join(root, "dist");
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, "diffviet-extension.zip");
  writeFileSync(outPath, zip);
  console.log(`Wrote ${outPath} (${zip.length} bytes, ${entries.length} files):`);
  for (const entry of entries) console.log(`  ${entry.name} (${entry.data.length} bytes)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
