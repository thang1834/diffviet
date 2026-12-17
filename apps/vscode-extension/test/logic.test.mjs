import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildDiffTitle,
  fileLabel,
  languageIdForFileName,
  MAX_SELECTION_CHARS,
  normalizeText,
  selectionLabel,
  validatePair,
  validateSelection,
} from "../out/logic.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("normalizeText converts CRLF/CR to LF and leaves content alone", () => {
  assert.equal(normalizeText("a\r\nb\rc\n"), "a\nb\nc\n");
  assert.equal(normalizeText("  thụt lề\n\n"), "  thụt lề\n\n");
});

test("normalizeText can strip trailing whitespace per line", () => {
  assert.equal(
    normalizeText("a  \nb\t\nc", { trimTrailingWhitespace: true }),
    "a\nb\nc",
  );
  assert.equal(normalizeText("a  \nb"), "a  \nb");
});

test("validateSelection rejects empty and oversized selections", () => {
  assert.equal(validateSelection("có nội dung", "phía trái").ok, true);
  const empty = validateSelection("", "phía trái");
  assert.equal(empty.ok, false);
  assert.match(empty.message, /phía trái/);
  const huge = validateSelection("x".repeat(MAX_SELECTION_CHARS + 1), "phía phải");
  assert.equal(huge.ok, false);
  assert.match(huge.message, /quá lớn/);
});

test("validatePair flags identical sides after line-ending normalisation", () => {
  assert.deepEqual(validatePair("a\r\nb", "a\nb"), { ok: true, identical: true });
  assert.deepEqual(validatePair("a", "b"), { ok: true, identical: false });
  assert.equal(validatePair("", "b").ok, false);
  assert.equal(validatePair("a", "").ok, false);
});

test("selectionLabel uses the first non-empty line and clips long text", () => {
  assert.equal(selectionLabel("\n\n  Điều 1. Phạm vi  \nĐiều 2"), "Điều 1. Phạm vi");
  assert.equal(selectionLabel("   \n"), "(trống)");
  const long = selectionLabel("x".repeat(100), 10);
  assert.equal(long.length, 10);
  assert.ok(long.endsWith("…"));
});

test("buildDiffTitle and fileLabel handle POSIX and Windows paths", () => {
  assert.equal(buildDiffTitle("a.txt", "b.txt"), "DiffViet: a.txt ↔ b.txt");
  assert.equal(fileLabel("/home/user/hồ sơ/bản-gốc.docx"), "bản-gốc.docx");
  assert.equal(fileLabel("C:\\Users\\Walter\\bản-mới.txt"), "bản-mới.txt");
  assert.equal(fileLabel("file.txt"), "file.txt");
});

test("languageIdForFileName maps known extensions, else plaintext", () => {
  assert.equal(languageIdForFileName("main.ts"), "typescript");
  assert.equal(languageIdForFileName("App.VUE"), "vue");
  assert.equal(languageIdForFileName("script.ps1"), "powershell");
  assert.equal(languageIdForFileName("archive.tar.gz"), "plaintext");
  assert.equal(languageIdForFileName("Makefile"), "plaintext");
  assert.equal(languageIdForFileName(".gitignore"), "plaintext");
});

test("package.json contributes the DiffViet commands and menus", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.match(pkg.engines.vscode, /^\^1\./);
  assert.equal(pkg.main, "./out/extension.js");
  const commands = pkg.contributes.commands.map((entry) => entry.command);
  assert.deepEqual(commands.sort(), [
    "diffviet.clearStoredSelection",
    "diffviet.diffSelectedText",
    "diffviet.diffTwoFiles",
  ]);
  for (const command of commands) {
    assert.ok(
      pkg.activationEvents.includes(`onCommand:${command}`),
      `missing activationEvent for ${command}`,
    );
  }
  const explorerMenu = pkg.contributes.menus["explorer/context"];
  assert.ok(explorerMenu.some((entry) => entry.command === "diffviet.diffTwoFiles"));
  const editorMenu = pkg.contributes.menus["editor/context"];
  assert.ok(
    editorMenu.some(
      (entry) =>
        entry.command === "diffviet.diffSelectedText" &&
        entry.when === "editorHasSelection",
    ),
  );
  // No runtime dependencies: the extension must stay self-contained.
  assert.equal(pkg.dependencies, undefined);
});

test("extension source makes no network calls", () => {
  for (const file of ["src/extension.ts", "src/logic.ts"]) {
    const source = readFileSync(join(root, file), "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|https?:\/\/|XMLHttpRequest|WebSocket/, file);
  }
});
