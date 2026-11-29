import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  // VM-ONLY: starts tests/forward-proxy.mjs (a localhost hop that chains
  // CONNECT to the Hatch egress proxy the way curl does — Chromium's own
  // CONNECT through that proxy fails in this VM). Stopped by globalTeardown.
  globalSetup: "./tests/global-setup.ts",
  globalTeardown: "./tests/global-teardown.ts",
  use: {
    baseURL: "http://localhost:4173",
    trace: "retain-on-failure",
    // Route external traffic through the local forward proxy; localhost
    // (the app server itself) bypasses it.
    proxy: { server: "http://127.0.0.1:18080", bypass: "localhost,127.0.0.1" },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // TEST-ONLY: the egress proxy MITMs TLS with the Hatch CA, which
        // Chromium does not trust (curl works because the system bundle
        // has it). Without this, every fetch to the live testnet fails
        // with "Failed to fetch". The deployed app on a real device
        // needs no such flag.
        launchOptions: { args: ["--ignore-certificate-errors"] },
      },
    },
  ],
  // `npm run preview` serves the production build; the test run below
  // starts it automatically.
  webServer: {
    command: "npm run preview -- --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
