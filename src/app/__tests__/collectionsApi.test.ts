// @vitest-environment node
import { InMemoryBucket } from "../testInMemoryBucket";
import { handleRequest } from "../../../worker";
import { codec } from "../../../functions/_bookmarks";
import type { Collection } from "../../../shared/collections";

const base = "https://drive.example.org";
const api = "/api/collections";
const shares = "/api/collection-shares";
const headers = {
  Authorization: "Basic " + btoa("demo:pass"),
  "X-Davflare-UI": "1",
  "Content-Type": "application/json",
};
const id = crypto.randomUUID();
function fixture() {
  const bucket = new InMemoryBucket().asBucket();
  const env = {
    BUCKET: bucket,
    WEBDAV_USERNAME: "demo",
    WEBDAV_PASSWORD: "pass",
  };
  const send = (route: string, options: RequestInit = {}) =>
    handleRequest(
      new Request(base + route, options),
      env,
      async () => new Response("spa"),
    );
  const get = (route: string) => send(route, { headers });
  const write = (method: string, data: object, doc?: Collection, route = api) =>
    send(route, {
      method,
      headers: { ...headers, ...(doc ? { "If-Match": doc.etag } : {}) },
      body: JSON.stringify({ id, mutationId: crypto.randomUUID(), ...data }),
    });
  const parse = async (res: Promise<Response>) => {
    const r = await res;
    const body = await r.json();
    expect(r.status, JSON.stringify(body)).toBe(200);
    return body as Collection;
  };
  const create = () => parse(write("POST", { title: "Trip" }));
  const upload = async (key: string, body: string) =>
    bucket.put(key, body, { httpMetadata: { contentType: "image/jpeg" } });
  const publish = async (doc: Collection, mode = "live", extra = {}) => {
    const data = {
      mode,
      title: "Kyoto <east>",
      selection: doc.items.map((x) => x.id),
      ...extra,
    };
    const preview = (await parse(
      write("POST", { ...data, action: "preview" }, doc, shares),
    )) as Collection & { review: string };
    return parse(
      write(
        "POST",
        { ...data, action: "publish", review: preview.review },
        doc,
        shares,
      ),
    );
  };
  const link = (doc: Collection) =>
    "/showcase/" + doc.id + "/" + doc.publication!.token;
  return {
    send,
    get,
    write,
    parse,
    create,
    bucket,
    upload,
    publish,
    link,
    env,
  };
}
test("owner-only conditional writes, ordering, independent references, conflicts and deletion", async () => {
  const { send, get, write, parse, create, upload, bucket, env } = fixture();
  expect((await send(api)).status).toBe(401);
  expect(
    (
      await send(api, {
        headers: { Authorization: headers.Authorization },
        method: "POST",
      })
    ).status,
  ).toBe(403);
  expect((await write("POST", { title: "" })).status).toBe(400);
  const empty = await create();
  expect((await createConflict()).status).toBe(409);
  function createConflict() {
    return write("POST", { title: "other" });
  }
  await upload("a", "A");
  await upload("b", "B");
  const add = [
    "a",
    "b",
    "b",
    "unknown",
    "_$flaredrive$/storage.json",
    "../bad",
  ].map((key) => ({ kind: "file", key }));
  const doc = await parse(
    write("PATCH", { add, title: "Trip 1", pinned: true }, empty),
  );
  expect(doc).toMatchObject({
    failures: [3, 4, 5],
    duplicates: 1,
    pinned: true,
  });
  expect(doc.items).toHaveLength(2);
  expect((await write("PATCH", { add }, empty)).status).toBe(412);
  expect((await write("PATCH", { order: ["bad"] }, doc)).status).toBe(400);
  expect((await write("PATCH", { title: " " }, doc)).status).toBe(400);
  const reordered = await parse(
    write("PATCH", { order: doc.items.map((x) => x.id).reverse() }, doc),
  );
  expect(reordered.items[0].title).toBe("b");
  const changed = await parse(
    write("PATCH", { remove: reordered.items[0].id }, reordered),
  );
  expect(
    ((await get(api).then((r) => r.json())) as any).collections[0].count,
  ).toBe(1);
  expect((await parse(get(api + "?id=" + id))).items).toHaveLength(1);
  env.WEBDAV_USERNAME = "another";
  expect((await get(api)).status).toBe(401);
  env.WEBDAV_USERNAME = "demo";
  const deleted = await parse(write("DELETE", {}, changed));
  expect(deleted.deleted).toBe(true);
  expect((await get(api + "?id=" + id)).status).toBe(404);
  expect(((await get(api).then((r) => r.json())) as any).collections).toEqual(
    [],
  );
  expect(await bucket.head("a")).not.toBeNull();
});
test("live selection hides replaced item, preserves other 6 and protects old raw links", async () => {
  const { bucket, send, write, parse, create, upload, publish, link, get } =
    fixture();
  const initial = await create();
  const keys = Array.from({ length: 6 }, (_, i) => "trips/photo" + i + ".jpg");
  for (const k of [...keys, "order.pdf"]) await upload(k, k);
  const saveLinks = async (url: string) => {
    const pair = codec.encodePair(
      "<DL></DL>",
      JSON.stringify({
        bookmarks: [
          { id: "guide", title: "Kyoto walk", url, note: "private note" },
        ],
      }),
    );
    await bucket.put("bookmarks/bookmarks.html", pair.html);
    await bucket.put("bookmarks/bookmarks.json", pair.json);
  };
  await saveLinks("https://example.org/guide");
  const add: any[] = [...keys, "order.pdf"].map((key) => ({
    kind: "file",
    key,
  }));
  add.push({ kind: "bookmark", library: "bookmarks", bookmarkId: "guide" });
  const doc = await parse(write("PATCH", { add }, initial));
  const selection = doc.items
    .filter((m) => m.title !== "order.pdf")
    .map((m) => m.id);
  const preview = await parse(
    write(
      "POST",
      { selection, mode: "live", title: "Private", action: "preview" },
      doc,
      shares,
    ),
  );
  expect(preview).not.toHaveProperty("token");
  expect((await parse(get(api + "?id=" + id))).publication).toBeUndefined();
  const pub = await publish(doc, "live", { selection });
  const path = link(pub),
    raw = path + "/" + selection[0];
  const page = await (await send(path)).text();
  expect(page).toContain("Kyoto &lt;east&gt;");
  expect(page).toContain("Kyoto walk");
  expect(page).not.toMatch(/order.pdf|private note|trips\/|bookmarks.json/);
  expect((await send(path + "/" + doc.items[6].id)).status).toBe(404);
  expect(
    (await send(raw, { method: "HEAD" })).headers.get("Content-Type"),
  ).toBe("image/jpeg");
  expect((await send(raw, { headers: { Range: "bytes=1-2" } })).status).toBe(
    206,
  );
  expect((await send(raw, { headers: { Range: "not valid" } })).status).toBe(
    416,
  );
  expect(await (await send(raw)).text()).toBe(keys[0]);
  await upload(keys[0], "private");
  expect((await send(raw)).status).toBe(404);
  expect(await (await send(path)).text()).toContain("COLLECTION · 6");
  expect(await (await send(path)).text()).not.toContain("photo0");
  expect((await parse(get(api + "?id=" + id))).unavailable).toEqual([
    selection[0],
  ]);
  expect(
    (
      await write(
        "POST",
        { mode: "live", title: "T", selection, action: "publish" },
        pub,
        shares,
      )
    ).status,
  ).toBe(409);
  const rebound = await parse(write("PATCH", { relink: selection[0] }, pub));
  expect((await send(raw)).status).toBe(404);
  const restored = await publish(rebound, "live", { selection });
  expect(await (await send(path)).text()).toContain("COLLECTION · 7");
  await saveLinks("https://private.example.org/");
  expect(await (await send(path)).text()).not.toContain("private.example");
  expect((await write("DELETE", {}, restored)).status).toBe(409);
  const revoked = await parse(write("DELETE", {}, restored, shares));
  expect(revoked.publication).toBeUndefined();
  for (const url of [path, raw, path + "/bad", path + "/bad/path"])
    expect((await send(url)).status).toBe(404);
});
test("snapshots retain bytes across replacement until explicit update and cleanup", async () => {
  const { upload, write, parse, create, publish, link, send, bucket } =
    fixture();
  await upload("photo.jpg", "first");
  const d = await parse(
    write(
      "PATCH",
      { add: [{ kind: "file", key: "photo.jpg" }] },
      await create(),
    ),
  );
  const pub = await publish(d, "snapshot", { attribution: false });
  const url = link(pub),
    raw = url + "/" + d.items[0].id;
  expect(await (await send(url)).text()).not.toContain("davflare.com");
  await upload("photo.jpg", "changed");
  expect(await (await send(raw)).text()).toBe("first");
  const fresh = await parse(write("PATCH", { relink: d.items[0].id }, pub));
  const updated = await publish(fresh, "snapshot");
  expect(link(updated)).toBe(url);
  expect(await (await send(raw)).text()).toBe("changed");
  await parse(write("DELETE", {}, updated, shares));
  expect((await send(raw)).status).toBe(404);
  expect(
    (await bucket.list()).objects.some((o) => o.key.includes("/copies/")),
  ).toBe(false);
});
test("only conditional in-app edits continue the file identity", async () => {
  const { bucket, write, parse, create, publish, link, send } = fixture();
  const key = "memo.md";
  await bucket.put(key, "draft");
  const doc = await parse(
    write("PATCH", { add: [{ kind: "file", key }] }, await create()),
  );
  const pub = await publish(doc);
  const raw = link(pub) + "/" + doc.items[0].id;
  const result = await send("/webdav/" + key, {
    method: "PUT",
    headers: {
      ...headers,
      "If-Match": (await bucket.head(key))!.httpEtag,
      "X-Davflare-Edit": "1",
    },
    body: "edited",
  });
  expect(result.ok).toBe(true);
  expect(await (await send(raw)).text()).toBe("edited");
  await send("/webdav/" + key, {
    method: "PUT",
    headers,
    body: "new document",
  });
  expect((await send(raw)).status).toBe(404);
});

test("unreliable conditional writes fail closed before changing any collection", async () => {
  const { bucket, write, get } = fixture();
  Object.assign(bucket, { checkCollectionWrites: async () => false });
  expect((await write("POST", { title: "Trip" })).status).toBe(503);
  expect((await get(api + "?id=" + id)).status).toBe(404);
});
test("a reviewed snapshot cannot silently include an edit made after preview", async () => {
  const { bucket, write, parse, create, send, get } = fixture();
  await bucket.put("memo.md", "old");
  const doc = await parse(
    write("PATCH", { add: [{ kind: "file", key: "memo.md" }] }, await create()),
  );
  const body = {
    mode: "snapshot",
    title: "Trip",
    selection: [doc.items[0].id],
  };
  const { review } = (await (
    await write("POST", { ...body, action: "preview" }, doc, shares)
  ).json()) as { review: string };
  await send("/webdav/memo.md", {
    method: "PUT",
    headers: {
      ...headers,
      "If-Match": (await bucket.head("memo.md"))!.httpEtag,
      "X-Davflare-Edit": "1",
    },
    body: "changed",
  });
  expect(
    (await write("POST", { ...body, action: "publish", review }, doc, shares))
      .status,
  ).toBe(409);
  expect((await parse(get(api + "?id=" + id))).publication).toBeUndefined();
});
test("same mutation is idempotent, malformed sources and duplicate bookmark IDs are unavailable", async () => {
  const { bucket, write, parse, create } = fixture();
  const doc = await create(),
    mutationId = crypto.randomUUID();
  const book = { id: "b", title: "Guide", url: "https://example.org" };
  const pair = codec.encodePair(
    "<DL></DL>",
    JSON.stringify({ bookmarks: [book, book] }),
  );
  await bucket.put("links/bookmarks.html", pair.html);
  await bucket.put("links/bookmarks.json", pair.json);
  const body = {
    mutationId,
    title: "Changed",
    add: [{ kind: "bookmark", library: "links", bookmarkId: "b" }],
  };
  expect(await parse(write("PATCH", body, doc))).toMatchObject({
    failures: [0],
    items: [],
  });
  expect(await parse(write("PATCH", body, doc))).toMatchObject({
    repeated: true,
    title: "Changed",
  });
});

test("cleanup keeps active snapshots and recent work, drains an interrupted generation in bounded batches", async () => {
  const { bucket, upload, create, write, parse, publish, send, link } =
    fixture();
  await upload("one.jpg", "original");
  const current = await publish(
    await parse(
      write(
        "PATCH",
        { add: [{ kind: "file", key: "one.jpg" }] },
        await create(),
      ),
    ),
    "snapshot",
  );
  const marker = (await bucket.list()).objects.find((o) =>
    o.key.includes("/staging/"),
  )!;
  const prefix = marker.key.split("staging/")[0];
  const gen = crypto.randomUUID();
  await bucket.put(prefix + "staging/" + gen, id);
  for (let i = 0; i < 33; i++)
    await bucket.put(
      prefix + "copies/" + gen + "/" + crypto.randomUUID(),
      "orphan",
    );
  const run = async () =>
    (await write("POST", { action: "cleanup" }, undefined, shares)).json();
  expect(await run()).toEqual({ removed: 0, cursor: null });
  const now = Date.now();
  const timer = vi.spyOn(Date, "now").mockReturnValue(now + 25 * 3600000);
  try {
    expect(await run()).toEqual({ removed: 32, cursor: "" });
    expect(await run()).toEqual({ removed: 1, cursor: null });
    expect(await run()).toEqual({ removed: 0, cursor: null });
    expect(
      await (await send(link(current) + "/" + current.items[0].id)).text(),
    ).toBe("original");
    expect(
      (await bucket.list({ prefix: prefix + "staging/" })).objects,
    ).toHaveLength(1);
  } finally {
    timer.mockRestore();
  }
});

test("viewer restricts scripts to the response nonce, labels stay text, no script on direct assets", async () => {
  const { upload, create, write, parse, publish, send, link } = fixture();
  await upload("safe.jpg", "ok");
  const d = await publish(
    await parse(
      write(
        "PATCH",
        { add: [{ kind: "file", key: "safe.jpg" }] },
        await create(),
      ),
    ),
    "snapshot",
    { title: "</script><img onerror=alert(1)>" },
  );
  const url = link(d);
  const page = await send(url);
  const markup = await page.text();
  const nonce = markup.match(/<script nonce="([a-f0-9]+)">/)![1];
  expect(markup).not.toContain("<img onerror");
  expect(page.headers.get("Content-Security-Policy")).toContain(
    "script-src 'nonce-" + nonce + "'",
  );
  expect(
    (await send(url)).headers.get("Content-Security-Policy"),
  ).not.toContain(nonce);
  expect(
    (await send(url + "/" + d.items[0].id)).headers.get(
      "Content-Security-Policy",
    ),
  ).not.toContain("script-src");
});
test("document-only shares keep a compact reading list without loading viewer scripts", async () => {
  const { bucket, create, write, parse, publish, send, link } = fixture();
  await bucket.put("guide.pdf", "ok");
  const doc = await publish(
    await parse(
      write(
        "PATCH",
        { add: [{ kind: "file", key: "guide.pdf" }] },
        await create(),
      ),
    ),
    "snapshot",
  );
  const markup = await (await send(link(doc))).text();
  expect(markup).toContain('<main class="files">');
  expect(markup).not.toMatch(/<dialog|<script|<svg/);
});
