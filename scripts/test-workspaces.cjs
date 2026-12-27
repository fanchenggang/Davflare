// Use the disposable loopback instance from test-runtime.sh. Screenshots are optional.
const { chromium } = require(process.env.PW || "playwright"),
  assert = require("node:assert/strict"),
  { join } = require("node:path");
(async () => {
  const {
    BASE,
    WEBDAV_USER: username,
    WEBDAV_PASS: password,
    SHOTS,
  } = process.env;
  assert.equal(new URL(BASE).hostname, "127.0.0.1");
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM });
  const p = await b.newPage({
    locale: "zh-CN",
    viewport: { width: 1440, height: 940 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(7000);
  try {
    await p.goto(BASE);
    await p.locator("input[type=password]").waitFor();
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "login.png") });
    await p.addInitScript(
      ({ username, password }) => {
        localStorage.setItem(
          "flaredrive.auth",
          JSON.stringify({ username, password }),
        );
        localStorage.setItem("flaredrive.lang", "zh");
      },
      { username, password },
    );
    await p.reload({ waitUntil: "networkidle" });
    await p.getByText("主题集合", { exact: true }).first().waitFor();
    for (const [slug, hash, heading] of [
      ["home", "#workspace:", "个人工作台"],
      ["files", "#/", "这里还没有文件"],
      ["collections", "#collection:", "主题集合"],
      ["shares", "#/shares", "分享"],
      ["trash", "#/trash", "回收站"],
      ["sites", "#/sites", "静态站点"],
      ["images", "#/images", "图床"],
      ["settings", "#/settings", "存储容量"],
      ["mcp", "#/mcp", "MCP 试玩台"],
    ]) {
      await p.goto(BASE + "/" + hash);
      // Changing the hash does not reset networkidle. Wait for the lazy view
      // itself so that a blank page or the previous route cannot pass.
      await p.getByRole("heading", { name: heading, exact: true }).first().waitFor();
      await p.evaluate(() => document.fonts.ready);
      for (const width of [1440, 820, 390, 320]) {
        await p.setViewportSize({ width, height: 844 });
        await p.emulateMedia({
          colorScheme: width === 820 ? "dark" : "light",
          reducedMotion: "reduce",
        });
        await p.evaluate(async () => {
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
          await Promise.allSettled(
            document
              .getAnimations()
              .filter((a) => a instanceof CSSTransition)
              .map((a) => a.finished),
          );
        });
        const measure = await p.evaluate(() => ({
          width: document.documentElement.scrollWidth,
          content: document.body.innerText.slice(-80),
          escaped: [...document.querySelectorAll("button,a,input")]
            .filter((el) => {
              // The closed notepad stays mounted. Its hidden slide transform
              // can still reflect the previous viewport during a resize.
              if (!el.checkVisibility({ visibilityProperty: true })) return false;
              const r = el.getBoundingClientRect();
              return (
                r.width > 0 && r.left < innerWidth && r.right > innerWidth + 2
              );
            })
            .map((el) => el.ariaLabel || el.textContent)
            .slice(0, 4),
        }));
        if (SHOTS && width !== 320)
          await p.screenshot({
            path: join(SHOTS, slug + "-" + width + ".png"),
          });
        assert(
          measure.width <= width && !measure.escaped.length,
          JSON.stringify({ slug, width, ...measure }),
        );
        if (slug === "files" && (width === 1440 || width === 320)) {
          await p.getByRole("button", { name: "更多操作", exact: true }).first().click();
          await p.getByRole("menuitem", { name: "记事本" }).click();
          const save = p.getByRole("button", { name: "保存并上传" });
          await save.waitFor();
          // Clicking the field waits for the slide to settle. Check the actual
          // open drawer as well as the underlying file workspace.
          const name = p.getByRole("textbox", { name: "文件名", exact: true });
          await name.click();
          for (const field of [name, p.getByRole("textbox", { name: "内容", exact: true }), save]) {
            const box = await field.boundingBox();
            assert(box && box.width > 0 && box.x >= -2 && box.x + box.width <= width + 2,
              JSON.stringify({ slug, width, drawer: "notepad", box }));
          }
          await p.keyboard.press("Escape");
          await save.waitFor({ state: "hidden" });
        }
        if (width === 390) console.log("PASS", slug);
      }
    }
    assert.deepEqual(errors, []);
    console.log("PASS route rendering");
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
