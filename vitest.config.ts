import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/**/*.test.ts", "packages/**/*.test.ts"],
    // Each file starts its own database, which takes long while the others do the same.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
