const sites = new Map([
  ["https://claude.ai", "Claude"],
  ["https://chatgpt.com", "ChatGPT"],
  ["https://chat.openai.com", "ChatGPT"],
  ["https://gemini.google.com", "Gemini"],
]);

export function provider(url) {
  try {
    return sites.get(new URL(url).origin);
  } catch {
    return undefined;
  }
}

// Chrome serializes this function into the top frame's isolated world. No app
// variables, private APIs, server requests, scrolling, or changes to the page.
export function readMessages(site, expectedUrl) {
  if (location.href !== expectedUrl) return { changed: true };
  const selectors = {
    Claude: [
      '[data-testid="user-message"], [data-testid="human-turn"], .font-user-message, .human-turn',
      '[data-testid="assistant-message"], [data-testid="ai-turn"], .font-claude-response, .ai-turn, [data-is-streaming] .standard-markdown',
    ],
    ChatGPT: [
      '[data-message-author-role="user"]',
      '[data-message-author-role="assistant"]',
    ],
    Gemini: [
      "user-query, user-query-content, .user-query-container",
      "model-response, message-content.model-response-text",
    ],
  };
  const [human, assistant] = selectors[site];
  const both = human + "," + assistant;
  const ignore =
    'nav,aside,header,footer,form,script,style,noscript,svg,button,input,textarea,select,[contenteditable="true"],[role="button"],[role="textbox"],[role="dialog"],[hidden],[aria-hidden="true"],.sr-only,[data-testid="thinking-block"]';
  const turns = [];
  const visible = (node) =>
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility === "visible";
  function content(node) {
    const chunks = [];
    function visit(n) {
      if (n.nodeType === Node.TEXT_NODE) {
        chunks.push(n.textContent);
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE || n.matches(ignore)) return;
      const style = getComputedStyle(n);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.opacity === "0"
      )
        return;
      if (n.tagName === "BR") {
        chunks.push("\n");
        return;
      }
      if (n.tagName === "PRE") {
        const code = n.querySelector("code") || n;
        const fence = "\x60".repeat(3);
        chunks.push(
          "\n" + fence + "\n" + code.innerText.trimEnd() + "\n" + fence + "\n",
        );
        return;
      }
      const block = /^(block|list-item|flex|grid|table-row)$/.test(
        style.display,
      );
      if (block) chunks.push("\n");
      if (n.tagName === "LI") chunks.push("- ");
      for (const child of n.childNodes) visit(child);
      if (block) chunks.push("\n");
      if (n.tagName === "TD" || n.tagName === "TH") chunks.push("\t");
    }
    visit(node);
    return chunks
      .join("")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  let size = 0;
  for (const root of document.querySelectorAll(both)) {
    if (
      root.closest(ignore) ||
      root.parentElement?.closest(both) ||
      !visible(root)
    )
      continue;
    const user = root.matches(human);
    const selector =
      site === "ChatGPT"
        ? user
          ? ".whitespace-pre-wrap"
          : ".markdown"
        : site === "Gemini"
          ? user
            ? ".query-text, .query-text-line"
            : "message-content"
          : user
            ? '[data-testid="user-message"]'
            : ".font-claude-response";
    const inner = [...root.querySelectorAll(selector)].filter(
      (n) =>
        !n.closest(ignore) && visible(n) && !n.parentElement?.closest(selector),
    );
    const body = (inner.length ? inner : [root])
      .map(content)
      .filter(Boolean)
      .join("\n");
    if (!body) continue;
    size += body.length;
    if (size > 1000000) return { oversize: true };
    turns.push({ role: user ? "User" : "Assistant", body });
  }
  return { turns };
}

export async function activeChat(api = chrome) {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  const site = provider(tab?.url);
  if (!tab?.id || !tab.url)
    throw Error(
      "Open the conversation, click the Context Bridge toolbar icon on that tab, then try again. Or paste the chat below.",
    );
  if (!site)
    throw Error(
      "Open a conversation on Claude, ChatGPT or Gemini, or paste your text below.",
    );
  let result;
  try {
    [{ result }] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: readMessages,
      args: [site, tab.url],
    });
  } catch {
    throw Error(
      "Chrome couldn’t read this tab. Click the extension icon on the chat tab and try again, or paste the text below.",
    );
  }
  const [now] = await api.tabs.query({ active: true, currentWindow: true });
  if (result?.changed || now?.id !== tab.id || now?.url !== tab.url)
    throw Error("The tab changed. Return to the conversation and try again.");
  if (result?.oversize)
    throw Error(
      "This chat is too large. Select a smaller section and right-click to send it to Context Bridge.",
    );
  if (!result?.turns?.length)
    throw Error(
      "No messages found on " +
        site +
        ". Open an existing conversation, or paste your chat below.",
    );
  const { turns } = result;
  const text = turns.map((t) => t.role + ": " + t.body).join("\n\n");
  const partial =
    turns.length > 1 && new Set(turns.map((t) => t.role)).size === 1;
  return { site, turns, text, partial };
}
