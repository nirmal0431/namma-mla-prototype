import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Unit-test config. Only the pure logic under src/lib is covered here — no DB,
// no network. The `@/` alias mirrors tsconfig so imports resolve identically.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
