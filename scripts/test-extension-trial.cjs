// Run after extracting a candidate package. Pass the unpacked directory as argv[2].
// PW and CHROMIUM can point to a separate Playwright install and Chrome for Testing.
const { launchExtension } = require("./browser-extension.cjs");
const { resolve, join } = require("node:path");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const assert = require("node:assert/strict");
const http = require("node:http");
const ext = resolve(process.argv[2] || "dist-extension/test-extension");
const codec = require(join(ext, "bookmarks.js"));
const seed = codec.normalizeModel({ bookmarks: [{ title: "Server title", url: "https://example.org/" }] });
const files = { "bookmarks.html": codec.serializeHtml(seed), "bookmarks.json": codec.modelToJsonText(seed) };
let writes = 0;
let disconnected = false;
let droppedRequests = 0;
const server = http.createServer(async (req, res) => {
  // Fail the actual loopback request, including requests made by the MV3 worker.
  if (disconnected) {
    droppedRequests++;
    return req.socket.destroy();
  }
  const key = req.url.split("/").pop();
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS, PROPFIND, MKCOL");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Expose-Headers", "ETag");
  if (req.method === "OPTIONS") return res.end();
  if (req.method === "PROPFIND") return res.writeHead(207).end();
  if (req.method === "MKCOL") return res.writeHead(405).end();
  if (req.method === "PUT") {
    writes++;
    let body = "";
    for await (const chunk of req) body += chunk;
    files[key] = body;
  }
  if (!Object.hasOwn(files, key)) return res.writeHead(404).end();
  res.writeHead(200, { ETag: '"v1"' }).end(files[key]);
});

async function main() {
  const profile = mkdtempSync(join(tmpdir(), "davflare-trial-"));
  const errors = [];
  let ctx, page, sw, base;
  async function launch() {
    const launched = await launchExtension(ext, profile, "zh-CN");
    ctx = launched.context;
    sw = launched.worker;
    ctx.on("weberror", e => errors.push(e.error().message));
    base = sw.url().replace(/background.js$/, "");
    page = await ctx.newPage();
    await page.goto(base + "bookmarks.html?view=settings");
    await page.waitForFunction(() => document.querySelector("#storageModeHint").textContent);
  }
  const trial = async () => {
    await page.selectOption("#storageMode", "local");
    for (const id of ["instanceUrl", "testConn", "davPass"]) assert(await page.isHidden("#" + id));
    if (process.env.TRIAL_SHOT) await page.screenshot({ path: process.env.TRIAL_SHOT });
    await page.click("#settingsSave");
    await page.waitForURL("**/bookmarks.html?view=bookmarks");
    await page.waitForFunction(() => state.syncedAt && !inflightSync);
    assert(await page.isHidden("#switchDrive"));
  };
  try {
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    const endpoint = "http://127.0.0.1:" + server.address().port;
    await launch();
    assert.deepEqual(await page.locator("#storageMode option").evaluateAll(list => list.map(x => x.value)),
      ["davflare", "webdav", "local"]);
    assert.equal(await page.inputValue("#storageMode"), "davflare");
    await page.locator("#shortcutList dd").first().waitFor({state:"attached"});
    const shortcutTarget = await page.evaluate(() => {
      let target;
      const create = chrome.tabs.create;
      try {
        chrome.tabs.create = ({ url }) => { target = url; };
        document.querySelector("#shortcutsOpen").click();
      } finally {
        chrome.tabs.create = create;
      }
      return target;
    });
    assert.equal(shortcutTarget, "chrome://extensions/shortcuts");
    await ctx.setOffline(true);
    await trial();
    await page.click("#createBtn");
    await page.fill("#addUrl", "https://example.org/");
    await page.fill("#addTitleInput", "Trial title");
    await page.click("#addSave");
    await page.getByText("Trial title", { exact: true }).first().waitFor();
    assert.equal(await sw.evaluate(async () => (await performSave("Local link", "https://example.org/link",
      { folder: "Test", tags: ["sample"], note: "private note" })).status), "saved");
    await page.getByText("Local link", { exact: true }).first().waitFor();
    assert.deepEqual(await sw.evaluate(async () => (await chrome.permissions.getAll()).origins), []);
    assert(!JSON.stringify(await sw.evaluate(() => chrome.storage.sync.get(null))).includes("private note"));
    // Exercise the actual clip popup with an ephemeral worker draft.
    const clipUrl = "https://example.org/clip?item=1&lang=zh#section";
    const openClip = async () => {
      const clip = await sw.evaluate(async url => {
        const id = crypto.randomUUID();
        const draft = Clips.draft({selectionText: "draft"}, {title: "Popup", url});
        await chrome.storage.session.set({ ["clip." + id]: draft });
        return id;
      }, clipUrl);
      const popup = await ctx.newPage();
      await popup.goto(base + "popup.html?clip=" + clip);
      await popup.waitForSelector("#saveBtn:enabled");
      return popup;
    };
    const popup = await openClip();
    await popup.fill("#saveFolder", "Test");
    await popup.fill("#saveNote", "Keep this note");
    await popup.click("#saveBtn");
    await page.getByText("Popup", {exact: true}).first().waitFor();
    await popup.close();
    const edit = await openClip();
    edit.once("dialog", dialog => dialog.accept());
    await edit.click("#removeSave");
    await page.getByText("Popup", {exact: true}).first().waitFor({ state: "hidden" });
    await edit.close();
    const restore = await openClip();
    assert(await restore.isHidden("#viewBtn"));
    assert.equal(await restore.inputValue("#saveFolder"), "Test");
    assert.match(await restore.inputValue("#saveNote"), /Keep this note/);
    assert.match(await restore.inputValue("#saveTags"), /文字剪藏/);
    await restore.click("#saveBtn");
    await restore.waitForSelector("#saveStatus.ok");
    assert.match(await restore.innerText("#saveStatus"), /恢复/);
    await page.getByText("Popup", {exact: true}).first().waitFor();
    await Promise.all([page.waitForURL(url => url.searchParams.get("q") === clipUrl), restore.click("#viewBtn")]);
    assert.equal(await page.inputValue("#search"), clipUrl);
    await page.locator("#cards h3").filter({hasText:"Popup"}).waitFor();
    assert.equal(await page.locator("#cards h3").count(), 1);
    await page.fill("#search", "");
    await page.getByText("Trial title", {exact: true}).first().waitFor();
    console.log("PASS popup trash, metadata recovery and encoded deep link");
    // Substitute a synthetic Chrome bookmark tree and its native permission prompt.
    await page.evaluate(async () => {
      chrome.permissions.request = async () => true;
      Object.defineProperty(chrome, "bookmarks", {value: {
        getTree: async () => [{ title: "Browser", children: [{title: "Native import", url: "https://example.org/browser"}] }],
      }});
      window.confirm = () => true;
      void importChromeBookmarks();
    });
    await page.click(".importReview .primary");
    await page.getByText("Native import", {exact: true}).first().waitFor();
    const checks = await page.evaluate(async () => {
      const client = DavflareLocal.createClient();
      const old = await client.getBookmarks();
      const next = Bookmarks.softDeleteBookmarks(state.model, [state.model.bookmarks[0].id], Date.now());
      const deleted = await Studio.commit(next);
      const conflict = await client.putBookmarks({ json: old.jsonText, etag: old.etag });
      const restored = await Studio.commit(Bookmarks.restoreFromTrash(next, [next.bookmarks[0].id]));
      await loadWorkspaces();
      const clip = state.model.bookmarks.find(row => row.title === "Popup");
      await Studio.commit(Bookmarks.softDeleteBookmarks(state.model, [clip.id], Date.now()));
      const ws = await persistWorkspaces() && await persistWorkspaces();
      await loadTabRules();
      const rules = await persistTabRules() && await persistTabRules();
      return [deleted, conflict.kind, restored, ws, rules];
    });
    assert.deepEqual(checks, ["saved", "conflict", "saved", true, true]);
    await ctx.close();
    await launch();
    assert.equal(await page.inputValue("#storageMode"), "local");
    await page.goto(base + "bookmarks.html?view=bookmarks");
    await page.fill("#search", "sample");
    await page.locator(".cardMain[href], .rowLink[href]").first().waitFor();
    await page.goto(base + "finder.html");
    await page.fill("#term", "sample");
    await page.locator("#results a").first().waitFor();
    await page.goto(base + "bookmarks.html?view=settings");
    await page.waitForFunction(() => document.querySelector("#storageMode").value === "local");
    await page.selectOption("#storageMode", "webdav");
    // Only native approval is simulated. The network requests hit an isolated loopback server.
    await page.evaluate(() => {
      let attempts = 0;
      chrome.permissions.request = async () => ++attempts > 1;
    });
    await page.fill("#instanceUrl", endpoint);
    await page.fill("#davUser", "test");
    await page.fill("#davPass", "test");
    await page.click("#settingsSave");
    await page.waitForFunction(() => document.body.innerText.includes(t.savedNoGrant));
    assert.equal(await page.inputValue("#instanceUrl"), endpoint);
    assert.equal(await page.inputValue("#davUser"), "test");
    assert.equal(writes, 0);
    await page.click("#settingsSave");
    await page.getByText("Server title", { exact: true }).first().waitFor();
    await page.click("#moreBtn");
    await page.click("#importBtn");
    await page.click("#importTrialBtn");
    await page.click(".importReview .ghost");
    await page.waitForSelector("#importTrialBtn:enabled");
    assert.equal(writes, 0);
    await page.click("#importTrialBtn");
    await page.click(".importReview .primary");
    await page.waitForSelector("#importStatus.ok");
    assert.equal(writes, 0, "the import should commit locally before uploading");
    disconnected = true;
    const pending = await page.evaluate(async () => {
      const result = await DavflareReplica.requestSync(state.scope, true);
      const record = await DavflareReplica.read(state.scope);
      return {ok: result.ok, dirty: record.dirty, error: record.error};
    });
    assert.equal(pending.ok, false);
    assert.equal(pending.dirty, true);
    assert(pending.error);
    assert(droppedRequests > 0);
    assert.equal(writes, 0);
    disconnected = false;
    const sync = await page.evaluate(() => DavflareReplica.requestSync(state.scope, true));
    assert.equal(sync.ok, true, JSON.stringify(sync));
    assert.equal(await page.evaluate(async () => (await DavflareReplica.read(state.scope)).dirty), false);
    assert.equal(writes, 2);
    const rows = JSON.parse(files["bookmarks.json"]).bookmarks;
    assert.deepEqual(rows.map(b => b.title).sort(), ["Local link", "Native import", "Server title"]);
    assert.equal(rows.find(b => b.title === "Local link").note, "private note");
    console.log("PASS simulated permission denial and retry, loopback disconnect, pending local edits and manual resync");
    await page.click("#importCancel");
    await page.click("#switchSettings");
    await page.waitForFunction(() => document.querySelector("#storageMode").value === "webdav");
    await trial();
    await page.getByText("Trial title", { exact: true }).first().waitFor();
    assert.equal(await sw.evaluate(async () => (await chrome.storage.sync.get("instanceUrl")).instanceUrl), "webdav+" + endpoint);
    assert.deepEqual(errors, []);
    console.log("PASS offline trial, live updates, conflict, trash, workspaces, rules, restart, search, opt-in migration, server isolation");
  } catch (error) {
    console.error(errors, await page?.locator("body").innerText().catch(() => ""));
    throw error;
  } finally {
    await ctx?.close();
    server.close();
    rmSync(profile, { recursive: true, force: true });
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
