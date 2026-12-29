import { activeChat, provider } from "./capture.js";

const $ = (id) => document.getElementById(id);
export function installCapture({ ready, received }) {
  let input = null,
    sampleText = "",
    sourceName = "",
    busy = false;
  const capture = $("capture"),
    error = $("captureError");
  function label() {
    $("siteName").textContent = sourceName || "Current tab";
    $("statusLabel").hidden = !sourceName;
    const hasText = !!$("source").value.trim();
    const chat = sourceName ? sourceName + " chat" : "current chat";
    $("captureName").textContent = busy
      ? "Reading chat…"
      : hasText
        ? "Use " + chat + " instead"
        : "Preview chat";
    capture.setAttribute(
      "aria-label",
      busy || hasText
        ? $("captureName").textContent
        : "Preview current " + (sourceName ? sourceName + " " : "") + "chat",
    );
  }
  async function identify() {
    // Only check the hostname available under activeTab. Never read content on open.
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    sourceName = provider(tab?.url) || "";
    label();
  }
  chrome.tabs.onActivated.addListener(() => identify());
  chrome.tabs.onUpdated.addListener((_id, info, tab) => {
    if (tab.active && (info.status === "complete" || info.url)) identify();
  });
  window.addEventListener("focus", identify);
  identify();
  capture.onclick = async () => {
    const before = $("source").value;
    if (
      before.trim() &&
      before !== sampleText &&
      !confirm(
        "Replace the conversation text with this tab’s chat? Your next request and selected project will stay.",
      )
    )
      return;
    busy = true;
    capture.disabled = true;
    label();
    error.hidden = true;
    try {
      const next = await activeChat();
      if (!ready() || before !== $("source").value)
        throw Error("Your input changed. Try again when you’re ready.");
      input = next;
      sampleText = "";
      $("source").value = next.text;
      $("destination").value = next.site === "ChatGPT" ? "Claude" : "ChatGPT";
      received();
    } catch (e) {
      error.textContent = e.message;
      error.hidden = false;
      $("manual").open = true;
    } finally {
      busy = false;
      capture.disabled = false;
      label();
    }
  };
  const shortcut = /Mac/.test(navigator.platform) ? "⌘V" : "Ctrl+V";
  const paste = "Paste in the new chat with " + shortcut + ".";
  function resetCopy() {
    $("pasteHint").textContent = paste;
    $("pasteHint").classList.remove("success");
  }
  return {
    resetCopy,
    get input() {
      return input;
    },
    sample() {
      sampleText = $("source").value;
    },
    reset() {
      input = null;
      sampleText = "";
      error.hidden = true;
      $("manual").open = $("extras").open = false;
      $("budget").value = "6000";
      resetCopy();
    },
    sync() {
      label();
      error.hidden = true;
      if (input?.text !== $("source").value) input = null;
      if (sampleText !== $("source").value) sampleText = "";
    },
    describe(prepared, p) {
      resetCopy();
      const count = input?.turns.length || prepared.count;
      const summary = [
        input?.site,
        count + " message" + (count === 1 ? "" : "s") + " loaded",
        p?.name,
        prepared.used
          ? prepared.used +
            (prepared.used === 1 ? " saved note" : " saved notes")
          : "",
      ];
      if (!input)
        summary[1] = count
          ? count + " text excerpt" + (count === 1 ? "" : "s")
          : "";
      $("summary").textContent = summary.filter(Boolean).join(" · ");
      $("demo").hidden = !sampleText;
      $("summary").title = input
        ? "Only the messages loaded on this page are included."
        : "";
      if (input?.partial)
        prepared.skipped.unshift(
          "Only one speaker was detected. Check both sides before copying.",
        );
      if (input && input.turns.length === 1)
        prepared.skipped.unshift(
          "Just one message was found. Check whether the rest of the chat is loaded.",
        );
    },
    copied(open) {
      $("pasteHint").classList.add("success");
      $("pasteHint").textContent =
        "Copied! Paste with " +
        shortcut +
        " in " +
        (open ? $("destination").value : "your next chat") +
        ".";
    },
  };
}
