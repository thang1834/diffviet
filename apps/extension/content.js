// DiffViet extension — content script, injected on demand only.
//
// Privacy contract: this script is NOT declared in the manifest, so it never
// runs on page load. The service worker injects it (activeTab + scripting)
// only after the user picks a DiffViet context-menu item or presses a
// "lấy text đang chọn" button in the side panel. It reads nothing until it
// receives an explicit request, and then only the current text selection —
// never the whole page.
(function () {
  if (window.__diffvietContentScript) return;
  window.__diffvietContentScript = true;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "diffviet:getSelection") return false;
    const selection = window.getSelection();
    sendResponse({ text: selection ? selection.toString() : "" });
    return false;
  });
})();
