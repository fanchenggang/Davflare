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
    for (const [slug, hash] of Object.entries({
      home: "#workspace:",
      files: "#/",
      collections: "#collection:",
      shares: "#/shares",
      trash: "#/trash",
      sites: "#/sites",
      images: "#/images",
      settings: "#/settings",
      mcp: "#/mcp",
    })) {
      await p.goto(BASE + "/" + hash);
      await p.waitForLoadState("networkidle");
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
