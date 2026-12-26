import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const path = (relative: string) =>
  fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  root: path("fixture"),
  // Keep the cache away from the published package's fixture.
  cacheDir: path("../../node_modules/.vite-v2"),
  resolve: {
    alias: {
      "#router": `${process.env.ROUTER_SRC ?? path("../src")}/index.ts`,
    },
  },
  build: { target: "esnext" },
  optimizeDeps: { include: ["@virtualstate/navigation/apply-polyfill"] },
  server: { fs: { strict: false } },
});
