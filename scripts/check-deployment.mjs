// Local checks for the public template. No Cloudflare account or API calls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const { scripts, cloudflare } = JSON.parse(read("package.json"));
const secrets = parseEnv(read(".dev.vars.example"));
assert.deepEqual(Object.keys(secrets).sort(), ["WEBDAV_PASSWORD", "WEBDAV_USERNAME"]);
for (const [key, value] of Object.entries(secrets)) {
  assert.equal(value, "", "Do not ship credentials in the public template");
  assert.ok(cloudflare.bindings[key].description);
}
assert.ok(scripts.build && scripts.deploy);
assert.ok(cloudflare.bindings.BUCKET.description);
for (const file of ["README.md", "README.zh-CN.md", "docs/deploy.md", "docs/deploy.zh-CN.md"]) {
  assert.ok(read(file).includes("](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)"), file);
}
console.log("PASS deploy buttons and owner secret prompts");
