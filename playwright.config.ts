import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT) || 3100; // set a unique one per worktree so parallel runs don't share a server

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${port}` },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npm run start -- -p ${port}`,
    env: { DATA_SOURCE: "fake" }, // a production build would otherwise use the live library feed
    url: `http://localhost:${port}`,
    reuseExistingServer: false, // a server already on the port may be another worktree's branch
    timeout: 180_000,
  },
});
