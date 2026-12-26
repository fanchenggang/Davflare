import { test } from "node:test";
import assert from "node:assert/strict";
import { plan, verify } from "./setup.mjs";
test("only safe bucket and project names enter the generated config", () => {
  assert.throws(() => plan("test", "../bucket"));
  assert.throws(() => plan("test\n[vars]", "clean"));
  assert.match(plan("davflare", "data").config, /bucket_name = "data"/);
});
test("setup check needs an authenticated green response and never follows redirects", async () => {
  const url = "https://012345.test.pages.dev";
  const checks = [
    { id: "flags", status: "green" },
    { id: "webdav", status: "green" },
    { id: "r2", status: "green" },
  ];
  await verify(url, "u", "p", async (href, options) => {
    assert.equal(href, url + "/api/setup");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Basic dTpw");
    return Response.json({ allApplicableGreen: true, checks });
  });
  await assert.rejects(verify(url, "u", "p", async () => Response.json({ checks: [] })));
  await assert.rejects(verify("https://example.org", "u", "p"));
});
