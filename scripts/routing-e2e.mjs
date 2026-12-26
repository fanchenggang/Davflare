// Exercise the real Wrangler asset router, including a Host override on loopback.
import assert from "node:assert/strict";
import { request } from "node:http";

const { BASE, SITES_HOST } = process.env;
assert.equal(new URL(BASE).hostname, "127.0.0.1");
assert.ok(SITES_HOST);
function send(path, method = "GET", host = new URL(BASE).host) {
  return new Promise((resolve, reject) => {
    const req = request(BASE + path, { method, headers: { Host: host } }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => resolve({
        status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString(),
      }));
    });
    req.on("error", reject);
    req.end();
  });
}

const home = await send("/");
assert.equal(home.status, 200);
assert.match(home.headers["content-type"], /text\/html/);
assert.equal(home.headers["x-frame-options"], "DENY");
const script = home.body.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(script, "Expected the built UI entry script");
assert.match((await send(script)).headers["content-type"], /javascript/);
for (const path of ["/", "/favicon.png", script, "/api/list", "/webdav/"]) {
  assert.equal((await send(path, "GET", SITES_HOST)).status, 404, "Site must not serve the drive at " + path);
}
assert.equal((await send("/mcp", "POST", SITES_HOST)).status, 405);
for (const path of ["/api/unknown", "/api/list/more", "/mcp/missing", "/share/missing", "/collect/missing"]) {
  assert.equal((await send(path)).status, 404, path);
}
const wrongMethod = await send("/api/list", "POST");
assert.equal(wrongMethod.status, 405);
assert.equal(wrongMethod.headers.allow, "GET");
assert.equal((await send("/webdav", "PROPFIND")).status, 307);
assert.equal((await send("/webdav/", "PROPFIND")).status, 401);
console.log("PASS asset headers, host isolation, protocol and API routing");
