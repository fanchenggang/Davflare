// Bootstrap only the disposable profile's loopback grant. Chromium retains the
// grant when the original manifest moves the host back to optional permissions.
// The actual test launch must use the exact candidate files and a real MV3 worker.
const { chromium } = require(process.env.PW || "playwright");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const assert = require("node:assert/strict");

async function launchExtension(ext, profile, locale = "en-US") {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM || chromium.executablePath(),
    headless: true,
    locale,
    viewport: { width: 1440, height: 900 },
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext, "--lang=" + locale],
  });
  context.setDefaultTimeout(15000);
  try {
    const worker = context.serviceWorkers()[0] || (await context.waitForEvent("serviceworker"));
    assert.match(worker.url(), /^chrome-extension:\/\/[a-p]{32}\/background\.js$/);
    return { context, worker };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function withLoopbackGrant(ext, profile, locale) {
  const path = join(ext, "manifest.json");
  const original = readFileSync(path);
  const manifest = JSON.parse(original);
  const origins = ["http://127.0.0.1/*"];
  assert.equal(manifest.host_permissions, undefined);
  assert(manifest.optional_host_permissions.includes("http://*/*"));
  try {
    writeFileSync(path, JSON.stringify({ ...manifest, host_permissions: origins }));
    const { context } = await launchExtension(ext, profile, locale);
    await context.close();
  } finally {
    writeFileSync(path, original);
  }
  assert.deepEqual(readFileSync(path), original);
  const { context, worker } = await launchExtension(ext, profile, locale);
  try {
    const active = await worker.evaluate(
      async (origins) => ({
        manifest: chrome.runtime.getManifest(),
        granted: await chrome.permissions.contains({ origins }),
      }),
      origins,
    );
    assert.equal(active.manifest.version, manifest.version);
    assert.equal(active.manifest.host_permissions, undefined);
    assert.equal(active.granted, true, "loopback host grant did not persist");
    return { context, worker };
  } catch (error) {
    await context.close();
    throw error;
  }
}
module.exports = { launchExtension, withLoopbackGrant };
