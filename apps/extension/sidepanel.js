// DiffViet extension — side panel UI.
// Reads the two selections from chrome.storage.local (written by the context
// menu flow), diffs them locally with lib/diff.js and renders a two-column
// table. User text is only ever inserted via textContent — never innerHTML.

import { diffLines } from "./lib/diff.js";

const STORAGE_KEYS = { left: "diffvietLeft", right: "diffvietRight" };

const els = {
  leftText: document.getElementById("leftText"),
  rightText: document.getElementById("rightText"),
  captureLeft: document.getElementById("captureLeft"),
  captureRight: document.getElementById("captureRight"),
  runDiff: document.getElementById("runDiff"),
  swap: document.getElementById("swap"),
  ignoreWhitespace: document.getElementById("ignoreWhitespace"),
  clearData: document.getElementById("clearData"),
  status: document.getElementById("status"),
  stats: document.getElementById("stats"),
  diffBody: document.getElementById("diffBody"),
};

function setStatus(message) {
  els.status.textContent = message;
}

function appendWords(cell, words, fallbackText, changedKind) {
  if (!words) {
    cell.textContent = fallbackText ?? "";
    return;
  }
  for (const segment of words) {
    if (segment.kind === changedKind) {
      const span = document.createElement("span");
      span.className = `word-${changedKind}`;
      span.textContent = segment.text;
      cell.appendChild(span);
    } else {
      cell.appendChild(document.createTextNode(segment.text));
    }
  }
}

function render(result) {
  els.diffBody.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const row of result.rows) {
    const tr = document.createElement("tr");
    tr.className = `row-${row.type}`;

    const leftNum = document.createElement("td");
    leftNum.className = "num";
    leftNum.textContent = row.leftIndex === null ? "" : String(row.leftIndex + 1);

    const leftCell = document.createElement("td");
    leftCell.className = "cell left";
    appendWords(leftCell, row.leftWords, row.left, "delete");

    const rightNum = document.createElement("td");
    rightNum.className = "num";
    rightNum.textContent = row.rightIndex === null ? "" : String(row.rightIndex + 1);

    const rightCell = document.createElement("td");
    rightCell.className = "cell right";
    appendWords(rightCell, row.rightWords, row.right, "insert");

    tr.append(leftNum, leftCell, rightNum, rightCell);
    fragment.appendChild(tr);
  }
  els.diffBody.appendChild(fragment);

  const { stats } = result;
  els.stats.textContent =
    `Giống nhau ${stats.similarity}% · không đổi ${stats.unchanged} dòng · ` +
    `sửa ${stats.modified} · xoá ${stats.removed} · thêm ${stats.added}`;
  const notes = [];
  if (result.truncated) notes.push("Văn bản quá dài nên đã cắt bớt trước khi so sánh.");
  if (result.coarse) notes.push("Phần khác nhau quá lớn: hiển thị dạng thô (xoá/thêm theo khối), không tô từng từ.");
  setStatus(notes.join(" "));
}

function runDiff() {
  const result = diffLines(els.leftText.value, els.rightText.value, {
    ignoreWhitespace: els.ignoreWhitespace.checked,
  });
  render(result);
}

async function persist() {
  await chrome.storage.local.set({
    [STORAGE_KEYS.left]: els.leftText.value,
    [STORAGE_KEYS.right]: els.rightText.value,
    diffvietUpdatedAt: Date.now(),
  });
}

async function loadFromStorage() {
  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.left,
    STORAGE_KEYS.right,
  ]);
  if (typeof stored[STORAGE_KEYS.left] === "string") {
    els.leftText.value = stored[STORAGE_KEYS.left];
  }
  if (typeof stored[STORAGE_KEYS.right] === "string") {
    els.rightText.value = stored[STORAGE_KEYS.right];
  }
  runDiff();
}

/**
 * Capture the selection from the active tab. This needs the activeTab grant
 * (toolbar-icon click or a context-menu pick on that tab); without it the
 * injection is rejected and we tell the user to use the context menu instead.
 */
async function captureInto(side) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || typeof tab.id !== "number") throw new Error("no-tab");
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"],
    });
    const response = await chrome.tabs.sendMessage(tab.id, {
      type: "diffviet:getSelection",
    });
    const text = response && typeof response.text === "string" ? response.text : "";
    if (text === "") {
      setStatus("Chưa có đoạn text nào đang được bôi đen trên trang hiện tại.");
      return;
    }
    (side === "left" ? els.leftText : els.rightText).value = text;
    await persist();
    runDiff();
  } catch {
    setStatus(
      "Không lấy được text từ trang này (trang nội bộ của trình duyệt hoặc chưa cấp quyền cho tab). " +
        "Hãy bôi đen text rồi chuột phải → DiffViet: chọn làm phía trái/phải, hoặc dán trực tiếp vào ô.",
    );
  }
}

els.runDiff.addEventListener("click", async () => {
  await persist();
  runDiff();
});
els.swap.addEventListener("click", async () => {
  [els.leftText.value, els.rightText.value] = [els.rightText.value, els.leftText.value];
  await persist();
  runDiff();
});
els.ignoreWhitespace.addEventListener("change", runDiff);
els.captureLeft.addEventListener("click", () => captureInto("left"));
els.captureRight.addEventListener("click", () => captureInto("right"));
els.clearData.addEventListener("click", async () => {
  await chrome.storage.local.remove([
    STORAGE_KEYS.left,
    STORAGE_KEYS.right,
    "diffvietUpdatedAt",
  ]);
  els.leftText.value = "";
  els.rightText.value = "";
  runDiff();
  setStatus("Đã xoá toàn bộ dữ liệu DiffViet lưu trong trình duyệt này.");
});

// Context-menu picks land in storage while the panel is open — refresh live,
// but never clobber a textarea the user is actively typing in.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  let dirty = false;
  if (changes[STORAGE_KEYS.left] && document.activeElement !== els.leftText) {
    els.leftText.value = changes[STORAGE_KEYS.left].newValue ?? "";
    dirty = true;
  }
  if (changes[STORAGE_KEYS.right] && document.activeElement !== els.rightText) {
    els.rightText.value = changes[STORAGE_KEYS.right].newValue ?? "";
    dirty = true;
  }
  if (dirty) runDiff();
});

loadFromStorage();
