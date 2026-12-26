import { mkdirSync, copyFileSync, writeFileSync } from "node:fs";
const repo = "https://github.com/fanchenggang/Davflare";
const pages = [
  [
    "cloudflare-r2-drive",
    "Cloudflare R2 drive",
    "Cloudflare R2 网盘",
    "Drag in a folder. Give your clients a link with a passcode and an expiry date. They can preview a single item or download a ZIP.",
    "拖入文件夹，设置提取码和有效期。收件人可以逐个预览文件，也能打包下载。",
    "deploy",
  ],
  [
    "obsidian-sync",
    "Obsidian sync",
    "Obsidian 同步",
    "Connect Remotely Save to WebDAV. Choose which Markdown notes to publish as a linked site and keep the rest of your vault private.",
    "用 Remotely Save 同步笔记。选出要公开的 Markdown，发布成互相链接的文档站，其余笔记保留在私有库中。",
    "guides",
  ],
  [
    "webdav",
    "WebDAV",
    "WebDAV 挂载",
    "Mount your drive in a desktop client. Connect other WebDAV libraries as read-only sources and share a folder without moving the originals.",
    "把网盘挂到桌面。还可以只读接入其他 WebDAV 存储，分享文件夹时无需搬运原文件。",
    "mounts-guide",
  ],
  [
    "bookmark-manager",
    "Bookmark manager",
    "书签管理",
    "Save a tab, add a tag and find it again from a new tab. Sync with Davflare or your own WebDAV server.",
    "收藏网页、添加标签，在新标签页找回。通过 Davflare 或独立 WebDAV 跨设备同步。",
    "bookmarks-portability",
  ],
  [
    "image-hosting",
    "Image hosting",
    "Markdown 图床",
    "Paste a screenshot and copy its Markdown link. Configure a separate public hostname before sharing images.",
    "粘贴截图，复制 Markdown 链接。先配置单独的公开域名，再分享图片。",
    "sites",
  ],
  [
    "mcp",
    "AI assistant · MCP",
    "AI 助手 · MCP",
    "Connect a trusted assistant to /mcp. Ask it to find documents, suggest an archive plan and wait for approval before moving anything.",
    "让可信助手通过 /mcp 找出文档、列出归档建议，确认后再执行移动。",
    "agents",
  ],
];
const dest = "dist-site";
mkdirSync(dest, { recursive: true });
for (const file of ["style.css", "demo.js", "guide.pdf", "orbit.webm"])
  copyFileSync("website/" + file, dest + "/" + file);
for (const file of ["drive-home", "bookmark-library", "grid-dark", "social"])
  copyFileSync("docs/screenshots/" + file + ".png", dest + "/" + file + ".png");
copyFileSync("public/logo144.png", dest + "/logo.png");
for (const zh of [false, true])
  for (const slug of ["", "demo", "deploy", ...pages.map((p) => p[0])]) {
    const prefix = (zh ? "zh/" : "") + (slug ? slug + "/" : "");
    const base = "../".repeat(prefix.split("/").length - 1) || "./";
    const home = base + (zh ? "zh/" : "");
    const t = (en, cn) => (zh ? cn : en);
    const page = pages.find((p) => p[0] === slug);
    const demo = slug === "demo";
    const title =
      slug === "deploy"
        ? t("Deploy your drive", "部署自己的网盘")
        : page
          ? page[zh ? 2 : 1]
          : demo
            ? t("Try the drive", "体验网盘")
            : t("A private drive on Cloudflare R2", "自己的 Cloudflare R2 网盘");
    const intro = page
      ? page[zh ? 4 : 3]
      : t(
          "Share a project, sync your notes and collect bookmarks in one place. Built on Cloudflare Pages and R2. No server to maintain.",
          "一个地方管理项目文件、同步笔记、收藏网页。基于 Cloudflare Pages 和 R2，无需维护服务器。",
        );
    const doc = (id) => repo + "/blob/main/docs/" + id + (zh ? ".zh-CN" : "") + ".md";
    const deploy = home + "deploy/";
    const buttons = `<div class="row"><a class="primary" href="${home}demo/">${t("Try live demo", "立即体验")} ↗</a><a class="btn" href="${page ? doc(page[5]) : deploy}">${page ? t("Read the guide", "查看教程") : t("Deploy your own", "部署自己的网盘")}</a></div>`;
    const html = `<!doctype html><html lang="${t("en", "zh-CN")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${title} · Davflare</title><meta name="description" content="${intro}"><meta property="og:image" content="${base}social.png"><meta property="og:title" content="${title} · Davflare"><meta property="og:description" content="${intro}">
 <link rel="alternate" hreflang="${t("zh-CN", "en")}" href="${base}${zh ? "" : "zh/"}${slug ? slug + "/" : ""}"><link rel="icon" href="${base}logo.png"><link rel="stylesheet" href="${base}style.css"></head>
 <body><header><a class="brand" href="${home}"><img alt="" width="32" src="${base}logo.png">Davflare</a>
 <nav><a href="${doc("guides")}">${t("Guides", "教程")}</a><a href="${base}${zh ? "" : "zh/"}${slug ? slug + "/" : ""}">${t("中文", "EN")}</a><a href="${repo}">☆ GitHub</a></nav></header>
 ${
   slug === "deploy"
     ? `<main class="install"><h1>${title}</h1>
 <p>${t("Start in a clean checkout with Node 24. Review the resource plan before you deploy.", "从项目根目录运行，使用 Node 24。先检查构建产物和云资源计划，再确认部署。")}</p>
 <pre>git clone https://github.com/fanchenggang/Davflare.git
cd Davflare
npm ci
npm run deploy:guided -- --check-build
npm run deploy:guided -- --apply</pre>
 <p>${t("Cloudflare Pages needs an R2-enabled account. Cloud services may incur charges.", "Cloudflare Pages 部署需要开通 R2，云服务可能产生费用。")}</p>
 <div class="row"><a class="primary" href="${doc("deploy")}">${t("Use the dashboard", "控制台部署")} ↗</a>
 <a class="btn" href="${repo}/blob/main/docs/self-host.md#docker">Docker + S3 ↗</a></div>
 </main>`
     : demo
       ? `<main id="demo" data-base="${base}"><div class="note">${t("Local sandbox · Changes disappear on reload.", "本地演示 · 刷新即可重置，文件不会上传。")} <a href="${deploy}">${t("Deploy your own", "部署自己的网盘")} ↗</a></div>
 <div class="bar"><h1 id="heading"></h1><div class="row"><button id="theme">${t("Theme", "明暗")}</button><button id="reset">${t("Reset", "重置")}</button><button class="primary" id="upload">${t("Upload", "上传")} ↑</button></div></div>
 <input hidden type="file" multiple id="picker"><div class="bar"><nav id="tabs"></nav><input type="search" id="search" aria-label="${t("Search", "搜索")}" placeholder="${t("Search this view", "搜索当前视图")}"></div>
 <div id="files"></div><p role="status" id="status"></p><dialog><form method="dialog"><button>✕ ${t("Close", "关闭")}</button></form><section id="preview"></section></dialog>
 </main><script src="${base}demo.js" defer></script>`
       : `
 <main><section class="hero"><div><small>OPEN SOURCE &nbsp; / &nbsp; MIT</small><h1>${page ? title : t("Your files.<br>Your <em>cloud.</em>", "自己的文件，<br>自己的<em>云盘。</em>")}</h1><p>${intro}</p>${buttons}</div>
 <a class="frame" href="${home}demo/"><img alt="${title}" src="${base}${slug === "bookmark-manager" ? "bookmark-library" : "drive-home"}.png"></a></section>
 <h2>${t("What will you build?", "你想用它做什么？")}</h2>
 <section class="grid">${pages.map((p, i) => `<a href="${home}${p[0]}/"><small>0${i + 1} ↗</small><h3>${p[zh ? 2 : 1]}</h3><p>${p[zh ? 4 : 3]}</p></a>`).join("")}</section>
 <h2>${t("Before you start", "部署前须知")}</h2>
 <details><summary>${t("Do I need a Cloudflare account?", "需要 Cloudflare 账号吗？")}</summary><p>${t("Pages requires R2. Docker uses an S3-compatible bucket. The demo needs no account.", "Pages 部署需要开通 R2。Docker 部署需要 S3 兼容存储桶。体验版无需账号。")}</p></details>
 <details><summary>${t("How do storage limits work?", "怎样控制存储用量？")}</summary><p>${t("Set a capacity limit in Settings. Operations and other services can still incur charges.", "在设置中限制网盘容量。请求和其他服务仍可能产生费用。")} <a href="https://developers.cloudflare.com/r2/pricing/">R2 ↗</a></p></details>
 </main>`
 }
 <footer>Davflare · MIT <a href="${repo}">☆ Star on GitHub</a></footer></body></html>`;
    mkdirSync(dest + "/" + prefix, { recursive: true });
    writeFileSync(dest + "/" + prefix + "index.html", html);
  }
