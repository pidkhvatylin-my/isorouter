import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

const source = process.env.ROUTER_SRC ?? `${root}src`;

export default defineConfig({
  root,
  resolve: {
    alias: {
      // Point ROUTER_SRC at another folder to run the same suite on its code.
      "#router": `${source}/index.ts`,
      "#src": source,
    },
  },
  test: { include: ["test/**/*.test.ts"] },
});
