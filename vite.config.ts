import { coverageConfigDefaults, defineConfig } from "vitest/config";
import { libraryDocument } from "./scripts/library-document";
import react from "@vitejs/plugin-react";

// Workers serves build/ via ASSETS. The Pages build overrides outDir.
export default defineConfig({
  plugins: [react(), libraryDocument()],
  worker: { format: "es" },
  build: {
    outDir: "build",
    rollupOptions: {
      output: {
        // Keep the UI runtime cacheable across changes to application code.
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react";
          if (/node_modules\/(@mui|@emotion)\//.test(id)) return "material";
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["src/setupTests.ts"],
    // 与 CRA jest-environment-jsdom 的默认 URL 保持一致（直链拼接断言依赖 origin）。
    environmentOptions: {
      jsdom: { url: "http://localhost/" },
    },
    // HTTP handlers 使用 Node 自带的 fetch/crypto；依赖 DOM 的前端和 HTML 解析测试保留 jsdom。
    environmentMatchGlobs: [
      ["src/app/__tests__/{worker,api[A-Z]*,apikeys,archiveApi,functionsLoader,mcp,mcpEndpoint,middleware}.test.ts", "node"],
      ["src/app/__tests__/{shareToken,shareFolders,storageQuota,trashApi,uploadApi,webdav*,workspaceApi}.test.ts", "node"],
      ["src/app/__tests__/{sites*Api,sitePages,siteManifestDir,sitePublishDocs}.test.ts", "node"],
    ],
    // 包含 Web 和扩展网盘入口。
    // cli/ 是独立的 vitest 包，不要被根配置扫描到。
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      // 与原 jest collectCoverageFrom 对齐：src + functions + worker 全量，
      // 排除测试基建（index.js 已随 CRA 迁移删除）。
      include: ["src/**/*.{js,jsx,ts,tsx}", "functions/**/*.ts", "worker/**/*.ts", "pages/functions/**/*.ts"],
      exclude: [
        ...coverageConfigDefaults.exclude,
        "src/index.jsx",
        "src/app/testUtils.ts",
        "src/app/testInMemoryBucket.ts",
        // 纯类型文件（无可执行语句），v8 无法产生覆盖数据
        "src/app/types.ts",
        "src/app/notify.ts",
        "functions/webdav/davTypes.ts",
        "worker/http.ts",
      ],
      // Vitest 2 将嵌套的 global 解释为文件 glob。全局阈值必须直接放在 thresholds 下。
      thresholds: {
        statements: 94.34,
        branches: 85.7,
        functions: 89.83,
        lines: 94.34,
        "src/**": {
          statements: 96.25,
          branches: 88.25,
          functions: 85.44,
          lines: 96.25,
        },
        "functions/**": {
          statements: 91.44,
          branches: 83.02,
          functions: 97.86,
          lines: 91.44,
        },
      },
    },
  },
});
