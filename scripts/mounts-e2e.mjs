// Run against a disposable local Pages instance bound to examples/mount-worker.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = new URL(process.env.BASE || "http://127.0.0.1:8876");
assert.equal(base.hostname, "127.0.0.1", "Use an isolated local Pages instance");
const user = process.env.WEBDAV_USER || "admin";
assert(process.env.WEBDAV_PASS, "Set WEBDAV_PASS to the local password");
const headers = {
  Authorization: "Basic " + Buffer.from(user + ":" + process.env.WEBDAV_PASS).toString("base64"),
  "X-Davflare-UI": "1",
  "Content-Type": "application/json",
  Origin: base.origin,
};
const guest = (path, init = {}) => fetch(new URL(path, base), { redirect: "manual", ...init });
async function api(path, input, method = input ? "POST" : "GET") {
  const res = await guest("/api/mounts/" + path, { method, headers, body: JSON.stringify(input) });
  const data = await res.json();
  assert.equal(res.status, 200, path + " " + (data.code || res.status));
  return data;
}

const initial = await api("manage");
const draft = {
  revision: initial.revision,
  kind: "worker",
  binding: "MOUNT_WORKER_EXAMPLE",
  profile: "demo",
  name: "test-" + randomUUID(),
  root: "/",
  enabled: true,
};
const tokens = new Set();
assert.equal((await guest("/api/mounts/manage")).status, 401);
assert.equal((await api("manage/test", draft)).readable, true);
const saved = await api("manage/save", draft);
const mount = saved.mounts.find((row) => row.name === draft.name);
assert(mount);
const { id, targetRevision } = mount;
try {
  const listing = await api(id + "/list?targetRevision=" + targetRevision);
  assert(listing.items.some((item) => item.name === "docs" && item.isDir));
  async function share(path, isDir, extractCode) {
    const { token } = await api(id + "/shares", {
      targetRevision,
      path,
      isDir,
      extractCode,
      expiresInHours: 1,
    });
    tokens.add(token);
    return "/share/" + token;
  }
  const file = await share("readme.txt", false);
  assert.match(await (await guest(file)).text(), /Davflare read-only example/);
  assert.equal(await (await guest(file + "?download=1")).text(), "Davflare read-only example");
  assert.equal((await guest(file + "?path=docs")).status, 404);
  const folder = await share("docs", true, "1234");
  assert.match(await (await guest(folder)).text(), /name="code"/);
  const unlock = await guest(folder, { method: "POST", body: new URLSearchParams({ code: "1234" }) });
  assert.equal(unlock.status, 303);
  const session = { headers: { Cookie: unlock.headers.get("set-cookie").split(";")[0] } };
  const body = await (await guest(folder, session)).text();
  assert.match(body, /你好.txt/);
  assert.doesNotMatch(body, /download=1|readme.txt|MOUNT_WORKER_/);
  assert.match(await (await guest(folder + "?path=empty", session)).text(), /Empty folder|空文件夹/);
  const child = folder + "?path=" + encodeURIComponent("你好.txt");
  assert.match(await (await guest(child, session)).text(), /Hello from Davflare/);
  assert.equal(await (await guest(child + "&raw=1", session)).text(), "Hello from Davflare");
  assert.equal((await guest(folder + "?download=1", session)).status, 400);
  assert.equal((await guest(folder + "?path=..%2Freadme.txt", session)).status, 400);
  for (const token of tokens) {
    await api("shares/" + token, undefined, "DELETE");
    tokens.delete(token);
    assert.equal((await guest("/share/" + token, session)).status, 404);
  }
  console.log(
    "PASS: Service Binding, owner listing, file and folder shares, code, nested browsing, preview, download, isolation and revocation",
  );
} finally {
  for (const token of tokens) await api("shares/" + token, undefined, "DELETE");
  await api("manage/remove", { id, revision: saved.revision });
}
