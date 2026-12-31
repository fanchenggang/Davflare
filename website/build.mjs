import { buildFieldNotes } from "./field-notes.mjs";
import { lastModified, saveDates } from "./lastmod.mjs";
import { sunset, river } from "../shared/collectionArt.mjs";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { topics as sections, icon } from "./content.mjs";
import { guidePages, guideSlugs, escape } from "./guides.mjs";
import { origin, pageHead } from "./seo.mjs";
import { locales, sitePath, sponsorPath } from "../shared/i18n/resolve.mjs";
import { dest, languages, dictionary } from "./locale.mjs";

const repo = "https://github.com/fanchenggang/Davflare";

// When a visitor has cached yesterday's scripts, the current markup must
// still load the matching calculator and demo behavior.
const assets = Object.fromEntries(["style.css", "r2.mjs", "site.js", "demo.js"].map(name => {
  const version = createHash("sha256").update(readFileSync("website/" + name, "utf8").replace(/\r\n?/g, "\n")).digest("hex").slice(0, 12);
  return [name, name + "?v=" + version];
}));
const urls = [];
mkdirSync(dest, { recursive: true });
writeFileSync(dest+"sunset.svg", sunset);
writeFileSync(dest+"river.svg", river);
for (const file of readdirSync("website/sponsor"))
  if (/\.(js|css)$/.test(file)) copyFileSync("website/sponsor/" + file, dest + file);
for (const file of ["style.css", "events.js", "demo.js", "site.js", "r2.mjs", "guide.pdf", "orbit.webm"])
  copyFileSync("website/" + file, dest + file);
for (const file of ["workspace", "workspace-en", "drive-home", "bookmark-library", "share", "grid-dark", "social"])
  copyFileSync("docs/screenshots/" + file + ".png", dest + file + ".png");
for (const lang of languages)
  for (const kind of ["sync", "publish"]) {
    const file = `obsidian-${kind}-${lang}.png`;
    copyFileSync("website/screenshots/" + file, dest + file);
  }
copyFileSync("website/samples/field-notes-cover.png", dest + "field-notes-cover.png");
copyFileSync("public/logo144.png", dest + "logo.png");

function render(lang, slug) {
  const zh = lang === "zh";
  if (slug === "demo" && lang !== "en" && !zh)
    copyFileSync("website/samples/" + lang + ".pdf", dest + "guide-" + lang + ".pdf");
  const { site, notes, demo: demoCopy, topics: translated } = dictionary(lang);
  const t = key => {
    if (!Object.hasOwn(site, key)) throw Error("Missing site translation " + lang + "/" + key);
    return escape(site[key]);
  };
  const topics = sections.map(item => ({ ...item, ...translated[item.slug] }));
  const suffix = slug ? slug + "/" : "";
  const prefix = sitePath(lang, suffix).slice(1);
  const base = "../".repeat(prefix.split("/").length - 1) || "./";
  const home = base + sitePath(lang).slice(1);
  const sponsor = new URL(sponsorPath(lang), origin).href;
  const deploy = home + "deploy/";
  const doc = (id) => repo + "/blob/main/docs/" + id + (zh ? ".zh-CN" : "") + ".md";
  const topic = topics.find((p) => p.slug === slug);
  const library = guidePages(lang, home, t, topics);
  const guide = library.guides.find((g) => slug === "guides/" + g.id);
  const hub = home + "guides/";
  const [title, intro, ...steps] =
    (guide && [guide.title, guide.intro]) ||
    (topic && [topic.title, topic.intro, ...topic.steps]) ||
    {
      guides: [
        site.guidesTitle,
        library.intro,
      ],
      demo: [
        site.demoTitle,
        site.demoIntro,
      ],
      deploy: [
        site.deployTitle,
        site.deployIntro,
      ],
      "": [
        site.title,
        site.intro,
      ],
    }[slug];

  const scenario = slug==="bookmark-manager"?"bookmarks":slug?.includes("shar")?"share":"files";
  const demoUrl = home + "demo/" + (scenario === "files" ? "" : "?view=" + scenario);
  const priceLink = `<a class="price-link" href="${hub}r2-storage-costs/">${t("calculator")} →</a>`;
  const demoLink = `<a class="primary" href="${demoUrl}">${icon("play")}${t("tryDemo")}</a>`;
  const deployLink = `<a class="btn" href="${deploy}">${t("selfHost")}${icon("arrow")}</a>`;
  const extension = `<a href="${repo}/releases/latest">${t("extension")} ${icon("external")}</a>`;

  function preview() {
    const shots = [
      [zh?"workspace":"workspace-en", t("workspace")],
      ["bookmark-library", t("bookmarks")],
      ["share", t("share")],
      ["grid-dark", t("dark")],
    ];
    if (slug === "bookmark-manager") [shots[0], shots[1]] = [shots[1], shots[0]];
    if(scenario==="share") [shots[0],shots[2]]=[shots[2],shots[0]];
    return `<div class="showcase">
      <div class="switcher" role="group" aria-label="${t("screenshots")}">
      ${shots.map(([file, label], i) => `<button type="button" data-shot="${base}${file}.png" aria-pressed="${i === 0}">${label}</button>`).join("")}
      </div>
      <a class="frame" href="${demoUrl}" aria-label="${t("openDemo")}"><img id="shot" fetchpriority="high" src="${base}${shots[0][0]}.png" alt="Davflare · ${shots[0][1]}"></a>
    </div>`;
  }

  function notePaths() {
    const choices = [
      ["options", hub + "obsidian-sync-options/"],
      ["sync", hub + "obsidian-remotely-save/"],
      ["iphone", hub + "obsidian-windows-iphone/"],
      ["fix", hub + "remotely-save-troubleshooting/"],
      ["move", hub + "obsidian-remotely-save/#step-7"],
      ["host", hub + "deploy-cloudflare-workers/"],
      ["publish", hub + "publish-obsidian/"],
      ["example", home + "field-notes/"],
    ];
    return `<nav class="note-paths" aria-label="${escape(notes.choose)}">
      <h2>${escape(notes.choose)}</h2>
      ${choices.map(([label, href]) => `<a href="${href}">${escape(notes[label])} ${icon("arrow")}</a>`).join("")}
    </nav>`;
  }

  function landing() {
    const buttons = topic
      ? `<a class="primary" href="${library.href(library.forTopic(slug))}">${t("readGuide")} ${icon("arrow")}</a>${slug === "bookmark-manager" ? extension : deployLink}`
      : demoLink + deployLink;
    return `<main>
    <section class="hero">
      <div class="copy">
        <small>${topic ? `<a href="${home}#features">← ${t("allFeatures")}</a>` : t("hero")}</small>
        <h1>${topic ? escape(topic.seo) : t("heading")}</h1>
        <p>${escape(intro)}</p><div class="row">${buttons}${!topic || slug === "cloudflare-r2-drive" ? priceLink : ""}</div>
        ${topic ? "" : `<div class="hint">${t("sandbox")}</div>`}
      </div>
      ${slug === "obsidian-sync" ? notePaths() : preview()}
    </section>
    ${topic?"":`<nav class="scenarios" aria-label="${t("workflow")}">
    <a href="${home}demo/?view=collection">${t("collection")} ↗</a>
    <a href="${home}demo/">${t("find")} ↗</a>
    <a href="${home}demo/?view=bookmarks">${t("merge")} ↗</a>
    <a href="${home}demo/?view=share">${t("album")} ↗</a></nav>`}
    ${
      topic
        ? `<section class="instructions"><h2>${t("steps")}</h2>
    <ol>${steps.map((step) => `<li>${escape(step)}</li>`).join("")}</ol>
    <div class="row">${demoLink}<a href="${home}#features">${t("explore")} →</a></div>
    </section>
    <section class="faq topic-faq"><h2>${t("faq")}</h2>
      ${topic.faq.map(([q, a]) => `<details><summary>${escape(q)}</summary><p>${escape(a)}</p></details>`).join("")}
    </section>
    ${library.related(library.guides.filter((g) => g.topic === slug))}`
        : `<section id="features"><h2>${t("featuresTitle")}</h2>
      <div class="grid">${topics.map((item) => `<a href="${home}${item.slug}/"><div class="feature-icon">${icon(item.icon)}${icon("arrow")}</div><h3>${escape(item.title)}</h3><p>${escape(item.intro)}</p></a>`).join("")}</div></section>
    ${library.related(["cloudflare-r2-drive", "webdav", "obsidian-sync", "bookmark-manager"].map(library.forTopic), t("start"))}
    <section class="support-wall" id="sponsors">
      <div><h2>${t("support")}</h2>
      <p>${t("supportText")}</p>
      <a href="${home}demo/?view=collection">${t("tryCollections")} ↗</a></div>
      <div><h3>${t("companies")}</h3>
      <p>${t("companyText")}</p>
      <a href="${sponsor}" rel="noreferrer">${t("discuss")} ↗</a></div>
    </section>
    <section class="faq"><h2>${t("before")}</h2>
    <details><summary>${t("sponsorQ")}</summary><p>${t("sponsorA")} <a href="${sponsor}" rel="noreferrer">${t("sponsor")} ↗</a></p></details>
    <details><summary>${t("accountQ")}</summary><p>${t("accountA")}</p></details>
    <details><summary>${t("extensionQ")}</summary><p>${t("extensionA")} ${extension}</p></details>
    <details><summary>${t("storageQ")}</summary><p>${t("storageA")} ${priceLink} · <a href="https://developers.cloudflare.com/r2/pricing/">${t("pricing")} ↗</a></p></details>
    </section>`
    }
    </main>`;
  }

  function install() {
    return `<main class="install">
      <h1>${escape(title)}</h1>
      <p>${escape(intro)}</p>
      <div class="options">
        <section>${icon("cloud")}<h2>Cloudflare Workers + R2</h2>
          <p>${t("connect")}</p>
          <a class="primary" href="https://deploy.workers.cloudflare.com/?url=${repo}">${t("deployCta")} ${icon("external")}</a>
        </section>
        <section>${icon("layers")}<h2>Docker + S3</h2>
          <p>${t("docker")}</p>
          <a class="btn" href="${hub}docker-s3/">${t("dockerGuide")} ${icon("arrow")}</a>
        </section>
      </div>
      <section class="quick">
        <h2>${t("checkBuild")}</h2>
        <p>${t("prerequisites")}</p>
        <div class="code"><div><span>Shell</span><button id="copy" data-copied="${t("copied")}" data-manual="${t("manual")}" hidden>${icon("copy")}<span aria-live="polite">${t("copy")}</span></button></div>
        <pre><code>git clone https://github.com/fanchenggang/Davflare.git
cd Davflare
npm ci
npm run build
npm run deploy -- --dry-run</code></pre></div>
        <p>${t("secret")}</p>
        <p>${priceLink}</p>
        <div class="row">
          <a class="btn" href="${hub}deploy-cloudflare-workers/">${t("walkthrough")} ${icon("arrow")}</a>
          <a class="btn" href="${doc("deploy")}">${t("migration")} ${icon("external")}</a>
          <a class="btn" href="${repo}/blob/main/docs/self-host.md#cloudflare-pages">${t("wizard")} ${icon("external")}</a>
        </div>
      </section></main>`;
  }

  const demo =
    () => `<main id="demo" data-base="${base}" data-pdf="${base}${lang === "en" || zh ? "guide" : "guide-" + lang}.pdf"><div class="note">${t("resetHint")} <a href="${deploy}">${t("selfHost")} ↗</a></div>
 <section class="tutorial">
 <nav id="tasks" aria-label="${t("workflow")}"></nav>
 <div class="row"><span id="instruction"></span><button id="sample" class="primary"></button></div>
 <div id="complete" hidden role="status">${t("complete")} <a href="${deploy}">${t("deploy")} ↗</a> · <a href="${repo}">${t("star")} ↗</a> · <a href="${sponsor}">${t("support")} ↗</a></div>
 </section>
 <div class="bar"><h1 id="heading">${escape(title)}</h1><div class="row"><button id="theme">${t("theme")}</button><button id="reset">${t("reset")}</button><button class="primary" id="upload">${t("upload")} ↑</button></div></div>
 <input hidden type="file" multiple id="picker"><div class="bar"><nav id="tabs"></nav><input type="search" id="search" aria-label="${t("search")}" placeholder="${t("placeholder")}"></div>
 <div id="files"></div><p role="status" id="status"></p><dialog><form method="dialog"><button>✕ ${t("close")}</button></form><section id="preview"></section></dialog>
 </main><script id="demo-copy" type="application/json">${JSON.stringify(demoCopy).replaceAll("<", "\\u003c")}</script><script src="${base}${assets["demo.js"]}" defer></script>`;
  const pageId = guide ? "guide:" + guide.id : topic ? "feature" : slug === "guides" ? "guide" : slug || "home";
  const url = origin + prefix;
  const html = `<!doctype html><html lang="${locales[lang].tag}"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  ${pageHead({ lang, slug, title, intro, topic, guide, library })}
  <link rel="stylesheet" href="${base}sponsorUi.css"><script type="module" src="${base}sponsorUi.js"></script>
  <link rel="icon" href="${base}logo.png"><link rel="stylesheet" href="${base}${assets["style.css"]}">
  ${["r2-storage-costs", "r2-vs-s3"].includes(guide?.id) ? `<script type="module" src="${base}${assets["r2.mjs"]}"></script>` : ""}
  <script src="${base}events.js" defer></script>
  <script src="${base}${assets["site.js"]}" defer></script></head>
  <body data-locale="${lang}" data-page="${pageId}"><header><a class="brand" href="${home}"><img alt="" width="32" height="32" src="${base}logo.png">Davflare</a>
  <nav><a class="wide" href="${home}#features">${t("features")}</a><a class="guide-nav" href="${hub}"${slug === "guides" ? ' aria-current="page"' : ""}>${t("guides")}</a>
  <a data-sponsor href="${sponsor}" rel="noreferrer">${t("sponsorNav")}</a>
  <a href="${deploy}">${t("deploy")}</a>
  <details class="languages"><summary aria-label="${t("language")} · ${locales[lang].name}">${locales[lang].name}</summary>
  <div>${languages.map(id => `<a lang="${locales[id].tag}" hreflang="${locales[id].tag}" href="${base}${sitePath(id, suffix).slice(1)}"${lang === id ? ' aria-current="page"' : ''}>${locales[id].name}</a>`).join("")}</div></details>
  <a class="github" href="${repo}">GitHub ${icon("external")}</a></nav></header>
  ${guide ? library.article(guide) : slug === "guides" ? library.index() : slug === "demo" ? demo() : slug === "deploy" ? install() : landing()}
  <footer><span>${t("license")}<br>${t("privacy")}</span><a href="${sponsor}" rel="noreferrer">${t("sponsor")} ↗</a><nav>${extension}<a href="${hub}">${t("guides")}</a><a href="${repo}">GitHub</a></nav></footer>
  </body></html>`;
  urls.push({ url, date: lastModified(prefix, html) });
  mkdirSync(dest + prefix, { recursive: true });
  writeFileSync(dest + prefix + "index.html", html);
}

for (const lang of languages) {
  buildFieldNotes(lang);
  for (const slug of ["", "demo", "deploy", "guides", ...guideSlugs, ...sections.map((p) => p.slug)])
    render(lang, slug);
}

writeFileSync(
  dest + "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(({ url, date }) => `<url><loc>${url}</loc><lastmod>${date}</lastmod></url>`).join("\n")}
</urlset>`,
);
saveDates();
writeFileSync(dest + "robots.txt", `User-agent: *\nAllow: /\nSitemap: ${origin}sitemap.xml\n`);
