import assert from "node:assert/strict";
import { unzipSync } from "fflate";

const base = process.env.BASE || "http://127.0.0.1:8799";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Use an isolated local R2 bucket");
const authorization = `Basic ${Buffer.from(`${process.env.WEBDAV_USER || "admin"}:${process.env.WEBDAV_PASS || "davflare-local-test"}`).toString("base64")}`;
const prefix = `quota-e2e-${Date.now()}`;
const createdShares = [];
let apiKey;
let collectToken;

async function call(path, options = {}, expected = 200) {
  const response = await fetch(`${base}${path}`, { ...options, headers: { Authorization: authorization, ...options.headers } });
  if (response.status !== expected) throw new Error(`${options.method || "GET"} ${path}: ${response.status} ${await response.text()}`);
  return response;
}
async function json(path, method, body, expected = 200, headers = {}) {
  return call(path, { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...headers } }, expected);
}
async function status() { return (await call("/api/storage")).json(); }
async function limit(limitBytes) { await json("/api/storage", "PATCH", { limitBytes }); }

const initial = await status();
try {
  await limit(null);
  await call(`/webdav/${prefix}`, { method: "MKCOL" }, 201);
  await call(`/webdav/${prefix}/sub`, { method: "MKCOL" }, 201);
  await call(`/webdav/${prefix}/sub/hello.txt`, { method: "PUT", body: "hello world", headers: { "Content-Type": "text/plain" } }, 201);
  const share = await (await json("/api/shares", "POST", { key: prefix, extractCode: "1234" })).json();
  createdShares.push(share.token);
  const sharePath = `/share/${share.token}`;
  assert.match(await (await call(`${sharePath}?code=1234`)).text(), /sub\//);
  assert.match(await (await call(`${sharePath}?code=1234&path=sub`)).text(), /hello.txt/);
  assert.match(await (await call(`${sharePath}?code=1234&path=sub%2Fhello.txt`)).text(), /hello world/);
  assert.equal(await (await call(`${sharePath}?code=1234&path=sub%2Fhello.txt&raw=1`, { headers: { Range: "bytes=0-4" } }, 206)).text(), "hello");
  await call(`${sharePath}?code=1234&path=..%2Fsecret&raw=1`, {}, 400);
  await call(`${sharePath}?path=sub%2Fhello.txt&raw=1`, { method: "HEAD" }, 403);
  const form = await call(`${sharePath}?path=sub%2Fhello.txt`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "code=1234" }, 303);
  assert.equal(await (await call(`${sharePath}?path=sub%2Fhello.txt&raw=1`, { headers: { Cookie: form.headers.get("set-cookie").split(";")[0] } })).text(), "hello world");
  const zip = await call(`${sharePath}?code=1234&download=1`);
  assert.equal(zip.headers.get("content-type"), "application/zip");
  assert.equal(new TextDecoder().decode(unzipSync(new Uint8Array(await zip.arrayBuffer()))["sub/hello.txt"]), "hello world");
  console.log("PASS folder browsing, extract code, child preview, range, traversal and ZIP");

  apiKey = await (await json("/api/keys", "POST", { name: prefix })).json();
  const apiAuth = { Authorization: `Bearer ${apiKey.key}` };
  await call("/api/list", { headers: apiAuth });
  const largeContent = Buffer.alloc(2_000_000, 65);
  const largeMcp = await (await json("/mcp", "POST", { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "upload", arguments: { path: prefix, name: "mcp-large.bin", content: largeContent.toString("base64"), encoding: "base64" } } }, 200, apiAuth)).json();
  assert.notEqual(largeMcp.result.isError, true);
  assert.deepEqual(Buffer.from(await (await call(`/webdav/${prefix}/mcp-large.bin`)).arrayBuffer()), largeContent);
  const collect = await (await json("/api/collects", "POST", { folder: `${prefix}/sub` }, 201)).json();
  collectToken = collect.token;
  const collectionUpload = await (await json(`/collect/${collectToken}/create`, "POST", { name: "collected.txt", size: 20, type: "text/plain" })).json();
  const before = await status();
  await limit(before.usedBytes + 10);
  const writes = await Promise.all(["first", "second"].map((name) => fetch(`${base}/webdav/${prefix}/${name}`, { method: "PUT", headers: { Authorization: authorization }, body: "123456" })));
  assert.deepEqual(writes.map((response) => response.status).sort(), [201, 507]);
  const after = await status();
  assert.equal(after.usedBytes, before.usedBytes + 6);
  assert.equal(after.reservedBytes, 0);
  await call(`/api/upload?path=${prefix}`, { method: "POST", body: "12345678901", headers: { ...apiAuth, "X-File-Name": "blocked.txt" } }, 507);
  await call("/api/images", { method: "POST", body: new Uint8Array(20), headers: { ...apiAuth, "X-File-Name": "blocked.png", "Content-Type": "image/png" } }, 507);
  await call(`/collect/${collectToken}/part?uploadId=${encodeURIComponent(collectionUpload.uploadId)}&partNumber=1`, { method: "PUT", body: "x".repeat(20) }, 507);
  await call(`/webdav/${prefix}/sub/hello.txt`, { method: "COPY", headers: { Destination: `${base}/webdav/${prefix}/copy.txt` } }, 507);
  await json("/api/sites", "POST", { slug: prefix, source: `${prefix}/sub` }, 507);
  const mcp = await (await json("/mcp", "POST", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "upload", arguments: { path: prefix, name: "mcp-blocked.txt", content: "x".repeat(30), encoding: "utf8" } } }, 200, apiAuth)).json();
  assert.equal(mcp.result.isError, true);
  assert.match(JSON.stringify(mcp), /Storage limit exceeded/);
  assert.equal(await (await call(`/webdav/${prefix}/sub/hello.txt`)).text(), "hello world");
  await call(`/webdav/${prefix}/sub/hello.txt`, { method: "PUT", body: "hi" }, 204);
  console.log("PASS concurrent quota, Open API, images, collections, sites, MCP, WebDAV COPY, reads and shrinking overwrites");

  await limit((await status()).usedBytes + 10);
  const upload = await (await call(`/webdav/${prefix}/multipart?uploads`, { method: "POST" })).json();
  const part = await call(`/webdav/${prefix}/multipart?uploadId=${encodeURIComponent(upload.uploadId)}&partNumber=1`, { method: "PUT", body: "123456" });
  assert.equal((await status()).reservedBytes, 6);
  await call(`/webdav/${prefix}/blocked`, { method: "PUT", body: "12345" }, 507);
  await json(`/webdav/${prefix}/multipart?uploadId=${encodeURIComponent(upload.uploadId)}`, "POST", { parts: [{ partNumber: 1, etag: part.headers.get("etag") }] });
  assert.equal((await status()).reservedBytes, 0);
  assert.equal(await (await call(`/webdav/${prefix}/multipart`)).text(), "123456");
  const aborted = await (await call(`/webdav/${prefix}/aborted?uploads`, { method: "POST" })).json();
  await call(`/webdav/${prefix}/aborted?uploadId=${encodeURIComponent(aborted.uploadId)}&partNumber=1`, { method: "PUT", body: "123" });
  await json("/api/storage", "PATCH", { action: "recover" });
  assert.equal((await status()).reservedBytes, 0);
  assert.equal((await status()).incompleteUploads, 0);
  console.log("PASS real R2 multipart reserve, completion, cancellation and recount");
} finally {
  await limit(null);
  if (collectToken) await call(`/api/collects?token=${collectToken}`, { method: "DELETE" }, 204);
  await call(`/webdav/${prefix}`, { method: "DELETE" }, 204);
  for (const token of createdShares) await call(`/api/shares?token=${token}`, { method: "DELETE" }, 204);
  if (apiKey) await call(`/api/keys?id=${apiKey.id}`, { method: "DELETE" }, 204);
  await limit(initial.limitBytes);
}
