// One real local bucket shared by extension/WebDAV, the compiled CLI, API and MCP.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Bookmarks = require("../extension/bookmarks.js");
const { createDavClient } = require("../extension/dav.js");
const { saveBookmark } = require("../extension/quickSave.js");
const base = new URL(process.env.BASE);
assert.equal(base.hostname, "127.0.0.1");
const username = process.env.WEBDAV_USER;
const password = process.env.WEBDAV_PASS;
assert(username && password);
const library = "test-" + randomUUID();
const auth = "Basic " + Buffer.from(username + ":" + password).toString("base64");
const headers = { "Content-Type": "application/json", Authorization: auth };
const key = await fetch(new URL("/api/keys", base), {
  method: "POST", headers, body: JSON.stringify({ name: library }),
}).then(r => r.json());
assert(key.key && key.id);
const cli = (...args) => JSON.parse(execFileSync(process.execPath,
  ["cli/dist/index.js", "bm", ...args, "--library", library],
  { encoding: "utf8", env: { ...process.env, DAVFLARE_SERVER: base.origin, DAVFLARE_KEY: key.key } }));
async function api(path, body, status = 200) {
  const res = await fetch(new URL(path, base), {
    method: "POST", headers: { ...headers, Authorization: "Bearer " + key.key },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, status, path);
  return res;
}
try {
  const client = createDavClient({ instanceUrl: base.origin, basePath: library, username, password });
  const url = "https://example.org/qa#one";
  const save = (url) => saveBookmark({
    client, Bookmarks, readCache: async () => null, writeCache: async () => {},
    parseRemote: Bookmarks.parseRemoteLibrary,
  }, { url, title: "From extension", tags: ["QA"] });
  assert.equal((await save(url)).status, "saved");
  const { items: [first], version } = cli("search", "extension");
  assert.equal(first.url, url);
  const stale = await client.getBookmarks();
  cli("update", first.id, "--title", "CLI 编辑", "--if-version", version);
  const revision = (await client.getBookmarks()).pair.revision;
  assert(revision);
  assert.equal(cli("repair", "--revision", revision).repaired, false);
  const refused = await (await api("/mcp", {
    jsonrpc:"2.0", id:2, method:"tools/call",
    params:{name:"bookmarks", arguments:{library,action:"repair", revision:"stale"}},
  })).json();
  assert.equal(refused.result?.isError, true);
  const conflict = await client.putBookmarks({ html: stale.html, json: stale.jsonText, etag: stale.etag, pair: stale.pair });
  assert.equal(conflict.kind, "conflict");
  await api("/api/bookmarks", { library, action: "delete", id: first.id, version }, 409);
  assert.equal((await save(url + "more")).status, "saved");
  assert.equal(cli("list").total, 2);
  const result = await (await api("/mcp", {
    jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "bookmarks", arguments: { library, action: "delete", ids: [first.id] } },
  })).json();
  assert(result.result && !result.result.isError);
  assert.equal(cli("trash").items[0].title, "CLI 编辑");
  cli("restore", first.id);
  const restored = Bookmarks.parseRemoteLibrary(await client.getBookmarks()).bookmarks.find(b => b.id === first.id);
  assert.equal(restored.title, "CLI 编辑");
  assert.deepEqual(restored.tags, ["QA"]);
  assert(!restored.deleted);
  console.log("PASS extension → CLI → stale WebDAV/API conflict → MCP trash → CLI restore → extension");
} finally {
  await fetch(new URL("/webdav/" + library + "/", base), { headers, method: "DELETE" });
  await fetch(new URL("/api/keys?id=" + encodeURIComponent(key.id), base), { headers, method: "DELETE" });
}
