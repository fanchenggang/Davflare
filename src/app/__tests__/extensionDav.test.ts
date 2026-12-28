import { createRequire } from "module";

const nodeRequire = createRequire(import.meta.url);

const DavflareDav = nodeRequire("../../../extension/dav.js") as {
  createDavClient: (options: Record<string, unknown>) => {
    deleteFile: (fileName: string) => Promise<Resolved>;
    ensureDir: () => Promise<Resolved>;
    getBookmarks: (options?: Record<string, unknown>) => Promise<Resolved>;
    getFile: (fileName: string, options?: Record<string, unknown>) => Promise<Resolved>;
    paths: { root: string; dir: string; html: string; json: string };
    probe: () => Promise<Resolved>;
    putBookmarks: (payload: Record<string, unknown>) => Promise<Resolved>;
    putFile: (fileName: string, body: string, contentType: string, etag?: string, options?: {createOnly:boolean}) => Promise<Resolved>;
  };
};

type Resolved = { ok: boolean; kind?: string; [key: string]: unknown };

type MockReply = {
  status: number;
  body?: string;
  etag?: string;
};

type MockCall = { url: string; init: RequestInit };

function fetchMock(
  handler: (url: string, init: RequestInit) => MockReply | Promise<MockReply>
): { fetch: typeof fetch; calls: MockCall[] } {
  const calls: MockCall[] = [];
  const fn = async (url: unknown, init?: RequestInit): Promise<unknown> => {
    calls.push({ url: String(url), init: init || {} });
    const reply = await handler(String(url), init || {});
    return {
      status: reply.status,
      ok: reply.status >= 200 && reply.status < 300,
      text: async () => reply.body ?? "",
      headers: {
        get: (name: string) =>
          name.toLowerCase() === "etag" ? reply.etag ?? null : null,
      },
    };
  };
  return { fetch: fn as unknown as typeof fetch, calls };
}

function clientWith(
  overrides: Record<string, unknown>,
  handler: (url: string, init: RequestInit) => MockReply | Promise<MockReply>
) {
  const mock = fetchMock(handler);
  const client = DavflareDav.createDavClient({
    instanceUrl: "https://drive.example",
    username: "walter",
    password: "s3cret",
    fetchImpl: mock.fetch,
    ...overrides,
  });
  return { client, calls: mock.calls };
}

const ROOT = "https://drive.example/webdav";
const DIR = ROOT + "/bookmarks/";

describe("extension/dav.js request basics", () => {
  test("fetch uses cache no-store so stale ETags cannot poison If-Match (#71)", async () => {
    const { client, calls } = clientWith({}, () => ({ status: 207 }));
    await client.probe();
    expect(calls[0].init.cache).toBe("no-store");
  });

  test("sends Basic auth to the /webdav endpoints", async () => {
    const { client, calls } = clientWith({}, () => ({ status: 207 }));
    await client.probe();
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(ROOT + "/");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Basic " + btoa("walter:s3cret"));
    expect(headers.Depth).toBe("0");
    expect(calls[0].init.method).toBe("PROPFIND");
    expect(client.paths.dir).toBe(DIR);
  });

  test("non-ASCII credentials are utf-8 encoded into the auth header", async () => {
    const { client, calls } = clientWith(
      { username: "秋日", password: "密码" },
      () => ({ status: 207 })
    );
    await client.probe();
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(
      "Basic " + btoa(unescape(encodeURIComponent("秋日:密码")))
    );
  });

  test("a missing instance URL or fetch means network kind, never a throw", async () => {
    const noUrl = DavflareDav.createDavClient({
      username: "u",
      password: "p",
      fetchImpl: fetchMock(() => ({ status: 207 })).fetch,
    });
    expect(await noUrl.probe()).toMatchObject({ ok: false, kind: "network" });

    const { client } = clientWith(
      {
        fetchImpl: (() => {
          throw new Error("boom");
        }) as unknown as typeof fetch,
      },
      () => ({ status: 200 })
    );
    expect(await client.getBookmarks()).toEqual({ ok: false, kind: "network" });
  });
});

describe("extension/dav.js basePath (issue #54)", () => {
  test("defaults to bookmarks/ and honors a custom relative directory", async () => {
    const def = clientWith({}, () => ({ status: 207 }));
    expect(def.client.paths.dir).toBe(DIR);

    const custom = clientWith({ basePath: "qa/bookmarks" }, () => ({ status: 207 }));
    expect(custom.client.paths.dir).toBe(ROOT + "/qa/bookmarks/");
    expect(custom.client.paths.html).toBe(ROOT + "/qa/bookmarks/bookmarks.html");
    await custom.client.probe();
    // the probe always targets the webdav root, independent of basePath
    expect(custom.calls[0].url).toBe(ROOT + "/");
  });

  test("slashes around the basePath are trimmed; empty falls back to bookmarks", () => {
    const slashed = clientWith({ basePath: "/HamHomeSync/" }, () => ({ status: 207 }));
    expect(slashed.client.paths.dir).toBe(ROOT + "/HamHomeSync/");
    const empty = clientWith({ basePath: "" }, () => ({ status: 207 }));
    expect(empty.client.paths.dir).toBe(DIR);
  });

  test("HamHome layout reads bookmarks/meta.json under /HamHomeSync (issue #53)", async () => {
    const hh = clientWith({ basePath: "HamHomeSync" }, () => ({
      status: 200,
      text: "{}",
      headers: { get: () => null },
    }));
    await hh.client.getFile("bookmarks/meta.json");
    expect(hh.calls[0].url).toBe(ROOT + "/HamHomeSync/bookmarks/meta.json");
    await hh.client.getFile("categories.json");
    expect(hh.calls[1].url).toBe(ROOT + "/HamHomeSync/categories.json");
  });
});

describe("extension/dav.js ensureDir nested basePath (issue #60)", () => {
  test("MKCOLs each basePath segment in order (a/ then a/b/)", async () => {
    const { client, calls } = clientWith({ basePath: "a/b" }, (_url, init) => {
      if ((init.method as string) === "MKCOL") return { status: 201 };
      return { status: 204 };
    });
    expect(await client.ensureDir()).toEqual({ ok: true });
    expect(calls.map((c) => (c.init.method as string) + " " + c.url)).toEqual([
      "MKCOL " + ROOT + "/a/",
      "MKCOL " + ROOT + "/a/b/",
    ]);
  });

  test("treats 405 on an intermediate segment as already-exists and continues", async () => {
    const { client, calls } = clientWith({ basePath: "qa/bookmarks" }, (url, init) => {
      if ((init.method as string) === "MKCOL") {
        // parent already there; create the leaf
        if (url.endsWith("/qa/")) return { status: 405 };
        return { status: 201 };
      }
      return { status: 204 };
    });
    expect(await client.ensureDir()).toEqual({ ok: true });
    expect(calls.map((c) => (c.init.method as string) + " " + c.url)).toEqual([
      "MKCOL " + ROOT + "/qa/",
      "MKCOL " + ROOT + "/qa/bookmarks/",
    ]);
  });

  test("putBookmarks MKCOLs nested basePath before PUT", async () => {
    const nestedDir = ROOT + "/_pm_qa/bookmarks/";
    const { client, calls } = clientWith({ basePath: "_pm_qa/bookmarks" }, (_url, init) => {
      if ((init.method as string) === "MKCOL") return { status: 201 };
      return { status: 204 };
    });
    expect(
      await client.putBookmarks({ html: "<DL><p></DL><p>", json: '{"bookmarks":[]}' })
    ).toEqual({ ok: true, jsonSaved: true, etag: null });
    expect(calls.map((c) => (c.init.method as string) + " " + c.url)).toEqual([
      "MKCOL " + ROOT + "/_pm_qa/",
      "MKCOL " + nestedDir,
      "PUT " + nestedDir + "bookmarks.html",
      "PUT " + nestedDir + "bookmarks.json",
    ]);
  });

  test("putFile under nested basePath MKCOLs basePath segments then file parents", async () => {
    const nestedDir = ROOT + "/a/b/";
    const { client, calls } = clientWith({ basePath: "a/b" }, (_url, init) => {
      if ((init.method as string) === "MKCOL") return { status: 201 };
      return { status: 201 };
    });
    expect(
      await client.putFile("snapshots/s1.html", "<html></html>", "text/html; charset=utf-8")
    ).toEqual({ ok: true, etag: null });
    expect(calls.map((c) => (c.init.method as string) + " " + c.url)).toEqual([
      "MKCOL " + ROOT + "/a/",
      "MKCOL " + nestedDir,
      "MKCOL " + nestedDir + "snapshots/",
      "PUT " + nestedDir + "snapshots/s1.html",
    ]);
  });

  test("a single MKCOL of a nested leaf would 409 — segmented create avoids it", async () => {
    // Simulate a strict server: MKCOL fails with 409 when any parent is missing.
    const created = new Set<string>();
    const { client, calls } = clientWith({ basePath: "a/b/c" }, (url, init) => {
      if ((init.method as string) !== "MKCOL") return { status: 204 };
      const path = url.slice(ROOT.length); // e.g. /a/ or /a/b/
      const parent = path.replace(/[^/]+\/$/, "");
      if (parent !== "/" && !created.has(parent)) return { status: 409 };
      created.add(path);
      return { status: 201 };
    });
    expect(await client.ensureDir()).toEqual({ ok: true });
    expect(calls.filter((c) => c.init.method === "MKCOL").map((c) => c.url)).toEqual([
      ROOT + "/a/",
      ROOT + "/a/b/",
      ROOT + "/a/b/c/",
    ]);
  });
});

describe("extension/dav.js probe", () => {
  test("maps 207/404/401/403 to ok, disabled, unauthorized, notConfigured", async () => {
    const ok = clientWith({}, () => ({ status: 207 }));
    expect((await ok.client.probe()).ok).toBe(true);

    const disabled = clientWith({}, () => ({ status: 404, body: "Not Found" }));
    expect(await disabled.client.probe()).toEqual({ ok: false, kind: "disabled" });

    const unauthorized = clientWith({}, () => ({ status: 401 }));
    expect(await unauthorized.client.probe()).toMatchObject({ ok: false, kind: "unauthorized" });

    const notConfigured = clientWith({}, () => ({ status: 403 }));
    expect(await notConfigured.client.probe()).toMatchObject({
      ok: false,
      kind: "notConfigured",
    });
  });
});

describe("extension/dav.js getBookmarks", () => {
  test("fetches html then json and returns both with the etag", async () => {
    const { client, calls } = clientWith({}, (url) =>
      url.endsWith("bookmarks.html")
        ? { status: 200, body: "<DL><p></DL><p>", etag: '"abc123"' }
        : { status: 200, body: '{"bookmarks":[]}' }
    );
    const res = await client.getBookmarks();
    expect(res.ok).toBe(true);
    expect(res).toMatchObject({
      missing: false,
      html: "<DL><p></DL><p>",
      etag: '"abc123"',
      jsonText: '{"bookmarks":[]}',
    });
    expect(calls.map((c) => c.url)).toEqual([DIR + "bookmarks.html", DIR + "bookmarks.json"]);
  });

  test("a 404 on the file with a healthy probe means first run, not a disabled flag", async () => {
    const { client, calls } = clientWith({}, (_url, init) => {
      const method = (init.method as string) || "GET";
      if (method === "PROPFIND") return { status: 207 };
      return { status: 404, body: "Not Found" };
    });
    const res = await client.getBookmarks();
    expect(res).toMatchObject({ ok: true, missing: true, html: "" });
    expect(calls.some((c) => c.init.method === "PROPFIND")).toBe(true);
  });

  test("a 404 everywhere means the webdav flag is off", async () => {
    const { client } = clientWith({}, () => ({ status: 404, body: "Not Found" }));
    expect(await client.getBookmarks()).toEqual({ ok: false, kind: "disabled" });
  });

  test("auth failures surface as unauthorized / notConfigured", async () => {
    const unauthorized = clientWith({}, () => ({ status: 401 }));
    expect(await unauthorized.client.getBookmarks()).toMatchObject({
      ok: false,
      kind: "unauthorized",
    });
    const notConfigured = clientWith({}, () => ({ status: 403 }));
    expect(await notConfigured.client.getBookmarks()).toMatchObject({
      ok: false,
      kind: "notConfigured",
    });
  });
});

describe("extension/dav.js putBookmarks", () => {
  test("updating an existing library skips MKCOL and conditionally writes HTML before JSON", async () => {
    const { client, calls } = clientWith({}, (url: string, init) => {
      const method = (init.method as string) || "";
      if (method === "MKCOL") return { status: 405 };
      if (url.endsWith("bookmarks.json")) return { status: 204 };
      return { status: 204 };
    });
    const res = await client.putBookmarks({
      html: "<DL><p></DL><p>",
      json: '{"bookmarks":[]}',
      etag: '"etag-1"', pair: { html: '"etag-1"', metadata: '"meta"' },
    });
    expect(res).toEqual({ ok: true, jsonSaved: true, etag: null });

    const methods = calls.map((c) => (c.init.method as string) + " " + c.url);
    expect(methods).toEqual([
      "PUT " + DIR + "bookmarks.html",
      "PUT " + DIR + "bookmarks.json",
    ]);
    const htmlPut = calls[0].init.headers as Record<string, string>;
    expect(htmlPut["If-Match"]).toBe('"etag-1"');
    expect(htmlPut["Content-Type"]).toContain("text/html");
    expect(calls[0].init.body).toBe("<DL><p></DL><p>");
    expect(calls[1].init.headers).toMatchObject({ "If-Match": '"meta"' });
  });

  test("no etag means no If-Match precondition", async () => {
    const { client, calls } = clientWith({}, () => ({ status: 201 }));
    await client.putBookmarks({ html: "x" });
    const headers = calls[1].init.headers as Record<string, string>;
    expect(headers["If-Match"]).toBeUndefined();
  });

  test("a 412 precondition failure maps to conflict without touching json", async () => {
    const { client, calls } = clientWith({}, (_url, init) => {
      if ((init.method as string) === "MKCOL") return { status: 405 };
      return { status: 412 };
    });
    expect(await client.putBookmarks({ html: "x", json: "{}" })).toEqual({
      ok: false,
      kind: "conflict",
    });
    expect(calls).toHaveLength(2);
  });

  test("a failing json write is best-effort and still reports success", async () => {
    const { client } = clientWith({}, (url) =>
      url.endsWith("bookmarks.json") ? { status: 500 } : { status: 204 }
    );
    expect(await client.putBookmarks({ html: "x", json: "{}" })).toEqual({
      ok: true,
      jsonSaved: false,
      etag: null,
    });
  });

  test("a disabled webdav flag blocks the write before any PUT", async () => {
    const { client, calls } = clientWith({}, (_url, init) => {
      if ((init.method as string) === "MKCOL") return { status: 404 };
      return { status: 204 };
    });
    expect(await client.putBookmarks({ html: "x" })).toEqual({
      ok: false,
      kind: "disabled",
    });
    expect(calls).toHaveLength(1);
  });
});

describe("extension/dav.js generic getFile / putFile", () => {
  test("getFile returns json sidecars and disambiguates a 404 via probe", async () => {
    const firstRun = clientWith({}, (_url, init) => {
      if ((init.method as string) === "PROPFIND") return { status: 207 };
      return { status: 404, body: "Not Found" };
    });
    expect(await firstRun.client.getFile("workspaces.json")).toEqual({
      ok: true,
      missing: true,
      text: null,
      etag: null,
    });

    const present = clientWith({}, (url) =>
      url.endsWith("workspaces.json")
        ? { status: 200, body: "{}", etag: '"w1"' }
        : { status: 404, body: "Not Found" }
    );
    expect(await present.client.getFile("workspaces.json")).toEqual({
      ok: true,
      missing: false,
      text: "{}",
      etag: '"w1"',
    });
  });

  test("putFile sends If-Match with the etag and maps 412 to conflict", async () => {
    const { client, calls } = clientWith({}, (url: string, init) => {
      if ((init.method as string) === "MKCOL") return { status: 201 };
      if (url.endsWith("tabGroups.json") && (init.headers as Record<string, string>)["If-Match"]) {
        return { status: 412 };
      }
      return { status: 204 };
    });
    expect(
      await client.putFile("tabGroups.json", "{}", "application/json; charset=utf-8", '"t1"')
    ).toEqual({ ok: false, kind: "conflict" });

    const headers = calls[1].init.headers as Record<string, string>;
    expect(headers["If-Match"]).toBe('"t1"');
    expect(headers["Content-Type"]).toContain("application/json");
    expect(calls[1].init.body).toBe("{}");
  });

  test("putFile succeeds without an etag and without sending If-Match", async () => {
    const { client, calls } = clientWith({}, () => ({ status: 204 }));
    expect(await client.putFile("workspaces.json", "[]", "application/json")).toEqual({
      ok: true,
      etag: null,
    });
    expect((calls[1].init.headers as Record<string, string>)["If-Match"]).toBeUndefined();
  });

  test("putFile does not send If-Match for etag * (create must not 412) (#112)", async () => {
    const { client, calls } = clientWith({}, () => ({ status: 201 }));
    expect(
      await client.putFile(
        "snapshots.json",
        '{"version":1,"snapshots":[]}',
        "application/json; charset=utf-8",
        "*"
      )
    ).toEqual({ ok: true, etag: null });
    expect((calls[1].init.headers as Record<string, string>)["If-Match"]).toBeUndefined();
  });

  test("putFile MKCOLs nested parent folders before PUT", async () => {
    const { client, calls } = clientWith({}, (_url, init) => {
      if ((init.method as string) === "MKCOL") return { status: 201 };
      return { status: 201 };
    });
    expect(
      await client.putFile("snapshots/snap-1.html", "<html></html>", "text/html; charset=utf-8")
    ).toEqual({ ok: true, etag: null });
    expect(calls.map((c) => c.init.method + " " + c.url)).toEqual([
      "MKCOL " + DIR,
      "MKCOL " + DIR + "snapshots/",
      "PUT " + DIR + "snapshots/snap-1.html",
    ]);
  });
});

describe("extension/dav.js deleteFile", () => {
  test("maps 204/404 to ok and other statuses to kinds", async () => {
    const gone = clientWith({}, () => ({ status: 204 }));
    expect(await gone.client.deleteFile("snapshots/snap-1.html")).toEqual({ ok: true });

    const missing = clientWith({}, () => ({ status: 404 }));
    expect(await missing.client.deleteFile("snapshots/snap-1.html")).toEqual({ ok: true });

    const denied = clientWith({}, () => ({ status: 401 }));
    expect(await denied.client.deleteFile("snapshots/snap-1.html")).toMatchObject({
      ok: false,
      kind: "unauthorized",
    });

    const offline = clientWith({}, () => ({ status: 0 }));
    expect(await offline.client.deleteFile("snapshots/snap-1.html")).toEqual({
      ok: false,
      kind: "network",
    });
  });
});


describe("extension/dav.js large-library helpers (#68/#69)", () => {
  test("getBookmarks fetches html and json in parallel", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const { client, calls } = clientWith({}, async (url) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 20));
      inFlight -= 1;
      return url.endsWith("bookmarks.html")
        ? { status: 200, body: "<DL><p></DL><p>", etag: '"e1"' }
        : { status: 200, body: '{"bookmarks":[]}' };
    });
    const res = await client.getBookmarks();
    expect(res.ok).toBe(true);
    expect(maxInFlight).toBeGreaterThanOrEqual(2);
    expect(calls.map((c) => c.url).sort()).toEqual(
      [DIR + "bookmarks.html", DIR + "bookmarks.json"].sort()
    );
  });

  test("getBookmarks honors If-None-Match and returns notModified on 304", async () => {
    const { client, calls } = clientWith({}, () => ({ status: 304, etag: '"abc"' }));
    const res = await client.getBookmarks({ ifNoneMatch: '"abc"', pair: {html: '"abc"',metadata: '"side"'} });
    expect(res).toMatchObject({ ok: true, notModified: true, etag: '"abc"' });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["If-None-Match"]).toBe('"abc"');
  });

  test("request abort maps to timeout kind", async () => {
    const mock = fetchMock(async (_url, init) => {
      await new Promise<void>((_resolve, reject) => {
        const signal = init.signal as AbortSignal | undefined;
        if (!signal) {
          reject(new Error("missing signal"));
          return;
        }
        if (signal.aborted) {
          const err = new Error("aborted");
          (err as Error & { name: string }).name = "AbortError";
          reject(err);
          return;
        }
        signal.addEventListener("abort", () => {
          const err = new Error("aborted");
          (err as Error & { name: string }).name = "AbortError";
          reject(err);
        });
      });
      return { status: 200 };
    });
    const client = DavflareDav.createDavClient({
      instanceUrl: "https://drive.example",
      username: "walter",
      password: "s3cret",
      fetchImpl: mock.fetch,
      timeoutMs: 40,
    });
    expect(await client.getBookmarks()).toEqual({ ok: false, kind: "timeout" });
  });

  test("putBookmarks returns response etag when present", async () => {
    const { client } = clientWith({}, (url, init) => {
      if ((init.method as string) === "MKCOL") return { status: 405 };
      if (url.endsWith("bookmarks.html")) return { status: 204, etag: '"new"' };
      return { status: 204 };
    });
    expect(await client.putBookmarks({ html: "x", json: "{}" })).toEqual({
      ok: true,
      jsonSaved: true,
      etag: '"new"',
      pair: { html: '"new"', metadata: undefined },
    });
  });

  test("5xx surfaces as httpNNN so UI can show the status code", async () => {
    const { client } = clientWith({}, () => ({ status: 524, body: "timeout" }));
    expect(await client.getBookmarks()).toEqual({
      ok: false,
      kind: "http524",
      status: 524,
    });
  });
});

describe("bookmark files behind a transforming proxy", () => {
  test("uses both original validators when compression weakens the JSON ETag", async () => {
    const calls: MockCall[] = [];
    const client = DavflareDav.createDavClient({
      instanceUrl: "https://drive.example",
      fetchImpl: async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        const headers = init.headers as Record<string, string>;
        if (init.method !== "GET") return new Response(null, { status: 204 });
        if (url.endsWith(".json")) {
          const json = '{"bookmarks":[]}';
          return headers.Range ? new Response(json, {
            status: 206, headers: { "Content-Range": "bytes 0-15/16", etag: '"json"' },
          }) : new Response(json, { headers: { etag: 'W/"json"' } });
        }
        if (!headers.Range) return new Response("书签");
        return new Response("书签", {
          status: 206,
          headers: { "Content-Range": "bytes 0-5/6", etag: '"original"' },
        });
      },
    });
    const read = await client.getBookmarks();
    expect(read).toMatchObject({ ok: true, etag: '"original"', html: "书签" });
    expect((calls[0].init.headers as Record<string, string>).Range).toBe("bytes=0-");
    expect((calls[1].init.headers as Record<string, string>).Range).toBe("bytes=0-");
    expect(read.pair).toMatchObject({ html: '"original"', metadata: '"json"' });
    const saved = await client.putBookmarks({ html: "updated", json: read.jsonText, etag: read.etag, pair: read.pair });
    expect(saved).toMatchObject({ ok: true, jsonSaved: true });
    const puts = calls.filter(c => c.init.method === "PUT");
    expect(puts.map(c => new Headers(c.init.headers).get("If-Match"))).toEqual(['"original"', '"json"']);
    expect(puts.every(c => !new Headers(c.init.headers).has("If-None-Match"))).toBe(true);
  });

  test("rejects a truncated JSON range even if its prefix is valid JSON", async () => {
    const client = DavflareDav.createDavClient({
      instanceUrl: "https://drive.example",
      fetchImpl: async (url: string) => url.endsWith(".json")
        ? new Response('{"bookmarks":[]}', { status: 206, headers: { "Content-Range": "bytes 0-16/17" } })
        : new Response("<DL></DL>", { headers: { etag: '"h"' } }),
    });
    expect(await client.getBookmarks()).toMatchObject({ ok: false });
  });

  test("retries JSON on 416 without dropping its cache condition", async () => {
    const { client, calls } = clientWith({}, (url, init) => {
      if (url.endsWith(".json") && (init.headers as Record<string, string>).Range) return { status: 416 };
      return { status: 304 };
    });
    const pair = { html: '"h"', metadata: '"m"' };
    expect(await client.getBookmarks({ ifNoneMatch: pair.html, pair })).toMatchObject({ notModified: true });
    expect(calls[2].init.headers).toMatchObject({ "If-None-Match": pair.metadata });
    expect(calls[2].init.headers).not.toHaveProperty("Range");
  });

  test("a server ignoring Range and returning weak metadata still cannot be overwritten", async () => {
    const { client, calls } = clientWith({}, url => url.endsWith(".json")
      ? { status: 200, body: '{"bookmarks":[]}', etag: 'W/"m"' }
      : { status: 200, body: "<DL></DL>", etag: '"h"' });
    const read = await client.getBookmarks();
    expect(await client.putBookmarks({ ...read, json: read.jsonText })).toMatchObject({ ok: false, kind: "conflict" });
    expect(calls.every(c => c.init.method === "GET")).toBe(true);
  });

  test.each(["bytes 1-3/4", "bytes 0-2/10", "bytes 0-4/5", ""])(
    "rejects a partial or truncated HTML response (%s)", async range => {
      const client = DavflareDav.createDavClient({
        instanceUrl: "https://drive.example",
        fetchImpl: async (url: string) => url.endsWith(".html")
          ? new Response("abc", { status: 206, headers: { "Content-Range": range } })
          : new Response('{"bookmarks":[]}'),
      });
      expect(await client.getBookmarks()).toMatchObject({ ok: false });
    }
  );

  test("retries an unsatisfiable range without Range, retaining the cache validator", async () => {
    const { client, calls } = clientWith({}, (url, init) => {
      if (url.endsWith(".json")) return { status: 404 };
      if ((init.headers as Record<string, string>).Range) return { status: 416 };
      return { status: 200, body: "", etag: '"empty"' };
    });
    expect(await client.getBookmarks({ ifNoneMatch: '"previous"' })).toMatchObject({
      ok: true, html: "", etag: '"empty"',
    });
    expect((calls[2].init.headers as Record<string, string>)["If-None-Match"]).toBe('"previous"');
  });
});

test("bookmark reads reject a sidecar from another HTML revision", async () => {
  const { client } = clientWith({}, url => ({
    status: 200,
    body: url.endsWith(".html") ? "<DL></DL>\n<!-- Davflare revision new paired -->" :
      JSON.stringify({bookmarks:[], davflareRevision:"old"}),
  }));
  expect(await client.getBookmarks()).toMatchObject({ok:false,kind:"conflict"});
});

test("conditional reads validate both files and reload a mixed 304/200 pair", async () => {
  const { client, calls } = clientWith({}, (url, init) => {
    const headers = init.headers as Record<string, string>;
    if (url.endsWith(".html")) return headers["If-None-Match"]
      ? { status: 304, etag: '"html"' }
      : { status: 200, body: "<DL></DL>", etag: '"html"' };
    return { status: 200, body: '{"bookmarks":[]}', etag: '"new-meta"' };
  });
  const response = await client.getBookmarks({
    ifNoneMatch: '"html"', pair: { html: '"html"', metadata: '"old-meta"' },
  });
  expect(calls[1].init.headers).toMatchObject({ "If-None-Match": '"old-meta"' });
  expect(response).toMatchObject({ ok: true, pair: { html: '"html"', metadata: '"new-meta"' } });
  expect(response.notModified).not.toBe(true);
});

test("an old cache without a sidecar validator cannot overwrite a library", async () => {
  const { client, calls } = clientWith({}, () => ({status: 200}));
  expect(await client.putBookmarks({ html: "<DL></DL>", json: "{}", etag: '"h"' }))
    .toMatchObject({ok:false,kind:"conflict"});
  expect(calls).toHaveLength(0);
});

test("optional request diagnostics omit secrets and cannot interrupt writes", async () => {
  const events: unknown[] = [];
  const { client } = clientWith({
    basePath:"private",
    onDiagnostic(event:unknown) { events.push(event); throw Error("ignored"); },
  }, url => ({status:url.endsWith(".json") ? 503 : 200, body:"private note", etag:'"revision"'}));
  expect((await client.putFile("bookmarks.html","secret", "text/html")).ok).toBe(true);
  await client.getFile("bookmarks.json");
  await client.probe();
  expect(events).toEqual([
    {method:"MKCOL", phase:"other", status:200, kind:null, durationMs:expect.any(Number)},
    {method:"PUT", phase:"html", status:200, kind:null, durationMs:expect.any(Number)},
    {method:"GET", phase:"metadata", status:503, kind:"http503", durationMs:expect.any(Number)},
    {method:"PROPFIND", phase:"other", status:200, kind:null, durationMs:expect.any(Number)},
  ]);
});

test("snapshot creation is exclusive and a weak validator cannot replace the index", async () => {
  const {client, calls} = clientWith({}, (_, init) => ({status: init.method === "PUT" ? 412 : 201}));
  expect(await client.putFile("snapshots.json","{}", "application/json", undefined, {createOnly:true}))
    .toMatchObject({ok:false,kind:"conflict"});
  expect(calls[1].init.headers).toMatchObject({"If-None-Match":"*"});
  expect(await client.putFile("snapshots.json","{}", "application/json", 'W/"weak"'))
    .toMatchObject({ok:false,kind:"conflict"});
  expect(calls.filter(c => c.init.method === "PUT")).toHaveLength(1);
});

test("a successful empty metadata response is not an absent sidecar", async () => {
  const {client} = clientWith({}, url => ({status:url.endsWith(".json") ? 204 : 200, etag:'"1"'}));
  expect(await client.getBookmarks()).toMatchObject({ok:false,kind:"invalidMetadata"});
});

test("standalone WebDAV uses the supplied path, never adding /webdav or following redirects",async()=>{
 const {client,calls}=clientWith({instanceUrl:"webdav+https://dav.example/root/"},()=>({status:207}));
 await client.probe();
 expect(calls[0]).toMatchObject({url:"https://dav.example/root/",init:{redirect:"error",credentials:"omit"}});
});
