// Use scripts/test-runtime.sh with an isolated 127.0.0.1 bucket, after package:store.
// Only the disposable profile's copy has loopback access pre-granted.
const { chromium } = require(process.env.PW || "playwright");
const { mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");

async function run() {
  const { BASE, WEBDAV_USER: username, WEBDAV_PASS: password } = process.env;
  assert.equal(new URL(BASE).hostname, "127.0.0.1");
  assert(username && password);
  const tmp = mkdtempSync(join(tmpdir(), "davflare-dual-"));
  const ext = join(tmp, "extension");
  let context;
  try {
    execFileSync("unzip", [
      "-q",
      "dist-extension/chrome-store/davflare-chrome-store.zip",
      "-d",
      ext,
    ]);
    const file = join(ext, "manifest.json");
    const manifest = require(file);
    manifest.host_permissions = ["http://127.0.0.1/*"];
    writeFileSync(file, JSON.stringify(manifest));
    context = await chromium.launchPersistentContext(join(tmp, "profile"), {
      executablePath: process.env.CHROMIUM,
      headless: true,
      locale: "zh-CN",
      viewport: { width: 1440, height: 900 },
      args: [
        "--disable-extensions-except=" + ext,
        "--load-extension=" + ext,
        "--lang=zh-CN",
      ],
    });
    const errors = [];
    context.on("weberror", (error) => errors.push(error.error().message));
    context.setDefaultTimeout(8000);
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker"));
    const plugin = await context.newPage();
    await plugin.goto(
      new URL("bookmarks.html?view=settings", worker.url()).href,
    );
    await plugin.fill("#instanceUrl", BASE);
    await plugin.fill("#davUser", username);
    await plugin.fill("#davPass", password);
    await plugin.check("#modeBookmarks");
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
    for (const width of [1440, 820, 390]) {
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
