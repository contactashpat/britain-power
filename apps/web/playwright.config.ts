import { defineConfig, devices } from "@playwright/test";

// The browser tests drive the built site, which asks a stand-in API that replays
// recorded answers. Build first: `pnpm test:browser` does both.
const WEB_PORT = 3100;
export const STAND_IN_API = "http://localhost:4100";

export default defineConfig({
  testDir: "e2e",
  // Not *.test.ts, which the unit-test runner would pick up.
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  globalTeardown: "./e2e/teardown.ts",
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    { command: "node e2e/stand-in-api.ts", url: `${STAND_IN_API}/healthz`, env: { PORT: "4100" }, reuseExistingServer: false },
    { command: "node server.ts", url: `http://localhost:${WEB_PORT}/healthz`, env: { PORT: String(WEB_PORT), API_URL: STAND_IN_API }, reuseExistingServer: false },
  ],
});
