import { IDBFactory } from "fake-indexeddb";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createContext, runInContext } from "node:vm";
import { vi } from "vitest";

const load = createRequire(import.meta.url);
const codec = load("../../../extension/bookmarks.js");
const libraryTools = load("../../../extension/libraryTools.js");

// These scripts share a global scope in both extension pages and the MV3 worker.
function profile() {
  const local = {
    get: vi.fn().mockResolvedValue({ localTrial: true }),
    set: vi.fn().mockResolvedValue(undefined),
  };
  const sync = { get: vi.fn().mockResolvedValue({}) };
  const read = vi.fn().mockResolvedValue({ davUsername: "me", davPassword: "test" });
  const ctx = createContext({
    indexedDB: new IDBFactory(), crypto, URL, chrome: { storage: { local, sync } },
    DavflareBookmarks: codec, LibraryTools: libraryTools, DavflareCredentials: { read },
  });
  for (const file of ["localLibrary.js", "url.js", "dav.js"]) {
    const path = new URL("../../../extension/" + file, import.meta.url);
    runInContext(readFileSync(path, "utf8"), ctx, { filename: path.href });
  }
  const client = ctx.DavflareDav.createDavClient(ctx.DavflareLocal.config);
  return { local, sync, read, ctx, client };
}

test("only this profile can opt in to a trial and it bypasses credentials and Chrome Sync", async () => {
  const { ctx, sync, local, read } = profile();
  expect(await ctx.librarySettings()).toMatchObject({ instanceUrl: "local:", toolbarMode: "bookmarks" });
  expect(await ctx.readLibraryConfig()).toEqual(ctx.DavflareLocal.config);
  expect(sync.get).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
  local.get.mockResolvedValue({});
  expect(await ctx.librarySettings()).toMatchObject({ instanceUrl: "", toolbarMode: "drive" });
  sync.get.mockResolvedValue({ instanceUrl: "local:" });
  expect((await ctx.librarySettings()).instanceUrl).toBe("");
  sync.get.mockResolvedValue({ instanceUrl: "webdav+https://dav.example/root/", bookmarkPath: "project" });
  expect(await ctx.readLibraryConfig()).toEqual({
    instanceUrl: "webdav+https://dav.example/root", basePath: "project", username: "me", password: "test",
  });
  expect(read).toHaveBeenCalledWith("webdav+https://dav.example/root");
});

test("trial stores rich metadata in IndexedDB and broadcasts only a revision", async () => {
  const { ctx, client, local } = profile();
  const trial = ctx.DavflareLocal;
  expect(await client.pendingWrite()).toBeNull();
  expect(await trial.readCache()).toBeNull();
  const model = codec.normalizeModel({
    bookmarks: [{ url: "https://example.org/", tags: ["sample"], note: "private", deleted: true }],
    folders: ["Empty"],
  });
  const json = codec.modelToJsonText(model);
  const saved = await client.putBookmarks({ json });
  expect(saved.ok).toBe(true);
  expect(local.set).toHaveBeenCalledWith({ trialRevision: saved.etag });
  expect(await trial.readCache()).toMatchObject({ model, etag: saved.etag });
  expect(await client.getBookmarks({ ifNoneMatch: saved.etag })).toMatchObject({ notModified: true });
  local.set.mockRejectedValue(new Error("quota"));
  expect((await client.putBookmarks({ json, etag: saved.etag })).ok).toBe(true);
});

test("two trial writers cannot replace one another's edits or overwrite snapshots", async () => {
  const { ctx, client } = profile();
  const json = codec.modelToJsonText(codec.emptyModel());
  const other = ctx.DavflareLocal.createClient();
  const writes = await Promise.all([client.putBookmarks({ json }), other.putBookmarks({ json })]);
  expect(writes.filter(row => row.ok)).toHaveLength(1);
  expect(writes).toContainEqual({ ok: false, kind: "conflict" });
  const name = "snapshots/id.html";
  const saved = await client.putFile(name, "original", "text/html", null, { createOnly: true });
  expect((await other.putFile(name, "overwrite", "text/html", saved.etag, { createOnly: true })).kind).toBe("conflict");
  expect((await other.getFile(name)).text).toBe("original");
  await client.deleteFile(name);
  expect((await other.getFile(name)).missing).toBe(true);
});

test("local errors never become an empty library or a network retry", async () => {
  const { client, ctx } = profile();
  expect((await client.putBookmarks({ json: "broken" })).kind).toBe("invalidMetadata");
  await client.putFile("bookmarks.json", "bad data");
  expect((await client.getBookmarks()).kind).toBe("invalidMetadata");
  ctx.indexedDB = undefined;
  expect(await client.getBookmarks()).toEqual({ ok: false, kind: "localStorage" });
  expect(ctx.localStorageError("zh-CN")).toContain("本地");
  expect(ctx.localStorageError("en")).toContain("local");
});
