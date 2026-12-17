// DiffViet extension — MV3 service worker.
// Registers context menus, captures the user's text selection on demand and
// stores it locally (chrome.storage.local) for the side panel to diff.
// No network access anywhere in this extension.

const MENU_LEFT = "diffviet-select-left";
const MENU_RIGHT = "diffviet-select-right";
const MENU_OPEN = "diffviet-open-panel";

const STORAGE_KEYS = { left: "diffvietLeft", right: "diffvietRight" };

function createMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_LEFT,
      title: "DiffViet: chọn làm phía trái",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: MENU_RIGHT,
      title: "DiffViet: chọn làm phía phải",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: MENU_OPEN,
      title: "DiffViet: mở bảng so sánh",
      contexts: ["page", "selection"],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  createMenus();
  // Clicking the toolbar icon opens the side panel directly.
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => {});
});

// The service worker may restart without onInstalled firing; menus persist,
// but re-asserting the panel behaviour is cheap and idempotent.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => {});

/**
 * Ask the content script (injected on demand under the activeTab grant that
 * the context-menu click provides) for the current selection. Falls back to
 * the selectionText the context menu event already carries, which also covers
 * pages where injection is blocked (chrome://, Web Store, PDF viewer).
 */
async function captureSelection(tab, fallbackText) {
  if (tab && typeof tab.id === "number") {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"],
      });
      const response = await chrome.tabs.sendMessage(tab.id, {
        type: "diffviet:getSelection",
      });
      if (response && typeof response.text === "string" && response.text !== "") {
        return response.text;
      }
    } catch {
      // Injection blocked on this page — use the menu event's selectionText.
    }
  }
  return fallbackText || "";
}

async function openPanel(tab) {
  if (!tab || typeof tab.id !== "number") return;
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch {
    // sidePanel.open needs a user gesture; if the browser rejects it here the
    // user can still open the panel from the toolbar icon. Selection is saved.
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === MENU_OPEN) {
    await openPanel(tab);
    return;
  }
  if (info.menuItemId !== MENU_LEFT && info.menuItemId !== MENU_RIGHT) return;
  const text = await captureSelection(tab, info.selectionText);
  const key = info.menuItemId === MENU_LEFT ? STORAGE_KEYS.left : STORAGE_KEYS.right;
  await chrome.storage.local.set({ [key]: text, diffvietUpdatedAt: Date.now() });
  await openPanel(tab);
});
