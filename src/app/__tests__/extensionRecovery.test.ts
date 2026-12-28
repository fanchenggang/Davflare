import { createRequire } from "node:module";
import { vi } from "vitest";

const { createDavClient } = createRequire(import.meta.url)(
  "../../../extension/dav.js",
);
const base = {
  instanceUrl: "https://bookmarks.example",
  basePath: "sample",
  recoveryUser: "demo",
};
function setup() {
  let html = "",
    json = '{"bookmarks":[]}',
    version = '"1"',
    metaVersion = '"meta"',
    failure = 503;
  const calls: { kind: string; headers: Headers }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    const side = url.endsWith(".json");
    if (init.method === "MKCOL") return new Response("", { status: 405 });
    if (init.method === "PUT") {
      calls.push({
        kind: side ? "metadata" : "library",
        headers: new Headers(init.headers),
      });
      if (side && failure) return new Response("", { status: failure });
      if (side) json = String(init.body);
      else {
        html = String(init.body);
        version = '"2"';
      }
    }
    if (side && init.method === "GET" && !(init.headers as Record<string, string>).Range) {
      return new Response(json, { headers: { etag: "W/" + metaVersion } });
    }
    return new Response(side ? json : html, {
      headers: { etag: side ? metaVersion : version },
    });
  });
  const client = createDavClient({ ...base, fetchImpl });
  const write = async () =>
    createDavClient({ ...base, fetchImpl }).putBookmarks({
      pair: (await client.getBookmarks()).pair,
      html: "<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL></DL>",
      json: '{"bookmarks":[{"note":"draft"}]}',
      etag: '"1"',
    });
  return {
    client,
    write,
    calls,
    reopen: () => createDavClient({ ...base, fetchImpl }),
    replace: () => {
      version = '"3"';
      html = "<DL></DL>";
    },
    replaceMetadata: () => {
      metaVersion = '"external"';
      json = '{"bookmarks":[{"note":"independent edit"}]}';
    },
    setFailure: (code: number) => {
      failure = code;
    },
  };
}
afterEach(() => sessionStorage.clear());
test("partial save survives reopening, stays scoped and repairs JSON only with If-Match", async () => {
  const f = setup();
  const result = await f.write();
  expect(result).toMatchObject({ ok: true, jsonSaved: false, stored: true });
  for (const change of [
    { recoveryUser: "bob" },
    { basePath: "other" },
    { instanceUrl: "https://two.example" },
  ]) {
    expect(
      await createDavClient({ ...base, ...change }).pendingWrite(),
    ).toBeNull();
  }
  const fresh = f.reopen();
  const pending = await fresh.pendingWrite();
  expect(pending.json).toContain("draft");
  f.setFailure(412);
  expect(await fresh.retryMetadata(pending)).toMatchObject({
    ok: false,
    kind: "conflict",
  });
  expect(await fresh.pendingWrite()).toEqual(pending);
  f.setFailure(0);
  expect(await fresh.retryMetadata(pending)).toMatchObject({
    ok: true,
    jsonSaved: true,
  });
  expect(f.calls.map((c) => c.kind)).toEqual([
    "library",
    "metadata",
    "metadata",
    "metadata",
  ]);
  expect(f.calls.at(-1)?.headers.get("if-match")).toBe('"meta"');
  expect(await fresh.pendingWrite()).toBeNull();
  expect((await fresh.getBookmarks()).ok).toBe(true);
});
test("another device changing the paired revision blocks metadata replay", async () => {
  const f = setup();
  const { pending } = await f.write();
  f.replace();
  expect(await f.client.retryMetadata(pending)).toMatchObject({
    ok: false,
    kind: "conflict",
  });
  expect(f.calls).toHaveLength(2);
  expect(await f.client.pendingWrite()).toEqual(pending);
});

test("a sidecar-only edit after a partial save blocks replay even after reload", async () => {
  const f = setup();
  await f.client.getBookmarks();
  await f.write();
  expect(f.calls[1].headers.get("If-Match")).toBe('"meta"');
  f.replaceMetadata();
  f.setFailure(0);
  const fresh = f.reopen();
  expect(await fresh.retryMetadata(await fresh.pendingWrite())).toMatchObject({
    ok: false,
    kind: "conflict",
  });
  expect(f.calls).toHaveLength(2);
});
