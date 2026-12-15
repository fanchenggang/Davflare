import { InMemoryBucket, makeContext, basicAuthHeader } from "../testInMemoryBucket";
import { onRequestGet as catalog } from "../../../functions/api/catalog";
import { onRequestGet as search } from "../../../functions/api/search";
import { onRequest as history } from "../../../functions/api/history";
import { onRequest as review } from "../../../functions/api/image-review";
import { onRequest as login } from "../../../functions/api/session";
import { onRequest as webdav } from "../../../functions/webdav/protocol";
import { sessionRequest } from "../../../functions/_session";
import { snapshot } from "../../../functions/_history";
import { withStorageQuota } from "../../../functions/_storage";

const origin = "https://drive.example";
const auth = basicAuthHeader();
function setup() {
  const raw = new InMemoryBucket();
  const env = {
    BUCKET: raw.asBucket(),
    HISTORY: new InMemoryBucket().asBucket(),
    WEBDAV_USERNAME: "user",
    WEBDAV_PASSWORD: "pass",
  };
  function context(path: string, method = "GET", Authorization = auth) {
    return makeContext(
      new Request(origin + "/api/" + path, {
        method,
        headers: { Authorization, Origin: origin, "X-Davflare-UI": "1" },
      }),
      env
    );
  }
  return { raw, env, context };
}
it("scopes browser sessions to the site, handle, password, lifetime and UI", async () => {
  const { context, env } = setup();
  expect((await login(context("session", "POST", "bad"))).status).toBe(401);
  expect((await login(context("session", "DELETE"))).headers.get("Set-Cookie")).toContain(
    "Max-Age=0"
  );
  for (const url of ["http://drive.example/api/session", origin + "/api/session"]) {
    expect((await login(makeContext(new Request(url), env))).status).toBe(403);
  }
  const result = await login(context("session", "POST"));
  const header = result.headers.get("Set-Cookie")!;
  expect(header).toContain("Secure; HttpOnly; SameSite=Strict");
  const { nonce } = (await result.json()) as { nonce: string };
  const Cookie = header.split(";")[0];
  const request = (overrides = {}, path = "/api/catalog") =>
    new Request(origin + path, {
      headers: {
        Authorization: "Session " + nonce,
        Cookie,
        "X-Davflare-UI": "1",
        ...overrides,
      },
    });
  expect(
    (await sessionRequest(request({ Cookie: "other=1; " + Cookie }), env))?.headers.get(
      "Authorization"
    )
  ).toBe(auth);
  const basic = context("catalog").request;
  expect(await sessionRequest(basic, env)).toBe(basic);
  for (const overrides of [
    { Cookie: "" },
    { Cookie: Cookie.replace(/\d{13}/, "1000000000000") },
    { Origin: "https://other.example" },
    { "X-Davflare-UI": "0" },
    { Cookie: Cookie + "x" },
  ])
    expect(await sessionRequest(request(overrides), env)).toBeNull();
  expect(await sessionRequest(request({}, "/share/test"), env)).toBeNull();
  expect(await sessionRequest(request(), { ...env, WEBDAV_PASSWORD: "changed" })).toBeNull();
});
it("aggregates private bytes without exposing private paths and bounds sparse searches", async () => {
  const { context, raw } = setup();
  for (const endpoint of [catalog, review, history])
    expect((await endpoint(context("test", "GET", ""))).status).toBe(401);
  raw.seed(
    ["trash/a", "img/b", "other", "storage.json"].map((key) => ({
      key: "_$flaredrive$/" + key,
      body: "x",
    }))
  );
  raw.seed(Array.from({ length: 505 }, (_, i) => ({ key: "a/" + i, body: "ok" })));
  raw.seed([{ key: "zz.txt", body: "x" }]);
  const page = (await (await catalog(context("catalog"))).json()) as any;
  expect(page.totals).toEqual({ trash: 1, images: 1, internal: 1 });
  expect(page.items[0].key).toMatch(/^a\//);
  expect(
    (
      (await (
        await catalog(context("catalog?cursor=" + encodeURIComponent(page.cursor)))
      ).json()) as any
    ).cursor
  ).toBeNull();
  const result = (await (await search(context("search?q=zz&paged=1"))).json()) as any;
  expect(result).toMatchObject({ items: [], hasMore: true });
  expect(
    await (
      await search(
        context("search?q=zz&paged=1&cursor=" + encodeURIComponent(result.nextCursor))
      )
    ).json()
  ).toMatchObject({ items: [{ key: "zz.txt" }], hasMore: false });
});
it("keeps a preimage on overwrite and again on restore", async () => {
  const { raw, context, env } = setup();
  raw.seed([{ key: "a", body: "original", contentType: "text/plain" }]);
  const ctx = context("history?key=a");
  const disabled = makeContext(ctx.request, { ...env, HISTORY: undefined });
  expect(await (await history(disabled)).json()).toMatchObject({ enabled: false });
  for (const path of ["history", "history?key=../secret", "history?key=_$flaredrive$/trash/x"])
    expect((await history(context(path))).status).toBe(400);
  expect((await history(context("history?key=a&id=bad", "POST"))).status).toBe(400);
  const { bucket } = withStorageQuota(env.BUCKET, ctx.request, undefined, env.HISTORY);
  await bucket.put("a", "changed");
  const list = async () => ((await (await history(ctx)).json()) as any).versions;
  const versions = await list();
  expect(versions).toHaveLength(1);
  const restore = (key: string) =>
    history(context("history?key=" + key + "&id=" + versions[0].id, "POST"));
  expect((await restore("b")).status).toBe(404);
  expect((await restore("a")).status).toBe(200);
  expect(await (await bucket.get("a"))!.text()).toBe("original");
  expect(await list()).toHaveLength(2);
  const file = await bucket.head("a");
  await expect(snapshot(env.BUCKET, env.BUCKET, file)).rejects.toThrow(/separate/);
  await bucket.put("a", "", { httpMetadata: { contentType: "application/x-directory" } });
  await expect(restore("a")).rejects.toThrow(/folder/);
  await bucket.delete("a");
  await expect(snapshot(env.BUCKET, env.HISTORY, file)).rejects.toThrow(/changed/);
});
it("scans only eligible user text and restores archived images", async () => {
  const { raw, context, env } = setup();
  const id = "a".repeat(32),
    key = "_$flaredrive$/img/" + id;
  raw.seed([
    { key, body: "content", customMetadata: { name: "a.png" } },
    { key: "x.md", body: "![](/i/" + id + ")" },
    { key: "x.bin", body: "/i/" + "b".repeat(32) },
  ]);
  const report = async () => (await review(context("image-review"))).json();
  expect(await report()).toMatchObject({ refs: [id], skipped: 1, hidden: [] });
  const change = (path: string) => review(context("image-review?id=" + path, "POST"));
  expect((await change("bad")).status).toBe(400);
  expect((await change(id)).status).toBe(204);
  expect((await change(id)).status).toBe(404);
  expect(await env.BUCKET.head(key)).toBeNull();
  expect(await report()).toMatchObject({ hidden: [{ id, name: "a.png" }] });
  expect((await change(id + "&restore=1")).status).toBe(204);
  expect(await (await env.BUCKET.get(key))!.text()).toBe("content");
});

it("rejects DELETE if a literal URL fragment reaches the handler", async () => {
  const { env } = setup();
  const request = new Request(origin + "/webdav/file#fragment", {
    method: "DELETE",
    headers: { Authorization: auth },
  });
  expect((await webdav(makeContext(request, env))).status).toBe(400);
});
