// Run the suite with unrelated records present so an over-broad cleanup fails CI.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const { BASE, WEBDAV_USER, WEBDAV_PASS } = process.env;
assert.equal(new URL(BASE).hostname, "127.0.0.1");
const name = "unrelated-" + randomUUID();
async function request(path, method = "GET", body, token) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      // execFileSync blocks Node's idle socket timers while the shell suite runs.
      Connection: "close",
      Authorization: token ? "Bearer " + token : "Basic " + Buffer.from(WEBDAV_USER + ":" + WEBDAV_PASS).toString("base64"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  assert(response.ok, method + " " + path + " returned " + response.status);
  return response;
}

const { id, key } = await (await request("/api/keys", "POST", { name })).json();
assert(id && key);
let trashKey;
try {
  await request("/webdav/" + name, "PUT", { name });
  ({ trashKey } = await (await request("/api/delete?soft=1&path=" + name, "DELETE", undefined, key)).json());
  assert(trashKey);
  execFileSync("bash", ["scripts/api-e2e.sh"], { stdio: "inherit" });
  const keys = await (await request("/api/keys")).json();
  const trash = await (await request("/api/trash")).json();
  assert.deepEqual(keys.map(k => k.id), [id]);
  assert.deepEqual(trash.map(item => item.trashKey), [trashKey]);
  console.log("PASS API cleanup preserves unrelated credentials and trash");
} finally {
  await request("/api/keys?id=" + id, "DELETE");
  if (trashKey) await request("/api/trash", "DELETE", { trashKeys: [trashKey] });
}
