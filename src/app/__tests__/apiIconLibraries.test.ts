import { InMemoryBucket, basicAuthHeader, makeContext } from "../testInMemoryBucket";
import * as libraries from "../../../functions/api/icon-libraries";
import * as links from "../../../functions/api/icon-subscriptions";
import * as images from "../../../functions/api/images";
import { imageObjectKey } from "../../../functions/_images";
import { saveFeatureFlags, DEFAULT_FEATURE_FLAGS } from "../../../functions/_flags";
import type { IconLibrary } from "../../../shared/iconLibrary";

const draft = {
  name: "A",
  description: "original",
  icons: [{ name: "one", url: "https://icons.test/1.png" }],
};
function instance() {
  const bucket = new InMemoryBucket();
  const env = { BUCKET: bucket.asBucket(), WEBDAV_USERNAME: "user", WEBDAV_PASSWORD: "pass" };
  const send = async (
    path: string,
    method = "GET",
    body?: unknown,
    version?: string,
    authenticated = true,
  ) => {
    const request = new Request(new URL(path, "https://demo.test"), {
      method,
      headers: {
        ...(authenticated ? { Authorization: basicAuthHeader() } : {}),
        ...(version ? { "If-Match": '"' + version + '"' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const api = new URL(request.url).pathname === "/api/icon-libraries" ? libraries : links;
    const handler =
      method === "GET" ? api.onRequestGet : method === "POST" ? api.onRequestPost : api.onRequestDelete;
    return handler(makeContext(request, env));
  };
  async function change(path: string, body?: unknown, item?: IconLibrary, method = "POST") {
    const res = await send(path + (item ? "?id=" + item.id : ""), method, body, item?.etag);
    expect(res.status).toBe(200);
    return ((await res.json()) as { library: IconLibrary }).library;
  }
  return { send, change, bucket, env };
}
const lib = "/api/icon-libraries";
const sub = "/api/icon-subscriptions";

test("two clients cannot overwrite, republish, revoke or remove a newer revision", async () => {
  const { send, change } = instance();
  const first = await change(lib, draft);
  const a = await change(sub, undefined, first);
  const edited = { ...draft, description: "client-B" };
  const saved = await change(lib, edited, a);
  const read = async () => (await send(a.url!, "GET", undefined, undefined, false)).json();
  expect(await read()).toEqual(draft);
  const b = await change(sub, undefined, saved);
  expect(b.url).toBe(a.url);
  for (const path of [lib, sub])
    for (const method of ["POST", "DELETE"]) {
      expect(
        (await send(path + "?id=" + a.id, method, method === "POST" ? draft : undefined, a.etag)).status,
      ).toBe(412);
    }
  expect((await send(lib + "?id=" + a.id, "POST", draft)).status).toBe(412);
  expect(await read()).toEqual(edited);
  expect(await (await send(lib)).json()).toEqual({ libraries: [b] });
  const writes = await Promise.all(
    ["A", "B"].map((description) =>
      send(lib + "?id=" + b.id, "POST", { ...draft, description }, b.etag),
    ),
  );
  expect(writes.map((x) => x.status).sort()).toEqual([200, 412]);
});

test("rename keeps a stable URL, a second client can recover, revoke and delete without reviving old links", async () => {
  const { send, change } = instance();
  const first = await change(lib, draft);
  const a = await change(sub, undefined, first);
  expect((await send(lib, "POST", draft)).status).toBe(409);
  const other = await change(lib, { ...draft, name: "Other" });
  const edited = await change(lib, { ...draft, name: "Renamed" }, a);
  const published = await change(sub, undefined, edited);
  expect(published.url).toBe(a.url);
  expect(await (await send(a.url!)).json()).toEqual({ ...draft, name: "Renamed" });
  const { libraries: items } = (await (await send(lib)).json()) as { libraries: IconLibrary[] };
  const restored = items.find((item) => item.id === a.id)!;
  expect(restored.url).toBe(a.url);
  expect(await (await send(sub)).json()).toMatchObject({ links: [{ url: a.url, libraryId: a.id }] });
  const revoked = await change(sub, undefined, restored, "DELETE");
  expect(revoked.url).toBeNull();
  expect((await send(a.url!)).status).toBe(404);
  const republished = await change(sub, undefined, revoked);
  expect(republished.url).not.toBe(a.url);
  expect((await send(a.url!)).status).toBe(404);
  expect((await send(lib + "?id=" + a.id, "DELETE", undefined, republished.etag)).status).toBe(200);
  expect((await send(republished.url!)).status).toBe(404);
  expect(await (await send(lib)).json()).toEqual({ libraries: [other] });
  expect((await send(lib + "?id=" + a.id, "POST", draft, republished.etag)).status).toBe(412);
});

test("only published snapshots are public and feature flags apply to every method", async () => {
  const { send, change, env } = instance();
  const item = await change(lib, draft);
  const published = await change(sub, undefined, item);
  for (const path of [lib, sub])
    for (const method of ["GET", "POST", "DELETE"])
      expect((await send(path, method, undefined, undefined, false)).status).toBe(401);
  expect((await send(sub + "?id=" + item.id)).status).toBe(404);
  expect((await send(sub + "?id=" + item.id + "." + "0".repeat(32))).status).toBe(404);
  expect((await send(lib, "POST", { ...draft, icons: [{}] })).status).toBe(400);
  expect((await send(lib, "POST", { ...draft, description: "测".repeat(360000) })).status).toBe(413);
  await saveFeatureFlags(env.BUCKET, { ...DEFAULT_FEATURE_FLAGS, imageHost: false });
  expect((await send(published.url!)).status).toBe(404);
  for (const path of [lib, sub])
    for (const method of ["GET", "POST", "DELETE"]) expect((await send(path, method)).status).toBe(404);
});

test("rename and delete keep image bytes, upload time, list ordering and display metadata consistent", async () => {
  const { env, bucket } = instance();
  const id = "a".repeat(32),
    newer = "b".repeat(32);
  bucket.seed(
    [id, newer].map((key, i) => ({
      key: imageObjectKey(key),
      body: "original",
      uploaded: new Date(2025, 0, i + 1),
      customMetadata: { name: key + ".png" },
    })),
  );
  const ctx = (method: string) =>
    makeContext(
      new Request("https://demo.test/api/images?id=" + id, {
        method,
        headers: { Authorization: basicAuthHeader() },
        body: method === "PATCH" ? JSON.stringify({ name: "新图" }) : undefined,
      }),
      env,
    );
  const before = await env.BUCKET.head(imageObjectKey(id));
  const renamed = await (await images.onRequestPatch(ctx("PATCH"))).json();
  const expected = { id, name: "新图", uploaded: before!.uploaded.toISOString(), etag: before!.etag };
  expect(renamed).toMatchObject(expected);
  expect(await (await images.onRequestGet(ctx("GET"))).json()).toMatchObject({
    images: [{ id: newer }, expected],
  });
  expect(await (await env.BUCKET.get(imageObjectKey(id)))!.text()).toBe("original");
  expect((await images.onRequestDelete(ctx("DELETE"))).status).toBe(200);
  expect((await env.BUCKET.list({ prefix: imageObjectKey(id) })).objects).toEqual([]);
});
