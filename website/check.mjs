// Run against the built HTML so missing output files and broken relative paths fail CI.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const root = "https://davflare.com/";
const read = (path) => readFileSync("dist-site/" + path, "utf8");
const sitemap = new JSDOM(read("sitemap.xml"), { contentType: "application/xml" });
const urls = Array.from(sitemap.window.document.querySelectorAll("loc"), (node) => node.textContent);
const pages = new Map();
const titles = new Set();
const descriptions = new Set();
assert.ok(read("robots.txt").includes("Sitemap: " + root + "sitemap.xml"));
assert.equal(new Set(urls).size, urls.length);
for (const url of urls) {
  assert.ok(url.startsWith(root) && url.endsWith("/"), url);
  const dom = new JSDOM(read(url.slice(root.length) + "index.html"), { url });
  pages.set(url, dom.window.document);
}
for (const [url, doc] of pages) {
  const zh = url.startsWith(root + "zh/");
  const en = zh ? url.replace(root + "zh/", root) : url;
  const cn = root + "zh/" + en.slice(root.length);
  const lang = zh ? "zh" : "en";
  const get = (selector) => {
    const node = doc.querySelector(selector);
    assert.ok(node, url + " missing " + selector);
    return node;
  };
  assert.equal(doc.documentElement.lang, zh ? "zh-CN" : "en");
  assert.equal(doc.querySelectorAll("h1").length, 1, url);
  assert.ok(get("h1").textContent.trim(), url);
  assert.equal(get('link[rel="canonical"]').href, url);
  for (const [code, href] of [
    ["en", en],
    ["zh-CN", cn],
    ["x-default", en],
  ]) {
    assert.equal(get(`link[hreflang="${code}"]`).href, href);
    assert.ok(pages.has(href), href);
  }
  assert.equal(get("header a[hreflang]").href, zh ? en : cn);
  assert.equal(get("header .guide-nav").href, (zh ? root + "zh/" : root) + "guides/");
  assert.equal(get("header a[data-sponsor]").href, root + "sponsor/?lang=" + lang);
  assert.equal(get("footer a[href*='/sponsor/']").href, root + "sponsor/?lang=" + lang);
  const description = get('meta[name="description"]').content;
  assert.ok(doc.title && !titles.has(doc.title), doc.title);
  assert.ok(description && !descriptions.has(description), description);
  titles.add(doc.title);
  descriptions.add(description);
  assert.equal(get('meta[property="og:title"]').content, doc.title);
  assert.equal(get('meta[property="og:url"]').content, url);
  const graph = JSON.parse(get('script[type="application/ld+json"]').textContent)["@graph"];
  const page = graph.find((item) => item.url === url && item["@type"] !== "WebSite");
  assert.equal(page.inLanguage, doc.documentElement.lang);
  const guides = root + (zh ? "zh/" : "") + "guides/";
  if (url === guides) {
    assert.equal(page["@type"], "CollectionPage");
    const links = Array.from(doc.querySelectorAll(".guide-row"), (a) => a.href);
    assert.deepEqual(
      links,
      page.mainEntity.itemListElement.map((item) => item.url),
    );
    assert.deepEqual(links.sort(), urls.filter((u) => u.startsWith(guides) && u !== guides).sort());
  } else if (url.startsWith(guides)) {
    assert.equal(page["@type"], "TechArticle");
    assert.equal(page.headline, get("h1").textContent);
    assert.equal(get(".support a").href, root + "sponsor/?lang=" + lang);
    assert.ok(doc.querySelectorAll(".prose h2").length >= 2, url);
    assert.equal(doc.querySelectorAll(".contents a").length, doc.querySelectorAll(".prose h2").length);
  }
  for (const el of doc.querySelectorAll(
    "a[href], img[src], script[src], link[rel=stylesheet], link[rel=icon]",
  )) {
    const target = new URL(el.href || el.src);
    if (!target.href.startsWith(root) || target.pathname.startsWith("/sponsor/")) continue;
    const dest = root + target.pathname.slice(1);
    const context = url + " → " + target.href;
    if (el.tagName === "A") {
      assert.ok(pages.has(dest), context);
      if (target.hash) assert.ok(pages.get(dest).getElementById(target.hash.slice(1)), context);
    } else assert.ok(existsSync("dist-site" + target.pathname), context);
  }
}
console.log(`Checked ${pages.size} sitemap pages, metadata, assets, translations and internal links.`);
