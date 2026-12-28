// @vitest-environment node
import "../../../extension/collectionClient.js";

const client = (globalThis as any).DavflareCollections;
const cfg = {
  instanceUrl: "https://drive.invalid/",
  username: "user",
  password: "secret",
  basePath: "Travel/%E4%BA%AC%E9%83%BD",
};
const target = { id: "trip", etag: '"old"', updatedAt: "2024" };
afterEach(() => vi.unstubAllGlobals());
test("local, standalone and unsupported endpoints never receive credentials", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const instanceUrl of ["local:", "webdav+https://example.org", ""]) {
    await expect(client.list({ ...cfg, instanceUrl })).rejects.toThrow(
      "unsupported",
    );
  }
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(new Response("old server"));
  await expect(client.list(cfg)).rejects.toThrow();
});
test("extension follows pagination, pins credentials to the instance and updates only selected references", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ collections: [target], cursor: "/+" }),
    )
    .mockResolvedValueOnce(
      Response.json({ collections: [{ id: "other", updatedAt: "2025" }] }),
    )
    .mockResolvedValueOnce(Response.json({ failures: [] }));
  vi.stubGlobal("fetch", fetch);
  await client.attach(cfg, "trip", "guide");
  expect(fetch.mock.calls[1][0]).toContain("cursor=%2F%2B");
  const [url, init] = fetch.mock.calls[2];
  expect(url).toBe("https://drive.invalid/api/collections");
  expect(init.redirect).toBe("error");
  expect(init.method).toBe("PATCH");
  expect(init.headers.get("If-Match")).toBe(target.etag);
  expect(init.headers.get("Authorization")).toBe(
    "Basic " + btoa("user:secret"),
  );
  expect(JSON.parse(init.body).add).toEqual([
    { kind: "bookmark", library: "Travel/京都", bookmarkId: "guide" },
  ]);
  expect(init.body).not.toContain("secret");
});
test("lost association responses reconcile only matching revisions and retry only the missing reference", async () => {
  let revision = "";
  const fetchImpl = vi
    .fn()
    .mockImplementationOnce(async (_, init) => {
      revision = JSON.parse(init.body).mutationId;
      expect(init.headers.has("Authorization")).toBe(false);
      throw Error("network");
    })
    .mockImplementationOnce(async () =>
      Response.json({
        revision,
        items: [{ library: "Travel/京都", bookmarkId: "guide" }],
      }),
    );
  const saved = await client.add(
    { ...cfg, fetchImpl },
    null,
    ["guide", "missing"],
    "Trip",
  );
  expect(saved.failures).toEqual([1]);
  fetchImpl
    .mockRejectedValueOnce(Error("timeout"))
    .mockResolvedValueOnce(Response.json({ revision: "different" }));
  await expect(
    client.add({ ...cfg, fetchImpl }, target, ["guide"]),
  ).rejects.toThrow("timeout");
});
test("partial or deleted destinations cannot be marked saved", async () => {
  const fetchImpl = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ collections: [] }))
    .mockResolvedValueOnce(Response.json({ collections: [target] }))
    .mockResolvedValueOnce(Response.json({ failures: [0] }));
  await expect(
    client.attach({ ...cfg, fetchImpl }, "trip", "a"),
  ).rejects.toThrow("missing");
  await expect(
    client.attach({ ...cfg, fetchImpl }, "trip", "a"),
  ).rejects.toThrow("unavailable");
});
test("capability probe uses one page and distinguishes an old instance from temporary outages", async () => {
  const fetchImpl = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ collections: [], cursor: "more" }))
    .mockResolvedValueOnce(new Response("old", { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({}));
  const instance = { ...cfg, fetchImpl };
  expect(await client.available(instance)).toBe(true);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(await client.available(instance)).toBe(false);
  await expect(client.available(instance)).rejects.toThrow("503");
  await expect(client.list(instance)).rejects.toThrow("upgrade");
});
