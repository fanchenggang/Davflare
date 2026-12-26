import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import { icon, topics } from "./content.mjs";

const md = new MarkdownIt();
export const escape = md.utils.escapeHtml;

const categories = [
  {
    id: "deploy",
    en: "Deployment & storage",
    zh: "部署与存储",
    entries: [
      ["deploy-cloudflare-workers", "cloudflare-r2-drive", "cloud"],
      ["docker-s3", "cloudflare-r2-drive", "layers"],
      ["r2-storage-costs", "cloudflare-r2-drive", "storage"],
    ],
  },
  {
    id: "sync",
    en: "Sync & migration",
    zh: "同步与迁移",
    entries: [
      ["obsidian-remotely-save", "obsidian-sync", "book"],
      ["webdav-bookmark-sync", "bookmark-manager", "bookmark"],
      ["webdav-server", "webdav", "sync"],
      ["hamhome-import", "bookmark-manager", "import"],
    ],
  },
  {
    id: "publish",
    en: "Publishing & automation",
    zh: "发布与自动化",
    entries: [
      ["publish-obsidian", "obsidian-sync", "book"],
      ["picgo-r2", "image-hosting", "image"],
      ["mcp-file-management", "mcp", "terminal"],
    ],
  },
];

function readGuide(lang, id) {
  const path = `website/guides/${lang}/${id}.md`;
  const source = readFileSync(path, "utf8");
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

export function guidePages(lang, home, t) {
  const hub = home + "guides/";
  const name = t("Guides", "教程中心");
  const intro = t(
    "Set up your drive, sync notes and bookmarks, and publish your first site. Each guide includes a way to check the result.",
    "从搭建网盘到同步笔记、迁移书签和发布站点，跟着步骤操作，逐项验证结果。",
  );
  const guides = catalog[lang];
  const href = (g) => hub + g.id + "/";
  const forTopic = (slug) => guides.find((g) => g.topic === slug);
  const row = (g) =>
    `<a class="guide-row" href="${href(g)}"><span class="guide-symbol">${icon(g.symbol)}</span><span><strong>${escape(g.title)}</strong><span>${escape(g.intro)}</span></span>${icon("arrow")}</a>`;
  const breadcrumb = (current) =>
    `<nav class="crumbs" aria-label="${t("Breadcrumb", "面包屑")}"><a href="${home}">Davflare</a><span>/</span>${current ? `<a href="${hub}">${name}</a><span>/</span><span>${current.category[lang]}</span>` : name}</nav>`;
  const related = (list, heading = t("Related guides", "相关教程")) =>
    `<section class="related"><div class="section-line"><h2>${heading}</h2><a href="${hub}">${t("All guides", "全部教程")} →</a></div>${list.map(row).join("")}</section>`;

  function index() {
    return `<main class="handbook">${breadcrumb()}
      <div class="guide-title"><h1>${t("Davflare guides", "Davflare 使用教程")}</h1><p>${intro}</p></div>
      <div class="guide-layout">
        <nav class="contents" aria-label="${t("Topics", "按主题浏览")}"><strong>${t("Browse by topic", "按主题浏览")}</strong>
        ${categories.map((c) => `<a href="#${c.id}">${c[lang]}</a>`).join("")}</nav>
        <div>${categories
          .map(
            (c) =>
              `<section class="guide-group" id="${c.id}"><h2>${c[lang]}</h2>${guides
                .filter((g) => g.category === c)
                .map(row)
                .join("")}</section>`,
          )
          .join("")}</div>
      </div></main>`;
  }

  function article(g) {
    const topic = topics.find((p) => p.slug === g.topic);
    const bookmarks = g.topic === "bookmark-manager";
    const action = bookmarks ? "https://github.com/fanchenggang/Davflare/releases/latest" : home + "deploy/";
    const next = [
      ...guides.filter((other) => other.topic === g.topic),
      ...guides.filter((other) => other.category === g.category && other.topic !== g.topic),
    ]
      .filter((other) => other !== g)
      .slice(0, 2);
    return `<main class="handbook">${breadcrumb(g)}
      <div class="guide-title"><h1>${escape(g.title)}</h1><p>${escape(g.intro)}</p></div>
      <div class="guide-layout">
        <nav class="contents" aria-label="${t("On this page", "本页目录")}"><strong>${t("On this page", "本页目录")}</strong>
        ${g.toc.map((item) => `<a href="#${item.anchor}">${escape(item.label)}</a>`).join("")}</nav>
        <div class="reading">
          <article class="prose">${g.html}</article>
          <div class="row guide-actions"><a class="primary" href="${action}">${bookmarks ? t("Download extension", "下载扩展") : t("Deploy Davflare", "部署 Davflare")} ${icon(bookmarks ? "external" : "arrow")}</a>
          <a class="btn" href="${home}${topic.slug}/">${topic[lang][0]}</a></div>
          ${related(next)}
          <div class="support">${t("Did this guide help you?", "这篇教程对你有帮助吗？")} <a href="https://davflare.com/sponsor/?lang=${lang}" rel="noreferrer">${icon("heart")} ${t("Sponsor the author", "赞助作者")}</a></div>
        </div>
      </div></main>`;
  }
  return { name, intro, guides, index, article, forTopic, href, related };
}

const catalog = Object.fromEntries(
  ["en", "zh"].map((lang) => [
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
