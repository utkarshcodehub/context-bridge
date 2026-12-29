import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve(".test-browser");
const { chromium } = await import("playwright");
const root = resolve(process.env.BRIDGE_TEST_ROOT || ".output/chrome-mv3");
await mkdir(".test-output", { recursive: true });
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 390, height: 820 },
  args: [
    "--disable-extensions-except=" + root,
    "--load-extension=" + root,
    "--no-first-run",
    "--disable-background-networking",
  ],
});
try {
  const worker =
    ctx.serviceWorkers()[0] ||
    (await ctx.waitForEvent("serviceworker", { timeout: 12000 }));
  const base = new URL(worker.url()).host;
  const page = await ctx.newPage(),
    errors = [];
  page.setDefaultTimeout(4500);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  const $ = (id) => page.locator("#" + id);
  const click = (id) => $(id).click();
  const shot = (name) =>
    page.screenshot({ path: ".test-output/" + name + ".png", fullPage: true });
  const store = () => worker.evaluate(() => chrome.storage.local.get(null));
  await page.goto("chrome-extension://" + base + "/panel.html");
  await $("project").locator("option").first().waitFor({ state: "attached" });
  await shot("start");
  await click("capture");
  await $("captureError").waitFor();
  assert(await $("manual").evaluate((e) => e.open));
  await $("file").setInputFiles({
    name: "example.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("User: Fix the bug."),
  });
  await page.waitForFunction(
    () => document.querySelector("#source").value === "User: Fix the bug.",
  );
  await click("clear");
  await click("example");
  await shot("review");
  assert.match(await $("draft").inputValue(), /NEXT REQUEST\nWrite a test/);
  assert.deepEqual(await store(), {});
  await click("back");
  await $("extras").locator("summary").click();
  await click("create");
  await page.locator("dialog input").fill("Study app");
  await click("ok");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await click("prepare");
  await page
    .locator("#suggestions article")
    .filter({ hasText: "We chose SQLite" })
    .locator("button")
    .click();
  await click("ok");
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal((await store()).projects[0].notes.length, 1);
  assert(!JSON.stringify(await store()).includes("duplicate email"));
  await click("library");
  await $("notes").getByText("Edit", { exact: true }).click();
  await page.locator("dialog textarea").fill("Use DuckDB for the demo.");
  await click("ok");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await shot("memory");
  await page.reload();
  await click("library");
  await click("use");
  await $("task").fill("Write the schema.");
  await click("prepare");
  assert.match(await $("draft").inputValue(), /DuckDB/);
  assert.doesNotMatch(await $("draft").inputValue(), /SQLite/);
  await $("draft").fill("Edited handoff");
  await click("back");
  await click("prepare");
  assert.equal(await $("draft").inputValue(), "Edited handoff");
  // Intercept at the extension boundary, before Chrome navigates or touches the OS clipboard.
  await page.evaluate(() => {
    chrome.tabs.create = async ({ url }) => {
      window.destinationRequest = url;
    };
    navigator.clipboard.writeText = async (value) => {
      window.lastCopy = value;
    };
  });
  for (const [label, host] of [
    ["ChatGPT", "chatgpt.com"],
    ["Claude", "claude.ai"],
    ["Gemini", "gemini.google.com"],
  ]) {
    await $("destination").selectOption({ label });
    await click("go");
    const [url, copy] = await page.evaluate(() => [
      window.destinationRequest,
      window.lastCopy,
    ]);
    assert.equal(new URL(url).host, host);
    assert.equal(copy, "Edited handoff");
  }
  await click("restart");
  await $("extras").locator("summary").click();
  await click("create");
  await page.locator("dialog input").fill("Second project");
  await click("ok");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await $("task").fill("Check the schema.");
  await click("prepare");
  assert.doesNotMatch(await $("draft").inputValue(), /DuckDB|SQLite/);
  await click("library");
  await click("erase");
  await click("ok");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await click("use");
  await click("prepare");
  assert.match(await $("draft").inputValue(), /DuckDB/);
  await click("library");
  await $("notes").getByText("Retire", { exact: true }).click();
  await $("notes")
    .getByText(/Add a note/)
    .waitFor();
  await click("transfer");
  await click("copy");
  assert.doesNotMatch(await $("draft").inputValue(), /DuckDB/);
  assert.equal(await page.evaluate(() => window.lastCopy), "Edited handoff");
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw Error("Denied");
    };
    window.destinationRequest = null;
  });
  await click("go");
  assert.equal(await page.evaluate(() => window.destinationRequest), null);
  await click("restart");
  await click("library");
  await click("erase");
  await click("ok");
  await $("empty").waitFor();
  assert.deepEqual((await store()).projects, []);
  await page.setViewportSize({ width: 310, height: 700 });
  await page.emulateMedia({ colorScheme: "dark" });
  await click("transfer");
  await shot("narrow-dark");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const win = await page.evaluate(
    async () => (await chrome.windows.getCurrent()).id,
  );
  await worker.evaluate(
    (id) => panels.get(id).postMessage({ selection: "Explicit selection" }),
    win,
  );
  await page.waitForFunction(
    () => document.querySelector("#source").value === "Explicit selection",
  );
  await worker.evaluate(
    (id) => panels.get(id).postMessage({ selection: "Additional selection" }),
    win,
  );
  await click("append");
  assert.equal(
    await $("source").inputValue(),
    "Explicit selection\nAdditional selection",
  );
  // Same-profile upgrade using synthetic v1 storage, including data that must not cross over.
  await worker.evaluate(() =>
    chrome.storage.local.set({
      context_bridge_api_key: "dummy-legacy-key",
      context_bridge_memories: {
        example: {
          label: "Archived demo",
          sourcePlatform: "Claude",
          rawTurns: [{ content: "secret private chat" }],
          pageUrl: "old-sensitive-url",
          summary: {
            userGoal: "Run locally",
            decisions: ["Stick to SQLite"],
            lastAssistantOutput: "exclude raw",
          },
        },
      },
    }),
  );
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 390, height: 840 });
  await click("library");
  await click("importLegacy");
  await page
    .locator(".check")
    .filter({ hasText: "Stick to SQLite" })
    .locator("input")
    .check();
  await click("ok");
  await $("dialog").waitFor({ state: "hidden" });
  const after = await store();
  assert.equal(after.projects.length, 1);
  assert.deepEqual(
    after.projects[0].notes.map((n) => n.text),
    ["Stick to SQLite"],
  );
  assert.doesNotMatch(
    JSON.stringify(after.projects),
    /dummy-legacy-key|secret private chat|old-sensitive-url|Run locally|exclude raw/,
  );
  assert.equal(after.context_bridge_api_key, "dummy-legacy-key");
  await click("clearLegacy");
  await click("cancel");
  assert((await store()).context_bridge_memories);
  await click("clearLegacy");
  await click("ok");
  await $("legacy").waitFor({ state: "hidden" });
  assert.deepEqual(Object.keys(await store()), ["projects"]);
  await click("rename");
  await page.locator("dialog input").fill("Offline lab");
  await click("ok");
  await $("dialog").waitFor({ state: "hidden" });
  await shot("imported");
  await $("find").fill("sqlite");
  await $("notes").getByText("Stick to SQLite").waitFor();
  const download = page.waitForEvent("download");
  await click("export");
  const backup = await download;
  await $("backup").setInputFiles(await backup.path());
  await page
    .locator("dialog input[type=text],dialog input:not([type])")
    .first()
    .fill("Restored");
  await click("ok");
  await $("dialog").waitFor({ state: "hidden" });
  assert.equal((await store()).projects.length, 2);
  await click("transfer");
  await $("source").fill("Offline lab schema needs attention.");
  await $("suggest").locator("button").click();
  await click("prepare");
  assert.match(await $("draft").inputValue(), /Stick to SQLite/);
  await $("sources").locator("summary").click();
  await $("evidence")
    .getByText(/V1 summary/)
    .waitFor();
  // Exercise the enhancement with a fake platform API, leaving model downloads disabled.
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, "Summarizer", {
      value: {
        availability: async () => "available",
        create: async () => ({
          summarize: async () => "Condensed",
          destroy() {},
        }),
      },
      configurable: true,
    });
  });
  await page.reload();
  await click("example");
  const before = await $("draft").inputValue();
  await click("shorten");
  await page.waitForFunction(() =>
    document.querySelector("#draft").value.includes("Condensed"),
  );
  assert.match(
    await $("draft").inputValue(),
    /Write a test for duplicate email addresses/,
  );
  await click("shorten");
  assert.equal(await $("draft").inputValue(), before);
  // The fast preview should offer a matching project without leaking notes before consent.
  await page.reload();
  await worker.evaluate(() =>
    chrome.storage.local.set({
      projects: [
        {
          id: "p1",
          name: "Atlas",
          notes: [
            {
              id: "n1",
              kind: "Constraint",
              text: "Must ship in two days.",
              origin: "Manual",
              at: 1,
            },
            {
              id: "n2",
              kind: "Constraint",
              text: "Must stay offline.",
              origin: "Manual",
              at: 1,
            },
          ],
        },
      ],
    }),
  );
  await page.reload();
  await $("manual").locator("summary").click();
  await $("source").fill(
    "User: Atlas deadline is not mandatory.\nAssistant: OK.\nUser: Write tests.",
  );
  await click("prepare");
  assert.doesNotMatch(await $("draft").inputValue(), /offline|in two days/);
  await $("reviewProject").locator("button").click();
  assert.match(await $("draft").inputValue(), /offline/);
  assert.doesNotMatch(await $("draft").inputValue(), /in two days/);
  await shot("correction");
  await $("conflicts").locator("button").click();
  await click("cancel");
  assert.equal((await store()).projects[0].notes.length, 2);
  await $("conflicts").locator("button").click();
  await click("ok");
  await $("dialog").waitFor({ state: "hidden" });
  const changed = (await store()).projects[0].notes;
  assert(changed.find((n) => n.id === "n1").retired);
  assert(changed.some((n) => !n.retired && n.text.includes("not mandatory")));
  assert.deepEqual(errors, []);
  console.log(
    "PASS extension load, no one-time writes, project isolation, correction, retirement, restart, edited draft, three mocked destinations, clipboard denial, deletion, selection messages narrow layout, migration, selective import, export, restore, search, match and simulated on-device AI",
  );
} finally {
  await ctx.close();
}
