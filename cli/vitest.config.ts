import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**"],
      reporter: ["text", "html"],
      thresholds: { lines: 86, statements: 86, functions: 97, branches: 86 },
    },
  },
});
