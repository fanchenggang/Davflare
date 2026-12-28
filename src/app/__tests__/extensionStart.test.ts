import { vi } from "vitest";
import cacheSource from "../../../extension/library/cache.js?raw";
import syncSource from "../../../extension/library/sync.js?raw";
import { createRequire } from "node:module";
const { matches } = createRequire(import.meta.url)(
  "../../../extension/libraryTools.js",
);

test("search respects host boundaries, tags, and recent visit eligibility", () => {
  const item = {
    id: "a",
    title: "Guide",
    url: "https://docs.example.org/",
    tags: ["Web"],
    note: "",
    folder: "",
  };
  expect(matches(item, { query: "site:example.org guide web" })).toBe(true);
  expect(matches(item, { query: "site:ample.org" })).toBe(false);
  expect(matches(item, { group: "visited", visits: {} })).toBe(false);
  expect(matches(item, { group: "visited", visits: { a: { count: 1 } } })).toBe(
    true,
  );
});

// Each tab gets a separate copy of the shipped page scripts, sharing only
// the browser storage area and the lock manager.
function browser() {
  const local = { get: vi.fn(async () => ({})), set: vi.fn(async (value) => {
    await Promise.resolve();
    local.get.mockResolvedValue(value);
  }) };
  let tail = Promise.resolve();
  const locks = { request: vi.fn((_name: string, read: () => Promise<void>) => {
    tail = tail.then(read);
    return tail;
  }) };
  const client = {
    getBookmarks: vi.fn(async () => ({ ok: true, etag: "e1", pair: { html: "e1", metadata: "e2" }, model: { bookmarks: ["remote"] } })),
    pendingWrite: vi.fn(async (): Promise<null | {json:string}> => null),
  };
  function tab(instanceUrl = "remote") {
    const state = { scope: instanceUrl, syncedAt: 0, model: { bookmarks: [] }, readOnly: true };
    const addListener = vi.fn();
    const env = {
      state, navigator: { locks }, appState: { snapshots: { snapshots: [] } },
      chrome: { storage: { local, onChanged: { addListener } } },
      LibraryTools: { scope: (cfg: { instanceUrl: string }) => cfg.instanceUrl },
      Bookmarks: { normalizeModel: (model: unknown) => model, parseRemoteLibrary: (r: any) => r.model },
      DavflareLocal: { url: "trial", config: { instanceUrl: "trial" } },
      DavflareDav: { createDavClient: () => client },
      readLibraryConfig: async () => ({ instanceUrl }),
      loadSnapshots: async () => false, SiteIcons: { sync: vi.fn() },
      CACHE_KEY: "bookmarksCache", inflightSync: 0, writingLibrary: false,
      $: () => ({}), hideBanner: vi.fn(), showSkeleton: vi.fn(), renderAll: vi.fn(),
      showBanner: vi.fn(), t: {}, Studio: { partial: () => "" },
    };
    const refresh = new Function(...Object.keys(env), cacheSource + "\n" + syncSource + "\nreturn refresh;")(...Object.values(env));
    const publish = (syncedAt: number, scope = instanceUrl, area = "local") => {
      const newValue = { scope, model: { bookmarks: ["from popup"] }, syncedAt };
      addListener.mock.calls[0][0]({ bookmarksCache: { newValue } }, area);
    };
    return { state, refresh, publish, render: env.renderAll };
  }
  return { tab, client, local, locks };
}

test("two cold opens share one read, while explicit refresh bypasses a fresh cache", async () => {
  const { tab, client, locks } = browser();
  const first = tab(), second = tab();
  await Promise.all([first.refresh(), second.refresh()]);
  expect(locks.request).toHaveBeenCalledTimes(2);
  expect(client.getBookmarks).toHaveBeenCalledTimes(1);
  expect(second.state.model.bookmarks).toEqual(["remote"]);
  expect(second.state.readOnly).toBe(false);
  await second.refresh(true);
  expect(client.getBookmarks).toHaveBeenCalledTimes(2);
});

test("a fresh cache that lost the JSON validator must revalidate before edits", async () => {
  const { tab, client, local } = browser();
  local.get.mockResolvedValue({ bookmarksCache: {
    scope: "remote", model: { bookmarks: ["cached"] }, syncedAt: Date.now(),
    etag: "e1", pair: { html: "e1" },
  } });
  const view = tab();
  await view.refresh();
  expect(client.getBookmarks).toHaveBeenCalledTimes(1);
  expect(view.state).toMatchObject({ readOnly: false, pair: { metadata: "e2" } });
});

test("expired cache revalidates once even when the pair is unchanged", async () => {
  const { tab, client, local } = browser();
  local.get.mockResolvedValue({ bookmarksCache: {
    scope: "remote", model: { bookmarks: ["cached"] }, syncedAt: Date.now() - 60000,
    etag: "e1", pair: { html: "e1", metadata: "e2" },
  } });
  client.getBookmarks.mockResolvedValueOnce({ ok: true, notModified: true } as any);
  await tab().refresh();
  const next = tab();
  await next.refresh();
  expect(client.getBookmarks).toHaveBeenCalledTimes(1);
  expect(client.getBookmarks).toHaveBeenCalledWith({ ifNoneMatch: "e1", pair: { html: "e1", metadata: "e2" } });
  expect(next.state.model.bookmarks).toEqual(["cached"]);
});

test("pending changes override fresh cache, different libraries and local trials do not reuse it", async () => {
  const { tab, client, locks } = browser();
  await tab().refresh();
  client.pendingWrite.mockResolvedValueOnce({ json: JSON.stringify({ bookmarks: ["draft"] }) });
  const pending = tab();
  await pending.refresh();
  expect(pending.state.model.bookmarks).toEqual(["draft"]);
  expect(pending.state.readOnly).toBe(true);
  await tab("other").refresh();
  await tab("trial").refresh();
  expect(client.getBookmarks).toHaveBeenCalledTimes(3);
  expect(locks.request).toHaveBeenCalledTimes(3);
});

test("a late 304 does not replace a newer cache written by the popup", async () => {
  const { tab, client, local } = browser();
  const old = { scope: "remote", model: { bookmarks: ["before"] }, syncedAt: Date.now() - 61000, etag: "old" };
  const latest = { ...old, model: { bookmarks: ["after"] }, syncedAt: Date.now(), etag: "new", pair: { html: "new", metadata: null } };
  local.get.mockResolvedValueOnce({ bookmarksCache: old }).mockResolvedValue({ bookmarksCache: latest });
  client.getBookmarks.mockResolvedValueOnce({ ok: true, notModified: true } as any);
  await tab().refresh();
  expect(local.set).not.toHaveBeenCalled();
  const next = tab();
  await next.refresh();
  expect(next.state.model.bookmarks).toEqual(["after"]);
});

test("open tabs consume the popup cache once and ignore echoes, other accounts and in-flight reads", async () => {
  const { tab } = browser();
  const view = tab();
  const loading = view.refresh();
  view.publish(123);
  expect(view.state.model.bookmarks).toEqual([]);
  await loading;
  view.render.mockClear();
  const stamp = view.state.syncedAt;
  view.publish(stamp);
  view.publish(stamp + 1, "other");
  view.publish(stamp + 1, "remote", "sync");
  expect(view.render).not.toHaveBeenCalled();
  expect(view.state.model.bookmarks).toEqual(["remote"]);
  view.publish(stamp + 1);
  expect(view.render).toHaveBeenCalledOnce();
  expect(view.state.model.bookmarks).toEqual(["from popup"]);
});
