import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const localPlaywrightLibs = join(homedir(), ".local/playwright-libs/usr/lib/x86_64-linux-gnu");
const extraEnv: Record<string, string> = {};
if (existsSync(localPlaywrightLibs)) {
  const current = process.env.LD_LIBRARY_PATH;
  extraEnv.LD_LIBRARY_PATH = current ? `${localPlaywrightLibs}:${current}` : localPlaywrightLibs;
}

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
    launchOptions: {
      env: { ...process.env, ...extraEnv } as Record<string, string>,
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm exec next start -H 127.0.0.1 -p 3100",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
