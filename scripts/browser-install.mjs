import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve(".test-browser");
const run = spawnSync(
  process.execPath,
  ["node_modules/playwright/cli.js", "install", "chromium", "--no-shell"],
  { stdio: "inherit" },
);
process.exitCode = run.status ?? 1;
