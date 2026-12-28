// Use scripts/test-runtime.sh with an isolated 127.0.0.1 bucket, after package:store.
// Only the disposable profile's copy has loopback access pre-granted.
const { withLoopbackGrant } = require("./browser-extension.cjs");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");

async function checkNewTabs(context, plugin) {
  await plugin.evaluate(async () => {
    localStorage.setItem("davflare.newTabLayout", "light");
    if (!state.replica?.dirty) throw Error("expected a locally committed bookmark");
  });
  const tabs = await Promise.all([context.newPage(), context.newPage()]);
  const reads = [];
  const isLibraryRead = req => req.method() === "GET" &&
    new URL(req.url()).pathname.endsWith("/bookmarks.html") &&
    req.url().startsWith(process.env.BASE + "/webdav/");
  try {
    await Promise.all(tabs.map(async tab => {
      tab.on("request", req => { if (isLibraryRead(req)) reads.push(req.url()); });
      await tab.goto("chrome://newtab/");
      await tab.locator("#cards h3").waitFor();
      await tab.waitForFunction(() => !inflightSync && !state.unavailable);
      assert.equal(await tab.locator("#cards h3").innerText(), "云盘使用指南");
    }));
    assert.equal(reads.length, 0, "concurrent tabs must use the same local replica");
    for (const tab of tabs) assert(await tab.evaluate(() => state.replica.dirty));
    const tab = tabs[0];
    await tab.bringToFront();
    await tab.fill("#search", "使用指南");
    await tab.press("#search", "ArrowDown");
    assert.equal(await tab.evaluate(() => document.activeElement.href), "https://example.org/docs");
    await tab.click("#libRefresh");
    await Promise.all(tabs.map(view => view.waitForFunction(() =>
      !inflightSync && !state.unavailable && state.replica && !state.replica.dirty && !state.replica.error)));
    assert.equal(reads.length, 0, "explicit refresh must use the background worker");
    assert.equal(await plugin.evaluate(async () => {
      const client = DavflareDav.createDavClient(await readLibraryConfig());
      const remote = await client.getBookmarks();
      return remote.ok && Bookmarks.parseRemoteLibrary(remote).bookmarks[0]?.title;
    }), "云盘使用指南");
    console.log("PASS legacy preference, concurrent new tabs, keyboard search and explicit refresh");
  } finally {
    await Promise.all(tabs.map(tab => tab.close()));
    await plugin.bringToFront();
  }
}

async function run() {
  const { BASE, WEBDAV_USER: username, WEBDAV_PASS: password } = process.env;
  assert.equal(new URL(BASE).hostname, "127.0.0.1");
  assert(username && password);
  const compat=process.env.DAVFLARE_COMPAT;
  assert([undefined,"old-client","old-server"].includes(compat));
  const tmp = mkdtempSync(join(tmpdir(), "davflare-dual-"));
  const ext = join(tmp, "extension");
  let context;
  try {
    execFileSync("unzip", [
      "-q",
      join(compat==="old-client"?process.env.OLD:".","dist-extension/chrome-store/davflare-chrome-store.zip"),
      "-d",
      ext,
    ]);
    const launched = await withLoopbackGrant(ext, join(tmp, "profile"), "zh-CN");
    context = launched.context;
    const worker = launched.worker;
    const errors = [];
    context.on("weberror", (error) => errors.push(error.error().message));
    const plugin = await context.newPage();
    await plugin.goto(
      new URL("bookmarks.html?view=settings", worker.url()).href,
    );
    await plugin.fill("#instanceUrl", BASE);
    await plugin.fill("#davUser", username);
    await plugin.fill("#davPass", password);
    await plugin.check("#modeBookmarks");
    if (!compat) {
      // Simulate denial in this disposable context, then restore the real
      // loopback grants. Native prompt behavior needs a separate manual test.
      await plugin.evaluate(()=>{
        const p=chrome.permissions;
        const {contains,request}=p;
        p.contains=async()=>false;
        p.request=async()=>false;
        window.restorePermissionChecks=()=>Object.assign(p,{contains,request});
      });
      await plugin.click("#settingsSave");
      await plugin.locator("#settingsStatus.err").waitFor();
      assert.equal(await plugin.inputValue("#instanceUrl"),BASE);
      assert.equal(await plugin.inputValue("#davUser"),username);
      assert.equal(await plugin.evaluate(async()=>!!(await chrome.storage.sync.get("instanceUrl")).instanceUrl),false);
      await plugin.evaluate(()=>{window.restorePermissionChecks()});
      console.log("PASS simulated permission denial keeps the unsaved form");
    }
    await plugin.click("#settingsSave");
    await plugin.locator("#emptyState:not(.hidden)").waitFor();
    await plugin.click("#createBtn");
    await plugin.fill("#addUrl", "https://example.org/docs");
    await plugin.fill("#addTitleInput", "云盘使用指南");
    await plugin.fill("#addTags", "文档,测试");
    await plugin.fill("#addFolder", "资料/指南");
    await plugin.click("#addSave");
    await plugin.locator("#cards h3").waitFor();
    // Chrome returns a local placeholder for this unvisited site. Exercise
    // the real _favicon service and the WebDAV index without visiting it.
    await plugin.waitForFunction(
      async () => {
        const cfg = await readLibraryConfig();
        const res = await DavflareDav.createDavClient(cfg).getFile(
          "davflare-favicons.json",
          { optional: true },
        );
        return (
          res.ok &&
          res.text &&
          JSON.parse(res.text).sites.some(
            ([site]) => site === "https://example.org",
          )
        );
      },
      undefined,
      { polling: 300 },
    );
    if(!compat){
      await checkNewTabs(context, plugin);
      await plugin.locator("#cards .card").first().hover();
      await plugin.locator("#cards .pick").first().click();
      await plugin.click("#batchCollection");
      await plugin.locator("#collectionName").fill("京都旅行");
      await plugin.click("#collectionConfirm");
      await plugin.locator("#collectionDialog").waitFor({state:"hidden"});
    }
    if (compat === "old-server") {
      const synced = await plugin.evaluate(() => DavflareReplica.requestSync(state.scope, true));
      assert.equal(synced.ok, true, JSON.stringify(synced));
      // Previous releases may already support collections. Check the server
      // independently, then demand the matching UI. Never treat a 5xx as legacy.
      const res = await fetch(BASE + "/api/collections", {
        headers: { Authorization: "Basic " + Buffer.from(username + ":" + password).toString("base64"), "X-Davflare-UI": "1" },
        redirect: "error",
      });
      const legacy = [404, 405].includes(res.status) ||
        (res.ok && res.headers.get("content-type")?.includes("text/html"));
      if (legacy) {
        await plugin.locator("#collectionRefresh").filter({ hasText: "集合需要升级" }).waitFor();
        assert(await plugin.locator("#batchCollection").evaluate(el => el.hidden));
      } else {
        assert.equal(res.status, 200);
        assert(Array.isArray((await res.json()).collections));
        await plugin.click("#collectionRefresh");
        await plugin.locator("#collectionFilter").waitFor();
        assert.equal(await plugin.locator("#batchCollection").evaluate(el => el.hidden), false);
      }
      console.log("PASS older server collection support:", legacy ? "upgrade message" : "available");
    }
    const page = await context.newPage();
    await page.addInitScript(
      ({ base, username, password }) => {
        if (location.origin !== base) return;
        localStorage.setItem(
          "flaredrive.auth",
          JSON.stringify({ username, password }),
        );
        localStorage.setItem("flaredrive.lang", "zh");
        localStorage.setItem(
          "davflare.start:" + JSON.stringify([base, username]),
          "bookmarks",
        );
      },
      { base: BASE, username, password },
    );
    await page.goto(BASE);
    const frame = page.frameLocator("iframe[title=书签库]");
    const bookmark = frame.locator("#cards h3").first();
    assert.equal(await bookmark.textContent(), "云盘使用指南");
    const icon = frame.locator("#cards .favicon.hasIcon img").first();
    await icon.waitFor();
    assert.match(
      await icon.getAttribute("src"),
      /^data:image\/png;base64,iVBOR/,
    );
    assert.equal(await icon.evaluate((img) => img.naturalWidth > 0), true);
    const localPng = await plugin
      .locator("#cards .favicon img")
      .first()
      .evaluate(async (img) => {
        const data = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
        return "data:image/png;base64," + btoa(String.fromCharCode(...data));
      });
    assert.equal(await icon.getAttribute("src"), localPng);
    if(!compat){
      await frame.locator("#collectionRefresh").click();
      await frame.locator("#collectionFilter").selectOption({label:"京都旅行"});
      assert.equal(await frame.locator("#cards h3").count(),1);
      await frame.locator("#collectionFilter").selectOption("");
      console.log("PASS extension collection → embedded bookmark filter");
      const shared = [
        "#cards .card",
        "#search",
        "#navAll",
        "#createBtn",
        "#viewGallery",
      ];
      const layout = async (target) =>
        target.evaluate((el) => {
          const s = getComputedStyle(el);
          return [
            s.backgroundColor,
            s.color,
            s.fontSize,
            s.borderRadius,
            s.padding,
          ];
        });
      for (const selector of shared)
        assert.deepEqual(
          await layout(frame.locator(selector).first()),
          await layout(plugin.locator(selector).first()),
          selector,
        );
    }
    await frame.locator("#cards .card").first().hover();
    await frame.locator("#cards .edit").first().click();
    await frame.locator("#tagTitleInput").fill("跨端编辑");
    await frame.locator("#noteInput").fill("来自网盘");
    await frame.locator("#reading").selectOption("later");
    await frame.locator("#tagSave").click();
    await frame.locator("#tagDialog").waitFor({ state: "hidden" });
    await plugin.click("#libRefresh");
    await plugin.locator("#cards h3").filter({ hasText: "跨端编辑" }).waitFor();
    await plugin.locator("#cards .card").first().hover();
    await plugin.locator("#cards .edit").first().click();
    assert.equal(await plugin.inputValue("#noteInput"), "来自网盘");
    assert.equal(await plugin.inputValue("#reading"), "later");
    await plugin.click("#tagCancel");
    await frame.locator("#createBtn").click();
    await frame.locator("#addUrl").fill("https://example.net/news");
    await frame.locator("#addTitleInput").fill("另一个网页");
    await frame.locator("#addSave").click();
    await frame.locator("#cards h3").nth(1).waitFor();
    for (const id of ["Tiles", "Gallery", "List", "Grid"]) {
      await frame.locator("#view" + id).click();
      assert.equal(
        await frame.locator("#view" + id).getAttribute("aria-pressed"),
        "true",
      );
    }
    await frame.locator("#search").fill("site:example.org");
    await frame.locator("#cards h3").nth(1).waitFor({ state: "detached" });
    assert.equal(await bookmark.textContent(), "跨端编辑");
    await frame.locator("#filterReset").click();
    await frame.locator("#cards h3").nth(1).waitFor();
    for (const width of [1440, 1024, 1023, 820, 601, 600, 599, 390]) {
      await page.setViewportSize({ width, height: 844 });
      if (width === 820) {
        await frame.locator("#themeToggle").click();
        await frame.locator("#themeToggle").click();
        await frame.locator("html[data-theme=dark]").waitFor();
      }
      await frame.locator("#cards").evaluate(async (el) => {
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        await Promise.all(
          el.ownerDocument
            .getAnimations()
            .filter((a) => a instanceof CSSTransition)
            .map((a) => a.finished.catch(() => {})),
        );
      });
      assert(
        await frame
          .locator("body")
          .evaluate((el) => el.scrollWidth <= innerWidth),
      );
      const card = frame.locator("#cards .card").last();
      assert((await card.boundingBox()).width >= 250);
      await card.locator(".cardMore").focus();
      await page.keyboard.press("Enter");
      const menu = card.locator(".popMenu.open");
      await menu.evaluate((el) =>
        Promise.all(el.getAnimations().map((a) => a.finished)),
      );
      const rect = await menu.boundingBox();
      if (process.env.SHOTS)
        await page.screenshot({
          path: join(process.env.SHOTS, "menu-" + width + ".png"),
        });
      assert(
        rect &&
          rect.x >= 0 &&
          rect.x + rect.width <= width &&
          rect.y >= 0 &&
          rect.y + rect.height <= 844,
        JSON.stringify({ width, rect }),
      );
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "detached" });
      await frame.locator("#search").focus();
      await page.mouse.move(width - 3, 840);
      if (process.env.SHOTS)
        await page.screenshot({
          path: join(process.env.SHOTS, "drive-" + width + ".png"),
        });
    }
    await frame.locator("#navigationToggle").click();
    await frame.locator("#switchDrive").click();
    await page.locator("iframe[title=书签库]").waitFor({ state: "detached" });
    await page.getByText("另一个网页", { exact: true }).first().waitFor();
    if(compat){
      assert.deepEqual(errors,[]);
      console.log("PASS", compat, "sync, icons, edit, search, layouts and fallback");
      return;
    }
    // A failed association must not repeat the original write.
    const clip=await worker.evaluate(async()=>{
      const id=crypto.randomUUID();
      const draft=Clips.draft({selectionText:"private note"},{title:"Kyoto walks",url:"https://example.org/kyoto"});
      await chrome.storage.session.set({["clip."+id]:draft});
      return id;
    });
    const popup=await context.newPage();
    await popup.setViewportSize({width:380,height:590});
    let failure=true;
    const remotePair = () => worker.evaluate(async () => {
      const client = DavflareDav.createDavClient(await readLibraryConfig());
      const remote = await client.getBookmarks();
      if (!remote.ok || !remote.pair?.revision || !remote.pair.metadata) throw Error("Incomplete remote pair");
      const saved = Bookmarks.parseRemoteLibrary(remote).bookmarks.filter(b => b.url === "https://example.org/kyoto");
      return { pair: remote.pair, count: saved.length };
    });
    await popup.route(BASE+"/**",async route=>{
      const req=route.request();
      if(failure && req.url()===BASE+"/api/collections" && req.method()==="PATCH"){
        failure=false;
        return route.abort();
      }
      return route.continue();
    });
    await popup.goto(new URL("popup.html?clip="+clip,worker.url()).href);
    await popup.selectOption("#captureCollection",{label:"京都旅行"});
    if(process.env.SHOTS)await popup.screenshot({path:join(process.env.SHOTS,"popup.png")});
    await popup.click("#saveBtn");
    await popup.waitForFunction(()=>!document.querySelector("#retryCollection").hidden||document.querySelector("#saveStatus").classList.contains("err"));
    if(await popup.isHidden("#retryCollection")){
      assert(await popup.isEnabled("#saveBtn"));
      assert.equal(await popup.inputValue("#saveTitle"),"Kyoto walks");
      await popup.click("#saveBtn");
    }
    await popup.waitForSelector("#retryCollection:visible").catch(async err=>{
      console.log("popup state",failure,await popup.locator("#saveStatus").innerText(),errors);throw err;
    });
    const firstWrite = await remotePair();
    assert.equal(firstWrite.count, 1);
    await popup.click("#retryCollection");
    await popup.waitForSelector("#retryCollection",{state:"hidden"});
    assert.deepEqual(await remotePair(), firstWrite, "retry must not rewrite the bookmark pair");
    await popup.close();
    const count=()=>worker.evaluate(async()=> (await DavflareCollections.list(await readLibraryConfig()))[0].count);
    assert.equal(await count(),2);
    console.log("PASS popup failure and retry without duplicate bookmark writes");
    await page.bringToFront();
    const saved=await worker.evaluate(async()=>{
      const [active]=await chrome.tabs.query({active:true,currentWindow:true});
      const target={tabId:active.id};
      await chrome.scripting.executeScript({target,files:["edgePanel.js"]});
      const [result]=await chrome.scripting.executeScript({target,func:async()=>{
        window.__davflareEdgePanelToggle(true);
        const meta=await chrome.runtime.sendMessage({type:"davflare-edge-meta",url:location.href});
        const list=await chrome.runtime.sendMessage({type:"davflare-edge-collections",scope:meta.scope});
        if(!list.length || Object.keys(list[0]).sort().join(",")!=="id,title")return false;
        const reply=await chrome.runtime.sendMessage({type:"davflare-edge-save",url:location.href,title:"Edge",collectionId:list[0].id,scope:meta.scope});
        return reply.ok;
      }});
      return result.result;
    });
    assert(saved);
    assert.equal(await count(),3);
    assert(await page.locator("#davflare-edge-panel-host").evaluate(el=>el.shadowRoot===null));
    await page.waitForFunction(()=>document.activeElement?.id==="davflare-edge-panel-host");
    if(process.env.SHOTS)await page.screenshot({path:join(process.env.SHOTS,"edge.png"),animations:"disabled"});
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.insertText("跨端编辑");
    const opened=context.waitForEvent("page",{timeout:7000});
    await page.keyboard.press("Enter");
    const search=await opened;
    await search.waitForURL(/bookmarks.html[?]q=/);
    assert.equal(new URL(search.url()).searchParams.get("q"),"跨端编辑");
    await search.locator("#cards h3").filter({hasText:"跨端编辑"}).waitFor();
    console.log("PASS isolated edge panel, recent collections and background save");
    assert.deepEqual(errors, []);
    console.log(
      "PASS extension → drive → extension, shared styles, edits, search, views, mobile return, live workspace",
    );
  } finally {
    await context?.close();
    rmSync(tmp, { recursive: true, force: true });
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
