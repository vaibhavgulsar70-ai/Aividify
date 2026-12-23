import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/support/empty.ts", import.meta.url)),
    },
  },
  test: { include: ["tests/{unit,integration}/**/*.test.ts"], setupFiles: ["tests/support/env.ts"], testTimeout: 20_000, hookTimeout: 40_000, fileParallelism: false },
});
