import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";
import { mount } from "./sdk.mjs";
const entry = (profile, path = "", op = "list", cursor = "") =>
  new Request("https://mount.invalid/v1/" + op + "?" + new URLSearchParams({ profile, path, cursor }), {
    headers: { Range: "bytes=0-3" },
  });
test("SDK rejects traversal, oversized pages and unknown providers", async () => {
  const broken = mount({ custom: () => ({ list: () => ({ items: Array(201) }) }) });
  for (const [url, status] of [
    [entry("custom", "../x"), 400],
    [entry("custom"), 502],
    [entry("other"), 403],
  ])
    assert.equal((await broken.fetch(url, {})).status, status);
});
test("releases, OneDrive and Google Drive keep tokens outside listings and redirects", async (t) => {
  const env = {
    ONEDRIVE_TOKEN: "secret",
    ONEDRIVE_ROOT: "top",
    GOOGLE_TOKEN: "secret",
    GOOGLE_ROOT: "top",
    GITHUB_REPOSITORY: "example/drive",
    GITHUB_TOKEN: "secret",
  };
  const asset = {
    id: 123,
    name: "Guide.txt",
    size: 4,
    mimeType: "text/plain",
    file: { mimeType: "text/plain" },
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url) === "https://cdn.example.org/download") {
      assert.deepEqual(init.headers, { Range: "bytes=0-3" });
      return new Response("data", { status: 206 });
    }
    assert.equal(init.headers.Authorization, "Bearer secret");
    if (
      String(url).includes("alt=media") ||
      String(url).endsWith("/content") ||
      String(url).endsWith("/assets/123")
    )
      return Response.redirect("https://cdn.example.org/download");
    if (String(url).includes("googleapis.com")) return Response.json({ files: [asset] });
    if (String(url).includes("graph.microsoft.com"))
      return Response.json(String(url).includes("children") ? { value: [asset] } : asset);
    if (String(url).includes("tags/")) return Response.json({ id: 1, tag_name: "v1", assets: [asset] });
    return Response.json([asset]);
  });
  for (const [profile, path] of [
    ["github", "v1"],
    ["onedrive", ""],
    ["google", ""],
  ]) {
    const file = path ? path + "/Guide.txt" : "Guide.txt";
    const result = await (await worker.fetch(entry(profile, path), env)).json();
    assert.equal(result.items[0].name, "Guide.txt");
    assert.equal(result.items[0].id, undefined);
    assert.equal((await (await worker.fetch(entry(profile, file, "stat"), env)).json()).size, 4);
    const data = await worker.fetch(entry(profile, file, "content"), env);
    assert.equal(data.status, 206);
    assert.equal(await data.text(), "data");
  }
});
test("S3 signs requests, handles prefixes and returns continuation tokens", async (t) => {
  const env = { S3_BUCKET_URL: "https://s3.example/drive", S3_KEY: "key", S3_SECRET: "secret" };
  t.mock.method(globalThis, "fetch", async (request) => {
    assert.match(request.headers.get("Authorization"), /^AWS4-/);
    assert.equal(new URL(request.url).searchParams.get("prefix"), "public/");
    return new Response(
      "<ListBucketResult><CommonPrefixes><Prefix>public/dir/</Prefix></CommonPrefixes><Contents><Key>public/a</Key><Size>4</Size></Contents><NextContinuationToken>next</NextContinuationToken></ListBucketResult>",
    );
  });
  const r = await worker.fetch(entry("s3", "public"), env);
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.deepEqual(
    data.items.map((i) => i.name),
    ["dir", "a"],
  );
  assert.equal(data.nextCursor, "next");
});
