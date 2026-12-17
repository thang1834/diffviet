// DiffViet VS Code extension — pure logic, no `vscode` import.
// Everything here is unit-tested with node:test; src/extension.ts is the thin
// adapter over the VS Code API. No network access anywhere.

/** Hard cap for a captured selection, so an accidental select-all on a huge
 *  generated file cannot wedge the diff editor. */
export const MAX_SELECTION_CHARS = 5_000_000;

export interface ValidationResult {
  ok: boolean;
  /** User-facing reason when ok is false. */
  message?: string;
}

/** Normalise line endings to LF so CRLF/LF files do not diff on every line.
 *  Optionally strips trailing spaces/tabs per line. Content is otherwise
 *  untouched — this never trims leading indentation or blank lines. */
export function normalizeText(
  text: string,
  options: { trimTrailingWhitespace?: boolean } = {},
): string {
  const lf = text.replace(/\r\n?/g, "\n");
  if (!options.trimTrailingWhitespace) return lf;
  return lf
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n");
}

/** Validate one captured selection before it becomes a diff side. */
export function validateSelection(text: string, sideLabel: string): ValidationResult {
  if (text.length === 0) {
    return {
      ok: false,
      message: `DiffViet: chưa có đoạn text nào được chọn cho ${sideLabel}. Hãy bôi đen text trong editor rồi chạy lại lệnh.`,
    };
  }
  if (text.length > MAX_SELECTION_CHARS) {
    return {
      ok: false,
      message: `DiffViet: đoạn text cho ${sideLabel} quá lớn (${text.length} ký tự, giới hạn ${MAX_SELECTION_CHARS}). Hãy chọn đoạn nhỏ hơn hoặc dùng lệnh so sánh hai file.`,
    };
  }
  return { ok: true };
}

/** Validate a left/right pair. Identical sides are allowed (the diff editor
 *  simply shows no changes) but flagged so the caller can inform the user. */
export function validatePair(
  left: string,
  right: string,
): ValidationResult & { identical: boolean } {
  const leftCheck = validateSelection(left, "phía trái");
  if (!leftCheck.ok) return { ...leftCheck, identical: false };
  const rightCheck = validateSelection(right, "phía phải");
  if (!rightCheck.ok) return { ...rightCheck, identical: false };
  return { ok: true, identical: normalizeText(left) === normalizeText(right) };
}

/** Short human label for a captured selection: first non-empty line, clipped.
 *  Used in notifications and the diff editor title. */
export function selectionLabel(text: string, maxLength = 40): string {
  const firstLine = normalizeText(text)
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return "(trống)";
  return firstLine.length > maxLength
    ? `${firstLine.slice(0, maxLength - 1)}…`
    : firstLine;
}

/** Title for the diff editor tab. */
export function buildDiffTitle(leftLabel: string, rightLabel: string): string {
  return `DiffViet: ${leftLabel} ↔ ${rightLabel}`;
}

/** Base name of a file path (POSIX or Windows separators), for titles. */
export function fileLabel(path: string): string {
  const parts = path.split(/[\\/]/).filter((part) => part.length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : path;
}

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  ts: "typescript",
  tsx: "typescriptreact",
  js: "javascript",
  jsx: "javascriptreact",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  md: "markdown",
  html: "html",
  css: "css",
  rs: "rust",
  py: "python",
  go: "go",
  java: "java",
  c: "c",
  h: "c",
  cpp: "cpp",
  cs: "csharp",
  sh: "shellscript",
  ps1: "powershell",
  yml: "yaml",
  yaml: "yaml",
  toml: "toml",
  sql: "sql",
  xml: "xml",
  vue: "vue",
};

/** Best-effort VS Code language id from a file name, so untitled diff sides
 *  captured from a file keep syntax highlighting. Unknown → plaintext. */
export function languageIdForFileName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0 || dot === fileName.length - 1) return "plaintext";
  const extension = fileName.slice(dot + 1).toLowerCase();
  return LANGUAGE_BY_EXTENSION[extension] ?? "plaintext";
}
