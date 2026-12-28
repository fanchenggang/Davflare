// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryBucket, makeContext } from "../testInMemoryBucket";
import { onRequest as mounts } from "../../../functions/api/mounts/[[path]]";
import { onRequest as dav } from "../../../functions/webdav/protocol";
import { onRequestGet as config } from "../../../functions/api/config";
import { onRequestGet as r2Shares } from "../../../functions/api/shares";
import { onRequestGet, onRequestPost, onRequestHead } from "../../../functions/share/[[token]]";
import {
  cleanPath,
  endpoint,
  prepare,
  readStore,
  saveStore,
  credentials,
  type MountEnv,
} from "../../../functions/_mounts/store";
import { boundedText, content, parseDav, provider } from "../../../functions/_mounts/provider";
import type { ExternalLink, Listing, MountConfig } from "../../../shared/mounts";

const origin = "https://drive.example.org";
const owner = { Authorization: "Basic " + btoa("owner:secret"), "X-Davflare-UI": "1" };
const key = btoa("a".repeat(32));
let bucket: InMemoryBucket, upstream: InMemoryBucket, env: MountEnv;
const draft = {
  name: "Family",
  kind: "webdav",
  username: "reader",
  password: "upstream-pass",
  endpoint: "https://nas.example.org/webdav",
  root: "/music",
  revision: "new",
};
const calls: Request[] = [];

beforeEach(() => {
  bucket = new InMemoryBucket();
  upstream = new InMemoryBucket();
  env = { BUCKET: bucket.asBucket(), WEBDAV_USERNAME: "owner", WEBDAV_PASSWORD: "secret", MOUNTS_KEY: key };
  upstream.seedDir("music");
  upstream.seedDir("music/live");
  upstream.seedDir("music/live/empty");
  upstream.seed([
    { key: "music/live/曲目 #1.mp3", body: "0123456789", contentType: "application/octet-stream" },
    { key: "music/live/file.txt", body: "upstream", contentType: "text/plain" },
    { key: "music/app.apk", body: "APK", contentType: "application/octet-stream" },
    { key: "outside", body: "not shared" },
  ]);
  bucket.seed([{ key: "live/file.txt", body: "local" }]);
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    const req = new Request(url, init);
    calls.push(req);
    return dav(
      makeContext(req, {
        BUCKET: upstream.asBucket(),
        WEBDAV_USERNAME: "reader",
        WEBDAV_PASSWORD: "upstream-pass",
      }),
    );
  });
});
afterEach(() => vi.unstubAllGlobals());
function api(
  path: string,
  data?: unknown,
  headers: Record<string, string> = owner,
  method = data === undefined ? "GET" : "POST",
) {
  const request = new Request(origin + "/api/mounts/" + path, {
    method,
    headers,
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  return mounts(makeContext(request, env));
}
async function setup(input: Record<string, unknown> = {}) {
  const result = await api("manage/save", { ...draft, ...input });
  expect(result.status).toBe(200);
  return result.json() as Promise<MountConfig>;
}
async function share(path = "live", isDir = true, extractCode = "", expiresInHours = 0) {
  const {
    mounts: [m],
  } = await setup();
  const res = await api(m.id + "/shares", { path, isDir, extractCode, expiresInHours, targetRevision: 1 });
  const body = (await res.json()) as ExternalLink;
  expect(body).toMatchObject({ path, isDir, mountId: m.id });
  return body.token;
}
function guest(
  token: string,
  query = "",
  headers: Record<string, string> = {},
  method = "GET",
  body?: string,
) {
  const ctx = makeContext(new Request(origin + "/share/" + token + query, { headers, method, body }), env, {
    token,
  });
  return method === "HEAD"
    ? onRequestHead(ctx)
    : method === "POST"
      ? onRequestPost(ctx)
      : onRequestGet(ctx);
}

describe("R2 compatibility and mount configuration", () => {
  it("stays off without the opt-in secret, even for public-read deployments", async () => {
    delete env.MOUNTS_KEY;
    const read = vi.spyOn(env.BUCKET, "get");
    const req = new Request(origin + "/api/config", { headers: owner });
    const body = await (
      await config(
        makeContext(req, {
          ...env,
          WEBDAV_USERNAME: "owner",
          WEBDAV_PASSWORD: "secret",
          WEBDAV_PUBLIC_READ: "1",
        }),
      )
    ).json();
    expect(body).not.toHaveProperty("mountsEnabled");
    expect((await api("manage")).status).toBe(404);
    expect((await guest("ext_" + "a".repeat(32))).status).toBe(404);
    expect(read.mock.calls.map((row) => row[0]).join(" ")).not.toContain("mount");
    expect(calls).toHaveLength(0);
  });
  it("requires the UI owner for every endpoint", async () => {
    for (const headers of [
      {},
      { "X-API-Key": "other" },
      { Authorization: owner.Authorization },
      { ...owner, Origin: "https://elsewhere.org" },
    ])
      expect([401, 403]).toContain(
        (await api("manage", undefined, headers as Record<string, string>)).status,
      );
    expect((await api("manage/remove", draft)).status).toBe(404);
    expect((await api("x/content", {}, owner, "PUT")).status).toBe(405);
    expect((await api("manage", {}, owner)).status).toBe(405);
    expect((await api("a/b/c")).status).toBe(404);
    expect((await api("manage/test", "bad")).status).toBe(400);
  });
  it("probes with read-only DAV, encrypts and isolates two mounts, detects conflicts and supports rotation", async () => {
    expect(await (await api("manage/test", draft)).json()).toEqual({ readable: true });
    expect((await readStore(env)).mounts).toEqual([]);
    const first = await setup();
    const saved = await readStore(env);
    expect(JSON.stringify(saved)).not.toContain("upstream-pass");
    expect(JSON.stringify(first)).not.toMatch(/reader|ciphertext|password/);
    expect((await api("manage/save", draft)).status).toBe(409);
    await expect(saveStore(env, [], "stale")).rejects.toMatchObject({ status: 409 });
    const second = await setup({ name: "Work", revision: first.revision, root: "music/live" });
    expect(second.mounts).toHaveLength(2);
    expect(second.mounts[0].id).not.toBe(second.mounts[1].id);
    const input = { ...second.mounts[0], revision: second.revision };
    expect((await api("manage/save", { ...input, endpoint: "https://other.example.org" })).status).toBe(
      400,
    );
    env.MOUNTS_KEY = btoa("b".repeat(32));
    expect((await api("manage/save", input)).status).toBe(503);
    env.MOUNTS_PREVIOUS_KEY = key;
    const next = (await (await api("manage/save", { ...input, name: "renamed" })).json()) as MountConfig;
    delete env.MOUNTS_PREVIOUS_KEY;
    expect((await credentials(env, (await readStore(env)).mounts[0])).username).toBe("reader");
    expect(next.mounts[0].targetRevision).toBe(1);
    expect(
      await (await api("manage/remove", { revision: next.revision, id: input.id })).json(),
    ).toMatchObject({ mounts: [{ name: "Work" }] });
    expect(calls.every((c) => c.method === "PROPFIND")).toBe(true);
  });
  it("rejects invalid configuration and unsafe destinations", async () => {
    for (const url of [
      "",
      "data:,",
      "http://nas.example.org",
      "https://127.0.0.1",
      "https://local.internal",
      origin,
      "https://username@host.org",
      "https://host.org?key=1",
    ])
      expect(() => endpoint(url, origin)).toThrow();
    for (const path of ["/x", "../x", "x/..", "x//y", "_$flaredrive$/keys", "a\\b", "%2f", "%252e"])
      expect(() => cleanPath(path)).toThrow();
    for (const extra of [
      { name: "" },
      { kind: "x" },
      { username: "u:v" },
      { password: "" },
      { kind: "worker", binding: "MOUNT_WORKER_N", profile: "p" },
    ])
      expect((await api("manage/save", { ...draft, ...extra })).ok).toBe(false);
    env.MOUNTS_KEY = "bad";
    expect((await api("manage/save", draft)).status).toBe(503);
    bucket.seed([{ key: "_$flaredrive$/mounts.json", body: "{}" }]);
    expect((await api("manage")).status).toBe(503);
  });
});

describe("external read and sharing", () => {
  it("lists and streams through the real WebDAV handler without passing owner headers", async () => {
    const {
      mounts: [m],
    } = await setup();
    const url = m.id + "/";
    const page = (await (await api(url + "list?targetRevision=1")).json()) as Listing;
    expect(page.items.map((i) => i.name)).toEqual(["live", "app.apk"]);
    expect((await api(url + "list?targetRevision=1&cursor=-1")).status).toBe(400);
    expect((await api(url + "list?targetRevision=2")).status).toBe(404);
    expect((await api(url + "stat?targetRevision=1&path=app.apk")).status).toBe(200);
    const path = "content?targetRevision=1&path=app.apk";
    expect(await (await api(url + path)).text()).toBe("APK");
    expect((await api(url + path, undefined, owner, "HEAD")).headers.get("Content-Length")).toBe("3");
    expect((await api(url + "content?targetRevision=1&path=live")).status).toBe(400);
    expect((await api(url + "shares", { path: "live", targetRevision: 1, isDir: false })).status).toBe(409);
    expect(
      (await api(url + "shares", { path: "live", targetRevision: 1, isDir: true, extractCode: "x" }))
        .status,
    ).toBe(400);
    for (const request of calls) {
      expect(request.headers.get("Authorization")).toBe("Basic " + btoa("reader:upstream-pass"));
      expect(request.headers.has("X-Davflare-UI")).toBe(false);
      expect(["GET", "PROPFIND"]).toContain(request.method);
    }
  });
  it("scopes public folder navigation and streams media without exposing ZIP or credentials", async () => {
    const token = await share();
    const html = await (await guest(token)).text();
    expect(html).toContain("曲目 #1.mp3");
    expect(html).not.toMatch(/Download ZIP|nas.example|upstream-pass|app.apk/);
    expect(await (await guest(token, "?path=empty")).text()).toContain("Empty folder");
    expect((await guest(token, "?path=missing")).status).toBe(404);
    for (const method of ["HEAD", "GET"]) {
      for (const query of [
        "?download=1",
        "?raw=1&path=empty",
        "?path=..%2Foutside",
        "?path=%2Fmusic",
        "?path=..%5Coutside",
      ])
        expect((await guest(token, query, {}, method)).ok).toBe(false);
    }
    const audio = "?path=" + encodeURIComponent("曲目 #1.mp3");
    expect(await (await guest(token, audio)).text()).toContain("<audio");
    const result = await guest(token, audio + "&raw=1", { Range: "bytes=2-5" });
    expect(result.status).toBe(206);
    expect(result.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(result.headers.get("content-type")).toBe("audio/mpeg");
    expect(await result.text()).toBe("2345");
    expect((await guest(token, audio + "&raw=1", {}, "HEAD")).headers.get("content-length")).toBe("10");
    expect((await guest(token, "", {}, "HEAD")).status).toBe(200);
    expect(await (await guest(token, "?path=file.txt")).text()).toContain("upstream");
    upstream.seed([{ key: "music/live/added.txt", body: "new entry" }]);
    expect(await (await guest(token)).text()).toContain("added.txt");
    expect((await api("shares/" + token, undefined, owner, "DELETE")).status).toBe(200);
    expect((await guest(token, audio + "&raw=1")).status).toBe(404);
    expect(await upstream.asBucket().head("music/live/file.txt")).toBeTruthy();
  });
  it("checks a code before listing, accepts form cookies, and isolates share records", async () => {
    const token = await share("live", true, "1234", 1);
    const before = calls.length;
    expect(await (await guest(token)).text()).toContain('name="code"');
    expect((await guest(token, "?path=file.txt&download=1", {}, "HEAD")).status).toBe(403);
    const headers = { "Content-Type": "application/x-www-form-urlencoded" };
    expect((await guest(token, "", headers, "POST", "code=bad")).status).toBe(403);
    expect(calls.length).toBe(before);
    const unlock = await guest(token, "?path=file.txt", headers, "POST", "code=1234");
    expect(unlock.status).toBe(303);
    const cookie = unlock.headers.get("set-cookie")!.split(";")[0];
    expect(cookie).not.toContain("1234;");
    expect(await (await guest(token, "?path=file.txt&download=1", { Cookie: cookie })).text()).toBe(
      "upstream",
    );
    const list = await (await api("shares")).text();
    expect(list).toContain(token);
    expect(list).not.toMatch(/codeHash|cookie/);
    const old = await r2Shares(
      makeContext(new Request(origin + "/api/shares", { headers: owner }), {
        ...env,
        WEBDAV_USERNAME: "owner",
        WEBDAV_PASSWORD: "secret",
      }),
    );
    expect(await old.json()).toEqual([]);
    vi.spyOn(Date, "now").mockReturnValueOnce(Date.now() + 3600001);
    expect((await guest(token)).status).toBe(410);
    vi.restoreAllMocks();
  });
  it("follows replacements, never follows a changed target or a file becoming a directory", async () => {
    const token = await share("app.apk", false);
    const download = () => guest(token, "?download=1");
    expect((await guest(token, "?path=file.txt")).status).toBe(404);
    expect(await (await download()).text()).toBe("APK");
    upstream.seed([{ key: "music/app.apk", body: "NEW" }]);
    expect(await (await download()).text()).toBe("NEW");
    upstream.seedDir("music/app.apk");
    expect((await guest(token)).status).toBe(404);
    const {
      mounts: [mount],
      revision,
    } = await readStore(env);
    await api("manage/save", { ...mount, root: "other", revision });
    expect((await download()).status).toBe(404);
  });
  it("isolates upstream failures from local login", async () => {
    const token = await share();
    for (const status of [401, 403, 429, 500]) {
      vi.stubGlobal("fetch", async () => new Response(null, { status }));
      expect((await guest(token)).status).toBe(503);
      const id = (await readStore(env)).mounts[0].id;
      expect((await api(id + "/list?targetRevision=1")).status).toBe(status === 429 ? 429 : 502);
    }
  });
  it("binds only explicit Workers, supports cursors and validates their data", async () => {
    const file = { name: "app.apk", isDir: false, size: 4, contentType: "application/octet-stream" };
    const worker = vi.fn(async (req: Request) => {
      const url = new URL(req.url);
      expect(url.searchParams.get("profile")).toBe("demo");
      expect(req.headers.has("Authorization")).toBe(false);
      if (url.pathname.endsWith("list")) return Response.json({ items: [file], nextCursor: "more" });
      if (url.pathname.endsWith("stat")) return Response.json(file);
      return new Response("test");
    });
    Object.assign(env, { MOUNT_WORKER_TEST: { fetch: worker } });
    const input = { ...draft, kind: "worker", binding: "MOUNT_WORKER_TEST", profile: "demo" };
    const mount = await prepare(env, origin, input);
    const source = await provider(env, mount, origin);
    expect((await source.list("")).nextCursor).toBe("more");
    expect((await source.stat("app.apk")).name).toBe("app.apk");
    expect(await (await source.read("app.apk", new Headers())).text()).toBe("test");
    worker.mockResolvedValueOnce(Response.json({ items: [{ ...file, name: "../x" }] }));
    await expect(source.list("")).rejects.toThrow("BAD_RESPONSE");
    worker.mockResolvedValueOnce(Response.json({}));
    await expect(source.list("")).rejects.toThrow("BAD_RESPONSE");
    worker.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(source.stat("x")).rejects.toThrow("NOT_FOUND");
    expect((await prepare(env, origin, { ...input, profile: "two" }, mount)).targetRevision).toBe(2);
    await expect(
      provider({ ...env, MOUNT_WORKER_TEST: undefined } as MountEnv, mount, origin),
    ).rejects.toThrow("BINDING_MISSING");
  });
  it("rejects invalid grants, unsupported operations and stale mount revisions", async () => {
    const {
      mounts: [mount],
      revision,
    } = await setup();
    const id = mount.id;
    for (const change of [{ extractCode: "123" }, { expiresInHours: -1 }, { expiresInHours: 0.5 }])
      expect(
        (await api(id + "/shares", { path: "app.apk", targetRevision: 1, isDir: false, ...change })).status,
      ).toBe(400);
    expect((await api(id + "/shares", { path: "app.apk", targetRevision: 1, isDir: true })).status).toBe(
      409,
    );
    expect((await api("manage/save", { ...draft, revision, id: "missing" })).status).toBe(404);
    expect((await api("manage/wrong", { revision })).status).toBe(405);
    expect((await api("manage/save", [])).status).toBe(400);
    expect((await api("manage/test/extra")).status).toBe(404);
    expect((await api("shares", {})).status).toBe(405);
    expect((await api("shares/other", undefined, owner, "DELETE")).status).toBe(400);
    expect((await api(id + "/list?targetRevision=1", {}, owner, "PUT")).status).toBe(405);
    expect((await api(id + "/content?path=live&targetRevision=1")).status).toBe(400);
    expect((await api(id + "/other?targetRevision=1")).status).toBe(404);
    const disabled = await api("manage/save", { ...mount, revision, enabled: false });
    expect(disabled.status).toBe(200);
    expect((await api(id + "/list?targetRevision=1")).status).toBe(404);
  });
  it("passes single ranges and exposes no upstream cookies, URLs or error bodies", async () => {
    const file = { name: "raw.bin", isDir: false, size: 10, contentType: "application/octet-stream" };
    const read = vi.fn(
      async (_path: string, _headers: Headers) =>
        new Response(null, {
          status: 416,
          headers: { "Content-Range": "bytes */10", "Set-Cookie": "secret" },
        }),
    );
    const source = { stat: async () => file, list: async () => ({ items: [] }), read };
    const request = new Request(origin, { headers: { Range: "bytes=15-", "If-Range": '"etag"' } });
    const response = await content(source, file.name, file, request, true);
    expect(response.status).toBe(416);
    expect(response.headers.get("Content-Range")).toBe("bytes */10");
    expect(response.headers.has("Set-Cookie")).toBe(false);
    expect(read.mock.calls[0][1].get("If-Range")).toBe('"etag"');
    read.mockResolvedValueOnce(new Response("wrong", { status: 206 }));
    await expect(content(source, file.name, file, request, true)).rejects.toThrow("BAD_RESPONSE");
    read.mockResolvedValueOnce(
      new Response("private", { status: 302, headers: { Location: "https://dav.example.org/" } }),
    );
    await expect(content(source, file.name, file, request, true)).rejects.toThrow("UPSTREAM_ERROR");
  });
  it("rejects malformed, oversized and out-of-scope multistatus responses", async () => {
    for (const xml of [
      "<html/>",
      "<!DOCTYPE x>",
      "<multistatus xmlns='DAV:'/>",
      "<multistatus xmlns='DAV:'><response><href>https://other.org/</href></response></multistatus>",
    ])
      expect(() => parseDav(xml, new URL(origin + "/a"))).toThrow();
    await expect(boundedText(new Response("abc"), 2)).rejects.toThrow("TOO_LARGE");
    await expect(boundedText(new Response(null))).rejects.toThrow("BAD_RESPONSE");
  });
});
