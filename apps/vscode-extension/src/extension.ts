// DiffViet VS Code extension — thin adapter over the VS Code API.
// Opens VS Code's own diff editor (vscode.diff) for two files or two captured
// text selections. Pure decisions live in ./logic.ts (unit-tested); this file
// only wires commands, dialogs and untitled documents. Nothing leaves the
// machine: selections stay in memory, files are diffed by URI in place.

import * as vscode from "vscode";
import {
  buildDiffTitle,
  fileLabel,
  languageIdForFileName,
  normalizeText,
  selectionLabel,
  validatePair,
  validateSelection,
} from "./logic";

interface CapturedSide {
  text: string;
  label: string;
  languageId: string;
}

/** Left selection captured by the first diffSelectedText invocation, waiting
 *  for the second. In-memory only — never written to disk or settings. */
let pendingLeft: CapturedSide | undefined;

async function openDiff(
  left: vscode.Uri,
  right: vscode.Uri,
  leftLabel: string,
  rightLabel: string,
): Promise<void> {
  await vscode.commands.executeCommand(
    "vscode.diff",
    left,
    right,
    buildDiffTitle(leftLabel, rightLabel),
  );
}

async function openSelectionDiff(left: CapturedSide, right: CapturedSide): Promise<void> {
  const check = validatePair(left.text, right.text);
  if (!check.ok) {
    await vscode.window.showErrorMessage(check.message ?? "DiffViet: dữ liệu không hợp lệ.");
    return;
  }
  const [leftDocument, rightDocument] = await Promise.all([
    vscode.workspace.openTextDocument({
      content: normalizeText(left.text),
      language: left.languageId,
    }),
    vscode.workspace.openTextDocument({
      content: normalizeText(right.text),
      language: right.languageId,
    }),
  ]);
  await openDiff(leftDocument.uri, rightDocument.uri, left.label, right.label);
  if (check.identical) {
    await vscode.window.showInformationMessage(
      "DiffViet: hai đoạn text giống hệt nhau (sau khi chuẩn hoá xuống dòng).",
    );
  }
}

/**
 * diffviet.diffSelectedText — two-step capture:
 * first run stores the current selection as the left side, second run takes
 * the then-current selection as the right side and opens the diff editor.
 */
async function diffSelectedText(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.selection.isEmpty) {
    await vscode.window.showErrorMessage(
      pendingLeft
        ? "DiffViet: đã lưu phía trái. Hãy bôi đen đoạn text thứ hai rồi chạy lại lệnh để mở so sánh."
        : "DiffViet: hãy bôi đen đoạn text thứ nhất trong editor rồi chạy lệnh này.",
    );
    return;
  }
  const text = editor.document.getText(editor.selection);
  const side: CapturedSide = {
    text,
    label: selectionLabel(text),
    languageId: editor.document.languageId || languageIdForFileName(editor.document.fileName),
  };

  if (!pendingLeft) {
    const check = validateSelection(text, "phía trái");
    if (!check.ok) {
      await vscode.window.showErrorMessage(check.message ?? "DiffViet: lựa chọn không hợp lệ.");
      return;
    }
    pendingLeft = side;
    await vscode.window.showInformationMessage(
      `DiffViet: đã lưu phía trái “${side.label}”. Bôi đen đoạn thứ hai rồi chạy lại lệnh để so sánh (hoặc chạy lệnh xoá lựa chọn đã lưu để huỷ).`,
    );
    return;
  }

  const left = pendingLeft;
  pendingLeft = undefined;
  await openSelectionDiff(left, side);
}

async function pickFile(title: string): Promise<vscode.Uri | undefined> {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
    openLabel: "Chọn",
    title,
  });
  return picked && picked.length > 0 ? picked[0] : undefined;
}

/**
 * diffviet.diffTwoFiles — from the Explorer context menu it receives the
 * clicked file (and the multi-selection when several files are selected);
 * from the Command Palette it asks for both files via dialogs. Files are
 * diffed by URI, so edits in the diff editor write to the real files.
 */
async function diffTwoFiles(
  clicked?: vscode.Uri,
  selected?: vscode.Uri[],
): Promise<void> {
  let left: vscode.Uri | undefined;
  let right: vscode.Uri | undefined;

  if (selected && selected.length >= 2) {
    [left, right] = [selected[0], selected[1]];
    if (selected.length > 2) {
      await vscode.window.showInformationMessage(
        `DiffViet: đã chọn ${selected.length} file, chỉ so sánh hai file đầu tiên.`,
      );
    }
  } else if (clicked) {
    left = clicked;
    right = await pickFile("DiffViet: chọn file phía phải để so sánh");
  } else {
    left = await pickFile("DiffViet: chọn file phía trái (bản gốc)");
    if (left) right = await pickFile("DiffViet: chọn file phía phải (bản mới)");
  }

  if (!left || !right) return; // user cancelled a dialog
  if (left.toString() === right.toString()) {
    await vscode.window.showErrorMessage(
      "DiffViet: hai phía đang là cùng một file. Hãy chọn hai file khác nhau.",
    );
    return;
  }
  await openDiff(left, right, fileLabel(left.fsPath), fileLabel(right.fsPath));
}

async function clearStoredSelection(): Promise<void> {
  const hadPending = pendingLeft !== undefined;
  pendingLeft = undefined;
  await vscode.window.showInformationMessage(
    hadPending
      ? "DiffViet: đã xoá đoạn text phía trái đã lưu."
      : "DiffViet: hiện không có đoạn text nào đang lưu.",
  );
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("diffviet.diffSelectedText", () =>
      diffSelectedText(),
    ),
    vscode.commands.registerCommand(
      "diffviet.diffTwoFiles",
      (clicked?: vscode.Uri, selected?: vscode.Uri[]) =>
        diffTwoFiles(clicked, selected),
    ),
    vscode.commands.registerCommand("diffviet.clearStoredSelection", () =>
      clearStoredSelection(),
    ),
  );
}

export function deactivate(): void {
  pendingLeft = undefined;
}
