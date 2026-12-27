// Run with scripts/test-runtime.sh and an isolated test profile. No external services.
const { chromium } = require(process.env.PW || "playwright");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const {
  BASE,
  WEBDAV_USER: username,
  WEBDAV_PASS: password,
  SHOTS,
} = process.env;
const headers = {
  Authorization:
    "Basic " + Buffer.from(username + ":" + password).toString("base64"),
  "X-Davflare-UI": "1",
};
const snap = async (page, name) => {
  if (
    SHOTS &&
    name.startsWith("kyoto-") &&
    ["kyoto-private", "kyoto-phone"].includes(name)
  ) {
    await page.waitForFunction(
      () =>
        document.querySelectorAll("#main-content img").length >=
        (innerWidth < 600 ? 2 : 6),
    );
  }
  if (SHOTS) await page.screenshot({ path: join(SHOTS, name + ".png") });
};
async function run() {
  assert.equal(new URL(BASE).hostname, "127.0.0.1");
  assert(username && password);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    headless: true,
  });
  const owner = await browser.newPage({
    locale: "zh-CN",
    viewport: { width: 1400, height: 900 },
  });
  const errors = [];
  owner.on("pageerror", (e) => errors.push(e.message));
  owner.setDefaultTimeout(7000);
  try {
    await owner.addInitScript(
      ({ username, password }) => {
        localStorage.setItem(
          "flaredrive.auth",
          JSON.stringify({ username, password }),
        );
        localStorage.setItem("flaredrive.lang", "zh");
      },
      { username, password },
    );
    const req = async (path, options = {}) => {
      const r = await fetch(BASE + path, {
        ...options,
        headers: { ...headers, ...options.headers },
      });
      if (!r.ok)
        throw Error(
          path + " " + r.status + " " + (await r.text()).slice(0, 140),
        );
      return r;
    };
    const api = "/api/collections";
    await owner.goto(BASE + "/#collection:");
    await owner.getByRole("button", { name: "新建集合" }).first().click();
    await owner.getByLabel("集合名称").fill("京都旅行");
    await owner.getByRole("button", { name: "确认", exact: true }).click();
    await owner.getByText("京都旅行", { exact: true }).first().waitFor();
    const id = owner.url().split("#collection:")[1];
    const get = async () => (await req(api + "?id=" + id)).json();
    const write = async (doc, body) =>
      (
        await req(api, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "If-Match": doc.etag },
          body: JSON.stringify({
            ...body,
            id,
            mutationId: crypto.randomUUID(),
          }),
        })
      ).json();
    const add = [];
    const put = (key, body, type) =>
      req("/webdav/" + key.split("/").map(encodeURIComponent).join("/"), {
        method: "PUT",
        headers: { "Content-Type": type },
        body,
      });
    const { sunset, river } = await import("../shared/collectionArt.mjs");
    const picture = async (i) =>
      Buffer.from(
        await owner.evaluate(
          async ({ svg, i }) => {
            const canvas = document.createElement("canvas");
            canvas.width = 720;
            canvas.height = 400;
            const c = canvas.getContext("2d"),
              img = new Image(720, 400);
            img.src =
              "data:image/svg+xml," +
              encodeURIComponent(
                svg.replace("<svg ", '<svg width="720" height="400" '),
              );
            await img.decode();
            c.filter = "hue-rotate(" + [0, 0, -18, 32, 18, -32][i % 6] + "deg)";
            c.drawImage(img, 0, 0);
            return canvas.toDataURL().split(",")[1];
          },
          { svg: i % 2 ? river : sunset, i },
        ),
        "base64",
      );
    const codec = require("../extension/bookmarks.js");
    const model = codec.normalizeModel({
      bookmarks: [
        {
          id: "guide",
          title: "京都徒步攻略",
          url: "https://example.org/guide",
          note: "私人备注",
        },
      ],
    });
    const pair = codec.encodePair(
      codec.serializeHtml(model),
      codec.modelToJsonText(model),
    );
    await req("/webdav/bookmarks/", { method: "MKCOL" });
    await put("bookmarks/bookmarks.html", pair.html, "text/html");
    await put("bookmarks/bookmarks.json", pair.json, "application/json");
    for (let i = 0; i < 23; i++) {
      if (i === 20) {
        add.push({
          kind: "bookmark",
          library: "bookmarks",
          bookmarkId: model.bookmarks[0].id,
        });
        continue;
      }
      const key =
        i < 20
          ? "岚山-" + (i + 1) + ".png"
          : i === 22
            ? "酒店订单.pdf"
            : "旅行攻略-" + i + ".md";
      await put(
        key,
        i < 20 ? await picture(i) : "sample",
        i < 20 ? "image/png" : "text/plain",
      );
      add.push({ kind: "file", key });
    }
    const guide = add.splice(20, 1)[0];
    add.splice(2, 0, guide);
    add.splice(5, 0, add.pop());
    await write(await get(), { add, pinned: true });
    await owner.reload();
    await owner.getByText(/23 项/).waitFor();
    await snap(owner, "kyoto-private");
    await owner
      .getByRole("button", { name: "岚山-1.png", exact: true })
      .click();
    await owner.keyboard.press("ArrowRight");
    await owner.getByRole("dialog").getByText("岚山-2.png").waitFor();
    await owner.keyboard.press("Escape");
    await owner.getByRole("button", { name: "切换列表" }).click();
    await owner.getByRole("button", { name: "沉浸画廊" }).click();
    const share = owner.getByRole("button", { name: "分享精选" });
    await share.click();
    const modal = owner.getByRole("dialog");

    for (const i of [0, 1, 2, 3, 4, 6, 7])
      await modal.getByRole("checkbox").nth(i).check();
    await modal.getByRole("button", { name: /访客预览/ }).click();
    await modal.getByRole("button", { name: /确认发布/ }).waitFor();
    assert(!(await modal.getByText("酒店订单.pdf").count()));
    assert(!(await get()).publication);
    await snap(owner, "kyoto-preview");
    await modal.getByRole("button", { name: /确认发布/ }).click();
    await owner.getByRole("link", { name: /访客页/ }).waitFor();
    const snapshot = (await get()).publication;
    assert.equal(snapshot.mode, "snapshot");
    const url = BASE + "/showcase/" + id + "/" + snapshot.token;
    const first = url + "/" + snapshot.items[0].id;
    const bytes = await (await fetch(first)).arrayBuffer();
    await put(add[0].key, await picture(4), "image/png");
    await put("补充.md", "private", "text/plain");
    await write(await get(), { add: [{ kind: "file", key: "补充.md" }] });
    assert.deepEqual(await (await fetch(first)).arrayBuffer(), bytes);
    assert(!(await (await fetch(url)).text()).includes("补充"));
    let current = await get();
    await write(current, { remove: current.items.at(-1).id });
    current = await get();
    await write(current, { relink: current.items[0].id });
    await owner.reload();
    await owner.getByRole("button", { name: "更新分享" }).click();
    await modal.getByRole("combobox").click();
    await owner.getByRole("option", { name: "实时同步" }).click();
    await modal.getByRole("checkbox").first().check();
    await modal.getByRole("button", { name: /访客预览/ }).click();
    await modal.getByRole("button", { name: /确认发布/ }).click();
    await owner.getByRole("link", { name: /访客页/ }).waitFor();
    await modal.waitFor({ state: "hidden" });
    const pub = (await get()).publication;
    assert.equal(pub.mode, "live");
    const path = BASE + "/showcase/" + id + "/" + pub.token,
      raw = path + "/" + pub.items[0].id;
    const guest = await browser.newPage({
      locale: "zh-CN",
      viewport: { width: 1200, height: 900 },
      hasTouch: true,
    });
    await guest.goto(path);
    assert.equal(await guest.locator("main a").count(), 7);
    assert(!/酒店订单|攻略-21/.test(await guest.content()));
    assert.equal(
      await guest.locator('a[href="https://example.org/guide"]').count(),
      1,
    );
    assert(!/私人备注/.test(await guest.content()));
    await snap(guest, "kyoto-visitor");
    await guest.locator("main a.photo").first().click();
    await guest.keyboard.press("ArrowRight");
    assert.match(await guest.locator("output").innerText(), /2 \/ 6/);
    await guest.keyboard.press("Escape");
    await guest.setViewportSize({ width: 390, height: 844 });
    await guest.emulateMedia({ colorScheme: "dark" });
    await guest.reload();
    await guest.mouse.move(1, 1);
    await snap(guest, "kyoto-guest-phone");
    await guest.locator("main a.photo").first().tap();
    const cdp = await guest.context().newCDPSession(guest);
    for (const [type, x] of [
      ["touchStart", 300],
      ["touchMove", 160],
      ["touchEnd", 0],
    ])
      await cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x ? [{ x, y: 300 }] : [],
      });
    await guest.getByText(/2 \/ 6/).waitFor();
    await snap(guest, "kyoto-swipe");
    await guest.locator("#close").tap();
    await owner.setViewportSize({ width: 390, height: 844 });
    await owner.reload();
    await owner.getByText(/23 项/).waitFor();
    assert(await owner.evaluate(() => document.body.scrollWidth <= innerWidth));
    await snap(owner, "kyoto-phone");
    await put(add[0].key, await picture(5), "image/png");
    await guest.reload();
    assert.equal(await guest.locator("main a").count(), 6);
    assert.equal((await fetch(raw)).status, 404);
    await owner.reload();
    owner.on("dialog", (d) => d.accept());
    await owner.getByRole("button", { name: "重新关联" }).click();
    await owner
      .getByRole("button", { name: "重新关联" })
      .waitFor({ state: "hidden" });
    await owner.getByRole("button", { name: "更新分享" }).click();
    await modal.getByRole("checkbox").first().check();
    await modal.getByRole("button", { name: /访客预览/ }).click();
    await modal.getByRole("button", { name: /确认发布/ }).click();
    await modal.waitFor({ state: "hidden" });
    await guest.reload();
    assert.equal(await guest.locator("main a").count(), 7);
    await owner.getByRole("button", { name: "撤回分享", exact: true }).click();
    await share.waitFor();
    for (const url of [raw, path]) assert.equal((await fetch(url)).status, 404);
    for (const options of [
      { method: "HEAD" },
      { headers: { Range: "bytes=0-1" } },
    ])
      assert.equal((await fetch(raw, options)).status, 404);
    assert.deepEqual(errors, []);
    console.log(
      "PASS 23 private (paired bookmark) → immutable snapshot → 7 live → 6 → 7 → revoked, phone/desktop, no visitor credentials",
    );
  } catch (e) {
    console.log(
      owner.url(),
      (await owner.locator("body").innerText()).slice(0, 550),
      errors,
    );
    await snap(owner, "failure");
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
