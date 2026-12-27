import { sunset, river } from "../shared/collectionArt.mjs";
import { mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import { topics, icon } from "./content.mjs";
import { guidePages, guideSlugs } from "./guides.mjs";
import { origin, pageHead } from "./seo.mjs";

const repo = "https://github.com/fanchenggang/Davflare";

const dest = "dist-site/";
const urls = [];
mkdirSync(dest, { recursive: true });
writeFileSync(dest+"sunset.svg", sunset);
writeFileSync(dest+"river.svg", river);
for (const file of [
  "sponsorPublic.js",
  "sponsorVerify.js",
  "sponsorStore.js",
  "sponsorUi.js",
  "sponsorUi.css",
])
  copyFileSync("website/sponsor/" + file, dest + file);
for (const file of ["style.css", "events.js", "demo.js", "site.js", "guide.pdf", "orbit.webm"])
  copyFileSync("website/" + file, dest + file);
for (const file of ["workspace", "workspace-en", "drive-home", "bookmark-library", "share", "grid-dark", "social"])
  copyFileSync("docs/screenshots/" + file + ".png", dest + file + ".png");
copyFileSync("public/logo144.png", dest + "logo.png");

function render(lang, slug) {
  const zh = lang === "zh";
  const t = (en, cn) => (zh ? cn : en);
  const suffix = slug ? slug + "/" : "";
  const prefix = (zh ? "zh/" : "") + suffix;
  const base = "../".repeat(prefix.split("/").length - 1) || "./";
  const home = base + (zh ? "zh/" : "");
  const deploy = home + "deploy/";
  const doc = (id) => repo + "/blob/main/docs/" + id + (zh ? ".zh-CN" : "") + ".md";
  const topic = topics.find((p) => p.slug === slug);
  const library = guidePages(lang, home, t);
  const guide = library.guides.find((g) => slug === "guides/" + g.id);
  const hub = home + "guides/";
  const [title, intro, ...steps] =
    (guide && [guide.title, guide.intro]) ||
    topic?.[lang] ||
    {
      guides: [
        t("Guides to deployment, sync and publishing", "自建网盘使用教程｜部署、同步与发布"),
        library.intro,
      ],
      demo: [
        t("Try the self-hosted drive online", "在线体验自建网盘"),
        t(
          "Preview files, share a folder and restore a deleted file in your browser. No account required.",
          "直接在浏览器里预览文件、模拟分享、还原误删的文件。无需注册。",
        ),
      ],
      deploy: [
        t("Deploy with Cloudflare R2 or Docker and S3", "部署自建网盘，支持 Cloudflare R2 和 Docker"),
        t(
          "Choose Cloudflare Workers with R2 or Docker with S3-compatible storage.",
          "可以用 Cloudflare Workers 和 R2 免服务器部署，也可以在自己的服务器上用 Docker 连接 S3 兼容存储。",
        ),
      ],
      "": [
        t(
          "Self-hosted cloud drive for Cloudflare R2 and S3",
          "开源自建网盘，支持 Cloudflare R2、WebDAV 和书签同步",
        ),
        t(
          "Search files and bookmarks together, sync Obsidian with WebDAV and turn a folder into a gallery. Self-host on Cloudflare R2 or Docker with S3.",
          "在同一个工作台找文件和书签，用 WebDAV 同步笔记，把文件夹发布成相册。可用 Cloudflare R2 自建，或用 Docker 连接 S3。",
        ),
      ],
    }[slug];

  const scenario = slug==="bookmark-manager"?"bookmarks":slug?.includes("shar")?"share":"files";
  const demoLink = `<a class="primary" href="${home}demo/?view=${scenario}">${icon("play")}${t("Try live demo", "在线体验")}</a>`;
  const deployLink = `<a class="btn" href="${deploy}">${t("Deploy your own", "自建网盘")}${icon("arrow")}</a>`;
  const extension = `<a href="${repo}/releases/latest">${t("Browser extension", "浏览器扩展")} ${icon("external")}</a>`;

  function preview() {
    const shots = [
      [zh?"workspace":"workspace-en", t("Workspace", "工作台")],
      ["bookmark-library", t("Bookmarks", "书签")],
      ["share", t("Share", "分享")],
      ["grid-dark", t("Dark mode", "深色模式")],
    ];
    if (slug === "bookmark-manager") [shots[0], shots[1]] = [shots[1], shots[0]];
    if(scenario==="share") [shots[0],shots[2]]=[shots[2],shots[0]];
    return `<div class="showcase">
      <div class="switcher" role="group" aria-label="${t("Product screenshots", "产品截图")}">
      ${shots.map(([file, label], i) => `<button type="button" data-shot="${base}${file}.png" aria-pressed="${i === 0}">${label}</button>`).join("")}
      </div>
      <a class="frame" href="${home}demo/?view=${scenario}" aria-label="${t("Open interactive demo", "打开交互演示")}"><img id="shot" fetchpriority="high" src="${base}${shots[0][0]}.png" alt="Davflare · ${shots[0][1]}"></a>
    </div>`;
  }

  function landing() {
    const buttons = topic
      ? `<a class="primary" href="${library.href(library.forTopic(slug))}">${t("Read the guide", "查看教程")} ${icon("arrow")}</a>${slug === "bookmark-manager" ? extension : deployLink}`
      : demoLink + deployLink;
    return `<main>
    <section class="hero">
      <div class="copy">
        <small>${topic ? `<a href="${home}#features">← ${t("All features", "全部功能")}</a>` : t("OPEN SOURCE  ·  MIT LICENSE", "开源自托管  ·  MIT 许可")}</small>
        <h1>${topic ? title : t("Your personal<br><em>cloud.</em>", "你的个人云，<br><em>自己掌控。</em>")}</h1>
        <p>${intro}</p><div class="row">${buttons}</div>
        ${topic ? "" : `<div class="hint">${t("No sign-up. Demo files stay in your browser.", "免注册体验，演示文件仅保留在当前标签页。")}</div>`}
      </div>
      ${preview()}
    </section>
    ${topic?"":`<nav class="scenarios" aria-label="${t("Try a workflow","体验场景")}">
    <a href="${home}demo/?view=collection">${t("Share a curated collection","体验主题集合")} ↗</a>
    <a href="${home}demo/?view=files">${t("Find a file and a bookmark","一起搜索文件和书签")} ↗</a>
    <a href="${home}demo/?view=bookmarks">${t("Review a bookmark merge","预览书签合并")} ↗</a>
    <a href="${home}demo/?view=share">${t("View a shared album","预览共享相册")} ↗</a></nav>`}
    ${
      topic
        ? `<section class="instructions"><h2>${t("Get started", "上手步骤")}</h2>
    <ol>${steps.map((step) => `<li>${step}</li>`).join("")}</ol>
    <div class="row">${demoLink}<a href="${home}#features">${t("Explore features", "浏览其他功能")} →</a></div>
    </section>
    <section class="faq topic-faq"><h2>${t("Common questions", "常见问题")}</h2>
      ${topic.faq[lang].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}
    </section>
    ${library.related(library.guides.filter((g) => g.topic === slug))}`
        : `<section id="features"><h2>${t("What can you do with Davflare?", "一个网盘，六种用法")}</h2>
      <div class="grid">${topics.map((item) => `<a href="${home}${item.slug}/"><div class="feature-icon">${icon(item.icon)}${icon("arrow")}</div><h3>${item[lang][0]}</h3><p>${item[lang][1]}</p></a>`).join("")}</div></section>
    ${library.related(["cloudflare-r2-drive", "obsidian-sync", "bookmark-manager"].map(library.forTopic), t("Getting started", "入门教程"))}
    <section class="support-wall" id="sponsors">
      <div><h2>${t("Support Davflare","支持 Davflare")}</h2>
      <p>${t("All features stay free. Individual sponsors receive a badge and Dusk colors. Try the collection demo before deciding.","全部功能永久免费。个人赞助者可获得纪念徽章和暮光配色，欢迎先体验主题集合。")}</p>
      <a href="${home}demo/?view=collection">${t("Try collections","体验主题集合")} ↗</a></div>
      <div><h3>${t("Corporate sponsors","企业赞助墙")}</h3>
      <p>${t("Contact the maintainer through the sponsorship form. After approval, your name and link can appear here and in the README. Private workspaces and shared pages stay ad-free.","请通过赞助申请联系维护者。双方确认后，可在此处和 README 署名并展示官网链接。个人工作区与访客分享页均无企业广告。")}</p>
      <a href="https://davflare.com/sponsor/?lang=${lang}" rel="noreferrer">${t("Discuss sponsorship","咨询企业赞助")} ↗</a></div>
    </section>
    <section class="faq"><h2>${t("Before you start", "常见问题")}</h2>
    <details><summary>${t("Do I need to sponsor Davflare?", "使用 Davflare 需要赞助吗？")}</summary><p>${t("All features are free under the MIT license. Sponsorship is optional. Choose an amount and transfer method, then enter your email to receive instructions.", "Davflare 采用 MIT 许可，全部功能永久免费。赞助完全自愿，选择金额和渠道，填写邮箱即可提交申请。")} <a href="https://davflare.com/sponsor/?lang=${lang}" rel="noreferrer">${t("Sponsor the author", "赞助作者")} ↗</a></p></details>
    <details><summary>${t("Do I need a Cloudflare account?", "需要 Cloudflare 账号吗？")}</summary><p>${t("Only for Workers or Pages with R2. Docker uses your own server and S3-compatible storage. The demo needs no account.", "使用 Workers 或 Pages 搭配 R2 时需要。Docker 使用自己的服务器和 S3 兼容存储。在线体验无需账号。")}</p></details>
    <details><summary>${t("Can I use the extension on its own?", "可以只用书签扩展吗？")}</summary><p>${t("Yes. Connect the extension to your existing WebDAV server to sync bookmarks.", "可以。将扩展连接到已有的 WebDAV 服务就能同步书签。")} ${extension}</p></details>
    <details><summary>${t("How do I limit storage usage?", "怎样控制存储用量？")}</summary><p>${t("Set a capacity limit in Settings. Requests and other services can still incur charges.", "在设置中限制网盘容量。请求和其他服务仍可能产生费用。")} <a href="https://developers.cloudflare.com/r2/pricing/">${t("R2 pricing", "R2 计费说明")} ↗</a></p></details>
    </section>`
    }
    </main>`;
  }

  function install() {
    return `<main class="install">
      <h1>${title}</h1>
      <p>${intro}</p>
      <div class="options">
        <section>${icon("cloud")}<h2>Cloudflare Workers + R2</h2>
          <p>${t("Connect GitHub and bind a private R2 bucket as BUCKET. Storage and requests may incur charges.", "连接 GitHub，将私有 R2 桶绑定为 BUCKET。无需维护服务器，存储和请求可能产生费用。")}</p>
          <a class="primary" href="https://deploy.workers.cloudflare.com/?url=${repo}">${t("Deploy to Cloudflare", "一键部署到 Cloudflare")} ${icon("external")}</a>
        </section>
        <section>${icon("layers")}<h2>Docker + S3</h2>
          <p>${t("Use your own server with Docker Compose. Prepare a dedicated private S3-compatible bucket and credentials.", "适合已有服务器的用户。准备 Docker Compose、专用的私有 S3 兼容桶和访问凭据。")}</p>
          <a class="btn" href="${hub}docker-s3/">${t("Docker guide", "Docker 部署指南")} ${icon("arrow")}</a>
        </section>
      </div>
      <section class="quick">
        <h2>${t("Check a Workers build locally", "在本地检查 Workers 构建")}</h2>
        <p>${t("With Git and Node.js 24 installed, check the build locally first. This step creates no cloud resources.", "先安装 Git 和 Node.js 24。以下命令只在本地检查构建，不会创建云资源。")}</p>
        <div class="code"><div><span>Shell</span><button id="copy" hidden>${icon("copy")}<span aria-live="polite">${t("Copy commands", "复制命令")}</span></button></div>
        <pre><code>git clone https://github.com/fanchenggang/Davflare.git
cd Davflare
npm ci
npm run build
npm run deploy -- --dry-run</code></pre></div>
        <p>${t("Before publishing, check the bucket name and set WEBDAV_USERNAME and WEBDAV_PASSWORD as secrets. After signing in, open /#/setup to verify storage and WebDAV.", "正式发布前核对桶名，并将 WEBDAV_USERNAME 和 WEBDAV_PASSWORD 设为密钥。登录后打开 /#/setup，检查存储与 WebDAV。")}</p>
        <div class="row">
          <a class="btn" href="${hub}deploy-cloudflare-workers/">${t("Workers walkthrough", "Workers 图文教程")} ${icon("arrow")}</a>
          <a class="btn" href="${doc("deploy")}">${t("Workers setup and migration", "Workers 部署与迁移指南")} ${icon("external")}</a>
          <a class="btn" href="${repo}/blob/main/docs/self-host.md#cloudflare-pages">${t("Pages wizard", "Pages 部署向导")} ${icon("external")}</a>
        </div>
      </section></main>`;
  }

  const demo =
    () => `<main id="demo" data-base="${base}"><div class="note">${t("Local sandbox · Changes disappear on reload.", "本地演示 · 刷新即可重置，文件不会上传。")} <a href="${deploy}">${t("Deploy your own", "部署自己的网盘")} ↗</a></div>
 <section class="tutorial">
 <nav id="tasks" aria-label="${t("Try a workflow","体验场景")}"></nav>
 <div class="row"><span id="instruction"></span><button id="sample" class="primary"></button></div>
 <div id="complete" hidden role="status">${t("Example complete. Keep exploring or run your own cloud.","体验完成。继续试用，或搭建自己的个人云。")} <a href="${deploy}">${t("Deploy","开始部署")} ↗</a> · <a href="${repo}">${t("Star on GitHub","去 GitHub 点 Star")} ↗</a> · <a href="https://davflare.com/sponsor/?lang=${lang}">${t("Support Davflare","支持开发")} ↗</a></div>
 </section>
 <div class="bar"><h1 id="heading">${title}</h1><div class="row"><button id="theme">${t("Theme", "明暗")}</button><button id="reset">${t("Reset", "重置")}</button><button class="primary" id="upload">${t("Upload", "上传")} ↑</button></div></div>
 <input hidden type="file" multiple id="picker"><div class="bar"><nav id="tabs"></nav><input type="search" id="search" aria-label="${t("Search", "搜索")}" placeholder="${t("Search files & bookmarks", "搜索文件和书签")}"></div>
 <div id="files"></div><p role="status" id="status"></p><dialog><form method="dialog"><button>✕ ${t("Close", "关闭")}</button></form><section id="preview"></section></dialog>
 </main><script src="${base}demo.js" defer></script>`;
  const url = origin + prefix;
  urls.push(url);
  const html = `<!doctype html><html lang="${t("en", "zh-CN")}"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  ${pageHead({ lang, slug, title, intro, topic, guide, library })}
  <link rel="stylesheet" href="${base}sponsorUi.css"><script type="module" src="${base}sponsorUi.js"></script>
  <link rel="icon" href="${base}logo.png"><link rel="stylesheet" href="${base}style.css">
  <script src="${base}events.js" defer></script>
  ${slug === "demo" ? "" : `<script src="${base}site.js" defer></script>`}</head>
  <body data-page="${slug==="demo"?"demo":slug==="deploy"?"deploy":slug.startsWith("guides")?"guide":slug?"feature":"home"}"><header><a class="brand" href="${home}"><img alt="" width="32" height="32" src="${base}logo.png">Davflare</a>
  <nav><a class="wide" href="${home}#features">${t("Features", "功能")}</a><a class="guide-nav" href="${hub}"${slug === "guides" ? ' aria-current="page"' : ""}>${t("Guides", "教程")}</a>
  <a data-sponsor href="https://davflare.com/sponsor/?lang=${lang}" rel="noreferrer">${t("❤️ Sponsor", "❤️ 赞助作者")}</a>
  <a href="${deploy}">${t("Deploy", "部署")}</a>
  <a hreflang="${t("zh-CN", "en")}" href="${base}${zh ? "" : "zh/"}${suffix}">${t("中文", "EN")}</a>
  <a class="github" href="${repo}">GitHub ${icon("external")}</a></nav></header>
  ${guide ? library.article(guide) : slug === "guides" ? library.index() : slug === "demo" ? demo() : slug === "deploy" ? install() : landing()}
  <footer><span>Davflare · MIT<br>${t("Anonymous site counts only. No search terms or file data.","官网仅统计匿名访问和操作次数，不收集搜索词或文件内容。")}</span><a href="https://davflare.com/sponsor/?lang=${lang}" rel="noreferrer">${t("Sponsor the author", "赞助作者")} ↗</a><nav>${extension}<a href="${hub}">${t("Guides", "教程")}</a><a href="${repo}">GitHub</a></nav></footer>
  </body></html>`;
  mkdirSync(dest + prefix, { recursive: true });
  writeFileSync(dest + prefix + "index.html", html);
}

for (const lang of ["en", "zh"])
  for (const slug of ["", "demo", "deploy", "guides", ...guideSlugs, ...topics.map((p) => p.slug)])
    render(lang, slug);

writeFileSync(
  dest + "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `<url><loc>${url}</loc></url>`).join("\n")}
</urlset>`,
);
writeFileSync(dest + "robots.txt", `User-agent: *\nAllow: /\nSitemap: ${origin}sitemap.xml\n`);
