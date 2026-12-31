import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { vi } from "vitest";
import worker from "../../../worker";
import { fileIndexStatus, storageStatus, withStorageQuota } from "../../../functions/_storage";
import { InMemoryBucket, basicAuthHeader } from "../testInMemoryBucket";

const runtime = new Miniflare(
  convertV4MiniflareOptions({
    host: "127.0.0.1",
    port: 0,
    modules: true,
    script: "export default { fetch(){return new Response()} }",
    d1Databases: ["search", "writes", "offline", "rebuild", "plain", "aliases", "abandoned"],
    compatibilityDate: "2024-06-20",
  }),
);
afterAll(() => runtime.dispose());
async function drive(binding: string) {
  const raw = new InMemoryBucket();
  const db = (await runtime.getD1Database(binding)) as unknown as D1Database;
  const env = {
    BUCKET: raw.asBucket(),
    FILE_INDEX: db as D1Database | undefined,
    FILE_INDEX_HOST: "",
    WEBDAV_USERNAME: "owner",
    WEBDAV_PASSWORD: "test",
    ASSETS: {} as Fetcher,
  };
  const send = (path: string, method = "GET", body?: string, auth = true) =>
    worker.fetch(
      new Request("https://drive.test" + path, {
        method,
        body,
        headers: {
          ...(auth ? { Authorization: basicAuthHeader("owner", "test") } : {}),
          ...(body ? { "Content-Length": String(new TextEncoder().encode(body).length) } : {}),
        },
      }),
      env,
    );
  const json = async (path: string, method?: string, body?: string) => {
    const res = await send(path, method, body);
    expect(res.status).toBe(200);
    return JSON.parse(await res.text());
  };
  const ready = async () => {
    for (let step = 0; step < 15; step++) {
      const status = await fileIndexStatus(env);
      if (status?.phase === "ready") return status.generation!;
      expect(status?.phase).not.toBe("unavailable");
    }
    throw Error("build never finished");
  };
  return { env, raw, db, send, json, ready };
}

test("D1 schema, substring and exact search, direct children and catalog use the index without R2 listing", async () => {
  const { raw, json, send } = await drive("search");
  raw.seed([
    {
      key: "Docs/中文报告.TXT",
      body: "ok",
      contentType: "text/plain",
      customMetadata: { thumbnail: "a" },
    },
    { key: "Docs/sub/notes", body: "notes" },
    { key: "Docs/sub/second" },
    { key: 'Docs/50%_"a.txt' },
    { key: "Docs/empty", contentType: "application/x-directory" },
    { key: "_$flaredrive$/trash/中文报告", body: "abc" },
    { key: "_$flaredrive$/img/image", body: "ab" },
    { key: "_$flaredrive$/secret", body: "a" },
  ]);
  expect((await send("/api/storage", "PATCH", '{"action":"rebuildIndex"}', false)).status).toBe(401);
  expect((await json("/api/storage")).fileIndex).toEqual({ phase: "ready", scanned: 8 });
  const list = vi.spyOn(raw, "list");
  const found = await json("/api/search?q=中文报&prefix=Docs/");
  expect(found.items).toMatchObject([
    { key: "Docs/中文报告.TXT", contentType: "text/plain", thumbnail: "a" },
  ]);
  expect((await json("/api/search?q=中文报告.txt&match=name")).items).toEqual(found.items);
  expect((await json("/api/search?q=中文")).items).toEqual(found.items);
  expect((await json("/api/search?q=docs%2Fsub")).items).toHaveLength(2);
  expect((await json("/api/search?q=" + encodeURIComponent('%_"a'))).items).toHaveLength(1);
  expect((await json("/api/search?q=secret")).items).toEqual([]);
  expect((await json("/api/search?q=txt&prefix=docs/")).items).toEqual([]);
  expect(
    await json(
      "/api/counts",
      "POST",
      JSON.stringify({ paths: ["Docs", "Docs/sub", "absent", "_$flaredrive$"] }),
    ),
  ).toEqual({ counts: { Docs: 4, "Docs/sub": 2, absent: 0 } });
  const catalog = await json("/api/catalog");
  expect(catalog.items).toHaveLength(5);
  expect(catalog.items.find((item: { key: string }) => item.key === "Docs/empty").isDir).toBe(true);
  expect(catalog.totals).toEqual({ trash: 3, images: 2, internal: 1 });
  expect(list).not.toHaveBeenCalled();
});

test("WebDAV writes, conditional PUTs, multipart completion and bulk deletion maintain searchable rows", async () => {
  const { env, db, ready, send, json, raw } = await drive("writes");
  await ready();
  expect((await send("/webdav/trip.txt", "PUT", "first")).ok).toBe(true);
  const list = vi.spyOn(raw, "list");
  expect((await json("/api/search?q=trip")).items).toMatchObject([{ size: 5 }]);
  const bucket = withStorageQuota(
    env.BUCKET,
    new Request("https://drive.test"),
    undefined,
    undefined,
    undefined,
    db,
  ).bucket;
  expect(await bucket.put("trip.txt", "no", { onlyIf: { etagMatches: "absent" } })).toBeNull();
  await bucket.put("trip.txt", "second");
  const upload = await bucket.createMultipartUpload("trip.mp4");
  const part = await upload.uploadPart(1, "video");
  expect((await json("/api/search?q=trip")).items).toMatchObject([{ key: "trip.txt", size: 6 }]);
  await bucket.resumeMultipartUpload("trip.mp4", upload.uploadId).complete([part]);
  const page = await json("/api/search?q=trip&limit=1");
  expect(page.items[0].key).toBe("trip.mp4");
  expect(page.hasMore).toBe(true);
  expect(
    (await json("/api/search?q=trip&cursor=" + encodeURIComponent(page.nextCursor))).items[0].key,
  ).toBe("trip.txt");
  await bucket.delete(["trip.txt", "trip.mp4"]);
  expect((await json("/api/search?q=trip")).items).toEqual([]);
  expect(list).not.toHaveBeenCalled();
});

test("unavailable or detached D1 never fails a write or resurrects stale search results", async () => {
  const { env, raw, db, ready, send, json } = await drive("offline");
  raw.seed([{ key: "old.txt", body: "a" }, { key: "second.txt" }]);
  await ready();
  const first = await json("/api/search?q=txt&limit=1");
  env.FILE_INDEX = {
    prepare() {
      throw Error("D1 offline");
    },
  } as unknown as D1Database;
  expect((await json("/api/storage")).fileIndex.phase).toBe("unavailable");
  expect(
    (await json("/api/search?q=txt&cursor=" + encodeURIComponent(first.nextCursor))).items.map(
      (i: { key: string }) => i.key,
    ),
  ).toEqual(["second.txt"]);
  expect((await send("/webdav/old.txt", "PUT", "changed")).ok).toBe(true);
  env.FILE_INDEX = db;
  await ready();
  expect((await json("/api/search?q=old")).items[0].size).toBe(7);
  env.FILE_INDEX = undefined;
  expect(await json("/api/storage")).not.toHaveProperty("fileIndex");
  expect((await send("/api/storage", "PATCH", '{"action":"rebuildIndex"}')).status).toBe(400);
  expect((await send("/webdav/after.txt", "PUT", "ok")).ok).toBe(true);
  env.FILE_INDEX = db;
  await ready();
  expect((await json("/api/search?q=after")).items).toHaveLength(1);
  await env.BUCKET.delete("old.txt"); // bypass the drive
  expect((await json("/api/storage", "PATCH", '{"action":"rebuildIndex"}')).fileIndex.phase).toBe(
    "ready",
  );
  expect((await json("/api/search?q=old")).items).toHaveLength(0);
});

test("resumes bounded batches, serves R2 during rebuild and discards a listing raced by a write", async () => {
  const { raw, env, db, ready, json } = await drive("rebuild");
  raw.seed(Array.from({ length: 610 }, (_, i) => ({ key: "a/file-" + i, body: "x" })));
  raw.seed([{ key: "_$flaredrive$/trash/test", body: "abc" }]);
  await storageStatus(env.BUCKET);
  const list = raw.list.bind(raw);
  const bucket = withStorageQuota(
    env.BUCKET,
    new Request("https://drive.test"),
    undefined,
    undefined,
    undefined,
    db,
  ).bucket;
  vi.spyOn(raw, "list").mockImplementationOnce(async (options) => {
    const snapshot = await list(options);
    await bucket.delete("a/file-1");
    await bucket.put("a/file-10", "longer");
    return snapshot;
  });
  expect((await json("/api/storage")).fileIndex).toEqual({ phase: "building", scanned: 0 });
  expect((await json("/api/search?q=file-609")).items[0].key).toBe("a/file-609");
  await ready();
  const spy = vi.spyOn(raw, "list").mockClear();
  expect((await json("/api/search?q=file-1&match=name")).items).toEqual([]);
  expect((await json("/api/search?q=file-10&match=name")).items[0].size).toBe(6);
  const first = await json("/api/catalog");
  expect(first.items).toHaveLength(500);
  const path = "/api/catalog?cursor=" + encodeURIComponent(first.cursor);
  const second = await json(path);
  expect(second.items).toHaveLength(109);
  expect(first.totals.trash + second.totals.trash).toBe(3);
  expect(spy).not.toHaveBeenCalled();
  env.FILE_INDEX = undefined;
  expect(await json(path)).toEqual(second);
  env.FILE_INDEX = db;
  expect((await json("/api/storage", "PATCH", '{"action":"rebuildIndex"}')).fileIndex.phase).toBe(
    "clearing",
  );
  await ready();
  expect((await json("/api/counts", "POST", '{"paths":["a"]}')).counts.a).toBe(609);
});

test("a never-bound drive keeps the original ledger and scan cursors, including through an upgrade", async () => {
  const { env, raw, db, json, ready } = await drive("plain");
  env.FILE_INDEX = undefined;
  raw.seed(Array.from({ length: 120 }, (_, i) => ({ key: "file" + i })));
  expect(await json("/api/storage")).not.toHaveProperty("fileIndex");
  const bucket = withStorageQuota(env.BUCKET, new Request("https://drive.test")).bucket;
  await bucket.put("new", "abc");
  const state = await (await env.BUCKET.get("_$flaredrive$/storage.json"))!.json();
  expect(state).not.toHaveProperty("indexGeneration");
  const first = await json("/api/search?q=file&prefix=file&limit=1");
  expect(first.items).toHaveLength(100);
  env.FILE_INDEX = db;
  await ready();
  const last = await json("/api/search?q=file&prefix=file&limit=1&cursor=" + encodeURIComponent(first.nextCursor));
  expect(last.items).toHaveLength(20);
  expect(last.hasMore).toBe(false);
  expect(new Set([...first.items, ...last.items].map((item) => item.key)).size).toBe(120);
});

test("host-scoped queries use R2 on aliases, while shared writes still update the drive index", async () => {
  const { raw, env, json, send } = await drive("aliases");
  raw.seed([{ key: "docs/start.txt", body: "a" }]);
  env.FILE_INDEX_HOST = "DRIVE.test";
  expect((await json("/api/storage")).fileIndex.phase).toBe("ready");
  const alias = (path: string, method = "GET", body?: string) =>
    worker.fetch(
      new Request("https://other.drive.test" + path, {
        method, body,
        headers: {
          Authorization: basicAuthHeader("owner", "test"),
          "X-Forwarded-Host": "drive.test",
          ...(body ? { "Content-Length": String(body.length) } : {}),
        },
      }),
      env,
    );
  expect(await (await alias("/api/storage")).json()).not.toHaveProperty("fileIndex");
  expect((await alias("/api/storage", "PATCH", '{"action":"rebuildIndex"}')).status).toBe(400);
  const list = vi.spyOn(raw, "list");
  for (const path of ["/api/catalog", "/api/search?q=start", "/api/counts"]) {
    list.mockClear();
    const response = path.endsWith("counts")
      ? await alias(path, "POST", '{"paths":["docs"]}')
      : await alias(path);
    expect(response.status).toBe(200);
    expect(list).toHaveBeenCalled();
  }
  expect((await alias("/webdav/docs/shared.txt", "PUT", "ok")).ok).toBe(true);
  list.mockClear();
  expect((await json("/api/search?q=shared")).items).toMatchObject([{ key: "docs/shared.txt" }]);
  expect(list).not.toHaveBeenCalled();
  env.FILE_INDEX = undefined;
  expect((await send("/api/storage")).status).toBe(200);
  expect((await json("/api/search?q=shared")).items).toHaveLength(1);
  expect(list).toHaveBeenCalled();
});

test("old zero-byte reservations are verified without releasing locks, uploads or quota", async () => {
  const { env, raw, json } = await drive("abandoned");
  const key = "_$flaredrive$/storage.json";
  raw.seed([{ key: "locked.txt", body: "first" }]);
  await storageStatus(env.BUCKET);
  const old = { keys: ["object:locked.txt"], bytes: 0, startedAt: new Date(Date.now() - 2 * 86400000).toISOString() };
  const uploads = { existing: { key: "video.mp4", parts: { 1: { size: 42, etag: "part" } } } };
  const ledger = async () => (await env.BUCKET.get(key))!.json<Record<string, unknown>>();
  const initial = await ledger();
  const seed = async (entry: object) =>
    env.BUCKET.put(key, JSON.stringify({ ...initial, uploads, pending: { previous: entry } }));
  for (const entry of [
    { ...old, startedAt: new Date().toISOString() },
    { ...old, startedAt: "unknown" },
    { ...old, bytes: 1 },
    { ...old, failed: true },
    { ...old, keys: ["upload:existing"] },
  ]) {
    await seed(entry);
    expect((await json("/api/storage")).fileIndex.phase).toBe("busy");
  }
  await seed(old);
  expect((await json("/api/storage")).fileIndex.phase).toBe("ready");
  const list = vi.spyOn(raw, "list");
  expect((await json("/api/search?q=locked")).items[0].size).toBe(5);
  expect(list).not.toHaveBeenCalled();
  const bucket = withStorageQuota(env.BUCKET, new Request("https://drive.test")).bucket;
  await expect(bucket.put("locked.txt", "blocked")).rejects.toThrow(/pending write/);
  await env.BUCKET.put("locked.txt", "late write");
  expect((await json("/api/search?q=locked")).items[0].size).toBe(10);
  expect(list).toHaveBeenCalled();
  expect((await json("/api/storage")).fileIndex.phase).toBe("ready");
  await env.BUCKET.delete("locked.txt");
  expect((await json("/api/search?q=locked")).items).toEqual([]);
  expect((await json("/api/storage")).fileIndex.phase).toBe("ready");
  expect(await ledger()).toMatchObject({ usedBytes: initial.usedBytes, uploads, pending: { previous: old } });
});
