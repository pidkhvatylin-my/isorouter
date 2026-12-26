import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import type { Engine } from "./e2e/scenarios.spec";

const port = Number(process.env.V2_PORT ?? 5274);
const config = fileURLToPath(new URL("e2e/vite.config.ts", import.meta.url));
const use = devices["Desktop Chrome"];

export default defineConfig<{ engine: Engine }>({
  testDir: "./e2e",
  outputDir: "../test-results/v2",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `../../../node_modules/.bin/vite --config ${config} --port ${port} --strictPort`,
    port,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: "main", use: { ...use, engine: "main" } },
    // Chromium without `precommitHandler`, like Safari 26.2 to 27.2.
    { name: "fallback", use: { ...use, engine: "fallback" } },
    { name: "polyfill", use: { ...use, engine: "polyfill" } },
  ],
});
