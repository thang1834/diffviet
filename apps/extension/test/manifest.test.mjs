import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildZip, crc32, PACKAGE_FILES } from "../scripts/package.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));

test("manifest is MV3 with name, version and a service worker", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.name.length > 0);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.background.service_worker, "background.js");
  assert.equal(manifest.side_panel.default_path, "sidepanel.html");
});

test("permissions are exactly the documented minimum, no host access", () => {
  assert.deepEqual(
    [...manifest.permissions].sort(),
    ["activeTab", "contextMenus", "scripting", "sidePanel", "storage"],
  );
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
  // No static content scripts: content.js is injected on demand only.
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.web_accessible_resources, undefined);
});

test("every file the manifest and package list reference exists", () => {
  const referenced = [
    manifest.background.service_worker,
    manifest.side_panel.default_path,
    ...Object.values(manifest.icons),
    ...PACKAGE_FILES,
  ];
  for (const file of new Set(referenced)) {
    assert.ok(existsSync(join(root, file)), `missing file: ${file}`);
  }
});

test("extension code makes no network calls and loads no remote code", () => {
  const codeFiles = ["background.js", "content.js", "sidepanel.js", "lib/diff.js", "sidepanel.html"];
  for (const file of codeFiles) {
    const source = readFileSync(join(root, file), "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(/, `${file} must not fetch`);
    assert.doesNotMatch(source, /XMLHttpRequest|WebSocket|EventSource/, `${file} must not open network channels`);
    assert.doesNotMatch(source, /https?:\/\//, `${file} must not reference remote URLs`);
  }
});

test("content script only reads the selection, never the whole page", () => {
  const source = readFileSync(join(root, "content.js"), "utf8");
  assert.match(source, /getSelection\(\)/);
  assert.doesNotMatch(source, /innerText|innerHTML|textContent|document\.body/);
});

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
});

test("buildZip produces a readable store-only archive", () => {
  const zip = buildZip([
    { name: "b.txt", data: Buffer.from("hai") },
    { name: "a.txt", data: Buffer.from("một", "utf8") },
  ]);
  // Entries are sorted: a.txt first.
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const firstNameLength = zip.readUInt16LE(26);
  assert.equal(zip.subarray(30, 30 + firstNameLength).toString(), "a.txt");
  // End-of-central-directory record reports both entries.
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 2);
  // Deterministic: same input, same bytes.
  const again = buildZip([
    { name: "a.txt", data: Buffer.from("một", "utf8") },
    { name: "b.txt", data: Buffer.from("hai") },
  ]);
  assert.ok(zip.equals(again));
});
