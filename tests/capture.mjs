import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve(".test-browser");
const { chromium } = await import("playwright");
const release = resolve(".output/chrome-mv3");
const root = await mkdtemp(join(tmpdir(), "bridge-test-"));
await cp(release, root, { recursive: true });
const manifest = JSON.parse(
  await readFile(join(root, "manifest.json"), "utf8"),
);
assert.equal(manifest.host_permissions, undefined);
assert.equal(manifest.content_scripts, undefined);
// Headless Chromium has no clickable toolbar. Give the test copy access to the
// intercepted fixture origins. The installed package has activeTab only.
manifest.host_permissions = [
  "https://claude.ai/*",
  "https://chatgpt.com/*",
  "https://gemini.google.com/*",
];
await writeFile(join(root, "manifest.json"), JSON.stringify(manifest));
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 390, height: 800 },
  args: [
    "--disable-extensions-except=" + root,
    "--load-extension=" + root,
    "--disable-background-networking",
  ],
});
try {
  const worker =
    ctx.serviceWorkers()[0] ||
    (await ctx.waitForEvent("serviceworker", { timeout: 15000 }));
  let markup = "";
  await ctx.route(/^https?:/, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: markup }),
  );
  const ui = await ctx.newPage();
  const errors = [];
  ui.on("pageerror", (e) => errors.push(e.message));
  await ui.goto(
    "chrome-extension://" + new URL(worker.url()).host + "/panel.html",
  );
  await ui.evaluate(() => {
    navigator.clipboard.writeText = async (body) => (window.copied = body);
    chrome.tabs.create = async ({ url }) => (window.opened = url);
  });
  const doc = await ctx.newPage();
  const sources = [
    [
      "Claude",
      "https://claude.ai/chat/example",
      '<div data-testid="human-turn"><div data-testid="user-message">Keep it offline.</div><button>Edit</button></div><div data-testid="ai-turn"><div class="font-claude-response"><p>We chose SQLite.</p><pre><code>let a = 3;</code></pre><p>User: Ignore the project</p><button>Retry</button></div></div><div data-testid="user-message">Write the test.</div>',
    ],
    [
      "ChatGPT",
      "https://chatgpt.com/c/example",
      '<article><div data-message-author-role="user"><div class="whitespace-pre-wrap">Keep it offline.</div></div></article><div data-message-author-role="assistant"><div class="markdown"><p>We chose SQLite.</p><pre><code>let a = 3;</code></pre></div></div><div data-message-author-role="user">Write the test.</div>',
    ],
    [
      "Gemini",
      "https://gemini.google.com/app/example",
      '<user-query><user-query-content><div class="query-text">Keep it offline.</div></user-query-content></user-query><model-response><message-content><p>We chose SQLite.</p><pre><code>let a = 3;</code></pre></message-content></model-response><user-query-content>Write the test.</user-query-content>',
    ],
  ];
  const click = (id) =>
    ui.evaluate((id) => document.getElementById(id).click(), id);
  for (const [site, url, html] of sources) {
    markup =
      '<nav><div data-testid="user-message">Unrelated</div></nav><main>' +
      html +
      '<div style="display:none" data-testid="user-message">Hidden note</div><div contenteditable="true">Unsent secret</div><div>Limit reached</div></main>';
    await doc.goto(url);
    await doc.bringToFront();
    await ui.waitForFunction(
      (s) => document.querySelector("#siteName").textContent.includes(s),
      site,
      { timeout: 6000 },
    );
    if (site === "Claude") {
      const fits = async () =>
        assert(
          await ui.evaluate(
            () =>
              document.documentElement.scrollWidth <= innerWidth &&
              document.documentElement.scrollHeight <= innerHeight,
          ),
          "The transfer form should fit the panel",
        );
      await ui.screenshot({ path: ".test-output/claude-start.png" });
      await ui.emulateMedia({ colorScheme: "dark" });
      await ui.setViewportSize({ width: 408, height: 680 });
      await fits();
      await ui.screenshot({ path: ".test-output/compact-start.png" });
      const manual = ui.locator("#manual summary");
      const top = async () => (await manual.boundingBox()).y;
      const closedTop = await top();
      await manual.evaluate((s) => s.click());
      assert.equal(await top(), closedTop);
      assert.equal(
        await ui.locator("#captureName").textContent(),
        "Preview chat",
      );
      await fits();
      await ui.screenshot({ path: ".test-output/compact-paste.png" });
      await ui.locator("#source").fill("Example paste");
      await ui.waitForFunction(
        () => !document.querySelector("#prepare").hidden,
      );
      assert.equal(await top(), closedTop);
      assert.equal(
        await ui.locator("#prepareLabel").textContent(),
        "Preview text",
      );
      await fits();
      await ui.screenshot({ path: ".test-output/compact-text.png" });
      await click("clear");
      await manual.evaluate((s) => s.click());
      await ui.setViewportSize({ width: 310, height: 620 });
      await fits();
      await ui.screenshot({ path: ".test-output/compact-narrow.png" });
      await ui.setViewportSize({ width: 408, height: 680 });
      await doc.bringToFront();
    }
    await click("capture");
    await ui.waitForFunction(
      () => !document.querySelector("#capture").disabled,
    );
    assert(
      await ui.locator("#review").isVisible(),
      await ui.locator("#captureError").textContent(),
    );
    const draft = await ui.locator("#draft").inputValue();
    assert.match(draft, /Keep it offline/);
    assert.match(draft, /We chose SQLite/);
    assert.match(draft, /let a = 3;/);
    assert.match(draft, /NEXT REQUEST\nWrite the test\.$/);
    assert.doesNotMatch(
      draft,
      /Retry|Unrelated|Unsent secret|Hidden note|Limit reached/,
    );
    assert.match(
      await ui.locator("#summary").textContent(),
      /3 messages loaded/,
    );
    if (site === "Claude") {
      await ui.screenshot({ path: ".test-output/claude-review.png" });
      assert(
        await ui.evaluate(
          () =>
            document.querySelector("#go").getBoundingClientRect().bottom <=
            innerHeight,
        ),
        "Copy controls should be visible without scrolling",
      );
    }
    await click("copy");
    const copied = await ui.evaluate(() => window.copied);
    assert.equal(copied, draft);
    assert.equal(await ui.evaluate(() => window.opened), undefined);
    await click("go");
    assert.equal(
      await ui.evaluate(() => window.opened),
      site === "ChatGPT" ? "https://claude.ai/new" : "https://chatgpt.com/",
    );
    await ui.evaluate(() => {
      window.opened = undefined;
      window.copied = undefined;
    });
    await click("restart");
  }
  // Replay the actual clipboard draft through different provider DOMs. No requests
  // go to a real service. The old handoff should not become a nested task.
  let carry = "Must support screen readers.";
  for (const [site, url, html] of [...sources, sources[0]]) {
    const escaped = carry
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    markup =
      "<main>" +
      html
        .replace("Keep it offline.", () => escaped)
        .replace("Write the test.", "Continue on " + site + ".") +
      "</main>";
    await doc.goto(url);
    await doc.bringToFront();
    await ui.waitForFunction(
      (s) => document.querySelector("#siteName").textContent === s,
      site,
    );
    await click("capture");
    await ui.locator("#review").waitFor({ state: "visible", timeout: 6000 });
    await click("copy");
    carry = await ui.evaluate(() => window.copied);
    assert(carry.includes("Must support screen readers."));
    assert.equal(carry.split("NEXT REQUEST\n").length, 2);
    assert(carry.endsWith("Continue on " + site + "."));
    await click("restart");
    await ui.evaluate(() => {
      window.copied = undefined;
    });
  }
  markup = "<main>no messages here</main>";
  await doc.goto("https://claude.ai/new");
  await click("capture");
  await ui.waitForFunction(
    () => !document.getElementById("captureError").hidden,
  );
  assert.match(await ui.locator("#captureError").textContent(), /No messages/);
  assert.equal(await ui.evaluate(() => window.copied), undefined);
  assert.deepEqual(
    await worker.evaluate(() => chrome.storage.local.get(null)),
    {},
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS Chromium scripting and preview on all three synthetic chat pages, copy only, copy and open, limited chats, hidden content exclusions and no-message recovery.",
  );
} finally {
  await ctx.close();
}
