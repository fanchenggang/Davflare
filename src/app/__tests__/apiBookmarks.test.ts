import { onRequestPost } from "../../../functions/api/bookmarks";
import { KEYS_PREFIX, sha256Hex } from "../../../functions/api/_apikey";
import { InMemoryBucket, makeContext } from "../testInMemoryBucket";
import { vi } from "vitest";

const key = "fd_bookmark_test_1234567890";
let bucket: InMemoryBucket;
beforeEach(async () => {
  bucket = new InMemoryBucket();
  bucket.seed([
    {
      key: KEYS_PREFIX + "test.json",
      body: JSON.stringify({
        id: "test",
        keyHash: await sha256Hex(key),
        prefix: "fd_",
        name: "test",
        createdAt: "2026-01-01T00:00:00.000Z",
        expiresAt: null,
      }),
    },
  ]);
});
async function request(action: string, fields = {}, token = key) {
  return onRequestPost(
    makeContext(
      new Request("https://example.org/api/bookmarks", {
        method: "POST",
        headers: { "X-Api-Key": token, "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...fields }),
      }),
      { BUCKET: bucket.asBucket() },
    ),
  );
}
async function run(action: string, fields = {}) {
  const response = await request(action, fields);
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return JSON.parse(text);
}
const url = "https://docs.example.org/guide#install";
test("auth, path isolation, validation and no mutation on a read", async () => {
  expect((await request("list", {}, "")).status).toBe(401);
  for (const library of ["../private", "_$flaredrive$/apikeys", ""]) {
    expect((await request("list", { library })).status).toBe(400);
  }
  for (const fields of [{ url: "javascript:alert(1)" }, { url, folder: "../x" }, { url, tags: [1] }]) {
    expect((await request("add", fields)).status).toBe(400);
  }
  const library = "custom/工作";
  await run("add", { library, url, title: "测试" });
  expect((await run("list")).total).toBe(0);
  expect(await bucket.head("bookmarks")).toBeNull();
  expect((await run("list", { library })).items[0].title).toBe("测试");
});
test("save, search, retry, fragment identity, edits and optimistic version guard", async () => {
  const first = await run("add", { url, title: "Docs", folder: "Dev", tags: ["AI"], note: "A" });
  const id = first.item.id;
  const duplicate = {
    url: url.replace("#", "?utm_source=foo#"),
    title: "Changed",
    folder: "Elsewhere",
    tags: ["AI", "API"],
    note: "B",
  };
  const merged = await run("add", duplicate);
  expect(merged).toMatchObject({
    status: "merged",
    item: { id, title: "Docs", folder: "Dev", tags: ["AI", "API"], note: "A\n\nB" },
  });
  expect(await run("add", duplicate)).toMatchObject({ status: "unchanged", version: merged.version });
  expect((await request("update", { id, title: "stale", version: first.version })).status).toBe(409);
  await run("add", { url: "https://docs.example.org/guide#api" });
  await run("add", { url: url.replace("#", "?id=2#") });
  expect(await run("list", { limit: 1 })).toMatchObject({ total: 3, nextOffset: 1 });
  await run("update", { id, note: "needle", url: "https://new.example/" });
  expect((await run("search", { query: "Needle docs", tag: "AI", folder: "Dev" })).items[0].id).toBe(id);
  expect((await run("get", { id })).item.url).toBe("https://new.example/");
});
test("folder operations, batch changes, soft delete, restore and confirmation guard", async () => {
  await run("folder-add", { folder: "Dev/Tools" });
  const a = await run("add", { url });
  const b = await run("add", { url: "https://b.example/" });
  const ids = [a.item.id, b.item.id];
  await run("move", { ids, folder: "Dev/Tools" });
  await run("folder-rename", { folder: "Dev", to: "Team" });
  expect((await run("folders")).folders).toEqual(["Team", "Team/Tools"]);
  await run("tag", { ids, tags: ["a", "b"] });
  await run("tag", { ids, removeTags: ["b"] });
  await run("pin", { ids });
  expect((await run("list")).items).toEqual(
    ids.map(() => expect.objectContaining({ pinned: true, tags: ["a"], folder: "Team/Tools" })),
  );
  await run("unpin", { ids });
  expect((await run("folder-delete", { folder: "Team" })).moved).toBe(2);
  expect((await run("list", { folder: "" })).total).toBe(2);
  expect((await request("purge", { ids, confirm: true })).status).toBe(404);
  await run("delete", { ids });
  expect((await run("list")).total).toBe(0);
  expect((await request("purge", { ids, confirm: "true" })).status).toBe(400);
  expect((await request("empty-trash")).status).toBe(400);
  expect((await run("trash")).total).toBe(2);
  await run("restore", { ids });
  await run("delete", { ids });
  expect((await run("purge", { id: ids[0], confirm: true })).removed).toBe(1);
  expect((await run("empty-trash", { confirm: true })).removed).toBe(1);
});
test("HTML-only ids persist, oldest wins and dedupe merges without mutating trash", async () => {
  const rows = [
    { id: "late", title: "Late", url, added: 3000, note: "B", tags: ["b"] },
    { id: "early", title: "Early", url, added: 1000, note: "A", tags: ["a"] },
  ];
  bucket.seed([
    { key: "bookmarks/bookmarks.html", body: '<DL><DT><A HREF="https://old.example/">Old</A></DL>' },
  ]);
  const id = (await run("list")).items[0].id;
  expect((await run("get", { id })).item.title).toBe("Old");
  await run("update", { id, title: "Updated" });
  expect((await run("get", { id })).item.title).toBe("Updated");
  bucket.seed([{ key: "second/bookmarks.json", body: JSON.stringify({ version: 1, bookmarks: rows }) }]);
  const lib = { library: "second" };
  expect((await run("duplicates", lib)).total).toBe(1);
  expect(await run("dedupe", lib)).toMatchObject({ merged: 1, removed: ["late"] });
  expect((await run("list", lib)).items[0]).toMatchObject({
    id: "early",
    title: "Early",
    tags: ["a", "b"],
    note: "A\n\nB",
  });
  expect((await run("trash", lib)).items[0]).toMatchObject({ id: "late", note: "B" });
});
test("import three formats, preserve trash, export live HTML or full JSON", async () => {
  const html = '<DL><DT><A HREF="' + url + '">Docs</A></DL>';
  expect(await run("import", { content: html })).toMatchObject({ added: 1 });
  const content = JSON.stringify({
    bookmarks: [{ url, description: "HamHome", tags: ["tag"], createdAt: 50 }],
  });
  expect(await run("import", { content })).toMatchObject({ merged: 1 });
  expect(await run("import", { content })).toMatchObject({ skipped: 1 });
  const json = JSON.stringify({ version: 1, bookmarks: [{ url, note: "New" }] });
  expect(await run("import", { content: json })).toMatchObject({ merged: 1 });
  const id = (await run("list")).items[0].id;
  await run("delete", { id });
  expect(await run("import", { content })).toMatchObject({ skipped: 1 });
  expect((await run("export")).content).not.toContain(url);
  expect(JSON.parse((await run("export", { format: "json" })).content).bookmarks[0]).toMatchObject({
    deleted: true,
    note: "HamHome\n\nNew",
  });
  expect((await run("add", { url })).status).toBe("restored");
});
test("reject corrupt sidecars and report a failed second write", async () => {
  bucket.seed([{ key: "bad/bookmarks.json", body: "{" }]);
  expect((await request("add", { library: "bad", url })).status).toBe(409);
  const original = bucket.put.bind(bucket);
  vi.spyOn(bucket, "put").mockImplementation(async (...args) => {
    if (args[0] === "bookmarks/bookmarks.json") throw new Error("storage unavailable");
    return original(...args);
  });
  const response = await request("add", { url });
  expect(response.status).toBe(503);
  expect(response.headers.get("X-Davflare-Partial")).toBe("1");
  expect(await response.json()).toMatchObject({ partial: true, htmlSaved: true, jsonSaved: false });
  expect((await request("list")).status).toBe(409);
});

test("tag overflow never removes a duplicate or clips imported tags", async () => {
  const tags = Array.from({ length: 32 }, (_, i) => "tag" + i);
  const bookmarks = [
    { id: "a", url, tags, added: 1 },
    { id: "b", url, tags: ["overflow"], added: 2 },
  ];
  bucket.seed([{ key: "bookmarks/bookmarks.json", body: JSON.stringify({ version: 1, bookmarks }) }]);
  expect((await request("add", { url, tags: ["another"] })).status).toBe(409);
  expect(await run("dedupe")).toMatchObject({ removed: [], failed: ["a"] });
  expect((await run("list")).total).toBe(2);
  expect(
    await run("import", {
      content: JSON.stringify({
        bookmarks: [
          { url, tags: ["new"] },
          { url: "https://b.example", tags: [...tags, "extra"] },
          { url: "https://c.example", deleted: true },
          { url: "javascript:alert(1)" },
          { url: "https://d.example" },
        ],
      }),
    }),
  ).toMatchObject({ total: 5, added: 1, merged: 0, failed: 3, skipped: 1 });
});

test("two writers cannot both commit edits to the same version", async () => {
  const { item, version } = await run("add", { url });
  const responses = await Promise.all(
    ["alpha", "beta"].map((note) => request("update", { id: item.id, note, version })),
  );
  expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
  expect((await run("get", { id: item.id })).item.note).toMatch(/^(alpha|beta)$/);
});

test("rejects mismatched paired files, folder collisions and incomplete selections", async () => {
  const { item } = await run("add", { url });
  expect((await request("delete", { ids: [item.id, "unknown"] })).status).toBe(404);
  expect((await run("list")).total).toBe(1);
  bucket.seed([
    { key: "bookmarks/bookmarks.json", body: '{"bookmarks":[]}' },
    { key: "a-file", body: "content" },
  ]);
  expect((await request("list")).status).toBe(409);
  expect((await request("add", { library: "a-file/nested", url })).status).toBe(409);
});

test("repair after a failed metadata PUT is conditional, scoped and idempotent", async () => {
  const original = bucket.put.bind(bucket);
  let fail = true;
  vi.spyOn(bucket, "put").mockImplementation(async (...args) => {
    if (fail && args[0] === "bookmarks/bookmarks.json") throw Error("unavailable");
    return original(...args);
  });
  const { revision } = await (await request("add", { url, note: "draft" })).json() as any;
  expect(revision).toBeTruthy();
  const html = await bucket.head("bookmarks/bookmarks.html");
  expect((await request("repair")).status).toBe(400);
  expect((await request("repair", { revision, library: "other" })).status).toBe(409);
  expect((await request("repair", { revision: "stale" })).status).toBe(409);
  expect((await request("repair", { revision })).status).toBe(503);
  fail = false;
  expect(await run("repair", { revision })).toMatchObject({ repaired: true });
  expect(await run("repair", { revision })).toMatchObject({ repaired: false });
  expect((await bucket.head("bookmarks/bookmarks.html"))?.etag).toBe(html?.etag);
  expect((await run("list")).items[0].note).toBe("draft");
});

test("repair refuses an independently edited sidecar", async () => {
  const { item } = await run("add", { url });
  const original = bucket.put.bind(bucket);
  vi.spyOn(bucket,"put").mockImplementation(async (...args) => {
    if (args[0] === "bookmarks/bookmarks.json") return null as never;
    return original(...args);
  });
  const { revision } = await (await request("update", {id:item.id,note:"mine"})).json() as any;
  bucket.seed([{ key:"bookmarks/bookmarks.json",body:'{"bookmarks":[]}' }]);
  expect((await request("repair",{revision})).status).toBe(409);
});

test("API and browser search use the same site boundary and multi-word matcher", async () => {
  await run("add",{url, note:"quick guide"});
  expect((await run("search",{query:"site:example.org quick guide"})).total).toBe(1);
  expect((await run("search",{query:"site:ample.org quick"})).total).toBe(0);
});

test("a lost HTML response returns the exact recoverable revision", async () => {
  const original = bucket.put.bind(bucket);
  vi.spyOn(bucket, "put").mockImplementation(async (...args) => {
    const saved = await original(...args);
    if (args[0] === "bookmarks/bookmarks.html") throw Error("lost response");
    return saved;
  });
  const response = await request("add", {url, note: "lost response"});
  expect(response.status).toBe(503);
  const {revision} = await response.json() as {revision:string};
  expect(await (await request("list")).json()).toMatchObject({partial:true, revision});
  expect(await run("repair", {revision})).toMatchObject({repaired:true});
  expect((await run("list")).items[0].note).toBe("lost response");
});
