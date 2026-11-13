import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // *.spec.ts belongs to Playwright (e2e/), so unit tests use *.test.ts.
  test: { include: ["**/*.test.ts?(x)"] },
});
