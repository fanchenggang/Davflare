// Runs against a disposable loopback Worker with in-memory R2. Never contact a deployed instance.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { ids, locales } from "../../shared/i18n/resolve.mjs";

async function shareAndRestore(qa, id, name, sample, copy) {
  const { origin, username, password } = qa;
  const auth = "Basic " + Buffer.from(username + ":" + password).toString("base64");
  const api = async (path, data) => {
    const res = await fetch(origin + path, {
      method: "POST", headers: { Authorization: auth, "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(data), redirect: "error",
    });
    assert.ok(res.ok, path + " " + res.status);
    return res.json();
  };
  const file = () => fetch(origin + "/webdav/" + encodeURIComponent(name), {
    headers: { Authorization: auth }, redirect: "error",
  });
  assert.equal(await (await file()).text(), sample);
  const share = await api("/api/shares", { key: name, extractCode: "test-pass", expiresInHours: 1 });
  const url = origin + "/share/" + encodeURIComponent(share.token);
  const headers = { "Accept-Language": "fr;q=1, " + locales[id].tag + ";q=0.9, en;q=0.2" };
  const extract = code => fetch(url, { method: "POST", headers, body: new URLSearchParams({ code }), redirect: "manual" });
  const gate = await (await fetch(url, {headers})).text();
  assert.ok(gate.includes('lang="' + locales[id].tag + '"') && gate.includes(copy.formSubmit), id + " access form");
  const wrong = await extract("incorrect");
  assert.equal(wrong.status, 403);
  assert.ok((await wrong.text()).includes(copy.incorrectCode));
  const granted = await extract("test-pass");
  assert.equal(granted.status, 303);
  const cookie = granted.headers.get("set-cookie").split(";")[0];
  const download = await fetch(url + "?download=1", {headers: {...headers, cookie}, redirect: "error"});
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), Buffer.from(sample));
  const { results } = await api("/api/trash", {keys:[name]});
  assert.equal(results.length, 1);
  const missing = await file();
  assert.equal(missing.status, 404);
  const restored = await api("/api/trash?action=restore", {trashKeys:[results[0].id]});
  assert.equal(restored[0].status, "restored");
  assert.equal(await (await file()).text(), sample);
}

export async function run(page, directory, selected = ids, config = "qa-local.json") {
  const json = async path => JSON.parse(await readFile(join(directory, path), "utf8"));
  const qa = await json(config);
  assert.match(qa.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const wait = (fn, arg) => page.waitForFunction(fn, arg, {timeout: 12000});
  const visible = selector => wait(s => !!document.querySelector(s)?.getClientRects().length, selector);
  const lang = id => wait(tag => document.documentElement.lang === tag, locales[id].tag);
  const click = async selector => { await page.snapshot(); await page.click(selector); };
  const change = async (selector, id) => { await page.selectOption(selector,id); await lang(id); };
  const result = [];
  const viewport = async (width, dark) => {
    await page.cdp("Emulation.setDeviceMetricsOverride", {width,height:900,deviceScaleFactor:1,mobile:false});
    await page.cdp("Emulation.setEmulatedMedia", {features:[{name:"prefers-color-scheme", value:dark ? "dark" : "light"}]});
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  };
  try {
    for (const id of selected) {
      const start = Date.now();
      const other = id === "de" ? "ko" : "de";
      const label = locales[id];
      const drive = await json("../../shared/i18n/messages/drive/" + id + ".json");
      const otherDrive = await json("../../shared/i18n/messages/drive/" + other + ".json");
      const switchTo = async (dictionary, target) => {
        await click('button[aria-label="' + dictionary.language + '"]');
        await click('loc=role:menuitem[name="' + locales[target].name + '"]');
        await lang(target);
      };
      const visitor = await json("../../shared/i18n/messages/visitor/" + id + ".json");
      const title = label.name + "-" + Date.now().toString(36);
      const name = title + ".txt", sample = "Davflare · " + title;
      const local = join(directory, name).replaceAll("\\", "/");
      await writeFile(local,sample);
      await viewport(1440,false);
      await page.goto(qa.origin + "/website" + label.prefix + "guides/docker-s3/");
      await lang(id);
      await click("header .languages summary");
      await click('header a[hreflang="' + locales[other].tag + '"]');
      await lang(other);
      assert.equal(new URL(await page.url()).pathname, "/website" + locales[other].prefix + "guides/docker-s3/");
      await click("header .languages summary");
      await click('header a[hreflang="' + label.tag + '"]');
      await lang(id);
      assert.ok(await page.evaluate(key => [...document.querySelectorAll("a[href]")].some(a =>
        new URL(a.href).pathname === "/sponsor/" && new URL(a.href).searchParams.get("lang") === key),id));
      await page.goto(qa.origin + "/website" + label.prefix + "demo/?view=files");
      await lang(id);
      await visible("#sample");
      await click("#sample");
      await wait(() => document.body.innerText.includes("R2"));
      await page.evaluate(() => sessionStorage.removeItem("flaredrive.auth"));
      await page.goto(qa.origin + "/#/");
      await visible("form select");
      await change("form select",id);
      await visible("[role=dialog] input[type=password]");
      await page.fill('[role=dialog] input[type=text]',qa.username);
      await page.fill('form input[type=password]',qa.password);
      await click('[role=dialog] form button[type=submit]');
      const upload = 'button[aria-label="' + drive.uploadFile + '"]';
      await visible(upload);
      await page.snapshot();
      const chooser = page.waitForFileChooser({timeout:8000});
      await page.click(upload);
      await (await chooser).setFiles(local);
      const uploadCount = async (method = "GET") =>
        (await fetch(qa.origin + "/__test/upload?name=" + encodeURIComponent(name), {method})).json();
      for (let i = 0; i < 100 && !await uploadCount(); i++) await delay(75);
      assert.equal(await uploadCount(), 1, "one pending PUT");
      try { await switchTo(drive, other); }
      finally { assert.equal(await uploadCount("POST"),1); }
      await wait(text => document.body.innerText.includes(text),otherDrive.uploadedToast.replace("{name}",name));
      await switchTo(otherDrive, id);
      await page.fill("#flaredrive-search",title);
      const actions = drive.fileActionsLabel.replace("{name}",name);
      await wait(text => [...document.querySelectorAll("button")].some(b=>b.getAttribute("aria-label")===text),actions);
      await switchTo(drive, other);
      assert.equal(await page.evaluate(()=>document.querySelector("#flaredrive-search").value),title);
      await switchTo(otherDrive, id);
      await shareAndRestore(qa,id,name,sample,visitor);
      assert.equal(await uploadCount(),1, "language changes did not duplicate the upload");
      const checks = [];
      for (const width of [390,820,1440]) for (const dark of [true,false]) {
        await viewport(width,dark);
        await wait(() => document.documentElement.scrollWidth <= innerWidth + 1);
        if (width === 390) await wait(() => {
          const buttons = [...document.querySelectorAll("button:has(.nav-icon)")];
          return buttons.length > 0 && buttons.every(button => {
            const label = button.lastElementChild;
            const box = label.getBoundingClientRect();
            return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight &&
              label.scrollWidth <= label.clientWidth + 1;
          });
        });
        await page.screenshot({path:join(directory,"web-" + id + "-" + width + "-" + (dark ? "dark" : "light") + ".png").replaceAll("\\", "/")});
        checks.push([width,dark]);
      }
      await page.goto(qa.origin + "/sponsor/?lang=" + id);
      await lang(id);
      await visible("main input[type=email]");
      await click("main [data-channel=alipay], main [data-channel=bank]");
      await page.fill("main input[type=email]", "local@example.invalid");
      await page.fill("input[type=number]", "14.50");
      const state = () => page.evaluate(() => [document.querySelector("main input[type=email]").value,
        document.querySelector("input[type=number]").value,document.querySelector("[data-channel].MuiButton-outlined")?.dataset.channel]);
      const before = await state();
      assert.ok(before[2]);
      await change("#locale",other);
      assert.deepEqual(await state(),before);
      await change("#locale",id);
      assert.deepEqual(await state(),before);
      result.push({id,ms:Date.now()-start,checks,uploadRequests:await uploadCount(),bytes:Buffer.byteLength(sample),channel:before[2]});
      console.log("PASS",id,"site, demo, upload, search, switch, share/code/download, trash/restore, layouts, sponsor");
    }
    await writeFile(join(directory,"verified-seven.json"), JSON.stringify(result,null,2));
  } finally {
    await page.cdp("Emulation.clearDeviceMetricsOverride");
    await page.cdp("Emulation.setEmulatedMedia", {features:[]});
  }
}
