import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { vi } from "vitest";
import indexedWorker, { reconcile, syncEvents } from "../../../worker/indexed";
import { fileIndexStatus, STORAGE_KEY, withStorageQuota } from "../../../functions/_storage";
import { searchIndex } from "../../../functions/_fileIndex";
import { basicAuthHeader, InMemoryBucket } from "../testInMemoryBucket";
import drive from "../../../worker";

const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: "127.0.0.1",
    port: 0,
    modules: true,
    script: "export default {fetch(){return new Response()}}",
    compatibilityDate: "2024-06-20",
    d1Databases: ["queue", "cron", "raced", "busy", "http", "scheduled", "fallback", "reserved", "markers"],
  }),
);
afterAll(() => mf.dispose());
const file = "team/你好 + %20.txt";
function messages(key = file, action = "PutObject", bucket = "shared") {
  return {
    messages: [{ body: { bucket, action, object: { key } } }],
    retryAll: vi.fn(),
  } as unknown as MessageBatch;
}
async function create(name: string) {
  const raw = new InMemoryBucket();
  const db = (await mf.getD1Database(name)) as unknown as D1Database;
  const env = {
    BUCKET: raw.asBucket(),
    FILE_INDEX: db,
    FILE_INDEX_SYNC_BUCKET: "shared",
    FILE_INDEX_HOST: "drive.example",
    SITES_HOST: "sites.example",
    WEBDAV_USERNAME: "user",
    WEBDAV_PASSWORD: "pw",
    ASSETS: { fetch: () => new Response("UI") } as unknown as Fetcher,
  };
  const ready = await fileIndexStatus(env);
  expect(ready?.phase).toBe("ready");
  const find = async (q = "你好") =>
    (await searchIndex({ db, generation: ready!.generation! }, q, false, "", "", 500)).items;
  return { env, raw, db, find };
}

it("handles external uploads, overwrites, duplicate and late deletes, and never touches the ledger", async () => {
  const { env, raw, find } = await create("queue");
  const ledger = (await raw.head(STORAGE_KEY))!.etag;
  await raw.put(file, "first");
  const batch = messages();
  const head = vi.spyOn(raw, "head");
  await syncEvents({ ...batch, messages: [...batch.messages, ...batch.messages] }, env);
  expect(head).toHaveBeenCalledTimes(1);
  expect(await find()).toMatchObject([{ key: file, size: 5 }]);
  await raw.put(file, "second");
  await syncEvents(messages(file, "CompleteMultipartUpload"), env);
  expect(await find()).toMatchObject([{ size: 6 }]);
  await raw.delete(file);
  await syncEvents(messages(file, "DeleteObject"), env);
  expect(await find()).toEqual([]);
  await raw.put(file, "recreated");
  await syncEvents(messages(file, "LifecycleDeletion"), env);
  expect(await find()).toMatchObject([{ size: 9 }]);
  expect((await raw.head(STORAGE_KEY))!.etag).toBe(ledger);
});

it("reconciles disjoint ranges and missed events across pages with UTF8 ordering", async () => {
  const { env, raw, db, find } = await create("cron");
  const keys = Array.from({ length: 310 }, (_, i) => "file-" + String(i).padStart(3, "0"));
  raw.seed(keys.map((key) => ({ key })));
  for (let i = 0; i < 3; i++) expect(await reconcile(env)).toBe(true);
  expect((await find("file-")).length).toBe(310);
  await raw.delete(keys);
  raw.seed([
    { key: "file-文件" },
    { key: "file-😀" },
    { key: "file-\uE000" },
    { key: "_$flaredrive$/trash/file-a" },
  ]);
  const head = vi.spyOn(raw, "head");
  for (let i = 0; i < Math.ceil(keys.length / 20); i++) {
    head.mockClear();
    expect(await reconcile(env)).toBe(true);
    expect(head.mock.calls.length).toBeLessThanOrEqual(20);
  }
  expect((await find("file-")).map((x) => x.key)).toEqual(["file-文件", "file-\uE000", "file-😀"]);
  expect(await db.prepare("SELECT count(*) FROM df_files").first("count(*)")).toBe(4);
  await raw.put("file-😀", "edited");
  await reconcile(env);
  expect(await find("😀")).toMatchObject([{ size: 6 }]);
  expect(await db.prepare("SELECT after_key FROM df_sync").first("after_key")).toBe("");
});

it("keeps parent markers when R2 lists their children first across a page boundary", async () => {
  const { env, raw, find, db } = await create("markers");
  const markers = ["docs", "docs/team"];
  for (const key of markers) {
    await raw.put(key, "", { httpMetadata: { contentType: "application/x-directory" } });
    await syncEvents(messages(key), env);
  }
  const children = Array.from({ length: 205 }, (_, i) => "docs/team/" + String(i).padStart(3, "0"));
  raw.seed(children.map(key => ({ key })));
  const list = raw.list.bind(raw);
  vi.spyOn(raw, "list").mockImplementationOnce(async options => {
    const result = await list({ ...options, startAfter: "docs/team" });
    expect(result.truncated).toBe(true);
    return result;
  });
  expect(await reconcile(env)).toBe(true);
  expect(await db.prepare("SELECT count(*) FROM df_files WHERE isDir=1").first("count(*)")).toBe(2);
  expect(await reconcile(env)).toBe(true);
  expect(await find("docs")).toHaveLength(207);
  await raw.delete(markers);
  // A failed metadata lookup must leave both the index and the scan cursor intact.
  vi.spyOn(raw, "head").mockRejectedValueOnce(new Error("R2 unavailable"));
  await expect(reconcile(env)).rejects.toThrow("R2 unavailable");
  expect(await db.prepare("SELECT after_key FROM df_sync").first("after_key")).toBe("");
  expect(await db.prepare("SELECT count(*) FROM df_files WHERE isDir=1").first("count(*)")).toBe(2);
  expect(await reconcile(env)).toBe(true);
  expect(await db.prepare("SELECT count(*) FROM df_files WHERE isDir=1").first("count(*)")).toBe(0);
});

it("discards stale notifications and listing snapshots when a concurrent write wins", async () => {
  const { env, raw, db, find } = await create("raced");
  const bucket = withStorageQuota(
    env.BUCKET,
    new Request("https://drive.example"),
    undefined,
    undefined,
    undefined,
    db,
  ).bucket;
  await raw.put(file, "short");
  const head = raw.head.bind(raw);
  vi.spyOn(raw, "head").mockImplementationOnce(async (key) => {
    const old = await head(key);
    await bucket.put(file, "newer version");
    return old;
  });
  const batch = messages();
  await syncEvents(batch, env);
  expect(batch.retryAll).toHaveBeenCalled();
  expect(await find()).toMatchObject([{ size: 13 }]);
  const list = raw.list.bind(raw);
  vi.spyOn(raw, "list").mockImplementationOnce(async (options) => {
    const result = await list(options);
    await bucket.delete(file);
    return result;
  });
  expect(await reconcile(env)).toBe(false);
  expect(await find()).toEqual([]);
});

it("is inert without D1, rejects other buckets and defers during rebuild", async () => {
  const { env, raw, db } = await create("busy");
  const reads = vi.spyOn(raw, "get");
  await syncEvents(messages(), { ...env, FILE_INDEX: undefined });
  await reconcile({ ...env, FILE_INDEX: undefined });
  await syncEvents(messages(STORAGE_KEY), env);
  await syncEvents(messages(file, "PutObject", "foreign"), env);
  await syncEvents(messages(file, "bogus"), env);
  expect(reads).not.toHaveBeenCalled();
  await db.prepare("UPDATE df_state SET phase='clearing'").run();
  const batch = messages();
  await syncEvents(batch, env);
  expect(batch.retryAll).toHaveBeenCalled();
  expect(await reconcile(env)).toBeUndefined();
});

it("supports separate deployments and isolates the publication origin", async () => {
  const { env } = await create("http");
  const headers = { Authorization: basicAuthHeader("user", "pw"), "Content-Length": "3" };
  const path = "/webdav/shared.txt";
  const put = await drive.fetch(
    new Request("https://alias.example" + path, { method: "PUT", headers, body: "abc" }),
    env,
  );
  expect(put.ok).toBe(true);
  const request = (host: string, uri: string) =>
    indexedWorker.fetch(
      new Request("https://" + host + uri, { headers: { Authorization: headers.Authorization } }),
      env,
    );
  expect(await (await request("drive.example", "/api/search?q=shared")).json()).toMatchObject({
    items: [{ key: "shared.txt" }],
  });
  expect((await request("sites.example", "/api/storage")).status).toBe(404);
  expect((await request("foreign.example", "/api/storage")).status).toBe(404);
  expect((await request("drive.example", "/api/storage")).status).toBe(200);
});

it("repairs missed events without a queue and preserves unrelated scheduled actions", async () => {
  const { env, raw, find } = await create("scheduled");
  const cron = "*/5 * * * *";
  const config = { ...env, FILE_INDEX_SYNC_CRON: cron };
  const event = { cron, scheduledTime: Date.now(), noRetry: vi.fn() };
  const actions = vi.spyOn(drive, "scheduled").mockResolvedValue(undefined);
  try {
    await raw.put(file, "cron only");
    await indexedWorker.scheduled(event, config);
    expect(await find()).toMatchObject([{ key: file, size: 9 }]);
    expect(actions).not.toHaveBeenCalled();
    await indexedWorker.scheduled({ ...event, cron: "0 * * * *" }, config);
    await indexedWorker.scheduled(event, env);
    expect(actions).toHaveBeenCalledTimes(2);
  } finally {
    actions.mockRestore();
  }
});

it("serves WebDAV and search on R2 alone and rebuilds after an unindexed alias writes", async () => {
  const { env, raw } = await create("fallback");
  const pure = { ...env, FILE_INDEX: undefined, FILE_INDEX_SYNC_BUCKET: undefined };
  const auth = { Authorization: basicAuthHeader("user", "pw") };
  const put = await indexedWorker.fetch(
    new Request("https://drive.example/webdav/fallback.txt", {
      method: "PUT", headers: { ...auth, "Content-Length": "3" }, body: "abc",
    }), pure,
  );
  expect(put.ok).toBe(true);
  const search = () => new Request("https://drive.example/api/search?q=fallback", { headers: auth });
  expect(await (await indexedWorker.fetch(search(), pure)).json()).toMatchObject({
    items: [{ key: "fallback.txt" }],
  });
  const list = vi.spyOn(raw, "list");
  await reconcile(env);
  expect(list).not.toHaveBeenCalled();
  expect((await fileIndexStatus(env))?.phase).toBe("ready");
  list.mockClear();
  expect(await (await drive.fetch(search(), env)).json()).toMatchObject({
    items: [{ key: "fallback.txt" }],
  });
  expect(list).not.toHaveBeenCalled();
});

it("defers live writes and can sync unrelated changes past an old zero-byte reservation", async () => {
  const { env, raw, find } = await create("reserved");
  const state = await (await env.BUCKET.get(STORAGE_KEY))!.json<Record<string, unknown>>();
  const reserve = async (age: number) => {
    const startedAt = new Date(Date.now() - age).toISOString();
    const pending = { old: { keys: ["object:locked.txt"], bytes: 0, startedAt } };
    await raw.put(STORAGE_KEY, JSON.stringify({ ...state, pending }));
  };
  await raw.put(file, "external");
  await reserve(0);
  const batch = messages();
  await syncEvents(batch, env);
  expect(batch.retryAll).toHaveBeenCalled();
  expect(await reconcile(env)).toBeUndefined();
  expect(await find()).toEqual([]);
  await reserve(2 * 86400000);
  const ledger = (await raw.head(STORAGE_KEY))!.etag;
  await syncEvents(messages(), env);
  expect(await find()).toMatchObject([{ key: file, size: 8 }]);
  expect((await raw.head(STORAGE_KEY))!.etag).toBe(ledger);
});
