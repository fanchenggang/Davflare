import { createRequire } from "node:module";
import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import source from "../../../extension/replica.js?raw";
import popup from "../../../extension/popup.js?raw";
import batch from "../../../extension/library/batch.js?raw";
import html from "../../../extension/popup.html?raw";

const load = createRequire(import.meta.url);
const Bookmarks = load("../../../extension/bookmarks.js");
const LibraryTools = load("../../../extension/libraryTools.js");
const DavflareDav = load("../../../extension/dav.js");
const sample = (id: string) => ({ id, url: "https://example.org/" + id, title: id, added: 1700000000123 });
const initial = () => Bookmarks.normalizeModel({ bookmarks: [sample("a"), sample("b")] });

async function setup() {
  let counter = 0;
  const files: Record<string, { body: string; tag: string }> = {};
  const writes: string[] = [];
  const faults = {
    offline: false, partial: false, missing: false, loseResponse: "",
    beforePut: async () => {},
  };
  function replace(key: string, body: string) {
    files[key] = { body, tag: '"' + (++counter) + '"' };
  }
  function external(model: any) {
    const pair = Bookmarks.encodePair(Bookmarks.serializeHtml(model), Bookmarks.modelToJsonText(model));
    replace("html", pair.html);
    replace("json", pair.json);
  }
  external(initial());
  const fetchImpl = vi.fn(async (url: string, req: any) => {
    if (faults.offline) throw Error("offline");
    const key = url.endsWith(".html") ? "html" : "json";
    if (req.method === "PROPFIND") return new Response(null, { status: 207 });
    if (faults.missing && req.method === "GET") return new Response(null, { status: 404 });
    if (req.method === "PUT") {
      await faults.beforePut();
      if (req.headers["If-Match"] !== files[key].tag) return new Response(null, { status: 412 });
      if (key === "json" && faults.partial) return new Response(null, { status: 503 });
      writes.push(key);
      replace(key, req.body);
      if (faults.loseResponse === key) {
        faults.loseResponse = "";
        throw Error("server committed but the connection closed");
      }
      return new Response(null, { status: 204, headers: { etag: files[key].tag } });
    }
    const { body, tag } = files[key];
    if (req.headers["If-None-Match"] === tag) return new Response(null, { status: 304, headers: { etag: tag } });
    return new Response(body, { headers: { etag: tag } });
  });
  const cfg = { instanceUrl: "https://drive.example", basePath: "bookmarks", username: "test",
    recoveryUser: crypto.randomUUID(), fetchImpl };
  const scope = LibraryTools.scope(cfg);
  const event = () => ({ addListener: vi.fn() });
  const chrome = {
    runtime: { id: "test", sendMessage: vi.fn(async () => ({})), onStartup: event(), onMessage: event(), onInstalled: event() },
    alarms: { create: vi.fn(async () => {}), onAlarm: event() },
    storage: { local: { get: vi.fn(async (): Promise<any> => ({})), set: vi.fn(async () => {}) } },
  };
  const readLibraryConfig = vi.fn(async () => cfg);
  const env = { Bookmarks, LibraryTools, DavflareDav, chrome, readLibraryConfig, DavflareLocal: { url: "local:" },
    globalThis: { chrome }, indexedDB: new IDBFactory(), navigator: { locks: { request: (_: string, cb: Function) => cb() } } };
  const open = () => new Function(...Object.keys(env), source + "\nreturn DavflareReplica;")(...Object.values(env));
  const api = open();
  const client = api.client(cfg);
  const read = () => api.read(scope);
  const save = async (model: any, etag?: string) => client.putBookmarks({
    etag: etag ?? (await read()).revision, json: Bookmarks.modelToJsonText(model),
  });
  const sync = () => api.sync(scope, true);
  const remote = () => JSON.parse(files.json.body).bookmarks;
  const seed = await client.getBookmarks();
  expect(seed.ok).toBe(true);
  fetchImpl.mockClear();
  return { env, api, open, read, save, sync, remote, external, files, cfg, chrome, client, scope, faults, writes, fetchImpl };
}

test("popup confirms only a committed local save, even offline, without either WebDAV request", async () => {
  const f = await setup();
  f.faults.offline = true;
  const doc = document.implementation.createHTMLDocument();
  doc.documentElement.innerHTML = html;
  const row = await f.read();
  const env = { ...f.env, document: doc, globalThis: { ...f.env.globalThis, DavflareReplica: f.api },
    Capture: { tags: () => ["dev"] },
    initial: { scope: f.scope, etag: row.revision, ready: true, model: row.model, tab: sample("added"), url: sample("added").url } };
  const run = new Function(...Object.keys(env), popup.replace(/init\(\);\s*$/,
    "Object.assign(state, initial); return saveCurrent;"));
  const done = run(...Object.values(env))({ preventDefault() {} });
  expect(doc.getElementById("saveStatus")!.textContent).not.toContain("Saved locally");
  await done;
  expect(doc.getElementById("saveStatus")!.textContent).toContain("Saved locally");
  const reopened = await f.open().readCache(f.cfg);
  expect(reopened.replica.dirty).toBe(true);
  expect(reopened.model.bookmarks).toContainEqual(expect.objectContaining({ title: "added", tags: ["dev"] }));
  expect(f.fetchImpl).not.toHaveBeenCalled();
});

test("multiple changes share one alarm and a single conditional pair, stale tabs cannot overwrite", async () => {
  const f = await setup();
  const { model, revision } = await f.read();
  model.bookmarks.push(sample("local"));
  expect((await f.save(model)).ok).toBe(true);
  model.bookmarks[0].note = "edited";
  expect(await f.save(model, revision)).toMatchObject({ ok: false, kind: "conflict" });
  expect((await f.save(model)).ok).toBe(true);
  expect(f.chrome.alarms.create).toHaveBeenCalledTimes(2);
  expect(await f.api.sync(f.scope)).toMatchObject({ pending: true });
  expect(f.fetchImpl).not.toHaveBeenCalled();
  expect(await f.sync()).toMatchObject({ ok: true });
  expect(f.writes).toEqual(["html", "json"]);
  expect(f.remote()).toHaveLength(3);
  expect(f.remote()[0].note).toBe("edited");
  expect((await f.read()).dirty).toBe(false);
  expect(Bookmarks.revisionOf(f.files.html.body)).toBe(JSON.parse(f.files.json.body).davflareRevision);
});

test("a concurrent edit on another bookmark survives a 412 and the next sync", async () => {
  const f = await setup();
  const model = initial();
  model.bookmarks[0].note = "mine";
  await f.save(model);
  const theirs = initial();
  theirs.bookmarks[1].note = "theirs";
  f.faults.beforePut = async () => f.external(theirs);
  expect(await f.sync()).toMatchObject({ ok: false, kind: "conflict" });
  expect(f.writes).toEqual([]);
  f.faults.beforePut = async () => {};
  expect((await f.sync()).ok).toBe(true);
  expect(f.remote().map((b: any) => b.note)).toEqual(["mine", "theirs"]);
});

test("an unchanged HTML-only library keeps generated IDs when the server ignores conditional reads", async () => {
  const f = await setup();
  const cfg = { ...f.cfg, basePath: "html-only", fetchImpl: vi.fn(async (url: string, req: any) => {
    const html = url.endsWith(".html");
    if (req.method === "PUT") return new Response(null, { status: 204, headers: { etag: '"uploaded"' } });
    return html ? new Response(Bookmarks.serializeHtml(initial()), { headers: { etag: '"legacy"' } }) :
      new Response(null, { status: 404 });
  }) };
  f.env.readLibraryConfig.mockResolvedValue(cfg);
  const client = f.api.client(cfg);
  const seed = await client.getBookmarks();
  const model = JSON.parse(seed.jsonText);
  model.bookmarks[0].note = "preserve";
  await client.putBookmarks({ etag: seed.etag, json: JSON.stringify(model) });
  expect((await f.api.sync(LibraryTools.scope(cfg), true)).ok).toBe(true);
  const puts = cfg.fetchImpl.mock.calls.filter(([, req]) => req.method === "PUT");
  expect(puts[0][1].headers["If-Match"]).toBe('"legacy"');
  expect(puts[1][1].headers["If-None-Match"]).toBe("*");
  expect(JSON.parse(puts[1][1].body).bookmarks).toEqual(model.bookmarks);
});

test.each(["local", "remote"])("conflicting edit and deletion wait for explicit %s choice", async choice => {
  const f = await setup();
  const model = initial();
  model.bookmarks[0].note = "mine";
  await f.save(model);
  const theirs = initial();
  theirs.bookmarks.shift();
  theirs.bookmarks[0].note = "theirs";
  f.external(theirs);
  expect(await f.sync()).toMatchObject({ kind: "conflict" });
  const { conflict, revision } = await f.read();
  expect(conflict.ids).toEqual(["a"]);
  expect(f.writes).toEqual([]);
  const choices = new Map([["a", choice]]);
  expect(await f.api.resolveConflict(f.scope, "stale", revision, choices)).toBe(false);
  expect(await f.api.resolveConflict(f.scope, conflict.token, revision, choices)).toBe(true);
  expect((await f.sync()).ok).toBe(true);
  expect(f.remote().find((b: any) => b.id === "a")?.note).toBe(choice === "local" ? "mine" : undefined);
  expect(f.remote()[0].note).toBe("theirs");
});

test("edits during a slow upload remain dirty, then survive a metadata failure and worker restart", async () => {
  const f = await setup();
  const model = initial();
  model.bookmarks[0].title = "first";
  await f.save(model);
  f.faults.beforePut = async () => {
    f.faults.beforePut = async () => {};
    model.bookmarks[0].title = "second";
    await f.save(model);
  };
  expect(await f.sync()).toMatchObject({ ok: true, pending: true });
  expect(f.remote()[0].title).toBe("first");
  f.faults.partial = true;
  expect((await f.sync()).ok).toBe(false);
  expect((await f.read()).dirty).toBe(true);
  expect(f.writes).toEqual(["html", "json", "html"]);
  model.bookmarks[0].title = "third";
  await f.save(model);
  f.faults.partial = false;
  expect((await f.open().sync(f.scope, true)).ok).toBe(true);
  expect(f.remote()[0].title).toBe("third");
  expect(f.writes).toEqual(["html", "json", "html", "json", "html", "json"]);
  expect((await f.read()).dirty).toBe(false);
});

test("offline changes remain scoped and the worker checks on restart", async () => {
  const f = await setup();
  const model = initial();
  model.bookmarks.pop();
  await f.save(model);
  f.faults.offline = true;
  expect(await f.sync()).toMatchObject({ kind: "network" });
  expect((await f.read()).dirty).toBe(true);
  const other = { ...f.cfg, username: "other" };
  expect(await f.api.readCache(other)).toBeUndefined();
  f.env.readLibraryConfig.mockResolvedValueOnce(other);
  expect(await f.sync()).toMatchObject({ kind: "accountChanged" });
  f.api.start();
  await f.chrome.runtime.onStartup.addListener.mock.calls[0][0]();
  expect(f.chrome.alarms.create).toHaveBeenCalledWith("davflare.bookmarks.periodic", { periodInMinutes: 30 });
  f.faults.offline = false;
  expect((await f.sync()).ok).toBe(true);
  expect(f.remote()).toHaveLength(1);
});

test("a matching versioned cache opens offline and the worker alarm flushes the local edit", async () => {
  const f = await setup();
  const migrated = { ...f.cfg, basePath: "migrated" };
  const scope = LibraryTools.scope(migrated);
  const { model, remote } = await f.read();
  f.chrome.storage.local.get.mockResolvedValue({ bookmarksCache: { model, scope, ...remote } });
  const client = f.api.client(migrated);
  const loaded = await client.getBookmarks();
  expect(loaded.replica.syncedAt).toBe(0);
  expect(f.fetchImpl).not.toHaveBeenCalled();
  model.bookmarks[0].title = "cached";
  await client.putBookmarks({ json: JSON.stringify(model), etag: loaded.etag });
  f.env.readLibraryConfig.mockResolvedValue(migrated);
  f.api.start();
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31_000);
  try {
    f.chrome.alarms.onAlarm.addListener.mock.calls[0][0]({ name: "davflare.bookmarks.flush" });
    await vi.waitFor(() => expect(f.remote()[0].title).toBe("cached"));
    expect((await f.api.read(scope)).dirty).toBe(false);
  } finally { now.mockRestore(); }
});

test("review requires a choice and cancel leaves the conflict intact", async () => {
  const f = await setup();
  const mine = initial(), theirs = initial();
  mine.bookmarks[0].note = "local note";
  theirs.bookmarks[0].note = "server note";
  await f.save(mine);
  f.external(theirs);
  await f.sync();
  const row = await f.read();
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = '<span id="syncInfo"></span><div id="replicaStatus"></div>';
  const create = doc.createElement.bind(doc);
  doc.createElement = ((name: string) => {
    const el = create(name);
    if (name === "dialog") Object.assign(el, { showModal() {}, close() { el.remove(); } });
    return el;
  }) as typeof doc.createElement;
  const showIn = vi.fn();
  const env = { document: doc, DavflareReplica: f.api, showIn, lang: "zh", t: { cancel: "取消" },
    $: (id: string) => doc.getElementById(id),
    state: { scope: f.scope, etag: row.revision, replica: f.api.status(row) } };
  new Function(...Object.keys(env), batch + "\nrenderSyncInfo();")(...Object.values(env));
  await showIn.mock.calls[0][3]();
  expect(doc.body.textContent).toContain("local note");
  expect(doc.body.textContent).toContain("server note");
  const confirm = doc.querySelector<HTMLButtonElement>(".primary")!;
  expect(confirm.disabled).toBe(true);
  doc.querySelector<HTMLInputElement>("input")!.click();
  expect(confirm.disabled).toBe(false);
  doc.querySelector<HTMLButtonElement>(".ghost")!.click();
  expect((await f.read()).conflict.token).toBe(row.conflict.token);
  expect(f.writes).toEqual([]);
});

test("two simultaneous writes with the same local revision have one durable winner", async () => {
  const f = await setup();
  const { revision } = await f.read();
  const edits = ["alpha", "beta"].map(note => {
    const model = initial();
    model.bookmarks[0].note = note;
    return model;
  });
  const results = await Promise.all(edits.map(model => f.save(model, revision)));
  const winner = results.findIndex(r => r.ok);
  expect(winner).toBeGreaterThanOrEqual(0);
  expect(results[1 - winner]).toMatchObject({ ok: false, kind: "conflict" });
  const stored = await f.open().read(f.scope);
  expect(stored.model).toEqual(edits[winner]);
  expect(stored.revision).toBe(results[winner].etag);
  expect(f.chrome.alarms.create).toHaveBeenCalledOnce();
  expect(f.fetchImpl).not.toHaveBeenCalled();
});

test("a failed IndexedDB write must not acknowledge, publish or schedule a save", async () => {
  const f = await setup();
  const before = await f.read();
  const model = initial();
  model.bookmarks.push(sample("cannot-save"));
  f.chrome.storage.local.set.mockClear();
  vi.spyOn(f.env.indexedDB, "open").mockImplementationOnce(() => {
    throw new DOMException("storage unavailable", "QuotaExceededError");
  });
  await expect(f.save(model, before.revision)).resolves.toEqual({ ok: false, kind: "localStorage" });
  expect(await f.read()).toEqual(before);
  expect(f.chrome.storage.local.set).not.toHaveBeenCalled();
  expect(f.chrome.alarms.create).not.toHaveBeenCalled();
  expect(f.fetchImpl).not.toHaveBeenCalled();
});

test("a late alarm from a previous save cannot bypass a newer debounce or retry delay", async () => {
  const f = await setup();
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    const model = initial();
    model.bookmarks[0].note = "first";
    await f.save(model);
    clock.mockReturnValue(now + 25_000);
    model.bookmarks[0].note = "last";
    await f.save(model);
    clock.mockReturnValue(now + 30_001);
    expect((await f.api.sync(f.scope)).pending).toBe(true);
    expect(f.fetchImpl).not.toHaveBeenCalled();
    clock.mockReturnValue(now + 55_001);
    f.faults.offline = true;
    expect((await f.api.sync(f.scope)).kind).toBe("network");
    f.fetchImpl.mockClear();
    f.faults.offline = false;
    clock.mockReturnValue(now + 175_000);
    expect((await f.open().sync(f.scope)).pending).toBe(true);
    expect(f.fetchImpl).not.toHaveBeenCalled();
    clock.mockReturnValue(now + 175_002);
    expect((await f.open().sync(f.scope)).ok).toBe(true);
    expect(f.remote()[0].note).toBe("last");
    expect(f.writes).toEqual(["html", "json"]);
  } finally { clock.mockRestore(); }
});

test.each(["html", "json"])("lost %s response after commit is repaired once across restart", async key => {
  const f = await setup();
  const model = initial();
  model.bookmarks[0].note = "persist after restart";
  await f.save(model);
  f.faults.loseResponse = key;
  expect((await f.sync()).ok).toBe(false);
  const interrupted = await f.read();
  expect(interrupted.dirty).toBe(true);
  expect(interrupted.intent.revision).toBe(Bookmarks.revisionOf(f.files.html.body));
  expect((await f.open().sync(f.scope, true)).ok).toBe(true);
  expect(f.writes).toEqual(["html", "json"]);
  expect(f.remote()[0].note).toBe("persist after restart");
  expect(await f.read()).toMatchObject({ dirty: false, intent: null, error: null });
  expect(await f.client.pendingWrite()).toBeNull();
  expect(f.files.json.body).toBe(interrupted.intent.json);
});

test("remote deletion cannot erase local history or recreate a deleted library", async () => {
  const f = await setup();
  const model = initial();
  model.bookmarks[1].note = "unsynced";
  await f.save(model);
  const before = await f.read();
  f.faults.missing = true;
  await expect(f.sync()).resolves.toEqual({ ok: false, kind: "missingLibrary" });
  const restored = await f.open().read(f.scope);
  expect(restored).toMatchObject({ model, base: before.base, revision: before.revision, dirty: true });
  expect(f.writes).toEqual([]);
});

test("a choice from an open conflict dialog cannot discard a later local change", async () => {
  const f = await setup();
  const ours = initial(), theirs = initial();
  ours.bookmarks[0].note = "mine";
  theirs.bookmarks[0].note = "theirs";
  f.external(theirs);
  await f.save(ours);
  await f.sync();
  const stale = await f.read();
  ours.bookmarks[1].note = "another tab";
  await f.save(ours);
  const choose = new Map([["a", "remote"]]);
  expect(await f.api.resolveConflict(f.scope, stale.conflict.token, stale.revision, choose)).toBe(false);
  const latest = await f.read();
  expect(latest.conflict.incoming).toEqual(theirs);
  expect(latest.model).toEqual(ours);
  expect(f.writes).toEqual([]);
  expect(await f.api.resolveConflict(f.scope, latest.conflict.token, latest.revision, choose)).toBe(true);
  expect((await f.sync()).ok).toBe(true);
  expect(f.remote().map((b: any) => b.note)).toEqual(["theirs", "another tab"]);
});

test("recheck the server after conflict review even if the user chose local", async () => {
  const f = await setup();
  const ours = initial(), theirs = initial();
  ours.bookmarks[0].note = "mine";
  theirs.bookmarks[0].note = "first";
  await f.save(ours);
  f.external(theirs);
  expect((await f.sync()).kind).toBe("conflict");
  const stale = await f.read();
  theirs.bookmarks[0].note = "second";
  f.external(theirs);
  expect(await f.api.resolveConflict(f.scope, stale.conflict.token, stale.revision, new Map([["a","local"]]))).toBe(true);
  expect((await f.sync()).kind).toBe("conflict");
  const next = await f.read();
  expect(next.conflict.token).not.toBe(stale.conflict.token);
  expect(next.conflict.incoming.bookmarks[0].note).toBe("second");
  expect(next.model.bookmarks[0].note).toBe("mine");
  expect(f.writes).toEqual([]);
});

test("a switch to a different bookmark path before upload preserves the original pending change", async () => {
  const f = await setup();
  const model = initial();
  model.bookmarks.push(sample("local-only"));
  await f.save(model);
  const other = { ...f.cfg, basePath: "other" };
  f.env.readLibraryConfig.mockResolvedValueOnce(f.cfg).mockResolvedValueOnce(other);
  expect((await f.sync()).kind).toBe("accountChanged");
  expect(await f.api.readCache(other)).toBeUndefined();
  expect((await f.read()).dirty).toBe(true);
  expect(f.writes).toEqual([]);
  expect((await f.sync()).ok).toBe(true);
  expect(f.remote().map((b: any) => b.id)).toEqual(["a", "b", "local-only"]);
});
