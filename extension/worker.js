// The toolbar gesture grants temporary access. Opening the UI never reads chat text.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId != null) chrome.sidePanel.open({ windowId: tab.windowId });
});
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "bridge",
      title: "Send selection to Context Bridge",
      contexts: ["selection"],
    });
  });
});

// The right-click shortcut passes only selected text to the matching window.
const panels = new Map();
const waiting = new Map();
chrome.runtime.onConnect.addListener((port) => {
  if (
    port.name !== "panel" ||
    port.sender.url !== chrome.runtime.getURL("panel.html")
  )
    return;
  port.onMessage.addListener(({ windowId }) => {
    panels.set(windowId, port);
    port.onDisconnect.addListener(() => {
      if (panels.get(windowId) === port) panels.delete(windowId);
    });
    const queued = waiting.get(windowId);
    waiting.delete(windowId);
    if (queued && queued.expires > Date.now()) port.postMessage(queued);
  });
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "bridge" || !info.selectionText || !tab) return;
  const windowId = tab.windowId;
  const msg = { selection: info.selectionText, expires: Date.now() + 15000 };
  chrome.sidePanel.open({ windowId }).catch(() => waiting.delete(windowId));
  const panel = panels.get(windowId);
  if (panel) panel.postMessage(msg);
  else {
    waiting.set(windowId, msg);
    setTimeout(() => {
      if (waiting.get(windowId) === msg) waiting.delete(windowId);
    }, 15000);
  }
});
