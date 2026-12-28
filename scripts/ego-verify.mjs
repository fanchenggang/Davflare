// Verify the same UI-created data through independent clients.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const { BASE, WEBDAV_USER, WEBDAV_PASS } = process.env;
assert.equal(new URL(BASE).hostname, "127.0.0.1");
const headers = { Authorization: "Basic " + Buffer.from(WEBDAV_USER + ":" + WEBDAV_PASS).toString("base64"), "Content-Type": "application/json" };
assert.equal(await (await fetch(BASE + "/webdav/bookmarks/qa.txt", { headers })).text(), "Ego Lite QA\n");
const embedded = await fetch(BASE + "/webdav/embedded.txt", { headers });
assert.equal(embedded.status, 200);
assert.equal(await embedded.text(), "Davflare upload probe 12345");
console.log("PASS embedded upload verified by independent WebDAV read");
const key = await (await fetch(BASE + "/api/keys", { headers, method: "POST", body: '{"name":"ego"}' })).json();
assert(key.key);
const cli = (...args) => JSON.parse(execFileSync(process.execPath, ["cli/dist/index.js","bm",...args],
  { env: { ...process.env, DAVFLARE_SERVER: BASE, DAVFLARE_KEY: key.key }, encoding:"utf8" }));
try {
  const { items, total } = cli("list");
  assert.equal(total, 2);
  const edited = items.find(b => b.title === "Web updated");
  assert.equal(edited.url, "https://example.org/qa#one");
  assert.equal(edited.folder, "");
  const rpc = await (await fetch(BASE + "/mcp", {
    method: "POST", headers: { ...headers, Authorization: "Bearer " + key.key },
    body: JSON.stringify({ jsonrpc:"2.0", id:1, method:"tools/call", params:{ name:"bookmarks", arguments:{ action:"delete", ids:[edited.id] } } }),
  })).json();
  assert(rpc.result && !rpc.result.isError);
  assert.equal(cli("trash").items[0].id, edited.id);
  assert.equal(cli("list").items[0].note, "Ego toolbar proof");
  console.log("PASS restored file contents and extension → Web → CLI → MCP → CLI");
} finally {
  await fetch(BASE + "/api/keys?id=" + encodeURIComponent(key.id), { method:"DELETE", headers });
}
