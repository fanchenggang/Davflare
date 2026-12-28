import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "util";

if (typeof window !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
  const { configure } = await import("@testing-library/react");
  configure({ asyncUtilTimeout: 3000 });
  // jsdom 没有媒体解码器，组件卸载时仍需允许释放媒体资源。
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.load = vi.fn();
}

// jsdom 不提供 TextEncoder/TextDecoder（Node 20+ 有，这里兜底旧环境）。
if (typeof global.TextEncoder === "undefined") {
  (global as any).TextEncoder = TextEncoder;
}
if (typeof global.TextDecoder === "undefined") {
  (global as any).TextDecoder = TextDecoder;
}
// jsdom 自带的 crypto 只有 getRandomValues，没有 subtle（transfer 的
// blobDigest、uploadApi/shareToken 的摘要测试依赖 crypto.subtle），
// 因此在缺 subtle 的环境下用 Node 的 webcrypto 整体替换。
if (typeof (global.crypto as any)?.subtle === "undefined") {
  try {
    (global as any).crypto = webcrypto;
  } catch {
    // 某些环境下 global.crypto 是只读访问器，忽略（Node 20+ 的 jsdom env 通常已可用）
  }
}

// Surface unexpected console errors as test failures, including asynchronous React errors.
// Preserve the original output and do not let one test's diagnostics leak into the next.
const errors: string[] = [];
const report = console.error;
beforeEach(({ onTestFinished }) => {
  errors.length = 0;
  console.error = (...args: unknown[]) => {
    report(...args);
    errors.push(String(args[0]).slice(0, 240));
  };
  onTestFinished(() => {
    console.error = report;
    if (errors.length) throw new Error("Unexpected console.error: " + errors.join("\n"));
  });
});
