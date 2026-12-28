import { createRequire } from "node:module";
import { vi } from "vitest";
import html from "../../../extension/popup.html?raw";
import script from "../../../extension/popup.js?raw";
import localeScript from "../../../extension/i18n.js?raw";

const load = createRequire(import.meta.url);
const page = { id: 42, title: "Article", url: "https://example.org/a?b=c#d" };
const pattern = "https://example.org/*";
const shell = "chrome-extension://example/bookmarks.html";

afterEach(() => document.body.replaceChildren());

// Execute the entire shipped popup in a fresh realm. The unconfigured account
// stops before network access. Only Chrome and the account boundary are faked.
async function popup(enabled = false, result = {}, language = "en") {
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  const w = frame.contentWindow as Window & typeof globalThis;
  const doc = w.document;
  doc.documentElement.innerHTML = html;
  const $ = (id: string) => doc.getElementById(id)!;
  const local = { set: vi.fn(async () => {}), remove: vi.fn() };
  const request = vi.fn(async () => false);
  const tabs = {
    query: vi.fn(async (filter) => filter.active ? [page] : []),
    create: vi.fn(),
    update: vi.fn(),
  };
  const sendMessage = vi.fn((message, reply) => {
    if (message.type === "davflare-edge-state") reply({ supported: true, enabled, pattern });
    else reply({ ok: true, ...result });
  });
  Object.defineProperty(w.navigator, "language", { value: language });
  const close = vi.fn();
  Object.assign(w, {
    close,
    Bookmarks: load("../../../extension/bookmarks.js"),
    resolveToolbarTarget: load("../../../extension/url.js").resolveToolbarTarget,
    librarySettings: async () => ({ toolbarMode: "bookmarks" }),
    readLibraryConfig: async () => ({}),
    chrome: {
      storage: { local }, permissions: { request }, tabs,
      runtime: { getURL: (path: string) => "chrome-extension://example/" + path, sendMessage },
      commands: { getAll: (done: (commands: object[]) => void) => done([{ name: "toggle-edge-panel", shortcut: "" }]) },
    },
  });
  await w.eval(localeScript + "\n" + script);
  await vi.waitFor(() => expect($("edgeToggleBtn").textContent).toBeTruthy());
  return { $, local, request, tabs, sendMessage, close };
}

test.each([["zh-Hant", "zh-TW", "標題"], ["ko-KR", "ko", "제목"], ["ru-RU", "ru", "Название"], ["ja-JP","ja","タイトル"], ["de-DE","de","Titel"], ["zh-CN","zh-CN","标题"], ["en-US","en","Title"]])(
  "the classic bundle resolves the supported locale for %s", async (language, tag, title) => {
    const { $ } = await popup(false, {}, language);
    expect($("titleLabel").ownerDocument.documentElement.lang).toBe(tag);
    expect($("titleLabel").textContent).toBe(title);
  },
);

test("the grant request stays in the click gesture and denial clears the pending site", async () => {
  const { $, local, request, sendMessage } = await popup(false, {}, "zh");
  $("edgeToggleBtn").click();
  // Check synchronously, before a microtask could lose Chrome's user gesture.
  expect(local.set).toHaveBeenCalledWith({ edgePanelPending: {
    pattern, pageUrl: page.url, tabId: page.id, at: expect.any(Number),
  } });
  expect(request).toHaveBeenCalledWith({ origins: [pattern] });
  expect(local.set.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[0]);
  await vi.waitFor(() => expect(local.remove).toHaveBeenCalledWith("edgePanelPending"));
  expect($("edgeState").textContent).toContain("未授权");
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

test.each([
  [{ revoked: true }, "revoked", "已撤销"],
  [{ keptForServer: true }, "permission stays", "权限保留"],
  [{ revoked: false }, "Chrome kept", "未撤销"],
] as const)("disabling reports the actual permission outcome %j", async (result, en, zh) => {
  for (const language of ["en", "zh"]) {
    const { $, sendMessage, request } = await popup(true, result, language);
    $("edgeToggleBtn").click();
    expect(request).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledWith({ type: "davflare-edge-disable", tabId: page.id, pageUrl: page.url }, expect.any(Function));
    await vi.waitFor(() => expect($("edgeDesc").textContent).toContain(language === "en" ? en : zh));
  }
});

test("the unset shortcut opens Chrome settings, then an approved grant enables this site", async () => {
  const { $, tabs, request, sendMessage } = await popup(false, {}, "zh");
  expect($("edgeShortcut").textContent).toContain("未设置");
  expect($("edgeShortcutSet").classList.contains("hidden")).toBe(false);
  $("edgeShortcutSet").click();
  expect(tabs.create).toHaveBeenCalledWith({ url: "chrome://extensions/shortcuts" });
  request.mockResolvedValueOnce(true);
  $("edgeToggleBtn").click();
  await vi.waitFor(() => expect($("edgeState").textContent).toBe("已启用"));
  expect(sendMessage).toHaveBeenLastCalledWith({ type: "davflare-edge-enable", pageUrl: page.url, tabId: page.id }, expect.any(Function));
});

test.each([["homeBtn", "bookmarks"], ["settingsBtn", "settings"]])("popup %s opens the requested shell and closes", async (id, view) => {
  const { $, tabs, close } = await popup();
  $(id).click();
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(tabs.create).toHaveBeenCalledWith({ url: shell + "?view=" + view });
});
