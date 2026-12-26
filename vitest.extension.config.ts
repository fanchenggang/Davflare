import { defineConfig } from "vitest/config";

// 插件页面脚本也计入分母。打包后的 React bundle 已在主项目统计，拼音词典是数据。
export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["src/setupTests.ts"],
    include: ["src/app/__tests__/extension*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["extension/*.js", "extension/library/*.js"],
      exclude: ["extension/pinyinDict.js"],
      thresholds: {
        lines: 27, statements: 27, branches: 80, functions: 87,
        "extension/libraryActions.js": { lines: 98, branches: 85, functions: 100 },
        "extension/{bookmarks,bookmarksView,quickSave}.js": { lines: 94, branches: 79 },
      },
      reportsDirectory: "coverage-extension",
      reporter: ["text", "html", "json-summary"],
    },
  },
});
