import { test } from "node:test";
import assert from "node:assert/strict";
import { fingerprint } from "./lastmod.mjs";
import { JSDOM } from "jsdom";
import { calculator } from "./r2-form.mjs";
import { estimate, compareStandard, freeCapacity, mountCalculator } from "./r2.mjs";
import { guideSlugs, parseGuide } from "./guides.mjs";
import { readFileSync } from "node:fs";
import { ids, locales, sitePath } from "../shared/i18n/resolve.mjs";
import { dictionary } from "./locale.mjs";
import { parseLocale, validateDocs, validateCopy } from "./validate.mjs";

test("sitemap dates track copy and destinations independently of markup and file endings", () => {
  const html = '<title>Title</title><meta name="description" content="Desc"><main class="old"><a href="/a/">Go\nthere</a><img src="a.png"></main>';
  const hash = fingerprint(html);
  assert.equal(fingerprint(html.replace("old", "new").replace("\n", "\r\n")), hash);
  for (const field of ["Title", "Desc", "/a/", "Go", "a.png"])
    assert.notEqual(fingerprint(html.replace(field, "changed")), hash);
  assert.notEqual(fingerprint(html + '<script id="demo-copy">{"task":"Upload"}</script>'), hash);
});

test("R2 monthly examples in ten-thousandths of a dollar", () => {
  assert.equal(estimate("standard", 1000, 1000, 1e6).total, 183150);
  assert.equal(estimate("legacy", 1000, 1000, 1e6).total, 148500);
  assert.equal(estimate("ia", 1000, 1000, 1e6, 1000).total, 299000);
  assert.equal(estimate("standard", 10, 1e5, 3e8).total, 1044000);
});

test("R2 rounds each metric up and grants free usage only to Standard", () => {
  for (const plan of ["legacy", "standard"]) {
    assert.equal(estimate(plan, 10, 1e6, 1e7, 100).total, 0);
    assert.deepEqual(estimate(plan, 10.01, 1000001, 10000001).units, [1, 1, 1, 0]);
  }
  assert.equal(estimate("ia", 0, 0, 0).total, 0);
  assert.deepEqual(estimate("ia", 0.1, 1, 1, 1.1).costs, [100, 90000, 9000, 200]);
});

test("R2 remaining allowances stay independent and count only whole files", () => {
  assert.deepEqual(freeCapacity(5, 30000, 150000, 2), {
    remaining: [5, 970000, 9850000], files: 2500,
  });
  assert.equal(freeCapacity(9.9, 0, 0, 3).files, 33);
  assert.deepEqual(freeCapacity(12, 1e6, 1e7 + 1, 1), { remaining: [0, 0, 0], files: 0 });
  assert.equal(freeCapacity(0, 1e6 + 1, 0, 0.001).files, 1e7);
});

test("shared estimates round trip without query parameters and reject invalid input as a unit", async () => {
  const url = "https://davflare.com/guides/r2-storage-costs/";
  const { window } = new JSDOM('<html lang="en">' + calculator(key => dictionary("en").r2[key]), {
    url: url + "?source=ignored#r2=standard,5.5,12,9,20,1.5",
  });
  try {
    const form = window.document.querySelector("form");
    const get = selector => form.querySelector(selector);
    let copied;
    Object.defineProperty(window.navigator, "clipboard", { value: {
      writeText: async text => { copied = text; },
    } });
    mountCalculator(form, Date.UTC(2026, 11, 31));
    assert.equal(get("select").value, "standard");
    assert.equal(get("[data-files]").textContent, "3,000");
    get("[data-share]").click();
    await Promise.resolve();
    assert.equal(copied, url + "#r2=standard,5.5,12,9,20,1.5");
    assert.equal(get("[data-feedback]").textContent, dictionary("en").r2.copied);
    const navigate = hash => {
      window.history.replaceState(null, "", "#" + hash);
      window.dispatchEvent(new window.Event("hashchange"));
    };
    for (const hash of ["step-2", "r2=ia,2,3", "r2=ia,4,0.5,2,0,1", "r2=ia,5,0,-1,0,2",
      "r2=ia,1e20,1,1,0,2", "r2=ia,5,0,0,0,0", "r2=constructor,1,1,1,1,1"]) {
      navigate(hash);
      assert.equal(get("select").value, "standard");
      assert.equal(get(".r2-fields input").value, "5.5");
    }
    navigate("r2=ia,1,0,0,2,2");
    assert.equal(get("output").textContent, "$0.03");
    assert.equal(get("[data-feedback]").textContent, "");
    assert.ok(get("[data-capacity]").hidden);
    form.reset();
    assert.equal(get("select").value, "legacy");
    assert.equal(get("output").textContent, "$1.35");
  } finally {
    window.close();
  }
});

test("Standard comparison applies account allowances, fractional S3 requests and R2 rounding", () => {
  const totals = (...usage) => compareStandard(...usage).map(column => column[4] / 1e7);
  assert.deepEqual(totals(100, 1e5, 1e6, 20, 100), [1.35, 1.665, 3.2]);
  assert.deepEqual(totals(100, 1e5, 1e6, 300, 100), [1.35, 1.665, 21.2]);
  assert.deepEqual(totals(100, 1e5, 1e6, 300, 0), [1.35, 1.665, 30.2]);
  assert.deepEqual(totals(0, 0, 0, 100, 100), [0, 0, 0]);
  assert.deepEqual(totals(0, 0, 0, 100.5, 100), [0, 0, 0.045]);
  const [old, current, s3] = compareStandard(10.1, 1000001, 10000001, 0, 0);
  assert.equal(old[0], 150000);
  assert.deepEqual(current.slice(0, 4), [185000, 45000000, 3600000, 0]);
  assert.deepEqual(s3.slice(0, 4), [2323000, 50000050, 40000004, 0]);
});

test("all locale catalogs, command samples and repository cross-links agree", validateDocs);

test("catalog checks reject duplicate keys, missing translations, copied prose and invalid Russian forms", () => {
  assert.throws(() => parseLocale('{"x":{"a":"1","a":"2"}}', "demo.json"), /duplicate key/);
  for (const mutate of [
    copy => delete copy.site.hero,
    copy => { copy.site.deployCta = " "; },
    copy => { copy.site.intro = dictionary("en").site.intro; },
    copy => delete copy.demo.items.few,
    copy => { copy.demo.items.many = "{total}"; },
  ]) {
    const copy = structuredClone(dictionary("ru"));
    mutate(copy);
    assert.throws(() => validateCopy(copy, dictionary("en"), "ru"));
  }
});

for (const id of ids) {
  test(id + " README links to localized tutorials and a usable deployment guide", () => {
    const filename = id === "en" ? "README.md" : "README." + locales[id].tag + ".md";
    const readme = readFileSync(filename, "utf8");
    const publicGuides = [...readme.matchAll(/\]\(https:\/\/davflare\.com(\/[^)]*?guides\/[^/)]*\/)\)/g)]
      .map(match => match[1]);
    const known = guideSlugs.map(slug => sitePath(id, slug + "/"));
    for (const path of publicGuides) assert.ok(known.includes(path), filename + " → " + path);
    for (const guide of ["deploy-cloudflare-workers", "obsidian-remotely-save", "webdav-server", "webdav-bookmark-sync", "webdav-errors"])
      assert.ok(publicGuides.includes(sitePath(id, "guides/" + guide + "/")), filename + " missing " + guide);
    const file = "website/guides/" + id + "/deploy-cloudflare-workers.md";
    assert.ok(readme.includes("](" + file + ")"), filename);
    const guide = parseGuide(readFileSync(file, "utf8"), file);
    assert.ok(guide.toc.length >= 3, file);
    for (const name of ["BUCKET", "WEBDAV_USERNAME", "WEBDAV_PASSWORD"])
      assert.ok(guide.html.includes(name), file + " missing " + name);
    const url = new URL(sitePath(id, "guides/deploy-cloudflare-workers/"), "https://davflare.com");
    for (const [, src] of guide.html.matchAll(/<img src="([^"]+)"/g))
      assert.equal(new URL(src, url).pathname, "/drive-home.png");
  });
}

test("a Windows checkout produces identical guide metadata, anchors and body", () => {
  const source = "# 标题\n\nSummary\n\n## Step 1\n\nText\n\n## Step 2\n\nDone";
  const expected = parseGuide(source, "guide.md");
  assert.deepEqual(expected.toc.map(({ anchor }) => anchor), ["step-1", "step-2"]);
  assert.deepEqual(parseGuide(source.replaceAll("\n", "\r\n"), "guide.md"), expected);
  assert.throws(() => parseGuide("# Missing intro\r\n\r\n## Step", "bad.md"), /Invalid guide: bad.md/);
});
