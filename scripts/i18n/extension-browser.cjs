// Run after package-extension.sh <output> all. Uses the existing disposable MV3
// runner, never an installed user profile or an external WebDAV endpoint.
const { launchExtension } = require("../browser-extension.cjs");
const { resolve, join } = require("node:path");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { locales } = require("../../shared/i18n/locales.json");
const output = resolve(process.argv[2] || "redesign-artifacts/i18n/d2");
const photos = resolve(process.argv[3] || join(output, "screenshots"));
const packages = ["davflare-extension", "davflare-bookmark-newtab", "davflare-chrome-store"];
const ids = Object.keys(locales);
const example = ["Cloudflare Workers", "WebDAV", "CSS Grid", "HTTP", "IndexedDB", "Markdown", "TypeScript", "R2", "React"];
async function verify(pkg) {
  const folder = fs.mkdtempSync(join(tmpdir(), "davflare-i18n-"));
  const ext = join(folder, "extension");
  fs.mkdirSync(ext);
  const errors = [];
  let ctx;
  try {
    const zip = join(output, pkg + ".zip");
    if (process.platform === "win32") execFileSync(join(process.env.SystemRoot, "System32", "tar.exe"), ["-xf", zip, "-C", ext]);
    else execFileSync("unzip", ["-q", zip, "-d", ext]);
    const manifest = require(join(ext, "manifest.json"));
    assert.equal(manifest.default_locale, "en");
    assert.equal(manifest.chrome_url_overrides?.newtab, pkg === packages[0] ? undefined : "bookmarks.html");
    const started = await launchExtension(ext, join(folder, "profile"));
    ctx = started.context;
    ctx.setDefaultNavigationTimeout(45000);
    const worker = started.worker;
    const base = worker.url().replace(/background.js$/, "");
    ctx.on("weberror", err => errors.push(err.error().message));
    await ctx.setOffline(true);
    // chrome-extension:// targets are not covered by Playwright's HTTP
    // context interception on all Chromium versions. Apply it per renderer too.
    const ensureOffline = async tab => {
      const session = await ctx.newCDPSession(tab);
      await session.send("Network.enable");
      await session.send("Network.emulateNetworkConditions", {
        offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1
      });
      await session.send("Network.overrideNetworkState", {
        offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
      });
      await tab.waitForFunction(() => !navigator.onLine, null, { timeout: 2000 });
    };
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    const open = async view => {
      await page.goto(base + "bookmarks.html?view=" + view);
      await page.waitForFunction(() => typeof lang !== "undefined" && !!document.querySelector("#libraryLanguage option"));
    };
    await open("settings");
    await page.waitForFunction(() => document.querySelector("#storageModeHint").textContent);
    await page.selectOption("#storageMode", "local");
    await page.click("#settingsSave");
    await page.waitForURL("**/bookmarks.html?view=bookmarks");
    await page.waitForFunction(() => state.syncedAt && !inflightSync);
    if (pkg === packages[2]) {
      for (const [idx, title] of example.entries()) {
        const status = await worker.evaluate(async ({title,idx}) => (await performSave(title, "https://example.org/docs/" + idx,
          { folder: idx % 2 ? "Web" : "Cloud", tags: [idx % 2 ? "HTML" : "API"] })).status, {title,idx});
        assert.equal(status, "saved");
      }
    }
    for (const id of ids) {
      const dir = join(photos, locales[id].chrome);
      const shot = async name => {
        if (pkg !== packages[2]) return;
        fs.mkdirSync(dir, {recursive:true});
        await page.evaluate(async () => {
          document.activeElement?.blur();
          await document.fonts.ready;
        });
        const png = await page.screenshot({path:join(dir, name + ".png"), animations:"disabled"});
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 800]);
      };
      const messages = require(join(ext, "_locales", locales[id].chrome, "messages.json"));
      for (const [, key] of JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)) assert(messages[key].message);
      await open("settings");
      await page.waitForFunction(() => document.querySelector("#storageMode").value === "local");
      await page.selectOption("#storageMode", "webdav");
      await page.fill("#instanceUrl", "https://example.invalid/webdav/");
      await page.selectOption("#libraryLanguage", id);
      await page.waitForFunction(tag => document.documentElement.lang === tag, locales[id].tag);
      assert.equal(await page.inputValue("#instanceUrl"), "https://example.invalid/webdav/");
      assert.equal(await page.inputValue("#storageMode"), "webdav");
      await shot("01-settings");
      await page.selectOption("#storageMode", "local");
      await page.waitForFunction(() => document.getElementById("storageStatus").innerText === t.storageDone);
      assert.equal(await page.innerText("#storagePathHint"), await page.evaluate(() => fmt(t.storagePath,{p:"IndexedDB"})));
      await shot("02-local");
      await open("bookmarks");
      await page.waitForFunction(id => lang === id && state.syncedAt && !inflightSync, id, {timeout:15000}).catch(async e => {
        console.error(id, errors, await page.evaluate(async () => ({
          lang, syncedAt:state.syncedAt, inflightSync,
          current:DavflareI18n.language(), saved: await chrome.storage.local.get(["davflare.lang"]),
          text:document.body.innerText.slice(0,150)
        })));
        throw e;
      });
      await ensureOffline(page);
      assert.equal(await page.evaluate(() => document.documentElement.lang), locales[id].tag);
      assert.equal(await page.evaluate(() => document.querySelectorAll("#sinceSelect option").length), 5);
      if (pkg === packages[2]) {
        await page.getByText("Cloudflare Workers", {exact:true}).first().waitFor();
        assert.equal(await page.evaluate(() => state.model.bookmarks.length), example.length);
        await shot("03-library");
        await page.fill("#search", "Cloudflare");
        await page.waitForFunction(() => document.querySelectorAll("#cards h3").length === 1);
        await shot("04-search");
        await page.fill("#search", "");
      }
      const source = "https://example.org/" + id;
      const clip = await worker.evaluate(async url => {
        const token = crypto.randomUUID();
        const draft = Clips.draft({selectionText:"Davflare"}, {title:"Davflare",url});
        await chrome.storage.session.set({ ["clip." + token]: draft });
        return token;
      }, source);
      const popup = await ctx.newPage();
      await popup.setViewportSize({width:360,height:600});
      await popup.goto(base + "popup.html?clip=" + clip);
      await popup.waitForSelector("#saveBtn:enabled");
      await ensureOffline(popup);
      assert.equal(await popup.evaluate(() => document.documentElement.lang), locales[id].tag);
      assert(await popup.evaluate(() => document.body.scrollWidth <= document.documentElement.clientWidth));
      const title = "Davflare · " + locales[id].name;
      await popup.fill("#saveTitle", title);
      await popup.click("#saveBtn");
      await popup.waitForSelector("#undoSave:visible");
      await page.getByText(title, {exact:true}).first().waitFor();
      await page.goto(base + "finder.html");
      await page.waitForFunction(() => !!document.querySelector("#term").oninput);
      await ensureOffline(page);
      await page.fill("#term", title);
      await page.waitForFunction(url => Array.from(document.querySelectorAll("#results a")).some(el => el.href === url), source);
      assert.equal(await page.evaluate(() => document.documentElement.lang), locales[id].tag);
      assert.equal(await worker.evaluate(() => pickLang()), id);
      await popup.click("#undoSave");
      await popup.waitForSelector("#undoSave", {state:"hidden"});
      await popup.close();
      console.log("PASS", pkg, id, "native messages, storage form, offline popup, cross-tab update, search");
    }
    assert.deepEqual(await worker.evaluate(async () => (await chrome.permissions.getAll()).origins), []);
    assert.deepEqual(errors, []);
  } finally {
    await ctx?.close();
    fs.rmSync(folder, {recursive:true,force:true});
  }
}
(async () => {
  for (const pkg of packages) await verify(pkg);
})().catch(error => { console.error(error); process.exitCode = 1; });
