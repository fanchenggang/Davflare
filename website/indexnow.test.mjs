import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, notify } from "./indexnow.mjs";
import { fingerprint } from "./lastmod.mjs";
import worker from "./worker.mjs";

const origin = "https://davflare.com/";
const key = "a".repeat(32);
const proof = origin + "indexnow-" + key + ".txt";
const html = "<main>Published page</main>";
const v1 = ["2026-12-30", "old"];
const v2 = ["2026-12-30", fingerprint(html)];
const before = { "": v1, "zh/": v1, "removed/": v1 };
const after = { "": ["2026-12-31", v1[1]], "zh/": v2, "guides/new/": v2 };
const pages = changes(before, after);

test("same-day edits, new and removed URLs count, date-only changes do not", () => {
  assert.deepEqual(pages.map(p => p.url), ["zh/", "guides/new/", "removed/"].map(path => origin + path));
  assert.deepEqual(changes(before, after, true), [pages[1]]);
  assert.deepEqual(changes(after, after), []);
  for (const path of ["//other.com/", "../", "?url=", "x/#", "https://example.net/"])
    assert.throws(() => changes({}, { [path]: v2 }), /Invalid site path/);
});

test("only the production hostname and exact proof URL expose the key", async () => {
  const read = (url, method = "GET", env = { INDEXNOW_KEY: key }) =>
    worker.fetch(new Request(url, { method }), env);
  const response = await read(proof);
  assert.equal(await response.text(), key);
  assert.match(response.headers.get("Content-Type"), /text\/plain/);
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex");
  assert.equal(await (await read(proof, "HEAD")).text(), "");
  for (const args of [[proof + "?x"], [proof, "POST"], [proof, "GET", {}],
    [proof.replace(key, "wrong")], [proof.replace("davflare.com", "www.davflare.com")]])
    assert.equal((await read(...args)).status, 404);
});

function mock(status, override = {}) {
  const sent = [];
  const sitemap = Object.keys(after).map(path => `<loc>${origin}${path}</loc>`).join("");
  const request = async (url, options) => {
    if (options) {
      assert.equal(url, "https://api.indexnow.org/indexnow");
      assert.equal(options.method, "POST");
      sent.push(JSON.parse(options.body));
      return new Response(null, { status });
    }
    if (Object.hasOwn(override, url)) return override[url];
    if (url === proof) return new Response(key);
    if (url === origin + "sitemap.xml") return new Response(sitemap);
    return new Response(html, { status: url.endsWith("/removed/") ? 404 : 200 });
  };
  return { request, sent };
}

test("successful and pending notifications contain one batch of canonical changes", async () => {
  for (const code of [200, 202]) {
    const { request, sent } = mock(code);
    await notify([], key, request);
    assert.equal(sent.length, 0);
    await notify(pages, key, request);
    assert.deepEqual(sent, [{
      key, keyLocation: proof, host: "davflare.com", urlList: pages.map(page => page.url),
    }]);
  }
});

test("missing proof, stale HTML, missing sitemap entry and unconfirmed deletion block the whole batch", async () => {
  for (const [url, data] of [[proof, "mismatch"], [origin + "zh/", "<main>Old</main>"],
    [origin + "sitemap.xml", `<loc>${origin}</loc>`], [origin + "removed/", html]]) {
    const { request, sent } = mock(200, { [url]: new Response(data) });
    await assert.rejects(notify(pages, key, request), /not live/);
    assert.equal(sent.length, 0);
  }
});

test("report a rejected submission without blind retries", async () => {
  const { request, sent } = mock(429);
  await assert.rejects(notify(pages, key, request), /429/);
  assert.equal(sent.length, 1);
});
