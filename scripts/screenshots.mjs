// Local screenshots only. Render the actual extension to the right of an
// illustrative transcript. No site access, accounts, clipboard or model required.
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve(".test-browser");
const { chromium } = await import("playwright");
const root = resolve(".output/chrome-mv3");
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 800 },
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
  await mkdir("docs/screenshots", { recursive: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(
    "chrome-extension://" + new URL(worker.url()).host + "/panel.html",
  );
  await page.locator("#project option").first().waitFor({ state: "attached" });
  await page.locator("#example").click();
  const lines = (await page.locator("#source").inputValue()).split("\n");
  await page.evaluate((lines) => {
    // Keep the panel in its own column at its normal width.
    document.body.style.cssText = "width:432px;margin:0 0 0 auto";
    const demo = document.createElement("aside");
    demo.style.cssText =
      "position:fixed;inset:0 432px 0 0;padding:56px 75px;background:var(--paper);border-right:1px solid var(--line);color:var(--ink);font:18px/1.5 Segoe UI,sans-serif";
    const label = (value, css) => {
      const item = document.createElement("div");
      item.textContent = value;
      item.style.cssText = css;
      demo.append(item);
    };
    label(
      "EXAMPLE CONVERSATION",
      "color:var(--accent);font-size:13px;letter-spacing:2px;font-weight:600",
    );
    label(
      "Offline study app",
      "font-size:36px;letter-spacing:-1.2px;font-weight:600; margin:8px 0 25px",
    );
    for (const line of lines) {
      const user = line.startsWith("User:");
      label(
        line.replace(/^(User|Assistant): /, ""),
        "max-width:84%;width:fit-content;margin-bottom:18px;padding:14px 19px;border-radius:20px;" +
          (user
            ? "background:var(--pill);margin-left:auto;border-bottom-right-radius:4px"
            : "background:var(--bg);border-bottom-left-radius:4px"),
      );
    }
    document.body.append(demo);
    if (demo.scrollHeight > demo.clientHeight)
      throw Error("Example does not fit");
  }, lines);
  async function shoot(name, control) {
    assert(
      await page
        .locator(control)
        .evaluate((el) => el.getBoundingClientRect().bottom < innerHeight),
    );
    await page.screenshot({ path: "docs/screenshots/" + name + ".png" });
  }
  await shoot("preview", "#copy");
  await page.locator("#back").click();
  await page.emulateMedia({ colorScheme: "dark" });
  await shoot("transfer", "#prepare");
} finally {
  await ctx.close();
}
