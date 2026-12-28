import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["src/setupTests.ts"],
    include: ["src/app/__tests__/{authApiBase,storageQuota,transferMultipart,extensionDialogs}.test.ts", "src/app/__tests__/auth.test.tsx"],
    environmentMatchGlobs: [["**/storageQuota.test.ts", "node"]],
  },
});
