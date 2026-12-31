import { sha256Hex } from "../../../functions/api/_apikey";
import { createRequire } from "node:module";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import worker from "../../../worker";
import { basicAuthHeader, InMemoryBucket } from "../testInMemoryBucket";

import { workspace, mergeWorkspace } from "../../../shared/workspace";
import { emptyTrend, readTrend, recordTrend } from "../../../functions/_shareTrend";
import { DEFAULT_FEATURE_FLAGS, saveFeatureFlags } from "../../../functions/_flags";

const load = createRequire(import.meta.url);
const codec = load("../../../extension/bookmarks.js");
const Dav = load("../../../extension/dav.js");
const runtime = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    host: "127.0.0.1",
    port: 0,
    script: "export default {fetch(){return new Response()}}",
    d1Databases: ["index", "toggle", "scoped"],
    compatibilityDate: "2024-06-20",
  }),
);
afterAll(() => runtime.dispose());
const owner = basicAuthHeader("pilot", "local");
const blank = { marks: [], folders: [] };
const mark = { key: "team/notes.md", isDir: false, tags: "旅行", star: true };
const filter = { name: "旅行", min: "", max: "", from: "", until: "", query: "旅行", type: "doc" };
function drive(db?: D1Database) {
  const raw = new InMemoryBucket();
  const env = {
    BUCKET: raw.asBucket(),
    FILE_INDEX: db,
    ASSETS: {} as Fetcher,
    WEBDAV_USERNAME: "pilot",
    WEBDAV_PASSWORD: "local",
    WEBDAV_MEMBERS: "",
    AUDIT_LOG: "",
    MCP_WORKSPACE: "",
  };
  const send = (
    path: string,
    method = "GET",
    payload?: unknown,
    auth = owner,
    headers: Record<string, string> = {},
  ) => {
    const body = typeof payload === "string" ? payload : JSON.stringify(payload);
    return worker.fetch(
      new Request(new URL(path, "https://drive.test"), {
        method,
        body,
        headers: {
          Authorization: auth,
          ...headers,
          ...(body
            ? { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)) }
            : {}),
        },
      }),
      env,
    );
  };
  return { env, raw, send };
}
test.each([false, true])(
  "metadata and activity work with D1=%s, CAS and auth are enforced",
  async (enabled) => {
    const { raw, env, send } = drive(
      enabled ? ((await runtime.getD1Database("index")) as unknown as D1Database) : undefined,
    );
    expect((await send("/api/workspace", "GET", undefined, "")).status).toBe(401);
    expect(await (await send("/api/workspace")).json()).toEqual({ ...blank, version: null });
    await send("/api/storage");
    const payload = { marks: [mark], folders: [filter], version: null };
    expect((await send("/api/workspace", "PUT", payload)).status).toBe(200);
    expect((await send("/api/workspace", "PUT", payload)).status).toBe(409);
    const saved = (await (await send("/api/workspace")).json()) as { version: string };
    expect(saved).toMatchObject({ marks: [mark], folders: [filter] });
    expect(
      (
        await send("/api/workspace", "PUT", {
          ...saved,
          marks: [{ ...mark, key: "_$flaredrive$/private" }],
        })
      ).status,
    ).toBe(400);
    expect((await send("/api/workspace", "PUT", { ...blank, version: saved.version })).status).toBe(200);
    expect(await (await send("/api/search?q=workspace")).json()).toMatchObject({ items: [] });
    expect(await (await send("/api/workspace?activity=1")).json()).toEqual({
      enabled: false,
      events: [],
    });
    env.AUDIT_LOG = "1";
    expect((await send("/webdav/private.txt", "PUT", "text")).ok).toBe(true);
    expect((await send("/webdav/private.txt", "DELETE")).ok).toBe(true);
    const log = await (await send("/api/workspace?activity=1")).json();
    expect(log).toMatchObject({
      enabled: true,
      events: [
        { action: "delete", count: 1 },
        { action: "put", count: 1 },
      ],
    });
    expect(JSON.stringify(log)).not.toContain("private.txt");
    expect(raw.has("private.txt")).toBe(false);
    if (enabled)
      expect(await (await send("/api/storage")).json()).toMatchObject({ fileIndex: { phase: "ready" } });
  },
);
test("the same R2 workspace survives adding, losing and removing a D1 binding", async () => {
  const { env, send } = drive();
  const read = async () => (await (await send("/api/workspace")).json()) as { version: string };
  const initial = { marks: [mark], folders: [filter], version: null };
  expect((await send("/api/workspace", "PUT", initial)).ok).toBe(true);
  const original = await read();
  const db = (await runtime.getD1Database("toggle")) as unknown as D1Database;
  env.FILE_INDEX = db;
  expect(await (await send("/api/storage")).json()).toMatchObject({ fileIndex: { phase: "ready" } });
  expect(await read()).toEqual(original);
  env.FILE_INDEX = {
    prepare() {
      throw Error("offline");
    },
  } as unknown as D1Database;
  const updated = { ...original, marks: [{ ...mark, tags: "offline" }] };
  expect((await send("/api/workspace", "PUT", updated)).ok).toBe(true);
  env.FILE_INDEX = undefined;
  expect(await read()).toMatchObject({ marks: updated.marks, folders: [filter] });
  expect((await send("/api/workspace", "PUT", original)).status).toBe(409);
  env.FILE_INDEX = db;
  expect(await (await send("/api/storage")).json()).toMatchObject({ fileIndex: { phase: "ready" } });
  expect(await read()).toMatchObject({ marks: updated.marks, folders: [filter] });
});
test("workspace preserves remote removals, combines independent edits, rejects collisions and malformed backups", () => {
  const base = workspace({ marks: [mark], folders: [] });
  const local = workspace({ ...base, folders: [filter] });
  expect(mergeWorkspace(base, local, blank)).toEqual({ ...blank, folders: [filter] });
  expect(() =>
    mergeWorkspace(base, workspace({ marks: [{ ...mark, tags: "work" }], folders: [] }), blank)
  ).toThrow("conflict");
  expect(() => workspace({ marks: [mark, mark], folders: [] })).toThrow();
  expect(() => workspace({ marks: [], folders: [{ ...filter, min: "bad" }] })).toThrow();
});
test("DAV members cannot access the parent, admin API, another directory, multipart or cross-directory writes", async () => {
  const { env, send, raw } = drive();
  const reader = basicAuthHeader("lee", "read"),
    writer = basicAuthHeader("kim", "write");
  env.WEBDAV_MEMBERS = JSON.stringify([
    { username: "lee", password: "read", role: "reader", root: "team" },
    { username: "kim", password: "write", role: "editor", root: "team" },
  ]);
  raw.seed([
    { key: "team", contentType: "application/x-directory" },
    { key: "team/a", body: "a" },
    { key: "team2/b", body: "b" },
  ]);
  expect((await send("/webdav/team", "GET", undefined, reader)).status).toBe(301);
  expect((await send("/webdav/team/a", "GET", undefined, reader)).status).toBe(200);
  expect((await send("/webdav/team/", "PROPFIND", undefined, reader)).status).toBe(207);
  expect((await send("/webdav/team/a", "PUT", "x", reader)).status).toBe(403);
  expect((await send("/webdav/team/b", "PUT", "b", writer)).status).toBe(201);
  for (const path of [
    "/webdav/team2/b",
    "/webdav/",
    "/webdav/team/%2E%2E%2Fhidden",
    "/webdav/team/_$flaredrive$/x",
  ])
    expect((await send(path, "GET", undefined, writer)).status).toBe(403);
  for (const method of ["DELETE", "MOVE", "COPY", "LOCK", "POST"])
    expect((await send("/webdav/team/a", method, undefined, writer)).status).toBe(403);
  expect((await send("/webdav/team/a?uploadId=1&partNumber=1", "PUT", "abc", writer)).status).toBe(403);
  expect((await send("/api/workspace", "GET", undefined, writer)).status).toBe(401);
  await saveFeatureFlags(env.BUCKET, { ...DEFAULT_FEATURE_FLAGS, webdav: false });
  expect((await send("/webdav/team/a", "GET", undefined, writer, { "X-Davflare-UI": "1" })).status).toBe(
    403,
  );
});
test("share counters roll over in UTC without changing record length", () => {
  const slots = emptyTrend(),
    bytes = JSON.stringify(slots).length;
  const now = Date.parse("2026-04-01T12:00:00Z");
  recordTrend(slots, "views", now - 7 * 86400000);
  recordTrend(slots, "downloads", now);
  expect(readTrend(slots, now)?.at(-1)).toEqual({ date: "2026-04-01", views: 0, downloads: 1 });
  expect(JSON.stringify(slots).length).toBe(bytes);
});
test("extension and server exchange only changed blocks and fall back on a corrupted response", async () => {
  const { raw, env } = drive();
  const seed = codec.normalizeModel({
    bookmarks: Array.from({ length: 75 }, (_, i) => ({
      id: "id" + i,
      url: "https://example.org/" + i,
      title: "file " + i,
      added: 1700000000000,
    })),
  });
  const save = (model: unknown) => {
    const pair = codec.encodePair(codec.serializeHtml(model), codec.modelToJsonText(model));
    raw.seed([
      { key: "bookmarks/bookmarks.html", body: pair.html },
      { key: "bookmarks/bookmarks.json", body: pair.json },
    ]);
  };
  save(seed);
  const requests: string[] = [];
  let delta: any,
    corrupt = false;
  const client = Dav.createDavClient({
    instanceUrl: "https://drive.test",
    username: "pilot",
    password: "local",
    fetchImpl: async (url: string, init: RequestInit) => {
      const response = await worker.fetch(new Request(url, init), env);
      requests.push(new URL(url).pathname);
      if (url.endsWith("bookmark-delta")) {
        delta = await response.clone().json();
        if (corrupt) return Response.json({ ...delta, digest: "invalid" });
      }
      return response;
    },
  });
  const first = await client.getBookmarks();
  expect(first.pair.delta).toBe(1);
  const base = codec.parseRemoteLibrary(first);
  const options = { ifNoneMatch: first.etag, pair: first.pair, base };
  expect(await client.getBookmarks(options)).toMatchObject({ notModified: true });
  const modified = structuredClone(base);
  modified.bookmarks[35].note = "new note";
  save(modified);
  requests.length = 0;
  const diff = await client.getBookmarks(options);
  expect(requests).toEqual(["/api/bookmark-delta"]);
  expect(delta.blocks.map((part: unknown[] | null) => part?.length ?? 0)).toEqual([0, 32, 0]);
  expect(codec.parseRemoteLibrary(diff)).toEqual(modified);
  corrupt = true;
  expect(codec.parseRemoteLibrary(await client.getBookmarks(options))).toEqual(modified);
  expect(requests.slice(-2)).toContain("/webdav/bookmarks/bookmarks.html");
});
test("MCP search joins files, bookmarks and explicitly enabled marks", async () => {
  const { raw, send, env } = drive();
  const token = "fd_qa";
  raw.seed([
    {
      key: "_$flaredrive$/apikeys/key.json",
      body: JSON.stringify({ id: "key", keyHash: await sha256Hex(token) }),
    },
    { key: "旅行.txt" },
  ]);
  await send("/api/workspace", "PUT", { marks: [mark], folders: [filter], version: null });
  const call = async (scope: string) => {
    const response = await send(
      "/mcp",
      "POST",
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "search", arguments: { query: "旅行", scope } },
      },
      "Bearer " + token,
    );
    return JSON.parse(await response.text()).result;
  };
  expect((await call("marks")).isError).toBe(true);
  expect(JSON.parse((await call("all")).content[0].text)).not.toHaveProperty("marks");
  env.MCP_WORKSPACE = "1";
  expect(JSON.parse((await call("all")).content[0].text)).toMatchObject({
    items: [{ key: "旅行.txt" }],
    bookmarks: { items: [] },
    marks: [mark],
    folders: [filter],
  });
});

test("public counters include the daily trend only after opting in and preserve the download limit", async () => {
  const { raw, send, env } = drive();
  raw.seed([{ key: "a.txt", body: "one" }]);
  const { token } = (await (await send("/api/shares", "POST", { key: "a.txt" })).json()) as {
    token: string;
  };
  const get = async () => JSON.parse(await (await send("/api/shares")).text())[0];
  const link = "/share/" + token;
  expect((await send(link)).status).toBe(200);
  expect((await get()).trend).toBeUndefined();
  expect(
    (await send("/api/shares?token=" + token, "PATCH", { track: true, limit: 1, accent: "#123abc" }))
      .status,
  ).toBe(204);
  const bytes = async () => (await env.BUCKET.head("_$flaredrive$/shares/" + token + ".json"))?.size;
  const before = await bytes();
  expect((await send(link)).status).toBe(200);
  expect((await send(link + "?download=1")).status).toBe(200);
  expect((await send(link + "?download=1")).status).toBe(410);
  expect(await bytes()).toBe(before);
  expect((await get()).trend.at(-1)).toMatchObject({ views: 1, downloads: 1 });
});

test.each([false, true])("policy-bound search cannot return global MCP data or other folders with D1=%s", async enabled => {
  const { raw, env, send } = drive(enabled ? await runtime.getD1Database("scoped") as unknown as D1Database : undefined);
  const token = "fd_scoped";
  const auth = "Bearer " + token;
  raw.seed([
    { key: "_$flaredrive$/apikeys/grant.json", body: JSON.stringify({
      id: "grant", keyHash: "policy-v1:" + await sha256Hex(token), createdBy: "pilot",
      policy: { directories: ["team"], permissions: ["read"], confirm: true },
    }) },
    { key: "team/旅行.txt", customMetadata: { thumbnail: "private" } },
    { key: "other/旅行.txt" },
  ]);
  env.MCP_WORKSPACE = "1";
  expect((await send("/api/workspace", "PUT", { marks: [mark], folders: [filter], version: null })).ok).toBe(true);
  if (enabled) expect(await (await send("/api/storage")).json()).toMatchObject({ fileIndex: { phase: "ready" } });
  const expected = { items: [{ key: "team/旅行.txt", thumbnail: "" }] };
  expect(await (await send("/api/search?q=旅行", "GET", undefined, auth)).json()).toMatchObject(expected);
  const call = async (scope: string) => {
    const result = await send("/mcp", "POST", {
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "search", arguments: { query: "旅行", scope } },
    }, auth);
    return JSON.parse(await result.text()).result;
  };
  expect((await call("marks")).isError).toBe(true);
  const all = JSON.parse((await call("all")).content[0].text);
  expect(all).toMatchObject(expected);
  for (const field of ["bookmarks", "marks", "folders"]) expect(all).not.toHaveProperty(field);
});
