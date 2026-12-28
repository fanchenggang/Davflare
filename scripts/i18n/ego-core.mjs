import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Run in ego-browser's nodejs round. Use only the disposable loopback instance.
export async function run(page, directory, selected, config = "qa-local.json") {
  const json = async path => JSON.parse(await readFile(join(directory, path), "utf8"));
  const qa = await json(config);
  assert.match(qa.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const { locales } = await json("../../shared/i18n/locales.json");
  const wait = (fn, param) => page.waitForFunction(fn, param, { timeout: 20000 });
  // Wait for the click to commit a new document before polling its DOM.
  const follow = async selector => {
    const target = await page.evaluate(s => document.querySelector(s).href, selector);
    assert.equal(new URL(target).origin, qa.origin);
    await page.click(selector);
    await page.waitForURL(target, {timeout: 20000});
  };
  const visible = selector => wait(s => !!document.querySelector(s)?.getClientRects().length, selector);
  const language = async id => {
    await wait(tag => document.documentElement.lang === tag, locales[id].tag);
    assert.equal(await page.evaluate(() => document.documentElement.lang), locales[id].tag);
  };
  const change = async (selector, id) => {
    await page.selectOption(selector, id);
    await language(id);
  };
  const shot = async key => {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({ path: join(directory, key + ".png").replaceAll("\\", "/") });
  };
  const button = label => page.click('loc=role:button[name="' + label + '"]');
  const offline = async action => {
    const network = offline => page.cdp("Network.emulateNetworkConditions", {
      offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    await page.cdp("Network.enable");
    try {
      await network(true);
      await wait(() => !navigator.onLine);
      await page.snapshot();
      await action();
    } finally {
      await network(false);
      await page.cdp("Network.disable");
    }
  };
  const results = [];
  const runId = Date.now().toString(36);
  for (const id of selected || Object.keys(locales)) {
    const start = Date.now();
    const other = id === "de" ? "ru" : "de";
    const drive = await json("../../shared/i18n/messages/drive/" + id + ".json");
    const popup = await json("../../shared/i18n/messages/bookmarks/" + id + ".json");
    const title = locales[id].name + "-" + runId;
    const name = title + ".txt";
    const sample = "Davflare · " + title;
    await writeFile(join(directory, name), sample);
    await page.goto(qa.origin + "/repo/" + id + "/");
    await language(id);
    // Only our temporary session. Each locale signs in independently.
    await page.evaluate(() => sessionStorage.removeItem("flaredrive.auth"));
    await page.snapshot();
    await follow('nav a[href="/repo/' + other + '/"]');
    await language(other);
    await follow('nav a[href="/repo/' + id + '/"]');
    await language(id);
    await follow("a.next");
    await wait(() => location.pathname.includes("/guides/"));
    await language(id);
    assert.equal(new URL(await page.url()).pathname, locales[id].prefix + "guides/deploy-cloudflare-workers/");
    await follow('nav a[hreflang="' + locales[other].tag + '"]');
    await language(other);
    await follow('nav a[hreflang="' + locales[id].tag + '"]');
    await language(id);
    assert.ok(await page.evaluate(() => ["BUCKET", "WEBDAV_PASSWORD", "WEBDAV_USERNAME"].every(s => document.body.innerText.includes(s))));
    await page.snapshot({scope:"full_page"});
    await follow("a.next");
    await visible("form input[type=password]");
    await language(id);
    await page.snapshot();
    await page.fill('[role=dialog] input[type=text]', qa.username);
    await page.fill("form input[type=password]", "invalid-password");
    await button(drive.login);
    await wait(text => document.querySelector("form [role=alert]")?.innerText === text, drive.wrongCredentials);
    await change("form select", other);
    const nextDrive = await json("../../shared/i18n/messages/drive/" + other + ".json");
    await wait(text => document.querySelector("form [role=alert]")?.innerText === text, nextDrive.wrongCredentials);
    assert.equal(await page.evaluate(() => document.querySelector("form input[type=text]").value), qa.username);
    await change("form select", id);
    await page.fill("form input[type=password]", qa.password);
    await button(drive.login);
    await wait(() => !document.querySelector('form input[type=password]'));
    const upload = 'button[aria-label="' + drive.uploadFile + '"]';
    await visible(upload);
    await page.snapshot();
    const chooser = page.waitForFileChooser({ timeout: 8000 });
    await page.click(upload);
    await (await chooser).setFiles(join(directory, name).replaceAll("\\", "/"));
    await wait(text => document.body.innerText.includes(text), drive.uploadedToast.replace("{name}", name));
    const auth = Buffer.from(qa.username + ":" + qa.password).toString("base64");
    const res = await fetch(qa.origin + "/webdav/" + encodeURIComponent(name), {headers:{Authorization:"Basic " + auth}});
    assert.equal(res.status, 200);
    assert.equal(await res.text(), sample);
    await page.reload();
    await wait(label => [...document.querySelectorAll("button[aria-label]")].some(
      button => button.getAttribute("aria-label") === label), drive.fileActionsLabel.replace("{name}", name));
    await language(id);
    await wait(text => document.body.innerText.includes(text), drive.allFiles);
    await shot("drive-" + id);
    console.log("PASS", id, "README, guide, failed login, switch, login and upload readback");
    await page.click('a[data-preview=plugin]');
    await visible("#saveForm #saveBtn:enabled");
    await language(id);
    await page.snapshot();
    await offline(async () => {
      await page.fill("#saveTitle", title);
      await change("#locale", other);
      await change("#locale", id);
      assert.equal(await page.evaluate(() => document.querySelector("#saveTitle").value), title);
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= document.body.clientWidth));
      assert.equal(await page.evaluate(() => document.querySelector("#saveBtn").textContent), popup.save);
      assert.equal(await page.evaluate(() => document.querySelector("[data-sponsor]").textContent), popup.sponsor);
      await page.click("#saveBtn");
      await visible("#viewBtn:not(.hidden)");
      await wait(text => document.getElementById("saveStatus")?.innerText === text, popup.saved);
    });
    await shot("popup-" + id);
    await page.click("#viewBtn");
    await visible("#term");
    await language(id);
    await page.snapshot();
    await wait(() => !!document.querySelector("#term").oninput);
    await offline(async () => {
      await page.fill("#term", "unmatched-" + runId);
      await wait(text => document.getElementById("results").innerText === text, popup.empty);
      await page.fill("#term", title);
      await wait(value => document.querySelector("#results a")?.innerText.includes(value), title);
      assert.equal(await page.evaluate(() => document.querySelectorAll("#results a").length), 1);
      assert.equal(await page.evaluate(() => document.querySelector("#results a").href), "https://example.org/locales/" + id);
    });
    await page.snapshot();
    await page.click("#sponsor");
    await visible("main input[type=email]");
    await language(id);
    assert.equal(new URL(await page.url()).searchParams.get("lang"), id);
    await page.snapshot();
    await button("CNY");
    await page.fill("input[type=number]", "0");
    await wait(() => document.querySelector("input[type=number]")?.getAttribute("aria-invalid") === "true");
    const channel = "main [data-channel=alipay]";
    const channelLabel = await page.evaluate(s => document.querySelector(s)?.textContent, channel);
    assert.ok(channelLabel);
    await page.click(channel);
    const email = "test-" + id.toLowerCase() + "@example.invalid";
    await page.fill("input[type=number]", "12.34");
    await page.fill("main input[type=email]", email);
    await change("#locale", other);
    await change("#locale", id);
    const details = await page.evaluate(() => [document.querySelector("input[type=number]").value,
      document.querySelector("main input[type=email]").value]);
    assert.deepEqual([...details], ["12.34", email]);
    await page.click("main form button[type=submit]");
    await visible("main [role=status]");
    const summary = await page.evaluate(() => document.querySelector("main [role=status]").innerText);
    assert.ok(summary.includes(email) && summary.includes(channelLabel) && summary.includes("CNY") && /12[.,]34/.test(summary), summary);
    assert.deepEqual(await page.evaluate(() => performance.getEntriesByType("resource").filter(e =>
      ["fetch","xmlhttprequest","beacon"].includes(e.initiatorType)).map(e=>e.name)), []);
    await shot("request-" + id);
    await page.click("main [role=status] button");
    await visible("main input[type=email]");
    assert.equal(await page.evaluate(() => document.querySelector("main input[type=email]").value), email);
    await follow("header a");
    await language(id);
    await wait(path => location.pathname === path, locales[id].prefix + "guides/deploy-cloudflare-workers/");
    results.push({ id, ms: Date.now() - start, bytes: Buffer.byteLength(sample), offline: true, sponsorRequests: 0 });
    console.log("PASS", id, "offline save and exact search, sponsor review, no API traffic");
  }
  await writeFile(join(directory, "verified-c.json"), JSON.stringify(results, null, 2));
}
