// Run against the built HTML so missing output files and broken relative paths fail CI.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { locales, sitePath } from "../shared/i18n/resolve.mjs";
import { mountCalculator, mountComparison } from "./r2.mjs";
import { guideSlugs } from "./guides.mjs";
import { topics } from "./content.mjs";
import { dest as directory, languages, dictionary } from "./locale.mjs";

const root = "https://davflare.com/";
const read = (path) => readFileSync(directory + path, "utf8");
const sitemap = new JSDOM(read("sitemap.xml"), { contentType: "application/xml" });
const urls = Array.from(sitemap.window.document.querySelectorAll("loc"), (node) => node.textContent);
const pages = new Map();
for (const entry of sitemap.window.document.querySelectorAll("url")) {
  const date = entry.querySelector("lastmod")?.textContent;
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(date).toISOString().slice(0, 10), date);
}
const titles = new Set();
const descriptions = new Set();
async function verifyActions(url, id, suffix) {
  const { site, demo } = dictionary(id);
  const { window } = new JSDOM(read(url.slice(root.length) + "index.html"), { url, runScripts: "outside-only" });
  const doc = window.document;
  const get = selector => doc.querySelector(selector);
  try {
    if (suffix === "demo/") {
      window.eval(read("site.js"));
      const dialog = get("dialog");
      dialog.showModal = () => dialog.setAttribute("open", "");
      dialog.close = () => dialog.removeAttribute("open");
      window.eval(read("demo.js"));
      assert.equal(get("#heading").textContent, demo.files);
      get("#sample").click();
      assert.equal(get("#search").value, "R2");
      assert.equal(doc.querySelectorAll("#files article").length, 2);
      get("#files .file").click();
      assert.equal(get("#preview pre").textContent, demo.setupText);
      assert.ok(!get("#complete").hidden);
      dialog.close();
      get("#tasks button:nth-child(3)").click();
      get("#sample").click();
      assert.equal(get("#preview button").textContent, demo.apply);
      get("#preview button").click();
      assert.ok(!get("#complete").hidden);
      get("#tasks button:nth-child(4)").click();
      get("#sample").click();
      assert.equal(get("#preview p").textContent, demo.sample);
      get("#preview > button").click();
      assert.ok(!get("#complete").hidden);
      get("#tasks button:first-child").click();
      get("#sample").click();
      get("#preview button").click();
      assert.equal(get("#preview p").textContent, demo.selected);
      assert.ok(!get("#preview").textContent.includes(demo.booking));
      get("#preview button:nth-child(2)").click();
      assert.ok(!get("#complete").hidden);
    } else {
      let clipboard;
      Object.defineProperty(window.navigator, "clipboard", { value: {
        writeText: async text => { clipboard = text; },
      }});
      window.eval(read("site.js"));
      await get("#copy").onclick();
      assert.equal(clipboard, get(".code code").textContent);
      assert.equal(get("#copy span").textContent, site.copied);
      window.navigator.clipboard.writeText = async () => { throw Error("denied"); };
      await get("#copy").onclick();
      assert.equal(get("#copy span").textContent, site.manual);
    }
  } finally {
    window.close();
  }
}
assert.ok(read("robots.txt").includes("Sitemap: " + root + "sitemap.xml"));
assert.equal(new Set(urls).size, urls.length);
const slugs = ["", "demo", "deploy", "guides", ...guideSlugs, ...topics.map(t => t.slug)];
const expected = languages.flatMap(id =>
  slugs.map(slug => new URL(sitePath(id, slug ? slug + "/" : ""), root).href));
assert.deepEqual([...urls].sort(), expected.sort(), "sitemap must cover every released locale and slug");
const generated = readdirSync(directory, { recursive: true })
  .filter(file => file.endsWith(".html")).map(file => file.replaceAll("\\", "/")).sort();
const samples = languages.flatMap(id => ["", "start/", "map/"].map(part =>
  root + sitePath(id, "field-notes/" + part).slice(1)));
assert.deepEqual(generated, [...expected, ...samples].map(url => url.slice(root.length) + "index.html").sort(), "unexpected or missing HTML files");
for (const url of urls) {
  assert.ok(url.startsWith(root) && url.endsWith("/"), url);
  const dom = new JSDOM(read(url.slice(root.length) + "index.html"), { url });
  pages.set(url, dom.window.document);
}
// The public example uses the product's own publishing template. Its tiny
// notes are intentionally excluded from search, unlike the full guide.
for (const url of samples) {
  const doc = new JSDOM(read(url.slice(root.length) + "index.html"), { url }).window.document;
  const id = languages.find(key => url.startsWith(root + sitePath(key, "field-notes/").slice(1)));
  const section = url.split("field-notes/")[1];
  const home = root + sitePath(id).slice(1);
  assert.equal(doc.documentElement.lang, locales[id].tag);
  assert.equal(doc.querySelector("meta[name=robots]").content, "noindex,follow");
  assert.equal(doc.querySelector(".sample-bar > a").href, home + "guides/publish-obsidian/");
  for (const lang of languages)
    assert.equal(doc.querySelector(`.sample-bar a[lang="${locales[lang].tag}"]`).href,
      root + sitePath(lang, "field-notes/" + section).slice(1));
  assert.equal(doc.querySelector(".toc .home").href, home + "field-notes/");
  if (section) {
    const other = section === "map/" ? "start/" : "map/";
    for (const link of ["article p a", "article ul a"])
      assert.equal(doc.querySelector(link).href, home + "field-notes/" + other);
    if (section === "start/") {
      assert.equal(doc.querySelector("article img").src, root + "field-notes-cover.png");
      assert.ok(existsSync(directory + "field-notes-cover.png"));
    }
  } else {
    assert.equal(doc.querySelectorAll(".doc-list a").length, 2);
    assert.equal(doc.querySelectorAll("main svg a").length, 2);
  }
  for (const a of doc.querySelectorAll("a[href]")) {
    const link = new URL(a.getAttribute("href"), url).href;
    assert.ok(samples.includes(link) || pages.has(link), link);
  }
}
for (const [url, doc] of pages) {
  const lang = doc.body.dataset.locale;
  assert.ok(languages.includes(lang), url + " invalid locale");
  const home = root + sitePath(lang).slice(1);
  assert.ok(url.startsWith(home), url);
  const suffix = url.slice(home.length);
  const get = (selector) => {
    const node = doc.querySelector(selector);
    assert.ok(node, url + " missing " + selector);
    return node;
  };
  assert.equal(doc.documentElement.lang, locales[lang].tag);
  assert.equal(doc.querySelectorAll("h1").length, 1, url);
  assert.ok(get("h1").textContent.trim(), url);
  const copy = dictionary(lang);
  if (!suffix) {
    assert.equal(get("h1").textContent, copy.site.heading);
    assert.equal(get(".hero p").textContent, copy.site.intro);
    assert.equal(get('.related a[href$="/guides/webdav-server/"]').href, home + "guides/webdav-server/");
  }
  const feature = copy.topics[suffix.slice(0, -1)];
  if (feature) assert.equal(get("h1").textContent, feature.seo);
  assert.equal(get('link[rel="canonical"]').href, url);
  assert.equal(doc.querySelectorAll("link[hreflang]").length, languages.length + 1);
  assert.equal(get('link[hreflang="x-default"]').href, root + suffix);
  assert.equal(get('meta[property="og:locale"]').content, locales[lang].og);
  if (url !== root)
    assert.equal(doc.querySelector('meta[name="google-site-verification"], meta[name="msvalidate.01"]'), null);
  for (const id of languages) {
    const code = locales[id].tag;
    const href = root + sitePath(id, suffix).slice(1);
    assert.equal(get(`link[hreflang="${code}"]`).href, href);
    assert.equal(get(`header a[hreflang="${code}"]`).href, href);
    assert.equal(pages.get(href)?.documentElement.lang, code);
  }
  assert.equal(get("header .guide-nav").href, home + "guides/");
  assert.equal(get("header a[data-sponsor]").href, root + "sponsor/?lang=" + lang);
  assert.equal(get("footer a[href*='/sponsor/']").href, root + "sponsor/?lang=" + lang);
  const description = get('meta[name="description"]').content;
  assert.ok(doc.title && !titles.has(doc.title), doc.title);
  assert.ok(description && !descriptions.has(description), description);
  assert.equal(get('meta[property="og:description"]').content, description);
  assert.doesNotMatch(doc.title + description, /&(?:amp|lt|gt|quot|#39);/, url);
  assert.equal(doc.querySelector('meta[name="robots" i][content*="noindex" i]'), null, url);
  titles.add(doc.title);
  descriptions.add(description);
  assert.equal(get('meta[property="og:title"]').content, doc.title);
  assert.equal(get('meta[property="og:url"]').content, url);
  const graph = JSON.parse(get('script[type="application/ld+json"]').textContent)["@graph"];
  const page = graph.find((item) => item.url === url && item["@type"] !== "WebSite");
  assert.equal(page.inLanguage, doc.documentElement.lang);
  assert.deepEqual(graph[0].inLanguage, languages.map(id => locales[id].tag));
  if (suffix === "demo/") {
    const sample = new URL(get("#demo").dataset.pdf, url);
    assert.ok(existsSync(directory + sample.pathname.slice(1)), sample.href);
    assert.deepEqual(JSON.parse(get("#demo-copy").textContent), dictionary(lang).demo);
  }
  if (["", "cloudflare-r2-drive/", "deploy/", "guides/deploy-cloudflare-workers/"].includes(suffix))
    assert.equal(get('main a[href$="/r2-storage-costs/"]').href, home + "guides/r2-storage-costs/");
  if (!suffix) assert.equal(get(".copy .primary").href, home + "demo/");
  assert.ok(!doc.querySelector('a[href*="demo/?view=files"]'));
  if (suffix === "obsidian-sync/") {
    const paths = Array.from(doc.querySelectorAll(".note-paths a"), a => a.href);
    assert.deepEqual(paths, [
      "guides/obsidian-sync-options/", "guides/obsidian-remotely-save/",
      "guides/obsidian-windows-iphone/", "guides/remotely-save-troubleshooting/",
      "guides/obsidian-remotely-save/#step-7", "guides/deploy-cloudflare-workers/",
      "guides/publish-obsidian/", "field-notes/",
    ].map(path => home + path));
  }
  if (suffix === "demo/" || suffix === "deploy/") await verifyActions(url, lang, suffix);
  const guides = home + "guides/";
  const hasCalculator = suffix === "guides/r2-storage-costs/";
  assert.equal(!!doc.querySelector("#r2-estimate"), hasCalculator, url);
  const comparing = suffix === "guides/r2-vs-s3/";
  assert.equal(!!doc.querySelector('script[type="module"][src*="/r2.mjs?v="]'), hasCalculator || comparing, url);
  assert.equal(!!doc.querySelector("#r2-vs-s3"), comparing, url);
  if (hasCalculator || suffix === "guides/deploy-cloudflare-workers/")
    assert.equal(get('.prose a[href$="/r2-vs-s3/"]').href, guides + "r2-vs-s3/");
  if (suffix === "guides/deploy-cloudflare-workers/") {
    for (const term of ["Private", "Exchange", "check.txt", "Hello R2", "/#/setup", "/webdav/"])
      assert.ok(get(".prose").textContent.includes(term), url + " " + term);
    for (const path of ["webdav-mount", "webdav-errors"])
      assert.equal(get(`.prose a[href$="/${path}/"]`).href, guides + path + "/");
  }
  if (comparing) {
    for (const path of ["r2-storage-costs", "deploy-cloudflare-workers", "docker-s3"])
      assert.equal(get(`.prose a[href$="/${path}/"]`).href, guides + path + "/");
    const form = get("#r2-vs-s3");
    const money = new Intl.NumberFormat(doc.documentElement.lang, { style: "currency", currency: "USD" });
    const totals = (...values) => assert.deepEqual(
      [...form.querySelectorAll("tfoot td")].map(td => td.textContent),
      values.map(n => n === null ? "—" : money.format(n)), url);
    const edit = (name, value) => {
      const input = form.elements.namedItem(name);
      input.value = value;
      input.dispatchEvent(new doc.defaultView.Event("input", { bubbles: true }));
    };
    assert.equal(get("fieldset").hidden, true);
    totals(1.35, 1.67, 3.20);
    mountComparison(form);
    assert.equal(get("fieldset").hidden, false);
    get('[data-workload="notes"]').click();
    totals(0, 0, 0.33);
    get('[data-workload="images"]').click();
    totals(6.90, 7.04, 31.15);
    edit("remaining", 0);
    totals(6.90, 7.04, 40.15);
    get('[data-workload="drive"]').click();
    totals(1.35, 1.67, 5);
    for (const [field, bad] of [["storage", ""], ["outbound", 10001], ["reads", -1], ["writes", 0.1], ["remaining", 101]]) {
      edit(field, bad);
      totals(null, null, null);
      assert.equal(get('[role="alert"]').hidden, false);
      form.reset();
      totals(1.35, 1.67, 3.20);
      assert.equal(get('[role="alert"]').hidden, true);
    }
  }
  if (hasCalculator) {
    const form = get("#r2-estimate");
    const money = new Intl.NumberFormat(doc.documentElement.lang, { style: "currency", currency: "USD" });
    const output = () => form.querySelector("output").textContent;
    const plan = form.querySelector("select");
    const [storage, writes, reads, retrieval] = form.querySelectorAll("input");
    const update = () => form.dispatchEvent(new doc.defaultView.Event("input"));
    mountCalculator(form, Date.UTC(2026, 11, 31));
    assert.equal(form.hidden, false);
    assert.equal(output(), money.format(1.35));
    const prices = [...doc.querySelectorAll("#cost-examples table:first-of-type tbody tr")].map(row =>
      [...row.querySelectorAll("td")].map(cell => cell.textContent));
    assert.deepEqual(prices, [[0, 0, 10], [0.6, 0.74, 10.4], [1.35, 1.67, 10.9],
      [7.35, 9.07, 14.9], [14.85, 18.32, 19.9]].map(row => row.map(n => money.format(n))));
    const examples = [...doc.querySelectorAll(".workloads tbody tr")].map(row =>
      [...row.querySelectorAll("td")].map(cell => cell.textContent));
    assert.deepEqual(examples, [[1.35, 1.67], [0, 0], [6.9, 7.04]].map(row => row.map(n => money.format(n))));
    get('[data-preset="notes"]').click();
    assert.equal(output(), money.format(0));
    const size = get("[data-capacity] input");
    const fmt = n => n.toLocaleString(doc.documentElement.lang);
    assert.deepEqual(Array.from(form.querySelectorAll("[data-left]"), el => el.textContent),
      [5, 970000, 9850000].map(fmt));
    assert.equal(get("[data-files]").textContent, fmt(2500));
    size.value = "0";
    update();
    assert.equal(get("[data-share]").disabled, true);
    assert.equal(get("[data-files]").textContent, "—");
    assert.equal(output(), money.format(0));
    size.value = "0.5";
    update();
    assert.equal(get("[data-files]").textContent, fmt(10000));
    get("[data-share]").click();
    assert.equal(get("[data-link]").hidden, false);
    assert.equal(get("[data-link]").value, url + "#r2=legacy,5,30000,150000,20,0.5");
    get('[data-preset="images"]').click();
    assert.equal(get("[data-link]").hidden, true);
    assert.equal(output(), money.format(6.9));
    plan.value = "ia";
    update();
    assert.equal(output(), money.format(35));
    assert.equal(get("[data-capacity]").hidden, true);
    get('[data-preset="drive"]').click();
    assert.equal(output(), money.format(11.1));
    storage.value = retrieval.value = "1000";
    update();
    assert.equal(retrieval.disabled, false);
    assert.equal(output(), money.format(29.90));
    plan.value = "standard";
    update();
    assert.equal(retrieval.disabled, true);
    assert.equal(output(), money.format(18.32));
    for (const [field, value] of [[storage, ""], [writes, "0.5"], [reads, "-1"], [reads, "1000000000001"]]) {
      field.value = value;
      update();
      assert.equal(output(), "—");
      assert.equal(form.querySelector("[role=alert]").hidden, false);
      field.value = field.defaultValue;
    }
    form.reset();
    assert.equal(storage.value, "100");
    assert.equal(size.value, "2");
    assert.equal(get("[data-capacity]").hidden, false);
    assert.equal(retrieval.disabled, true);
    assert.equal(output(), money.format(1.35));
    assert.equal(form.querySelector("[role=alert]").hidden, true);
    const future = form.cloneNode(true);
    mountCalculator(future, Date.UTC(2027, 0, 1));
    assert.equal(future.querySelector("select").value, "standard");
  }
  for (const [slug, kind, other] of [
    ["obsidian-remotely-save", "sync", "publish-obsidian"],
    ["publish-obsidian", "publish", "obsidian-remotely-save"],
  ]) {
    if (suffix !== "guides/" + slug + "/") continue;
    assert.equal(get(".prose img").src, root + "obsidian-" + kind + "-" + lang + ".png");
    assert.ok(get(".prose img").alt.trim());
    assert.equal(get(`.prose a[href$="/${other}/"]`).href, guides + other + "/");
  }
  if (url === guides) {
    assert.equal(page["@type"], "CollectionPage");
    const links = Array.from(doc.querySelectorAll(".guide-row"), (a) => a.href);
    assert.deepEqual(
      links,
      page.mainEntity.itemListElement.map((item) => item.url),
    );
    assert.deepEqual(links.sort(), urls.filter((u) => u.startsWith(guides) && u !== guides).sort());
  } else if (url.startsWith(guides)) {
    assert.equal(doc.body.dataset.page, "guide:" + url.slice(guides.length, -1));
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
    if (!target.href.startsWith(root)) continue;
    if (target.pathname.startsWith("/sponsor/")) {
      assert.equal(target.searchParams.get("lang"), lang, url);
      continue;
    }
    const rel = el.getAttribute(el.hasAttribute("href") ? "href" : "src");
    const prefixed = new URL(rel, url.replace(root, root + "project/"));
    assert.equal(prefixed.pathname, "/project" + target.pathname, url + " loses Pages prefix " + rel);
    if (samples.includes(target.href)) {
      assert.equal(target.href, home + "field-notes/");
      continue;
    }
    if (el.tagName === "A" && !el.hasAttribute("hreflang"))
      assert.equal(pages.get(root + target.pathname.slice(1))?.body.dataset.locale, lang, url + " → " + target.href);
    const dest = root + target.pathname.slice(1);
    const context = url + " → " + target.href;
    if (el.tagName === "A") {
      assert.ok(pages.has(dest), context);
      if (target.hash) assert.ok(pages.get(dest).getElementById(target.hash.slice(1)), context);
    } else assert.ok(existsSync(directory + target.pathname.slice(1)), context);
  }
}
console.log(`Checked ${pages.size} sitemap pages, metadata, assets, translations and internal links.`);
