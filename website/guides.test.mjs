import { test } from "node:test";
import assert from "node:assert/strict";
import { fingerprint } from "./lastmod.mjs";
import { estimate } from "./r2.mjs";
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
