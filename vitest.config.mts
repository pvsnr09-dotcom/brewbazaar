import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests only (no database). This is what `npm test` and CI run.
// Integration tests have their own config: vitest.integration.config.mts.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
  },
});
