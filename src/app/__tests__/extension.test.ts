import { runInNewContext } from "node:vm";
/// <reference types="node" />
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

// vitest 以 ESM 方式运行测试文件：这里用 createRequire 加载 CJS 的
// extension/url.js，并用 import.meta 推导 __dirname 等价物。
const nodeRequire = createRequire(import.meta.url);
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.."
);
const extDir = path.join(repoRoot, "extension");
const packageScript = path.join(repoRoot, "scripts/package-extension.sh");

const {
  DEFAULT_BOOKMARK_PATH,
  DEFAULT_SETTINGS,
  TOOLBAR_MODES,
  mergeSettings,
  normalizeInstanceUrl,
  resolveToolbarTarget,
  sanitizeBookmarkPath,
} = nodeRequire("../../../extension/url.js") as {
  DEFAULT_BOOKMARK_PATH: string;
  DEFAULT_SETTINGS: { instanceUrl: string; toolbarMode: string; bookmarkPath: string };
  TOOLBAR_MODES: string[];
  mergeSettings: (stored: unknown) => {
    instanceUrl: string;
    toolbarMode: string;
    bookmarkPath: string;
  };
  normalizeInstanceUrl: (raw: unknown) => string;
  resolveToolbarTarget: (settings: unknown) => { action: string; url?: string };
  sanitizeBookmarkPath: (raw: unknown) => string;
};

function walkFiles(dir: string): string[] {
  return fs.readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return fs.statSync(full).isDirectory() ? walkFiles(full) : [full];
  });
}

function unzipManifest(zipPath: string): Record<string, unknown> {
  const raw = execFileSync("unzip", ["-p", zipPath, "manifest.json"], {
    encoding: "utf8",
  });
  return JSON.parse(raw) as Record<string, unknown>;
}

function unzipList(zipPath: string): string[] {
  return execFileSync("unzip", ["-Z", "-1", zipPath], { encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

describe("Davflare Chrome extension / unpacked source", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(extDir, "manifest.json"), "utf8")
  ) as Record<string, unknown>;

  test("is Manifest V3 with optional bookmarks, known variants and no options page", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.action).toBeTruthy();
    // 工具栏左键点击打开收藏弹窗（HamHome 式），主页入口在弹窗 footer。
    expect((manifest.action as Record<string, unknown>).default_popup).toBe("popup.html");
    expect(Object.prototype.hasOwnProperty.call(manifest, "options_ui")).toBe(false);
    expect(manifest.permissions).toEqual([
      "storage",
      "alarms",
      "activeTab",
      "contextMenus",
      "favicon",
      "notifications",
      "tabs",
      "tabGroups",
      "scripting",
    ]);
    expect(manifest.optional_permissions).toEqual(["bookmarks"]);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.optional_host_permissions).toEqual(["http://*/*", "https://*/*"]);
    expect(manifest.version).toMatch(/^\d+(?:\.\d+){1,3}$/);
    if ("chrome_url_overrides" in manifest) {
      expect(manifest.chrome_url_overrides).toEqual({ newtab: "bookmarks.html" });
      expect(manifest.name).toBe("__MSG_extensionName__");
    }
    expect(manifest.background).toEqual({ service_worker: "background.js" });
    // #62 P1：快捷键快藏 + omnibox 检索已藏书签。
    // Round 4: toggle-edge-panel drives the in-page save panel.
    expect(manifest.commands).toEqual({
      "search-library": {
        suggested_key: { default: "Alt+Shift+F", mac: "Alt+Shift+F" },
        description: "__MSG_searchLibrary__",
      },
      "save-current-page": {
        suggested_key: { default: "Alt+Shift+S", mac: "Alt+Shift+S" },
        description: "__MSG_savePage__",
      },
      "toggle-edge-panel": {
        suggested_key: { default: "Alt+Shift+P", mac: "Alt+Shift+P" },
        description: "__MSG_togglePanel__",
      },
    });
    expect(manifest.omnibox).toEqual({ keyword: "df" });
    for (const name of ["newtab.html", "newtab.js", "options.html", "options.js", "options.css"]) {
      expect(fs.existsSync(path.join(extDir, name))).toBe(false);
    }
  });

  test("does not embed a forced default host", () => {
    const banned = ["sites.freedrg.com", "flaredrive-bgb.pages.dev"];
    const dirs = [extDir];
    for (const dir of dirs) {
      const textFiles = walkFiles(dir).filter((file) =>
        /\.(js|html|css|json)$/.test(file)
      );
      for (const file of textFiles) {
        const text = fs.readFileSync(file, "utf8");
        for (const host of banned) {
          expect(`${path.relative(repoRoot, file)}:${text}`).not.toContain(host);
        }
      }
    }
  });
});

describe("Davflare Chrome extension / settings defaults", () => {
  test("instance URL is empty, mode defaults to drive, and leftover flags are ignored", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      instanceUrl: "",
      toolbarMode: "drive",
      bookmarkPath: "bookmarks",
    });
    expect(TOOLBAR_MODES).toEqual(["drive", "bookmarks"]);
    expect(mergeSettings(undefined)).toEqual({
      instanceUrl: "",
      toolbarMode: "drive",
      bookmarkPath: "bookmarks",
    });
    expect(mergeSettings({})).toEqual({
      instanceUrl: "",
      toolbarMode: "drive",
      bookmarkPath: "bookmarks",
    });
    expect(mergeSettings({ newTab: true, instanceUrl: 1 })).toEqual({
      instanceUrl: "",
      toolbarMode: "drive",
      bookmarkPath: "bookmarks",
    });
    expect(
      mergeSettings({ newTab: true, instanceUrl: "https://drive.example" })
    ).toEqual({
      instanceUrl: "https://drive.example",
      toolbarMode: "drive",
      bookmarkPath: "bookmarks",
    });
  });

  test("only the two known toolbar modes are accepted", () => {
    expect(mergeSettings({ toolbarMode: "bookmarks" }).toolbarMode).toBe("bookmarks");
    expect(mergeSettings({ toolbarMode: "drive" }).toolbarMode).toBe("drive");
    expect(mergeSettings({ toolbarMode: "newtab" }).toolbarMode).toBe("drive");
    expect(mergeSettings({ toolbarMode: 42 }).toolbarMode).toBe("drive");
  });

  test("bookmark path is a sanitized relative WebDAV directory (issue #54)", () => {
    expect(DEFAULT_BOOKMARK_PATH).toBe("bookmarks");
    expect(sanitizeBookmarkPath("qa/bookmarks")).toBe("qa/bookmarks");
    expect(sanitizeBookmarkPath("/lib/")).toBe("lib");
    expect(sanitizeBookmarkPath("  ")).toBe("bookmarks");
    expect(sanitizeBookmarkPath("../etc")).toBe("bookmarks");
    expect(sanitizeBookmarkPath("a//b")).toBe("a/b");
    expect(sanitizeBookmarkPath(42)).toBe("bookmarks");
    expect(mergeSettings({ bookmarkPath: "private/dir" }).bookmarkPath).toBe(
      "private/dir"
    );
  });
});

describe("Davflare Chrome extension / toolbar URL helper", () => {
  test("empty or invalid URL opens the in-shell settings view instead of guessing a host", () => {
    expect(resolveToolbarTarget({})).toEqual({ action: "settings" });
    expect(resolveToolbarTarget({ instanceUrl: "   " })).toEqual({ action: "settings" });
    expect(resolveToolbarTarget({ instanceUrl: "javascript:alert(1)" })).toEqual({
      action: "settings",
    });
    expect(resolveToolbarTarget({ instanceUrl: "chrome://settings" })).toEqual({
      action: "settings",
    });
    expect(normalizeInstanceUrl("")).toBe("");
    expect(normalizeInstanceUrl(null)).toBe("");
  });

  test("accepts a user-supplied http(s) instance and adds https when needed", () => {
    expect(resolveToolbarTarget({ instanceUrl: "https://drive.example/app/" })).toEqual({
      action: "drive",
    });
    expect(resolveToolbarTarget({ instanceUrl: "http://localhost:8788" })).toEqual({
      action: "drive",
    });
    expect(normalizeInstanceUrl("drive.example")).toBe("https://drive.example");
  });

  test("rejects remote plaintext and embedded credentials, including synced standalone settings", () => {
    for (const url of ["http://example.org", "http://localhost.example.org", "https://u:p@example.org", "https://example.org/?token=x"]) {
      expect(normalizeInstanceUrl(url)).toBe("");
      expect(mergeSettings({ instanceUrl: "webdav+" + url }).instanceUrl).toBe("");
    }
    expect(mergeSettings({ instanceUrl: "webdav+https://dav.example/root/" }).instanceUrl).toBe("webdav+https://dav.example/root");
    expect(normalizeInstanceUrl("http://127.0.0.1:8788")).toBe("http://127.0.0.1:8788");
  });

  test("bookmark mode routes to the library page even before a URL is configured", () => {
    expect(resolveToolbarTarget({ toolbarMode: "bookmarks" })).toEqual({
      action: "bookmarks",
    });
    expect(
      resolveToolbarTarget({ instanceUrl: "https://drive.example", toolbarMode: "bookmarks" })
    ).toEqual({ action: "bookmarks" });
    expect(resolveToolbarTarget({ toolbarMode: "drive" })).toEqual({ action: "settings" });
  });
});

describe("Davflare Chrome extension / release zip", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "davflare-ext-"));
  const defaultZip = path.join(tmp, "davflare-extension.zip");

  const newTabZip = path.join(tmp, "davflare-bookmark-newtab.zip");
  const sourceManifest = fs.readFileSync(path.join(extDir, "manifest.json"), "utf8");

  beforeAll(() => {
    execFileSync("bash", [packageScript, tmp, "both"], { cwd: repoRoot, stdio: "pipe" });
  }, 120_000);

  test("variants share the same file list and leave the unpacked manifest alone", () => {
    const standard = unzipManifest(defaultZip);
    const newTab = unzipManifest(newTabZip);
    expect(standard.name).toBe("__MSG_standardName__");
    expect(standard.default_locale).toBe("en");
    expect(standard.version).toBe(JSON.parse(sourceManifest).version);
    expect(newTab).toEqual({
      ...standard, name: "__MSG_extensionName__", description: "__MSG_extensionDescription__",
      chrome_url_overrides: { newtab: "bookmarks.html" },
    });
    expect(unzipList(newTabZip).sort()).toEqual(unzipList(defaultZip).sort());
    expect(unzipList(defaultZip)).toEqual(expect.arrayContaining(["icons/sponsor-medal.svg", "sponsorThanks.css"]));
    expect(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8")).toBe(sourceManifest);
  });

  afterAll(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test("store build has a single localized item and matching override", () => {
    execFileSync("bash", [packageScript, tmp, "store"], { cwd: repoRoot, stdio: "pipe" });
    const store = path.join(tmp, "davflare-chrome-store.zip");
    const manifest = unzipManifest(store);
    expect(manifest).toMatchObject({
      name: "__MSG_extensionName__", description: "__MSG_extensionDescription__",
      default_locale: "en", chrome_url_overrides: { newtab: "bookmarks.html" },
    });
    const files = unzipList(store);
    for (const file of ["credentials.js", "bookmarks.html", "drive/drive.js"])
      expect(files).toContain(file);
    for (const lang of ["en", "zh_CN", "zh_TW", "ko", "ja", "de", "ru"]) {
      const messages = JSON.parse(execFileSync("unzip", ["-p", store, "_locales/" + lang + "/messages.json"], { encoding: "utf8" }));
      expect(messages.extensionName.message).toMatch(/^Davflare · .+/);
      expect(messages.standardName.message).toBe("Davflare");
      for (const [, key] of JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g))
        expect(messages[key].message.trim()).not.toBe("");
      expect(messages.extensionDescription.message.length).toBeLessThanOrEqual(132);
    }
  }, 120_000);

  test("standard zip ships the shell, drive bundle, and no overrides", () => {
    const manifest = unzipManifest(defaultZip);
    const names = unzipList(defaultZip);
    expect(Object.prototype.hasOwnProperty.call(manifest, "chrome_url_overrides")).toBe(
      false
    );
    expect(names.filter(name => /^(start(Route)?|welcome)\./.test(name))).toEqual([]);
    expect(names).not.toContain("newtab.html");
    expect(names).not.toContain("newtab.js");
    expect(names).not.toContain("options.html");
    expect(names).not.toContain("options.js");
    expect(names).toContain("manifest.json");
    expect(names).toContain("background.js");
    expect(names).toContain("quickSave.js");
    expect(names).toContain("edgePerms.js");
    expect(names).toContain("edgePanel.js");
    expect(names).toContain("bookmarks.html");
    expect(names).toContain("bookmarks.css");
    expect(names).toContain("bookmarksApp.js");
    expect(names).toContain("library/siteIcons.js");
    expect(names).toContain("libraryActions.js");
    expect(names).toContain("bookmarksView.js");
    for (const file of ["clips.js", "capture.js", "studio.js", "studio.css", "studioTools.js", "intelligence.js", "assistantDialog.js"]) {
      expect(names).toContain(file);
    }
    expect(names).toContain("bookmarks.js");
    expect(names).toContain("dav.js");
    expect(names).toContain("popup.html");
    expect(names).toContain("popup.css");
    expect(names).toContain("popup.js");
    expect(names).toContain("i18n.js");
    expect(names).toContain("workspaces.js");
    expect(names).toContain("tabRules.js");
    expect(names).toContain("pinyin.js");
    expect(names).toContain("pinyinDict.js");
    expect(names).toContain("snapshots.js");
    expect(names).toContain("hamhome.js");
    expect(names).toContain("drive/drive.js");
    expect(names.filter(n => /^(screenshots|README)|\.map$/.test(n))).toEqual([]);
    // MSYS expands globs against the checkout before unzip sees the archive.
    const scripts = names.filter(name => /\.(js|html)$/.test(name));
    const code = execFileSync("unzip", ["-p", defaultZip, ...scripts], {
      encoding: "utf8", maxBuffer: 12 * 1024 * 1024,
    });
    expect(code).not.toMatch(/cdnjs\.cloudflare\.com|(?:import|importScripts)\s*\(\s*["'`]https?:|<script[^>]*src=["']https?:/i);
  });
});

describe("Davflare Chrome extension / #109 PM hotfix", () => {

  test.each(["importChromeBookmarks", "exportChromeWrite"])("%s requests permission in the click turn", async (action) => {
    const request = vi.fn().mockResolvedValue(false);
    const confirm = vi.fn().mockReturnValue(true);
    const contains = vi.fn();
    const load = (name: string) => fs.readFileSync(path.join(extDir, "library", name + ".js"), "utf8");
    const task = runInNewContext(load("transfer") + "\n" + load("editor") + "\n" + action + "()", {
      chrome: { permissions: { request, contains } }, window: { confirm },
      t: {}, $: () => ({}), showBanner: vi.fn(),
    });
    expect(confirm).toHaveBeenCalledOnce();
    expect(contains).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith({ permissions: ["bookmarks"] });
    await task;
  });

  test("favorite navigation hides null counts and keeps a numeric zero", () => {
    const source = fs.readFileSync(path.join(extDir, "library/navigation.js"), "utf8");
    const nav = runInNewContext(source + "\nnavButton", {document});
    const click = vi.fn();
    const favorite = nav("Docs", null, true, click);
    expect(favorite.textContent).toBe("Docs");
    expect(favorite.getAttribute("aria-current")).toBe("true");
    favorite.click();
    expect(click).toHaveBeenCalledOnce();
    expect(nav("News", 0, false, click).querySelector(".count").textContent).toBe("0");
  });
});

describe("snapshot permission and conditional index updates", () => {
  function fixture() {
    const client = { getFile:vi.fn(), putFile:vi.fn(), deleteFile:vi.fn() };
    const status = document.createElement("span");
    const appState = {snapshots:{version:1,snapshots:[{id:"old",url:"https://example.org"}]},snapshotsEtag:'"v1"'};
    const chrome = {permissions:{request:vi.fn().mockResolvedValue(false)}, tabs:{create:vi.fn()}, scripting:{executeScript:vi.fn()}};
    const source = fs.readFileSync(path.join(extDir, "library/snapshots.js"), "utf8");
    const api = runInNewContext(source + "\n({loadSnapshots,persistSnapshots,captureSnapshotFor,deleteSnapshot})", {
      appState, chrome, URL, Snapshots:nodeRequire("../../../extension/snapshots.js"),
      $:()=>status, t:{snapHostDenied:"denied",snapRestricted:"restricted",snapConflict:"conflict"},
      makeClient:async () => ({cfg:{instanceUrl:"https://drive.example"},client}),
      tagDialogBookmark:null, renderItems:vi.fn(),
    });
    return {client,status,appState,chrome,api};
  }

  test("a denied permission never opens a tab or injects a script", async () => {
    const {chrome,api,status} = fixture();
    await api.captureSnapshotFor({url:"chrome://settings"});
    expect(status.textContent).toBe("restricted");
    const task = api.captureSnapshotFor({url:"https://example.org/path"});
    expect(chrome.permissions.request).toHaveBeenCalledWith({origins:["https://example.org/*"]});
    await task;
    expect(status.textContent).toBe("denied");
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
  });

  test("only a missing index resets the local version", async () => {
    const {api,client,appState} = fixture();
    client.getFile.mockResolvedValueOnce({ok:false,status:503}).mockResolvedValueOnce({ok:true,text:"broken",etag:"v2"}).mockResolvedValueOnce({ok:false,status:404});
    expect(await api.loadSnapshots()).toBe(false);
    expect(await api.loadSnapshots()).toBe(false);
    expect(appState.snapshotsEtag).toBe('"v1"');
    expect(await api.loadSnapshots()).toBe(true);
    expect(appState.snapshots.snapshots).toEqual([]);
    expect(appState.snapshotsEtag).toBeNull();
  });

  test("a missing index retries create-only without losing the pending entry", async () => {
    const {api,client,appState} = fixture();
    const next = appState.snapshots;
    client.putFile.mockResolvedValueOnce({ok:false,kind:"conflict"}).mockResolvedValueOnce({ok:true});
    client.getFile.mockResolvedValueOnce({ok:true,missing:true}).mockResolvedValueOnce({ok:true,etag:"v2",text:JSON.stringify(next,null,2)});
    expect(await api.persistSnapshots(client,next,'"v1"')).toBe(true);
    expect(client.putFile.mock.calls[1].slice(3)).toEqual([null,{createOnly:true}]);
    expect(appState.snapshotsEtag).toBe("v2");
  });

  test("a concurrent change blocks index replacement and deletion of the old file", async () => {
    const {api,client,appState,status} = fixture();
    client.putFile.mockResolvedValue({ok:false,kind:"conflict"});
    client.getFile.mockResolvedValue({ok:true,etag:"v2",text:JSON.stringify(appState.snapshots)});
    await api.deleteSnapshot({id:"old"});
    expect(client.putFile).toHaveBeenCalledTimes(1);
    expect(client.deleteFile).not.toHaveBeenCalled();
    expect(appState.snapshotsEtag).toBe("v2");
    expect(status.textContent).toBe("conflict");
  });
});
