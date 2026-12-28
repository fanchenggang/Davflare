// Same user journeys in the production Web app and a real installed extension.
// Independent HTTP reads catch UI-only success, wrong targets and truncated files.
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { withLoopbackGrant } = require("./browser-extension.cjs");
const { BASE, WEBDAV_USER: username, WEBDAV_PASS: password } = process.env;
assert.match(BASE, /^http:\/\/127\.0\.0\.1:\d+$/);
assert(username && password);
const headers = { Authorization: "Basic " + Buffer.from(username + ":" + password).toString("base64") };
const dav = (path) => BASE + "/webdav/" + path.split("/").map(encodeURIComponent).join("/");
const button = (root, name) => root.getByRole("button", { name, exact: true });
const scratch = mkdtempSync(join(tmpdir(), "davflare-drive-"));

async function verify(path, expected) {
  const response = await fetch(dav(path), { headers, redirect: "error" });
  assert.equal(response.status, 200, path);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert(bytes.equals(expected), path + " bytes differ");
}

async function webLogin(page) {
  await page.goto(BASE + "/#/");
  await page.fill('form input[type="text"]', username);
  await page.fill('form input[type="password"]', "wrong-password");
  const denied = page.waitForResponse(BASE + "/api/session");
  await page.click('form button[type="submit"]');
  assert.equal((await denied).status(), 401);
  await page.locator("form").getByRole("alert").waitFor();
  assert.equal(await button(page, "Upload file").count(), 0);
  await page.fill('form input[type="password"]', password);
  await page.click('form button[type="submit"]');
  await button(page, "Upload file").waitFor();
  assert.equal(new URL(page.url()).origin, BASE);
  assert(await page.evaluate(() => {
    const entry = JSON.parse(sessionStorage.getItem("flaredrive.auth"));
    return Boolean(entry?.session) && entry.password === "" && !localStorage.getItem("flaredrive.auth");
  }), "default Web sign-in must store only a temporary session");
  await page.reload();
  await button(page, "Upload file").waitFor();
  console.log("PASS Web invalid credentials rejected and temporary session survives reload");
}

async function pluginLogin(page, worker) {
  const base = worker.url().replace(/background.js$/, "");
  const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
  assert.equal(manifest.chrome_url_overrides.newtab, "bookmarks.html");
  await page.goto("chrome://newtab/");
  await page.locator("#viewSettings").waitFor();
  assert.equal(await page.evaluate(() => location.href), base + "bookmarks.html");
  assert.equal(await page.locator("#startChoice, #startRoute, #startMode").count(), 0);
  await page.fill("#instanceUrl", BASE);
  await page.fill("#davUser", username);
  await page.fill("#davPass", password);
  await page.check("#modeBookmarks");
  await page.click("#settingsSave");
  await page.locator("#viewBookmarks").waitFor();
  assert.equal(await page.evaluate(() => !!window.DavflareDrive), false);
  assert.equal(await page.locator(".topbar").first().evaluate(el => getComputedStyle(el).position), "sticky");
  assert(
    await worker.evaluate(async () => {
      const settings = await chrome.storage.sync.get(null);
      const account = await DavflareCredentials.read(settings.instanceUrl);
      return !!account.davPassword && !JSON.stringify(settings).includes(account.davPassword);
    }),
  );
  await page.click("#switchDrive");
  await page.locator('#driveRoot button[aria-label="Upload file"]').waitFor();
  console.log("PASS chrome-extension:// new tab, settings, MV3 worker and on-demand drive");
}

async function upload(page, name, bytes) {
  const path = join(scratch, name);
  writeFileSync(path, bytes);
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Upload file").click();
  await (await chooser).setFiles(path);
}

async function retryAndMultipart(page, variant) {
  const failedName = variant + "-retry.txt";
  const retryBytes = Buffer.from("retry exactly this file");
  await page.route(dav(failedName), (route) => route.abort("failed"), { times: 1 });
  await upload(page, failedName, retryBytes);
  const dialog = page.getByRole("dialog");
  await page.locator('button[aria-label="Transfers"]').click();
  await button(dialog, "Retry").waitFor();
  assert.equal((await fetch(dav(failedName), { headers })).status, 404);
  await button(dialog, "Retry").click();
  await button(dialog, "Close").click();
  await button(page, failedName + " actions").waitFor();
  await verify(failedName, retryBytes);
  console.log("PASS", variant, "interrupted upload and user retry");

  // Cross the production threshold using a file on disk, not a mocked File.size.
  const name = variant + "-large.bin";
  const bytes = Buffer.alloc(50_000_137, 0x5a);
  bytes.fill(0x4b, 50_000_000);
  const parts = [];
  const record = (res) => {
    const url = new URL(res.url());
    if (res.request().method() === "PUT" && url.searchParams.has("partNumber")) {
      parts.push([url.origin + url.pathname, url.searchParams.get("partNumber"), res.status()]);
    }
  };
  page.on("response", record);
  await upload(page, name, bytes);
  await button(page, name + " actions").waitFor({ timeout: 90000 });
  page.off("response", record);
  assert.deepEqual(parts.sort(), [
    [dav(name), "1", 200],
    [dav(name), "2", 200],
  ]);
  await verify(name, bytes);
  console.log("PASS", variant, "multipart PUTs and exact 50,000,137-byte readback");
}

async function journey(page, variant) {
  const bytes = Buffer.from("Davflare upload probe 12345");
  const name = variant + " 中文 #1.txt";
  const renamed = variant + "-renamed.txt";
  const folder = variant + "-folder";
  const action = (file) => button(page, file + " actions");
  const dialog = page.getByRole("dialog");
  const menu = async (file, label) => {
    await page.getByRole("menu").waitFor({ state: "hidden" });
    await action(file).click();
    await page.getByRole("menuitem", { name: label, exact: true }).click();
  };
  const puts = [];
  const failed = [];
  page.on("requestfailed", (req) => {
    if (req.method() === "PUT") failed.push([req.url(), req.failure()?.errorText]);
  });
  page.on("response", (res) => {
    if (res.request().method() === "PUT") puts.push([res.url(), res.status()]);
  });
  await upload(page, name, bytes);
  await action(name)
    .waitFor()
    .catch((error) => {
      console.error("Expected PUT", dav(name), { puts, failed });
      throw error;
    });
  assert.deepEqual(puts, [[dav(name), 201]]);
  await verify(name, bytes);
  const download = page.waitForEvent("download");
  await menu(name, "Download");
  const saved = await download;
  assert.equal(saved.suggestedFilename(), name);
  assert.deepEqual(readFileSync(await saved.path()), bytes);
  console.log("PASS", variant, "27-byte PUT target, WebDAV readback and browser download");

  // Intercept only the clipboard sink, never change the operator's clipboard.
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (value) => {
      window.copiedLink = value;
    };
  });
  await menu(name, "Details");
  await button(page, "Copy WebDAV link").click();
  assert.equal(await page.evaluate(() => window.copiedLink), dav(name));
  await page.keyboard.press("Escape");
  await button(page, "Copy WebDAV link").waitFor({ state: "hidden" });
  await menu(name, "Rename");
  await dialog.getByRole("textbox").fill(renamed);
  await button(dialog, "OK").click();
  await action(renamed).waitFor();
  await verify(renamed, bytes);
  assert.equal((await fetch(dav(name), { headers })).status, 404);
  console.log("PASS", variant, "encoded link and rename");

  await menu(renamed, "Share");
  await button(dialog, "Create share link").click();
  await button(dialog, "Revoke").waitFor();
  const url = await dialog.getByText(/^http:\/\/127\.0\.0\.1:\d+\/share\//).innerText();
  assert.equal(new URL(url).origin, BASE);
  const raw = url + "?download=1";
  const guest = await fetch(raw, { redirect: "error" });
  assert.equal(guest.status, 200);
  assert.deepEqual(Buffer.from(await guest.arrayBuffer()), bytes);
  await button(dialog, "Revoke").click();
  await button(dialog, "Revoke").waitFor({ state: "hidden" });
  assert.equal((await fetch(raw)).status, 404);
  assert(await button(dialog, "Close").evaluate((el) => document.activeElement === el));
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  console.log("PASS", variant, "public download and revocation");

  await retryAndMultipart(page, variant);
  await button(page, "New folder").click();
  await dialog.getByRole("textbox").fill(folder);
  await button(dialog, "Create").click();
  await action(folder).waitFor();
  await menu(renamed, "Move");
  await button(dialog, folder).click();
  await button(dialog, "Move here").click();
  await action(renamed).waitFor({ state: "hidden" });
  await dialog.waitFor({ state: "hidden" });
  const key = folder + "/" + renamed;
  await verify(key, bytes);
  await page.getByText(folder, { exact: true }).first().click();
  await menu(renamed, "Delete");
  await button(dialog, "Move to trash").click();
  await action(renamed).waitFor({ state: "hidden" });
  assert.equal((await fetch(dav(key), { headers })).status, 404);
  await button(page, "Trash").click();
  await page.getByText(renamed, { exact: true }).first().click();
  await button(page, "Restore").click();
  await page.getByText("Trash is empty", { exact: true }).waitFor();
  await verify(key, bytes);
  console.log("PASS", variant, "folder, move, trash and restore");
}

async function run(variant) {
  const extension = variant === "extension";
  const { context, worker } = extension
    ? await withLoopbackGrant(join(scratch, "extension"), join(scratch, "profile"))
    : {
        context: await chromium.launchPersistentContext("", {
          executablePath: process.env.CHROMIUM,
          locale: "en-US",
          viewport: { width: 1440, height: 900 },
        }),
      };
  const errors = [];
  context.on("weberror", (event) => errors.push(event.error().message));
  context.setDefaultTimeout(12000);
  const page = await context.newPage();
  try {
    if (extension) await pluginLogin(page, worker);
    else await webLogin(page);
    await journey(page, variant);
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(
      variant,
      errors,
      (
        await page
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(-680),
    );
    throw error;
  } finally {
    await context.close();
  }
}

(async () => {
  try {
    execFileSync("unzip", [
      "-q",
      "dist-extension/davflare-bookmark-newtab.zip",
      "-d",
      join(scratch, "extension"),
    ]);
    await run("extension");
    await run("web");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
