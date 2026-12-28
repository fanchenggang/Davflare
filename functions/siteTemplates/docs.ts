import { pageLang } from "./base";
import { DOCS_MAX_FILES, DOCS_MAX_BYTES, PageLang, pageLabel, escapeHtml, docShell } from "./base";

/**
 * 文档站的「发布范围」（#153）：所选笔记的公共目录。图片只能来自这个目录的子树。
 * 范围是网盘根目录（笔记在根目录，或分散在不同顶层文件夹）时只认根目录当前层，绝不放开到全盘。
 */
export function docsScopeOf(keys: string[]): string {
  let common: string[] | null = null;
  for (const key of keys) {
    const parts = key.split("/").filter(Boolean);
    parts.pop();
    if (common === null) {
      common = parts;
      continue;
    }
    let i = 0;
    while (i < common.length && i < parts.length && common[i] === parts[i]) i += 1;
    common = common.slice(0, i);
  }
  return (common ?? []).join("/");
}

export function isInDocsScope(key: string, scope: string): boolean {
  if (!key || key.includes("_$flaredrive$")) return false;
  if (key.split("/").some((part) => !part || part === "." || part === "..")) return false;
  if (!scope) return !key.includes("/");
  return key.startsWith(`${scope}/`);
}

/** 文件名按 UTF-16 长度截短但保留扩展名，且不切断代理对（#153：长文件名不再让整次发布 400）。 */
export function shortenFileName(name: string, max: number): string {
  if (name.length <= max) return name;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 && name.length - dot <= 16 ? name.slice(dot) : "";
  const budget = Math.max(1, max - ext.length);
  let stem = "";
  for (const ch of Array.from(ext ? name.slice(0, dot) : name)) {
    if (stem.length + ch.length > budget) break;
    stem += ch;
  }
  return `${stem.trimEnd() || "file"}${ext}`;
}

export function checkDocsLimits(
  pages: number,
  images: number,
  bytes: number
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(pages) || pages <= 0) return { ok: false, error: "no files" };
  const count = pages + (Number.isFinite(images) && images > 0 ? images : 0);
  if (count > DOCS_MAX_FILES) {
    return { ok: false, error: `file limit exceeded: ${count} > ${DOCS_MAX_FILES}` };
  }
  if (!Number.isFinite(bytes) || bytes < 0) return { ok: false, error: "bad docs" };
  if (bytes > DOCS_MAX_BYTES) {
    return { ok: false, error: `size limit exceeded: ${bytes} > ${DOCS_MAX_BYTES}` };
  }
  return { ok: true };
}

export type DocsNavItem = { href: string; title: string; file?: string };

function renderDocsToc(lang: PageLang, siteTitle: string, nav: DocsNavItem[], current: string | null) {
  const items = nav
    .map((item) => {
      const currentAttr = item.href === current ? ' aria-current="page"' : "";
      return `<li><a href="${escapeHtml(encodeURIComponent(item.href))}"${currentAttr}>${escapeHtml(item.title)}</a></li>`;
    })
    .join("");
  const homeCurrent = current === null ? ' aria-current="page"' : "";
  return `<nav class="toc" aria-label="${escapeHtml(pageLabel(lang, "siteDocsToc"))}"><a class="home" href="index.html"${homeCurrent}>${escapeHtml(siteTitle)}</a><ol>${items}</ol></nav>`;
}

/**
 * 文档站单篇页面。bodyHtml 来自浏览器端 markdown-it（html:false，原始 HTML 已被转义、危险链接已被拦截），
 * 这里原样嵌入；其余所有文本都在这里转义。零 JS。
 */
export function renderDocsPage(options: {
  lang: PageLang;
  siteTitle: string;
  pageTitle: string;
  nav: DocsNavItem[];
  current: string;
  bodyHtml: string;
}): string {
  const lang = pageLang(options.lang);
  const body = `<div class="docs">
  ${renderDocsToc(lang, options.siteTitle, options.nav, options.current)}
  <main class="card doc"><article class="md">${options.bodyHtml}</article></main>
</div>`;
  return docShell(lang, `${options.pageTitle} · ${options.siteTitle}`, body);
}

/** 文档站首页：侧边栏目录 + 文档列表。 */
export function renderDocsIndex(options: {
  lang: PageLang;
  siteTitle: string;
  nav: DocsNavItem[];
}): string {
  const lang = pageLang(options.lang);
  const list = options.nav.length
    ? `<ol class="doc-list">${options.nav
        .map((item) => {
          const file = item.file && item.file !== item.title ? `<small>${escapeHtml(item.file)}</small>` : "";
          return `<li><a href="${escapeHtml(encodeURIComponent(item.href))}">${escapeHtml(item.title)}${file}</a></li>`;
        })
        .join("")}</ol>`
    : `<p class="empty">${escapeHtml(pageLabel(lang, "siteDocsEmpty"))}</p>`;
  const body = `<div class="docs">
  ${renderDocsToc(lang, options.siteTitle, options.nav, null)}
  <main class="card doc">
    <h1>${escapeHtml(options.siteTitle)}</h1>
    <p class="meta">${escapeHtml(pageLabel(lang, "siteDocsCount", { count: options.nav.length }))}</p>
    ${list}
  </main>
</div>`;
  return docShell(lang, options.siteTitle, body);
}
