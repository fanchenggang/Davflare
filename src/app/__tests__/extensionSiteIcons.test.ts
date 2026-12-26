import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { vi } from "vitest";

const source = readFileSync("extension/library/siteIcons.js", "utf8");
const png = readFileSync("extension/icons/icon32.png").toString("base64");
function fixture() {
  localStorage.clear();
  const cfg = {
    instanceUrl: "https://drive.test",
    username: "test",
    password: "test",
  };
  const client = {
    getFile: vi.fn().mockResolvedValue({ ok: true, missing: true }),
    putFile: vi.fn().mockResolvedValue({ ok: true }),
  };
  const state = {
    scope: "scope",
    etag: '"books"',
    model: {
      bookmarks: [
        { url: "https://a.test/private?secret=abc" },
        { url: "https://a.test/second" },
        { url: "https://b.test/" },
        { url: "https://deleted.test/", deleted: true },
        { url: "file:///tmp/ignore" },
      ],
    },
  };
  const fetch = vi.fn(async (url: string) => {
    expect(url).toMatch(/^chrome-extension:\/\/test\/_favicon\//);
    return new Response(Buffer.from(png, "base64"));
  });
  const api = runInNewContext(source + "\nSiteIcons", {
    state,
    localStorage,
    URL,
    btoa,
    atob,
    fetch,
    chrome: {
      runtime: { getURL: (part: string) => "chrome-extension://test/" + part },
    },
    storageMode: (url: string) =>
      url.startsWith("https:") ? "davflare" : "other",
    LibraryTools: { scope: () => "scope" },
    loadConfig: async () => cfg,
  });
  return {
    client,
    state,
    cfg,
    fetch,
    sync: (force = false) => api.sync({ client, cfg }, force),
  };
}
test("only local icons for distinct live origins are synced, bounded by a separate create-only write", async () => {
  const { client, fetch, sync } = fixture();
  await sync();
  expect(fetch).toHaveBeenCalledTimes(3); // placeholder + two sites
  expect(client.putFile).toHaveBeenCalledOnce();
  const [file, body, type, , opts] = client.putFile.mock.calls[0];
  expect([file, type, opts]).toEqual([
    "davflare-favicons.json",
    "application/json",
    { createOnly: true },
  ]);
  expect(JSON.parse(body)).toEqual({
    version: 1,
    images: [png],
    sites: [
      ["https://a.test", 0],
      ["https://b.test", 0],
    ],
  });
  await sync();
  expect(client.getFile).toHaveBeenCalledOnce();
  client.getFile.mockResolvedValue({ ok: true, text: body, etag: '"old"' });
  await sync(true);
  expect(client.getFile).toHaveBeenCalledTimes(2);
  expect(client.putFile).toHaveBeenCalledOnce();
});
test("conflicts never overwrite another client or back off as if successful", async () => {
  const { client, sync } = fixture();
  client.getFile.mockResolvedValue({
    ok: true,
    etag: '"prev"',
    text: '{"version":1,"images":[],"sites":[]}',
  });
  client.putFile.mockResolvedValue({ ok: false, kind: "conflict" });
  await sync();
  expect(client.putFile.mock.calls[0].slice(3)).toEqual([
    '"prev"',
    { createOnly: false },
  ]);
  expect(client.putFile).toHaveBeenCalledOnce();
  await sync();
  expect(client.getFile).toHaveBeenCalledTimes(2);
});
test("unsupported modes, malformed remote files and account changes prevent icon writes", async () => {
  const { cfg, client, state, sync } = fixture();
  for (const url of ["local:", "webdav+https://other.test"]) {
    cfg.instanceUrl = url;
    await sync();
  }
  expect(client.getFile).not.toHaveBeenCalled();
  cfg.instanceUrl = "https://drive.test";
  client.getFile
    .mockResolvedValueOnce({ ok: true, etag: '"x"', text: "not json" })
    .mockResolvedValueOnce({
      ok: true,
      etag: 'W/"old"',
      text: '{"version":1,"images":[],"sites":[]}',
    });
  await sync();
  await sync();
  const read = sync();
  state.scope = "other";
  await read;
  expect(client.putFile).not.toHaveBeenCalled();
});
