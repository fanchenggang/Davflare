import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import { categories, icon } from "./content.mjs";
import { dictionary, languages } from "./locale.mjs";
import { calculator, examples, comparison } from "./r2-form.mjs";

const md = new MarkdownIt();
export const escape = md.utils.escapeHtml;

function readGuide(lang, id) {
  const path = `website/guides/${lang}/${id}.md`;
  return parseGuide(readFileSync(path, "utf8"), path);
}

export function parseGuide(markdown, path) {
  const source = markdown.replace(/\r\n?/g, "\n");
  const [heading, intro, ...body] = source.trim().split(/\n\n+/);
  if (!heading.startsWith("# ") || !intro || !body[0]?.startsWith("## "))
    throw Error("Invalid guide: " + path);
  const tokens = md.parse(body.join("\n\n"), {});
  const toc = [];
  for (const [i, token] of tokens.entries()) {
    if (token.type !== "heading_open") continue;
    if (token.tag !== "h2") throw Error("Expected a level-two section: " + path);
    const anchor = "step-" + (toc.length + 1);
    token.attrSet("id", anchor);
    toc.push({ anchor, label: tokens[i + 1].content });
  }
  return { title: heading.slice(2), intro, toc, html: md.renderer.render(tokens, md.options, {}) };
}

export function guidePages(lang, home, t, topics) {
  const hub = home + "guides/";
  const name = t("guideCenter");
  const { site, r2, notes } = dictionary(lang);
  const intro = site.guideIntro;
  const guides = catalog[lang];
  const href = (g) => hub + g.id + "/";
  const forTopic = (slug) => guides.find((g) => g.topic === slug);
  const row = (g) =>
    `<a class="guide-row" href="${href(g)}"><span class="guide-symbol">${icon(g.symbol)}</span><span><strong>${escape(g.title)}</strong><span>${escape(g.intro)}</span></span>${icon("arrow")}</a>`;
  const breadcrumb = (current) =>
    `<nav class="crumbs" aria-label="${t("crumb")}"><a href="${home}">Davflare</a><span>/</span>${current ? `<a href="${hub}">${name}</a><span>/</span><span>${t(current.category.id + "Category")}</span>` : name}</nav>`;
  const related = (list, heading = t("related")) =>
    `<section class="related"><div class="section-line"><h2>${heading}</h2><a href="${hub}">${t("allGuides")} →</a></div>${list.map(row).join("")}</section>`;

  function index() {
    return `<main class="handbook">${breadcrumb()}
      <div class="guide-title"><h1>${t("handbook")}</h1><p>${escape(intro)}</p></div>
      <div class="guide-layout">
        <nav class="contents" aria-label="${t("subjects")}"><strong>${t("browse")}</strong>
        ${categories.map((c) => `<a href="#${c.id}">${t(c.id + "Category")}</a>`).join("")}</nav>
        <div>${categories
          .map(
            (c) =>
              `<section class="guide-group" id="${c.id}"><h2>${t(c.id + "Category")}</h2>${guides
                .filter((g) => g.category === c)
                .map(row)
                .join("")}</section>`,
          )
          .join("")}</div>
      </div></main>`;
  }

  function article(g) {
    const topic = topics.find((p) => p.slug === g.topic);
    const pricing = g.id === "r2-storage-costs";
    const rateText = key => escape(r2[key]);
    const comparing = g.id === "r2-vs-s3";
    const bookmarks = g.topic === "bookmark-manager";
    const action = bookmarks ? "https://github.com/fanchenggang/Davflare/releases/latest" : home + "deploy/";
    const next = [
      ...guides.filter((other) => other.topic === g.topic),
      ...guides.filter((other) => other.category === g.category && other.topic !== g.topic),
    ]
      .filter((other) => other !== g)
      .slice(0, 2);
    return `<main class="handbook">${breadcrumb(g)}
      <div class="guide-title"><h1>${escape(g.title)}</h1><p>${escape(g.intro)}</p>
        ${g.id === "publish-obsidian" ? `<a class="primary sample-link" href="${home}field-notes/">${escape(notes.example)} ${icon("arrow")}</a>` : ""}
      </div>
      <div class="guide-layout">
        <nav class="contents" aria-label="${t("toc")}"><strong>${t("toc")}</strong>
        ${pricing ? `<a href="#cost-examples">${rateText("comparison")}</a><a href="#workloads">${rateText("bills")}</a>` : ""}
        ${g.toc.map((item) => `<a href="#${item.anchor}">${escape(item.label)}</a>`).join("")}</nav>
        <div class="reading">
          ${pricing ? calculator(rateText) : comparing ? comparison(rateText, lang) : ""}<article class="prose">${pricing ? examples(rateText, lang) : ""}${g.html}</article>
          <div class="row guide-actions"><a class="primary" href="${action}">${bookmarks ? t("download") : t("install")} ${icon(bookmarks ? "external" : "arrow")}</a>
          <a class="btn" href="${home}${topic.slug}/">${escape(topic.title)}</a></div>
          ${related(next)}
          <div class="support">${t("helpful")} <a href="https://davflare.com/sponsor/?lang=${lang}" rel="noreferrer">${icon("heart")} ${t("sponsor")}</a></div>
        </div>
      </div></main>`;
  }
  return { name, intro, guides, index, article, forTopic, href, related };
}

const catalog = Object.fromEntries(
  languages.map((lang) => [
    lang,
    categories.flatMap((category) =>
      category.entries.map(([id, topic, symbol]) => ({
        id,
        topic,
        symbol,
        category,
        ...readGuide(lang, id),
      })),
    ),
  ]),
);
export const guideSlugs = catalog.en.map((g) => "guides/" + g.id);
