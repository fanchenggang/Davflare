import { vi } from "vitest";
import { STORAGE_KEY, setStorageLimit, storageStatus, recountStorage, withStorageQuota, storageContext } from "../../../functions/_storage";
import { onRequest as storageApi } from "../../../functions/api/storage";
import { onRequest as middleware } from "../../../functions/_middleware";
import { InMemoryBucket, basicAuthHeader, makeContext } from "../testInMemoryBucket";

function quota(bucket: InMemoryBucket) { return withStorageQuota(bucket.asBucket(), new Request("https://drive.test/api/upload")).bucket; }

test("counts existing objects, internal files and trash; supports unlimited and exact size overwrites", async () => {
  const raw = new InMemoryBucket();
  raw.seed([{ key: "file", body: "12345" }, { key: "_$flaredrive$/trash/file", body: "123" }]);
  const bucket = quota(raw);
  expect((await storageStatus(bucket)).usedBytes).toBe(8);
  await setStorageLimit(bucket, 10);
  await bucket.put("file", "abcde");
  await bucket.put("second", "12");
  await expect(bucket.put("third", "x")).rejects.toMatchObject({ status: 507 });
  expect(raw.has("third")).toBe(false);
  expect((await storageStatus(bucket)).reservedBytes).toBe(0);
  await bucket.put("file", "1");
  await bucket.delete(["second", "second", "missing"]);
  expect((await storageStatus(bucket)).usedBytes).toBe(4);
  await setStorageLimit(bucket, null);
  await bucket.put("large", "x".repeat(50));
  expect((await storageStatus(bucket)).usedBytes).toBe(54);
});

test("concurrent workers cannot both spend the remaining capacity", async () => {
  const raw = new InMemoryBucket();
  await setStorageLimit(raw.asBucket(), 10);
  const outcomes = await Promise.allSettled([quota(raw).put("first", "123456"), quota(raw).put("second", "123456")]);
  expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect((await storageStatus(raw.asBucket())).usedBytes).toBe(6);
  expect((await storageStatus(raw.asBucket())).reservedBytes).toBe(0);
});

test("conditional writes release reservations without changing usage", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  await bucket.put("file", "abc");
  expect(await bucket.put("file", "abcdef", { onlyIf: { etagMatches: "wrong" } })).toBeNull();
  expect((await storageStatus(bucket)).usedBytes).toBe(3);
  expect((await storageStatus(bucket)).reservedBytes).toBe(0);
});

test("multipart parts reserve capacity, replacements count once, completion transfers usage and abort releases it", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  await setStorageLimit(bucket, 10);
  const upload = await bucket.createMultipartUpload("large");
  await upload.uploadPart(1, "123456");
  expect((await storageStatus(bucket)).reservedBytes).toBe(6);
  await expect(quota(raw).put("other", "12345")).rejects.toMatchObject({ status: 507 });
  const resumed = quota(raw).resumeMultipartUpload("large", upload.uploadId);
  const part = await resumed.uploadPart(1, "abc");
  expect((await storageStatus(bucket)).reservedBytes).toBe(3);
  await resumed.complete([part]);
  expect((await storageStatus(bucket)).usedBytes).toBe(3);
  expect((await storageStatus(bucket)).reservedBytes).toBe(0);
  const abandoned = await bucket.createMultipartUpload("abandoned");
  await abandoned.uploadPart(1, "12345");
  await abandoned.abort();
  expect((await storageStatus(bucket)).reservedBytes).toBe(0);
});

test("parallel parts share quota while duplicate parts, abort and complete stay exclusive", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  await setStorageLimit(bucket, 10);
  let release!: () => void;
  let entered!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const reserved = new Promise<void>((resolve) => { entered = resolve; });
  const original = raw.createMultipartUpload.bind(raw);
  vi.spyOn(raw, "createMultipartUpload").mockImplementation(async (key, options) => {
    const upload = await original(key, options);
    const send = upload.uploadPart.bind(upload);
    upload.uploadPart = async (...args) => {
      entered();
      await blocked;
      return send(...args);
    };
    return upload;
  });
  const upload = await bucket.createMultipartUpload("parallel");
  const first = upload.uploadPart(1, "123456");
  await reserved;
  const other = quota(raw).resumeMultipartUpload("parallel", upload.uploadId);
  try {
    await expect(other.uploadPart(1, "a")).rejects.toMatchObject({ status: 503 });
    await expect(other.abort()).rejects.toMatchObject({ status: 503 });
    await expect(other.complete([])).rejects.toMatchObject({ status: 503 });
    await expect(other.uploadPart(2, "12345")).rejects.toMatchObject({ status: 507 });
    const second = await other.uploadPart(2, "abcd");
    expect(await storageStatus(bucket)).toMatchObject({ reservedBytes: 10, pendingOperations: 1 });
    release();
    await other.complete([await first, second]);
    expect(await storageStatus(bucket)).toMatchObject({ usedBytes: 10, reservedBytes: 0, pendingOperations: 0 });
  } finally {
    release();
    await first;
  }
});

test("an older upload-wide reservation and a multi-key delete block overlapping writes", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  const upload = await bucket.createMultipartUpload("older");
  const record = await (await raw.asBucket().get(STORAGE_KEY))!.json<Record<string, unknown>>();
  const pending = { bytes: 0, startedAt: new Date().toISOString() };
  await raw.put(STORAGE_KEY, JSON.stringify({ ...record, pending: {
    old: { ...pending, keys: ["upload:" + upload.uploadId] },
    batch: { ...pending, keys: ["object:a", "object:b"] },
  }}));
  await expect(upload.uploadPart(2, "abc")).rejects.toMatchObject({ status: 503 });
  await expect(bucket.put("b", "abc")).rejects.toMatchObject({ status: 503 });
  await bucket.put("unrelated", "ok");
  expect(await storageStatus(bucket)).toMatchObject({ usedBytes: 2, pendingOperations: 2 });
});

test("over-quota accounts can replace an existing part with a smaller one", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  const upload = await bucket.createMultipartUpload("over");
  await upload.uploadPart(1, "123456");
  await setStorageLimit(bucket, 2);
  await upload.uploadPart(1, "123");
  expect((await storageStatus(bucket)).reservedBytes).toBe(3);
  await expect(upload.uploadPart(2, "x")).rejects.toMatchObject({ status: 507 });
  await upload.abort();
  expect((await storageStatus(bucket)).reservedBytes).toBe(0);
});

test("unknown legacy multipart uploads cannot bypass accounting", async () => {
  const raw = new InMemoryBucket();
  const legacy = await raw.createMultipartUpload("legacy");
  const part = await legacy.uploadPart(1, "abc");
  const resumed = quota(raw).resumeMultipartUpload("legacy", legacy.uploadId);
  await expect(resumed.complete([part])).rejects.toMatchObject({ status: 409 });
  await expect(resumed.uploadPart(2, "x")).rejects.toMatchObject({ status: 409 });
  await resumed.abort();
  expect((await storageStatus(raw.asBucket())).pendingOperations).toBe(0);
});

test("copies account for R2 streams and recount picks up external changes", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  await bucket.put("source", "abc");
  const source = await bucket.get("source");
  await bucket.put("copy", source!.body);
  expect((await storageStatus(bucket)).usedBytes).toBe(6);
  raw.seed([{ key: "external", body: "12345" }]);
  expect((await recountStorage(bucket)).usedBytes).toBe(11);
  await expect(bucket.put(STORAGE_KEY, "bypass")).rejects.toMatchObject({ status: 403 });
  await expect(bucket.delete(STORAGE_KEY)).rejects.toMatchObject({ status: 403 });
});

test("failed writes retain their reservation rather than risk undercounting an uncertain result", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  await setStorageLimit(bucket, 10);
  const original = raw.put.bind(raw);
  vi.spyOn(raw, "put").mockImplementation((key, body, options) => {
    if (key === "broken") return Promise.reject(new Error("R2 unavailable"));
    return original(key, body, options!) as Promise<R2Object>;
  });
  await expect(bucket.put("broken", "123456")).rejects.toThrow("R2 unavailable");
  expect((await storageStatus(bucket)).reservedBytes).toBe(6);
  await expect(bucket.put("other", "12345")).rejects.toMatchObject({ status: 507 });
  await expect(recountStorage(bucket)).rejects.toMatchObject({ status: 409 });
  expect((await storageStatus(bucket)).failedOperations).toBe(1);
  expect((await recountStorage(bucket, true)).reservedBytes).toBe(0);
  await bucket.put("other", "12345");
  expect((await storageStatus(bucket)).usedBytes).toBe(5);
});

test("settings are admin-only, validate limits and middleware preserves quota errors caught by a route", async () => {
  const raw = new InMemoryBucket();
  const env = { BUCKET: raw.asBucket(), WEBDAV_USERNAME: "user", WEBDAV_PASSWORD: "pass" };
  const request = (method: string, body?: string, authorized = true) => new Request("https://drive.test/api/storage", { method, body, headers: authorized ? { Authorization: basicAuthHeader("user", "pass"), "Content-Type": "application/json" } : {} });
  expect((await storageApi(makeContext(request("GET", undefined, false), env))).status).toBe(401);
  expect((await storageApi(makeContext(request("PATCH", '{"limitBytes":10}'), env))).status).toBe(200);
  expect((await storageApi(makeContext(request("PATCH", "null"), env))).status).toBe(400);
  await expect(setStorageLimit(env.BUCKET, 0)).rejects.toMatchObject({ status: 400 });
  await expect(setStorageLimit(env.BUCKET, NaN)).rejects.toMatchObject({ status: 400 });
  const context = makeContext(request("POST"), env, {}, async () => {
    try { await storageContext(context).env.BUCKET.put("too-large", "x".repeat(11)); } catch { return new Response("caught by route", { status: 400 }); }
    return new Response("ok");
  });
  const result = await middleware(context);
  expect(result.status).toBe(507);
  expect(await result.text()).toContain("Storage limit exceeded");
});

test("recovery counts a write that committed before an error was returned", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  await setStorageLimit(bucket, 20);
  const original = raw.put.bind(raw);
  vi.spyOn(raw, "put").mockImplementation(async (key, body, options) => {
    const result = await original(key, body, options!);
    if (key === "uncertain") throw new Error("Lost response after commit");
    return result as R2Object;
  });
  await expect(bucket.put("uncertain", "123456")).rejects.toThrow("Lost response");
  expect((await storageStatus(bucket)).reservedBytes).toBe(6);
  const recovered = await recountStorage(bucket, true);
  expect(recovered.usedBytes).toBe(6);
  expect(recovered.reservedBytes).toBe(0);
  expect(await (await bucket.get("uncertain"))!.text()).toBe("123456");
});

test("an active write cannot be overwritten or cleared by recovery", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  await setStorageLimit(bucket, 20);
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const original = raw.put.bind(raw);
  vi.spyOn(raw, "put").mockImplementation(async (key, body, options) => {
    if (key === "active") await blocked;
    return original(key, body, options!) as Promise<R2Object>;
  });
  const write = bucket.put("active", "123456");
  await vi.waitFor(async () => expect((await storageStatus(bucket)).reservedBytes).toBe(6));
  await expect(quota(raw).put("active", "abc")).rejects.toMatchObject({ status: 503 });
  await expect(recountStorage(bucket, true)).rejects.toMatchObject({ status: 409 });
  release();
  await write;
  expect((await storageStatus(bucket)).usedBytes).toBe(6);
});

test("scan failures do not permanently lock initialization or recount", async () => {
  const raw = new InMemoryBucket();
  vi.spyOn(raw, "list").mockRejectedValueOnce(new Error("Listing failed"));
  await expect(storageStatus(raw.asBucket())).rejects.toThrow("Listing failed");
  expect(raw.has(STORAGE_KEY)).toBe(false);
  await setStorageLimit(raw.asBucket(), 10);
  vi.spyOn(raw, "list").mockRejectedValueOnce(new Error("Listing failed"));
  await expect(recountStorage(raw.asBucket())).rejects.toThrow("Listing failed");
  await quota(raw).put("after", "abc");
  expect((await storageStatus(raw.asBucket())).usedBytes).toBe(3);
});

test("recovery aborts uncertain multipart parts before releasing capacity", async () => {
  const raw = new InMemoryBucket();
  const bucket = quota(raw);
  await setStorageLimit(bucket, 10);
  const original = raw.createMultipartUpload.bind(raw);
  vi.spyOn(raw, "createMultipartUpload").mockImplementation(async (key, options) => {
    const upload = await original(key, options);
    const uploadPart = upload.uploadPart.bind(upload);
    upload.uploadPart = async (...args) => { await uploadPart(...args); throw new Error("Lost part response"); };
    return upload;
  });
  const upload = await bucket.createMultipartUpload("partial");
  await expect(upload.uploadPart(1, "123456")).rejects.toThrow("Lost part response");
  expect((await storageStatus(bucket)).reservedBytes).toBe(6);
  await expect(upload.uploadPart(2, "x")).rejects.toMatchObject({ status: 503 });
  expect((await recountStorage(bucket, true)).reservedBytes).toBe(0);
  await expect(raw.resumeMultipartUpload("partial", upload.uploadId).uploadPart(1, "x")).rejects.toThrow();
});

test("request contexts isolate body lengths without mutating shared environment bindings", async () => {
  const raw = new InMemoryBucket();
  const env = { BUCKET: raw.asBucket() };
  const original = env.BUCKET;
  const first = makeContext(new Request("https://drive.test/webdav/one", { method: "PUT", body: "abc", headers: { "Content-Length": "3" } }), env);
  const second = makeContext(new Request("https://drive.test/webdav/two", { method: "PUT", body: "abcd", headers: { "Content-Length": "4" } }), env);
  first.data.storageQuota = { errors: [] };
  second.data.storageQuota = { errors: [] };
  const firstScoped = storageContext(first);
  const secondScoped = storageContext(second);
  expect(env.BUCKET).toBe(original);
  await Promise.all([firstScoped.env.BUCKET.put("one", firstScoped.request.body), secondScoped.env.BUCKET.put("two", secondScoped.request.body)]);
  expect((await storageStatus(original)).usedBytes).toBe(7);
});
