// Verify the packaged script list in an isolated world on a loopback host.
// The fixture grants loopback only in a temporary profile, then restores the
// original manifest before launching the actual candidate.
const { withLoopbackGrant } = require("../browser-extension.cjs");
const { resolve, join } = require("node:path");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");
const { createServer } = require("node:http");
const assert = require("node:assert/strict");
const { locales } = require("../../shared/i18n/locales.json");
const root = resolve(process.argv[2] || "redesign-artifacts/i18n/d2");
const zip = join(root, "davflare-extension.zip");

async function verify() {
  const folder = fs.mkdtempSync(join(tmpdir(), "davflare-edge-"));
  const ext = join(folder, "extension");
  fs.mkdirSync(ext);
  const server = createServer((_req, res) => {
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"});
    res.end('<!doctype html><html lang="fr"><title>Example</title><style>button{display:none!important}</style><p>Davflare</p><input id="host-focus" aria-label="Host"></html>');
  });
  let ctx;
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const url = "http://127.0.0.1:" + server.address().port + "/";
    if (process.platform === "win32") execFileSync(join(process.env.SystemRoot, "System32", "tar.exe"), ["-xf", zip, "-C", ext]);
    else execFileSync("unzip", ["-q", zip, "-d", ext]);
    const {context,worker} = await withLoopbackGrant(ext, join(folder,"profile"), "en-US");
    ctx = context;
    ctx.setDefaultNavigationTimeout(45000);
    const page = await ctx.newPage();
    const web = await ctx.newPage();
    await web.goto(url);
    await page.goto(worker.url().replace(/background.js$/, "bookmarks.html?view=settings"));
    await page.waitForSelector("#libraryLanguage");
    const commands = await worker.evaluate(async () => (await chrome.commands.getAll()).map(c => c.name));
    for (const key of ["save-current-page","toggle-edge-panel","search-library"]) assert(commands.includes(key));
    const tabId = await worker.evaluate(async url => (await chrome.tabs.query({})).find(tab => tab.url === url).id, url);
    const active = await worker.evaluate(async ({url,tabId}) => enableEdgePanel(url,tabId), {url,tabId});
    assert.equal(active.ok,true);
    await web.waitForSelector("#davflare-edge-panel-host", {state:"attached"});
    assert.equal(await web.evaluate(() => document.querySelector("#davflare-edge-panel-host").shadowRoot), null);
    const devtools = await ctx.newCDPSession(web);
    const flattened = async (dockButtons = []) => {
      const {root} = await devtools.send("DOM.getDocument", {depth:-1,pierce:true});
      const nodes = [];
      function walk(node) {
        if (node.nodeType === 3) nodes.push(node.nodeValue);
        if (node.nodeName === "BUTTON" && node.attributes.some(attr => attr.split(" ").includes("sideBtn")))
          dockButtons.push(node.nodeId);
        for (const child of [...(node.shadowRoots || []), ...(node.children || [])]) walk(child);
      }
      walk(root);
      return nodes;
    };
    await page.evaluate(async () => {
      await loadDriveModule();
      window.DavflareDrive.mount(document.getElementById("driveRoot"), "https://example.invalid");
    });
    await page.waitForFunction(() => !!document.querySelector("#driveRoot button"));
    for(const [id, locale] of Object.entries(locales)) {
      const expected = id === "en" ? "Save to Davflare" : id === "zh" ? "收藏到 Davflare" :
        require("./extension-locales/" + id + ".json").edge.panelTitle;
      await page.selectOption("#libraryLanguage", id);
      await page.waitForFunction(id => lang === id, id);
      const labels = await worker.evaluate(async () => {
        const all = await chrome.scripting.getRegisteredContentScripts();
        const menuIds = [MENU_SAVE, MENU_SAVE_LINK, MENU_MODE, "davflare-clip-text", "davflare-clip-image"];
        await Promise.all(menuIds.map(id => chrome.contextMenus.update(id, {enabled:true})));
        return all.find(s => s.id === EDGE_SCRIPT_ID).js;
      });
      assert.deepEqual(labels, ["i18n.js","edgePanel.js"]);
      const timeout = Date.now() + 5000;
      while (!(await flattened()).includes(expected)) {
        if (Date.now() > timeout) throw Error("Panel failed to switch to " + id + ": " + (await flattened()).slice(-30));
        await new Promise(resolve => setTimeout(resolve, 75));
      }
      await page.waitForFunction(tag => document.documentElement.lang === tag,locale.tag);
      await page.waitForFunction(label => document.querySelector("#driveRoot button")?.textContent === label,
        {en:"Grant access",zh:"授权访问","zh-TW":"允許存取",ja:"アクセスを許可",ko:"접근 허용",de:"Zugriff erlauben",ru:"Разрешить доступ"}[id]);
      assert.equal(await web.evaluate(() => document.documentElement.lang),"fr");
      console.log("PASS",id,"closed shadow panel, host language isolation, menu IDs, packaged permission gate");
    }
    await web.setViewportSize({width: 500,height:380});
    await web.bringToFront();
    await web.focus("#host-focus");
    await worker.evaluate(async tabId => chrome.tabs.sendMessage(tabId, {type:"davflare-edge-toggle"}), tabId).catch(() => {});
    await web.bringToFront();
    await web.waitForFunction(() => document.activeElement?.id === "davflare-edge-panel-host");
    await web.screenshot({path:join(root, "edge-ru.png")});
    for (const [index, side] of ["left", "right"].entries()) {
      const controls = [];
      await flattened(controls);
      assert.equal(controls.length, 2);
      const nodeId = controls[index];
      await devtools.send("DOM.scrollIntoViewIfNeeded", { nodeId });
      const {model: {content}} = await devtools.send("DOM.getBoxModel", { nodeId });
      await web.mouse.click((content[0] + content[4]) / 2, (content[1] + content[5]) / 2);
      await page.waitForFunction(async side => (await chrome.storage.sync.get("edgePanelSide")).edgePanelSide === side, side);
    }
    await web.keyboard.press("Escape");
    await web.waitForFunction(() => document.activeElement?.id === "host-focus");
    console.log("PASS short viewport, left/right docking, keyboard dismissal and focus restoration");
  } finally {
    await ctx?.close();
    server.close();
    fs.rmSync(folder, {recursive:true, force:true});
  }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
