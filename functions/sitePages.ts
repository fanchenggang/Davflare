// 导航站 / 相册站 / 公开目录 / 文档站的静态页：自包含 HTML，视觉对齐 WebDAV 目录页暖纸感
// （#f4f1ec / #f38020，prefers-color-scheme）。只做校验、转义与渲染；
// 写入 sites/{slug}/ 由 functions/api/sites.ts 负责。
import dictionary from "../src/app/stringsDictionary";
import { ALBUM_MANIFEST_NAME, isSafeManifestRel, parseSiteManifest } from "./siteManifest";

export { ALBUM_MANIFEST_NAME, isSafeManifestRel };

export const NAV_MAX_LINKS = 1000;
export const ALBUM_MAX_IMAGES = 200;
export const ALBUM_MAX_BYTES = 100 * 1024 * 1024;
/** 公开目录：每次最多 500 个文件、总共 2GB（只取文件夹当前层）。 */
export const DIR_MAX_FILES = 500;
export const DIR_MAX_BYTES = 2 * 1024 * 1024 * 1024;
/** 文档站：Markdown + 被引用图片合计最多 200 个文件、100MB。 */
export const DOCS_MAX_FILES = 200;
export const DOCS_MAX_BYTES = 100 * 1024 * 1024;

export type PageLang = "zh" | "en";

export type NavLink = { title: string; href: string };
export type NavGroup = { name: string; links: NavLink[] };

export type AlbumImage = { name: string; src: string };

const RASTER_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "avif"]);

export function pageLang(raw: unknown): PageLang {
  return raw === "zh" ? "zh" : "en";
}

export function pageLabel(
  lang: PageLang,
  key: string,
  params?: Record<string, string | number>
): string {
  const entry = dictionary[key];
  const text = entry ? entry[lang] : key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (_match, name: string) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`
  );
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\u0000/g, "");
}

/** JSON embedded in HTML must not be able to close a script tag. */
export function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function isSafeNavHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || /[\u0000-\u001f\s]/.test(trimmed)) return false;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }
  return url.protocol === "http:" || url.protocol === "https:";
}

export function countNavLinks(groups: NavGroup[]): number {
  let count = 0;
  for (const group of groups) count += group.links.length;
  return count;
}

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

export function parseNavPayload(raw: unknown):
  | { ok: true; lang: PageLang; title: string; groups: NavGroup[]; count: number; layout?: "tiles" | "compact" }
  | { ok: false; error: string } {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "bad nav" };
  }
  const body = raw as { lang?: unknown; title?: unknown; groups?: unknown; layout?:unknown };
  const lang = pageLang(body.lang);
  if (!Array.isArray(body.groups)) return { ok: false, error: "bad nav" };
  if (body.groups.length > NAV_MAX_LINKS) {
    return {
      ok: false,
      error: `bookmark limit exceeded: ${body.groups.length} > ${NAV_MAX_LINKS}`,
    };
  }
  const groups: NavGroup[] = [];
  let count = 0;
  for (const groupRaw of body.groups) {
    if (groupRaw === null || typeof groupRaw !== "object" || Array.isArray(groupRaw)) {
      return { ok: false, error: "bad nav" };
    }
    const group = groupRaw as { name?: unknown; links?: unknown };
    if (typeof group.name !== "string" || !Array.isArray(group.links)) {
      return { ok: false, error: "bad nav" };
    }
    const links: NavLink[] = [];
    for (const linkRaw of group.links) {
      if (linkRaw === null || typeof linkRaw !== "object" || Array.isArray(linkRaw)) {
        return { ok: false, error: "bad nav" };
      }
      const link = linkRaw as { title?: unknown; href?: unknown };
      if (typeof link.title !== "string" || typeof link.href !== "string") {
        return { ok: false, error: "bad nav" };
      }
      const href = clip(link.href.trim(), 4000);
      if (!href) continue;
      const title = clip(link.title.trim(), 500) || href;
      links.push({ title, href });
      count += 1;
      if (count > NAV_MAX_LINKS) {
        return {
          ok: false,
          error: `bookmark limit exceeded: ${count} > ${NAV_MAX_LINKS}`,
        };
      }
    }
    if (!links.length) continue;
    const name = clip(group.name.trim(), 300) || pageLabel(lang, "siteNavUnfiled");
    groups.push({ name, links });
  }
  if (count <= 0) return { ok: false, error: "no bookmarks" };
  const titleRaw = typeof body.title === "string" ? body.title.trim() : "";
  const title = clip(titleRaw, 200) || pageLabel(lang, "siteNavHeading");
  const layout = body.layout;
  return { ok: true, lang, title, groups, count, ...(layout==="tiles"||layout==="compact"?{layout}:{}) };
}

export function rasterExtension(filename: string): string | null {
  const base = filename.replace(/\\/g, "/").split("/").filter(Boolean).pop() || "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return null;
  const ext = base.slice(dot + 1).toLowerCase();
  return RASTER_EXTS.has(ext) ? ext : null;
}

export function isRasterFileName(filename: string): boolean {
  return rasterExtension(filename) !== null;
}

function albumStem(filename: string, ext: string): string {
  const base = filename.replace(/\\/g, "/").split("/").filter(Boolean).pop() || "";
  let stem = base.slice(0, Math.max(0, base.length - (ext.length + 1)));
  stem = stem.replace(/[\u0000-\u001f\u007f]/g, "");
  stem = stem.replace(/\.\.+/g, ".");
  stem = stem.replace(/[^\p{L}\p{N}._ -]+/gu, "_");
  stem = stem.replace(/^\.+/, "").replace(/\.+$/, "").trim();
  if (!stem || stem === "." || stem === "..") stem = "image";
  return stem.slice(0, 80);
}

/** attempt 从 1 起：1 为原名，之后 stem-2.ext、stem-3.ext… */
export function albumNameCandidate(filename: string, attempt: number): string | null {
  const ext = rasterExtension(filename);
  if (!ext || !Number.isInteger(attempt) || attempt < 1 || attempt > 10000) return null;
  const stem = albumStem(filename, ext);
  const name = attempt === 1 ? `${stem}.${ext}` : `${stem}-${attempt}.${ext}`;
  if (
    name.toLowerCase() === "index.html" ||
    name.toLowerCase() === ALBUM_MANIFEST_NAME
  ) {
    return null;
  }
  if (name.includes("/") || name.includes("\\") || name.includes("..")) return null;
  return name;
}

/**
 * 同步分配文件名。blockedLower 是不能占用的已有名字（小写），
 * 例如站点里不属于相册清单的用户文件。
 */
export function allocateAlbumNames(
  filenames: string[],
  blockedLower: Set<string> = new Set()
): string[] | null {
  const used = new Set<string>();
  for (const blocked of blockedLower) used.add(blocked.toLowerCase());
  const out: string[] = [];
  for (const filename of filenames) {
    if (!rasterExtension(filename)) return null;
    let chosen: string | null = null;
    for (let attempt = 1; attempt <= 10000; attempt += 1) {
      const candidate = albumNameCandidate(filename, attempt);
      if (!candidate) continue;
      if (used.has(candidate.toLowerCase())) continue;
      chosen = candidate;
      break;
    }
    if (!chosen) return null;
    used.add(chosen.toLowerCase());
    out.push(chosen);
  }
  return out;
}

export function checkAlbumLimits(
  count: number,
  bytes: number
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(count) || count <= 0) return { ok: false, error: "no album images" };
  if (count > ALBUM_MAX_IMAGES) {
    return {
      ok: false,
      error: `album image limit exceeded: ${count} > ${ALBUM_MAX_IMAGES}`,
    };
  }
  if (!Number.isFinite(bytes) || bytes < 0) return { ok: false, error: "bad album" };
  if (bytes > ALBUM_MAX_BYTES) {
    return {
      ok: false,
      error: `album size limit exceeded: ${bytes} > ${ALBUM_MAX_BYTES}`,
    };
  }
  return { ok: true };
}

/** 相册清单解析：通用清单解析 + 相册自己的条目上限（行为与 #142 一致）。 */
export function parseAlbumManifest(text: string): string[] {
  return parseSiteManifest(text, ALBUM_MAX_IMAGES + 8).files;
}

const PAGE_CSS = `
:root {
  color-scheme: light dark;
  --bg: #f4f1ec; --paper: #ffffff; --ink: #1a1714;
  --muted: rgba(26, 23, 20, .6); --line: rgba(28, 22, 16, .1);
  --brand: #f38020; --hover: rgba(243, 128, 32, .09);
  --shadow: 0 1px 2px rgba(26, 23, 20, .05), 0 6px 24px rgba(26, 23, 20, .07);
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #171310; --paper: #211c17; --ink: #f1ece5;
    --muted: rgba(241, 236, 229, .64); --line: rgba(255, 255, 255, .09);
    --brand: #f79b45; --hover: rgba(243, 128, 32, .14);
    --shadow: 0 8px 28px rgba(0, 0, 0, .4);
  }
}
* { box-sizing: border-box; }
body {
  margin: 0; min-height: 100vh; background: var(--bg); color: var(--ink);
  font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 15px; line-height: 1.5;
}
.wrap { width: 100%; max-width: 960px; margin: 0 auto; padding: 28px 16px 48px; }
.brand {
  margin: 0 2px 14px; font-weight: 700; font-size: 1.02rem;
  letter-spacing: -.02em; color: var(--brand);
}
.card {
  background: var(--paper); border-radius: 16px; box-shadow: var(--shadow);
  padding: 18px 16px 16px;
}
h1 { font-size: 1.35rem; margin: 0 0 6px; letter-spacing: -.02em; }
.meta { color: var(--muted); margin: 0 0 14px; font-size: .88rem; }
.empty { color: var(--muted); text-align: center; padding: 28px 0; margin: 0; }
.group { margin: 0 0 18px; }
.group h2 {
  font-size: .95rem; margin: 0 0 8px; padding-bottom: 6px;
  border-bottom: 1px solid var(--line);
}
.links { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.links a, .links .dead {
  display: block; padding: 8px 10px; border-radius: 10px;
  text-decoration: none; color: inherit;
}
.links a:hover { background: var(--hover); color: var(--brand); }
.links .dead { color: var(--muted); }
.nav-tiles .links{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px}
.nav-tiles .links a{display:flex;align-items:center;gap:10px;background:var(--hover);padding:14px;overflow-wrap:anywhere}
.nav-tiles .initial{display:grid;place-items:center;flex:none;width:30px;height:30px;background:var(--brand);color:white;border-radius:9px}
.nav-compact .links{flex-direction:row;flex-wrap:wrap;gap:6px}
.nav-compact .links a{font-size:13px;padding:5px 8px}
.grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 10px; margin: 0; padding: 0; list-style: none;
}
.tile {
  display: block; padding: 0; border: 0; background: transparent; cursor: pointer;
  border-radius: 12px; overflow: hidden; color: inherit; text-align: left;
}
.tile img { width: 100%; height: 140px; object-fit: cover; display: block; background: var(--hover); }
.tile span {
  display: block; padding: 6px 8px 8px; font-size: .82rem; color: var(--muted);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.tile:hover { background: var(--hover); }
.lightbox {
  position: fixed; inset: 0; background: rgba(26, 23, 20, .78);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 12px; padding: 20px;
}
.lightbox[hidden] { display: none; }
.lightbox img { max-width: min(92vw, 960px); max-height: 78vh; border-radius: 12px; background: var(--paper); }
.lb-bar { display: flex; gap: 8px; align-items: center; }
.lb-bar button {
  border: 0; background: var(--paper); color: var(--ink); border-radius: 999px;
  padding: 8px 14px; font: inherit; cursor: pointer;
}
.lb-cap { color: #fff; margin: 0; font-size: .9rem; }
.files { width: 100%; border-collapse: collapse; font-size: .92rem; }
.files th {
  text-align: left; font-weight: 600; font-size: .8rem; color: var(--muted);
  padding: 6px 10px; border-bottom: 1px solid var(--line);
}
.files td { padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
.files tr:last-child td { border-bottom: 0; }
.files td.name { word-break: break-all; }
.files td.name a { color: inherit; text-decoration: none; }
.files td.name a:hover { color: var(--brand); }
.files td.num, .files th.num { text-align: right; white-space: nowrap; }
.files td.time { color: var(--muted); white-space: nowrap; }
.files a.dl { color: var(--brand); text-decoration: none; white-space: nowrap; }
.files a.dl:hover { text-decoration: underline; }
.note { color: var(--muted); font-size: .85rem; margin: 14px 2px 0; }
@media (max-width: 600px) { .files td.time, .files th.time { display: none; } }
.docs { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 16px; align-items: start; }
.toc {
  position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow: auto;
  background: var(--paper); border-radius: 16px; box-shadow: var(--shadow); padding: 12px 8px;
}
.toc .home {
  display: block; padding: 6px 10px 8px; font-weight: 700; color: inherit; text-decoration: none;
  border-bottom: 1px solid var(--line); margin-bottom: 6px; word-break: break-word;
}
.toc ol { list-style: none; margin: 0; padding: 0; }
.toc li a {
  display: block; padding: 6px 10px; border-radius: 10px; color: inherit;
  text-decoration: none; font-size: .9rem; word-break: break-word;
}
.toc li a:hover { background: var(--hover); color: var(--brand); }
.toc li a[aria-current="page"] { background: var(--hover); color: var(--brand); font-weight: 600; }
.doc { padding: 22px 24px 26px; min-width: 0; }
.md { overflow-wrap: break-word; }
.md > :first-child { margin-top: 0; }
.md h1, .md h2, .md h3, .md h4, .md h5, .md h6 { line-height: 1.3; margin: 1.4em 0 .5em; letter-spacing: -.01em; }
.md h1 { font-size: 1.55rem; }
.md h2 { font-size: 1.25rem; padding-bottom: 4px; border-bottom: 1px solid var(--line); }
.md h3 { font-size: 1.08rem; }
.md p, .md ul, .md ol, .md blockquote, .md pre, .md table { margin: 0 0 1em; }
.md a { color: var(--brand); }
.md img { max-width: 100%; height: auto; border-radius: 8px; }
.md code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .88em;
  background: var(--hover); padding: .1em .35em; border-radius: 5px;
}
.md pre { background: var(--hover); padding: 12px 14px; border-radius: 10px; overflow: auto; }
.md pre code { background: transparent; padding: 0; }
.md blockquote { margin-left: 0; padding: 2px 14px; border-left: 3px solid var(--brand); color: var(--muted); }
.md table { border-collapse: collapse; display: block; overflow-x: auto; }
.md th, .md td { border: 1px solid var(--line); padding: 6px 10px; }
.md hr { border: 0; border-top: 1px solid var(--line); margin: 1.6em 0; }
.doc-list { list-style: none; margin: 0; padding: 0; }
.doc-list li a {
  display: block; padding: 10px; border-radius: 10px; color: inherit; text-decoration: none;
  border-bottom: 1px solid var(--line);
}
.doc-list li:last-child a { border-bottom: 0; }
.doc-list li a:hover { background: var(--hover); color: var(--brand); }
.doc-list small { display: block; color: var(--muted); font-size: .8rem; }
@media (max-width: 760px) {
  .docs { grid-template-columns: 1fr; }
  .toc { position: static; max-height: none; }
  .doc { padding: 18px 16px 20px; }
}
`;

function docShell(lang: PageLang, title: string, body: string, extraScript = ""): string {
  const htmlLang = lang === "zh" ? "zh-CN" : "en";
  return `<!DOCTYPE html>
<html lang="${htmlLang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)} · Davflare</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<div class="wrap">
  <header class="brand">Davflare</header>
  ${body}
</div>
${extraScript}
</body>
</html>`;
}

export function renderNavPage(options: {
  layout?: "tiles" | "compact";
  lang: PageLang;
  title: string;
  groups: NavGroup[];
}): string {
  const count = countNavLinks(options.groups);
  if (count > NAV_MAX_LINKS) {
    throw new Error(`bookmark limit exceeded: ${count} > ${NAV_MAX_LINKS}`);
  }
  const lang = options.lang === "zh" ? "zh" : "en";
  const sections = options.groups
    .filter((group) => group.links.length > 0)
    .map((group) => {
      const items = group.links
        .map((link) => {
          const title = escapeHtml(link.title || link.href);
          if (!isSafeNavHref(link.href)) {
            return `<li><span class="dead">${title}</span></li>`;
          }
          const href = escapeHtml(link.href.trim());
          const icon = options.layout === "tiles" ? `<span class="initial" aria-hidden="true">${escapeHtml(Array.from(link.title || link.href)[0] || "•")}</span>` : "";
          return `<li><a href="${href}" target="_blank" rel="noopener noreferrer">${icon}${title}</a></li>`;
        })
        .join("");
      return `<section class="group"><h2>${escapeHtml(group.name)}</h2><ul class="links">${items}</ul></section>`;
    })
    .join("");
  const layout = options.layout === "tiles" ? " nav-tiles" : options.layout === "compact" ? " nav-compact" : "";
  const body = `<section class="card${layout}">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(pageLabel(lang, "siteNavCount", { count }))}</p>
  ${sections || `<p class="empty">${escapeHtml(pageLabel(lang, "siteNavEmpty"))}</p>`}
</section>`;
  return docShell(lang, options.title, body);
}

export function renderAlbumPage(options: {
  lang: PageLang;
  title: string;
  images: AlbumImage[];
}): string {
  if (options.images.length > ALBUM_MAX_IMAGES) {
    throw new Error(
      `album image limit exceeded: ${options.images.length} > ${ALBUM_MAX_IMAGES}`
    );
  }
  const lang = options.lang === "zh" ? "zh" : "en";
  const images = options.images.filter(
    (image) => image.name && image.name !== ALBUM_MANIFEST_NAME && image.src
  );
  const tiles = images
    .map((image, index) => {
      const src = escapeHtml(image.src);
      const name = escapeHtml(image.name);
      return `<li><button type="button" class="tile" data-i="${index}"><img src="${src}" alt="${name}"><span>${name}</span></button></li>`;
    })
    .join("");
  const payload = safeJson(
    images.map((image) => ({ src: image.src, name: image.name }))
  );
  const body = `<section class="card">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(pageLabel(lang, "siteAlbumCount", { count: images.length }))}</p>
  ${
    tiles
      ? `<ul class="grid">${tiles}</ul>`
      : `<p class="empty">${escapeHtml(pageLabel(lang, "siteAlbumEmpty"))}</p>`
  }
</section>
<div id="lightbox" class="lightbox" hidden>
  <img id="lb-img" alt="">
  <p id="lb-cap" class="lb-cap"></p>
  <div class="lb-bar">
    <button type="button" id="lb-prev">${escapeHtml(pageLabel(lang, "siteAlbumPrev"))}</button>
    <button type="button" id="lb-next">${escapeHtml(pageLabel(lang, "siteAlbumNext"))}</button>
    <button type="button" id="lb-close">${escapeHtml(pageLabel(lang, "siteAlbumClose"))}</button>
  </div>
</div>`;
  const script = `<script type="application/json" id="album-data">${payload}</script>
<script>
(function () {
  var dataNode = document.getElementById("album-data");
  var items = [];
  try { items = JSON.parse(dataNode ? dataNode.textContent || "[]" : "[]"); } catch (e) { items = []; }
  var box = document.getElementById("lightbox");
  var img = document.getElementById("lb-img");
  var cap = document.getElementById("lb-cap");
  var i = 0;
  function show(n) {
    if (!items.length || !box || !img) return;
    i = (n + items.length) % items.length;
    img.src = items[i].src;
    img.alt = items[i].name;
    if (cap) cap.textContent = items[i].name + "  " + (i + 1) + " / " + items.length;
    box.hidden = false;
  }
  function hide() {
    if (!box || !img) return;
    box.hidden = true;
    img.removeAttribute("src");
  }
  var tiles = document.querySelectorAll(".tile");
  for (var t = 0; t < tiles.length; t++) {
    tiles[t].addEventListener("click", function (event) {
      var btn = event.currentTarget;
      var idx = Number(btn.getAttribute("data-i") || "0");
      show(idx);
    });
  }
  var prev = document.getElementById("lb-prev");
  var next = document.getElementById("lb-next");
  var closeBtn = document.getElementById("lb-close");
  if (prev) prev.addEventListener("click", function () { show(i - 1); });
  if (next) next.addEventListener("click", function () { show(i + 1); });
  if (closeBtn) closeBtn.addEventListener("click", hide);
  document.addEventListener("keydown", function (event) {
    if (!box || box.hidden) return;
    if (event.key === "ArrowLeft") show(i - 1);
    else if (event.key === "ArrowRight") show(i + 1);
    else if (event.key === "Escape") hide();
  });
})();
</script>`;
  return docShell(lang, options.title, body, script);
}

export type DirFile = { name: string; size: number; uploaded: string };

export function checkDirLimits(
  count: number,
  bytes: number
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(count) || count <= 0) return { ok: false, error: "no files" };
  if (count > DIR_MAX_FILES) {
    return { ok: false, error: `file limit exceeded: ${count} > ${DIR_MAX_FILES}` };
  }
  if (!Number.isFinite(bytes) || bytes < 0) return { ok: false, error: "bad dir" };
  if (bytes > DIR_MAX_BYTES) {
    return { ok: false, error: `size limit exceeded: ${bytes} > ${DIR_MAX_BYTES}` };
  }
  return { ok: true };
}

/** 1536 → "1.5 KB"；与网盘的 humanReadableSize 同一套 1024 进制单位。 */
export function formatSiteBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const text = unit === 0 ? String(Math.round(value)) : value.toFixed(value >= 100 ? 0 : 1);
  return `${text} ${units[unit]}`;
}

/** 零 JS 页面没法按访客时区显示，统一用 UTC 并标注。 */
export function formatSiteTime(value: string): { iso: string; text: string } | null {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const iso = new Date(time).toISOString();
  return { iso, text: `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` };
}

export function renderDirPage(options: {
  lang: PageLang;
  title: string;
  files: DirFile[];
  subdirs?: number;
}): string {
  if (options.files.length > DIR_MAX_FILES) {
    throw new Error(`file limit exceeded: ${options.files.length} > ${DIR_MAX_FILES}`);
  }
  const lang = options.lang === "zh" ? "zh" : "en";
  const files = options.files.filter((file) => file.name);
  const total = files.reduce((sum, file) => sum + (Number.isFinite(file.size) ? file.size : 0), 0);
  const rows = files
    .map((file) => {
      const name = escapeHtml(file.name);
      const href = escapeHtml(encodeURIComponent(file.name));
      const time = formatSiteTime(file.uploaded);
      const timeCell = time
        ? `<time datetime="${escapeHtml(time.iso)}">${escapeHtml(time.text)}</time>`
        : "";
      return `<tr><td class="name"><a href="${href}" download="${name}">${name}</a></td><td class="num">${escapeHtml(formatSiteBytes(file.size))}</td><td class="time">${timeCell}</td><td class="num"><a class="dl" href="${href}" download="${name}">${escapeHtml(pageLabel(lang, "siteDirDownload"))}</a></td></tr>`;
    })
    .join("");
  const subdirs = Math.max(0, Math.floor(options.subdirs || 0));
  const table = rows
    ? `<table class="files"><thead><tr><th>${escapeHtml(pageLabel(lang, "siteDirName"))}</th><th class="num">${escapeHtml(pageLabel(lang, "siteDirSize"))}</th><th class="time">${escapeHtml(pageLabel(lang, "siteDirModified"))}</th><th class="num"></th></tr></thead><tbody>${rows}</tbody></table>`
    : `<p class="empty">${escapeHtml(pageLabel(lang, "siteDirEmpty"))}</p>`;
  const body = `<section class="card">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(pageLabel(lang, "siteDirCount", { count: files.length, size: formatSiteBytes(total) }))}</p>
  ${table}
</section>
${subdirs > 0 ? `<p class="note">${escapeHtml(pageLabel(lang, "siteDirSubdirsNote", { count: subdirs }))}</p>` : ""}`;
  return docShell(lang, options.title, body);
}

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
  const lang = options.lang === "zh" ? "zh" : "en";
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
  const lang = options.lang === "zh" ? "zh" : "en";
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

// ---------------------------------------------------------------- 播客 / RSS

/** 单集上限：与相册同量级；总大小对齐公开目录（音视频更大）。 */
export const PODCAST_MAX_EPISODES = 200;
export const PODCAST_MAX_BYTES = 2 * 1024 * 1024 * 1024;
export const PODCAST_FEED_NAME = "feed.xml";

const MEDIA_AUDIO_EXTS = new Set(["mp3", "m4a", "aac", "ogg", "opus", "wav", "flac"]);
const MEDIA_VIDEO_EXTS = new Set(["mp4", "m4v", "webm", "mov", "mkv"]);
const MEDIA_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  flac: "audio/flac",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
};

export function mediaExtension(filename: string): string | null {
  const base = filename.replace(/\\/g, "/").split("/").filter(Boolean).pop() || "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return null;
  const ext = base.slice(dot + 1).toLowerCase();
  if (MEDIA_AUDIO_EXTS.has(ext) || MEDIA_VIDEO_EXTS.has(ext)) return ext;
  return null;
}

export function isMediaFileName(filename: string): boolean {
  return mediaExtension(filename) !== null;
}

export function mediaMimeType(filename: string): string {
  const ext = mediaExtension(filename);
  return (ext && MEDIA_MIME[ext]) || "application/octet-stream";
}

export function isAudioFileName(filename: string): boolean {
  const ext = mediaExtension(filename);
  return Boolean(ext && MEDIA_AUDIO_EXTS.has(ext));
}

/** attempt 从 1 起；保留 index.html / feed.xml / 清单名。 */
export function podcastNameCandidate(filename: string, attempt: number): string | null {
  const ext = mediaExtension(filename);
  if (!ext || !Number.isInteger(attempt) || attempt < 1 || attempt > 10000) return null;
  const stem = albumStem(filename, ext);
  const name = attempt === 1 ? `${stem}.${ext}` : `${stem}-${attempt}.${ext}`;
  const lower = name.toLowerCase();
  if (
    lower === "index.html" ||
    lower === PODCAST_FEED_NAME ||
    lower === ALBUM_MANIFEST_NAME ||
    lower === ".davflare-manifest.json"
  ) {
    return null;
  }
  if (name.includes("/") || name.includes("\\") || name.includes("..")) return null;
  return name;
}

export function checkPodcastLimits(
  count: number,
  bytes: number
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(count) || count <= 0) return { ok: false, error: "no podcast media" };
  if (count > PODCAST_MAX_EPISODES) {
    return {
      ok: false,
      error: `podcast episode limit exceeded: ${count} > ${PODCAST_MAX_EPISODES}`,
    };
  }
  if (!Number.isFinite(bytes) || bytes < 0) return { ok: false, error: "bad podcast" };
  if (bytes > PODCAST_MAX_BYTES) {
    return {
      ok: false,
      error: `podcast size limit exceeded: ${bytes} > ${PODCAST_MAX_BYTES}`,
    };
  }
  return { ok: true };
}

export type PodcastEpisode = {
  name: string;
  size: number;
  uploaded: string;
  contentType: string;
  /** 绝对或相对的媒体 URL（enclosure / 播放器用） */
  url: string;
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/\u0000/g, "");
}

function rfc822Date(value: string): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return new Date(0).toUTCString();
  return new Date(time).toUTCString();
}

/** 频道页 link / enclosure 基址：有 SITES_HOST 时 https://host/slug */
export function podcastPublicBase(sitesHost: string | null, slug: string): string | null {
  const host = (sitesHost || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!host || !slug) return null;
  return `https://${host}/${slug}`;
}

export function renderPodcastFeed(options: {
  lang: PageLang;
  title: string;
  description?: string;
  slug: string;
  sitesHost: string | null;
  episodes: PodcastEpisode[];
}): string {
  if (options.episodes.length > PODCAST_MAX_EPISODES) {
    throw new Error(
      `podcast episode limit exceeded: ${options.episodes.length} > ${PODCAST_MAX_EPISODES}`
    );
  }
  const lang = options.lang === "zh" ? "zh" : "en";
  const base = podcastPublicBase(options.sitesHost, options.slug);
  const channelLink = base ? `${base}/` : "";
  const feedLink = base ? `${base}/${PODCAST_FEED_NAME}` : PODCAST_FEED_NAME;
  const desc =
    (options.description || "").trim() ||
    pageLabel(lang, "sitePodcastDescription", { title: options.title });
  const lastBuild =
    options.episodes[0]?.uploaded != null
      ? rfc822Date(options.episodes[0].uploaded)
      : new Date().toUTCString();
  const items = options.episodes
    .map((ep) => {
      const url = ep.url || (base ? `${base}/${encodeURIComponent(ep.name)}` : ep.name);
      const title = ep.name.replace(/\.[^.]+$/, "") || ep.name;
      return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <pubDate>${escapeXml(rfc822Date(ep.uploaded))}</pubDate>
      <enclosure url="${escapeXml(url)}" length="${Math.max(0, Math.floor(ep.size))}" type="${escapeXml(
        ep.contentType || mediaMimeType(ep.name)
      )}"/>
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(options.title)}</title>
    <link>${escapeXml(channelLink || feedLink)}</link>
    <description>${escapeXml(desc)}</description>
    <language>${lang === "zh" ? "zh-cn" : "en-us"}</language>
    <lastBuildDate>${escapeXml(lastBuild)}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

export function renderPodcastPage(options: {
  lang: PageLang;
  title: string;
  feedHref: string;
  episodes: PodcastEpisode[];
}): string {
  if (options.episodes.length > PODCAST_MAX_EPISODES) {
    throw new Error(
      `podcast episode limit exceeded: ${options.episodes.length} > ${PODCAST_MAX_EPISODES}`
    );
  }
  const lang = options.lang === "zh" ? "zh" : "en";
  const rows = options.episodes
    .map((ep) => {
      const href = escapeHtml(ep.url || encodeURIComponent(ep.name));
      const name = escapeHtml(ep.name);
      const size = escapeHtml(formatSiteBytes(ep.size));
      const time = formatSiteTime(ep.uploaded);
      const audio = isAudioFileName(ep.name);
      const player = audio
        ? `<audio controls preload="none" src="${href}"></audio>`
        : `<video controls preload="none" src="${href}" style="max-width:100%;max-height:220px;border-radius:10px;background:#000"></video>`;
      return `<li class="episode">
  <div class="ep-head"><a href="${href}">${name}</a><span class="ep-meta">${size}${
        time ? ` · <time datetime="${escapeHtml(time.iso)}">${escapeHtml(time.text)}</time>` : ""
      }</span></div>
  ${player}
</li>`;
    })
    .join("\n");
  const body = `<section class="card">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(
    pageLabel(lang, "sitePodcastCount", { count: options.episodes.length })
  )}</p>
  <p class="meta"><a class="feed" href="${escapeHtml(options.feedHref)}">${escapeHtml(
    pageLabel(lang, "sitePodcastFeedLink")
  )}</a> · ${escapeHtml(pageLabel(lang, "sitePodcastFeedHint"))}</p>
  ${
    rows
      ? `<ol class="episodes">${rows}</ol>`
      : `<p class="empty">${escapeHtml(pageLabel(lang, "sitePodcastEmpty"))}</p>`
  }
</section>
<style>
.episodes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
.episode { padding: 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); }
.ep-head { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: baseline; margin-bottom: 8px; }
.ep-head a { color: inherit; text-decoration: none; font-weight: 600; word-break: break-all; }
.ep-head a:hover { color: var(--brand); }
.ep-meta { color: var(--muted); font-size: .85rem; }
a.feed { color: var(--brand); font-weight: 600; }
audio { width: 100%; }
</style>`;
  return docShell(lang, options.title, body);
}

// —— 软件下载页 / Releases（kind: downloads）——
export const DOWNLOADS_MAX_FILES = 100;
export const DOWNLOADS_MAX_BYTES = 256 * 1024 * 1024;
export const DOWNLOADS_README_MAX_CHARS = 100_000;

const DOWNLOADS_MIME: Record<string, string> = {
  zip: "application/zip",
  "7z": "application/x-7z-compressed",
  rar: "application/vnd.rar",
  tar: "application/x-tar",
  gz: "application/gzip",
  tgz: "application/gzip",
  bz2: "application/x-bzip2",
  xz: "application/x-xz",
  exe: "application/vnd.microsoft.portable-executable",
  msi: "application/x-msi",
  msix: "application/msix",
  dmg: "application/x-apple-diskimage",
  pkg: "application/octet-stream",
  appimage: "application/octet-stream",
  deb: "application/vnd.debian.binary-package",
  rpm: "application/x-rpm",
  apk: "application/vnd.android.package-archive",
  ipa: "application/octet-stream",
  jar: "application/java-archive",
  nupkg: "application/octet-stream",
  vsix: "application/octet-stream",
  flatpak: "application/vnd.flatpak",
  snap: "application/octet-stream",
};

/** 同目录 README.md / README.markdown 作更新说明，不进下载列表。 */
export function isDownloadsReadmeName(filename: string): boolean {
  return /^readme\.(md|markdown)$/i.test(filename.trim());
}

/** 顶层可发布资源：普通文件；跳过 README、隐藏文件。 */
export function isDownloadsAssetName(filename: string): boolean {
  const name = filename.trim();
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) return false;
  if (name.startsWith(".")) return false;
  if (isDownloadsReadmeName(name)) return false;
  return true;
}

export function downloadsMimeType(filename: string): string {
  const base = filename.split(/[/\\]/).pop() || filename;
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "application/octet-stream";
  const ext = base.slice(dot + 1).toLowerCase();
  return DOWNLOADS_MIME[ext] || "application/octet-stream";
}

/** attempt 从 1 起；保留 index.html / 清单名。 */
export function downloadsNameCandidate(filename: string, attempt: number): string | null {
  if (!isDownloadsAssetName(filename) || !Number.isInteger(attempt) || attempt < 1 || attempt > 10000) {
    return null;
  }
  const base = filename.split(/[/\\]/).pop() || filename;
  const dot = base.lastIndexOf(".");
  const hasExt = dot > 0 && dot < base.length - 1;
  const ext = hasExt ? base.slice(dot + 1) : "";
  const stem = hasExt ? albumStem(base, ext) : albumStem(`${base}.bin`, "bin");
  const name =
    attempt === 1
      ? hasExt
        ? `${stem}.${ext}`
        : stem
      : hasExt
        ? `${stem}-${attempt}.${ext}`
        : `${stem}-${attempt}`;
  const lower = name.toLowerCase();
  if (
    lower === "index.html" ||
    lower === ALBUM_MANIFEST_NAME ||
    lower === ".davflare-manifest.json" ||
    isDownloadsReadmeName(name)
  ) {
    return null;
  }
  if (name.includes("/") || name.includes("\\") || name.includes("..")) return null;
  return name;
}

export function checkDownloadsLimits(
  count: number,
  bytes: number
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(count) || count <= 0) return { ok: false, error: "no downloads assets" };
  if (count > DOWNLOADS_MAX_FILES) {
    return {
      ok: false,
      error: `downloads file limit exceeded: ${count} > ${DOWNLOADS_MAX_FILES}`,
    };
  }
  if (!Number.isFinite(bytes) || bytes < 0) return { ok: false, error: "bad downloads" };
  if (bytes > DOWNLOADS_MAX_BYTES) {
    return {
      ok: false,
      error: `downloads size limit exceeded: ${bytes} > ${DOWNLOADS_MAX_BYTES}`,
    };
  }
  return { ok: true };
}

export type DownloadsAsset = {
  name: string;
  size: number;
  sha256: string;
  uploaded: string;
  contentType: string;
  url: string;
};

/** Reuse podcastPublicBase for https://host/slug */
export const downloadsPublicBase = podcastPublicBase;

/**
 * 极简 Markdown → HTML（无原始 HTML、无脚本）。用于 README 更新说明。
 * 支持：#/##/###、段落、列表、- *、有序、**粗**、*斜*、`码`、```围栏、[链](http)、---。
 */
export function renderReleaseNotesMarkdown(source: string): string {
  const raw = source.replace(/\r\n/g, "\n").replace(/\u0000/g, "").slice(0, DOWNLOADS_README_MAX_CHARS);
  const lines = raw.split("\n");
  const parts: string[] = [];
  let i = 0;
  let inCode = false;
  let codeLang = "";
  let codeLines: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let listItems: string[] = [];

  const flushList = () => {
    if (!listType || listItems.length === 0) {
      listType = null;
      listItems = [];
      return;
    }
    const tag = listType;
    parts.push(`<${tag}>${listItems.map((item) => `<li>${item}</li>`).join("")}</${tag}>`);
    listType = null;
    listItems = [];
  };

  const inline = (text: string): string => {
    let out = escapeHtml(text);
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_m, label: string, href: string) => {
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    return out;
  };

  while (i < lines.length) {
    const line = lines[i];
    if (inCode) {
      if (/^```/.test(line)) {
        parts.push(
          `<pre><code${codeLang ? ` class="language-${escapeHtml(codeLang)}"` : ""}>${escapeHtml(
            codeLines.join("\n")
          )}</code></pre>`
        );
        inCode = false;
        codeLang = "";
        codeLines = [];
      } else {
        codeLines.push(line);
      }
      i += 1;
      continue;
    }
    const fence = line.match(/^```([\w-]*)\s*$/);
    if (fence) {
      flushList();
      inCode = true;
      codeLang = fence[1] || "";
      codeLines = [];
      i += 1;
      continue;
    }
    if (/^(\*\s*\*\s*\*|-{3,}|_{3,})\s*$/.test(line)) {
      flushList();
      parts.push("<hr/>");
      i += 1;
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushList();
      const level = heading[1].length;
      parts.push(`<h${level}>${inline(heading[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }
    const ul = line.match(/^[-*]\s+(.+)$/);
    if (ul) {
      if (listType && listType !== "ul") flushList();
      listType = "ul";
      listItems.push(inline(ul[1]));
      i += 1;
      continue;
    }
    const ol = line.match(/^\d+[.)]\s+(.+)$/);
    if (ol) {
      if (listType && listType !== "ol") flushList();
      listType = "ol";
      listItems.push(inline(ol[1]));
      i += 1;
      continue;
    }
    if (!line.trim()) {
      flushList();
      i += 1;
      continue;
    }
    flushList();
    parts.push(`<p>${inline(line.trim())}</p>`);
    i += 1;
  }
  flushList();
  if (inCode) {
    parts.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  return parts.join("\n");
}

export function renderDownloadsPage(options: {
  lang: PageLang;
  title: string;
  files: DownloadsAsset[];
  readmeHtml?: string | null;
}): string {
  if (options.files.length > DOWNLOADS_MAX_FILES) {
    throw new Error(
      `downloads file limit exceeded: ${options.files.length} > ${DOWNLOADS_MAX_FILES}`
    );
  }
  const lang = options.lang === "zh" ? "zh" : "en";
  const files = options.files.filter((file) => file.name);
  const total = files.reduce((sum, file) => sum + (Number.isFinite(file.size) ? file.size : 0), 0);
  const rows = files
    .map((file) => {
      const name = escapeHtml(file.name);
      const href = escapeHtml(file.url || encodeURIComponent(file.name));
      const size = escapeHtml(formatSiteBytes(file.size));
      const sha = escapeHtml(file.sha256);
      return `<tr>
  <td class="name"><a href="${href}" download="${name}">${name}</a></td>
  <td class="num">${size}</td>
  <td class="hash"><code title="${sha}">${sha}</code></td>
  <td class="num"><a class="dl" href="${href}" download="${name}">${escapeHtml(
        pageLabel(lang, "siteDownloadsDownload")
      )}</a></td>
</tr>`;
    })
    .join("\n");
  const table = rows
    ? `<table class="files"><thead><tr>
  <th>${escapeHtml(pageLabel(lang, "siteDownloadsName"))}</th>
  <th class="num">${escapeHtml(pageLabel(lang, "siteDownloadsSize"))}</th>
  <th>${escapeHtml(pageLabel(lang, "siteDownloadsSha256"))}</th>
  <th class="num"></th>
</tr></thead><tbody>${rows}</tbody></table>`
    : `<p class="empty">${escapeHtml(pageLabel(lang, "siteDownloadsEmpty"))}</p>`;
  const notes =
    options.readmeHtml && options.readmeHtml.trim()
      ? `<section class="card notes"><h2>${escapeHtml(
          pageLabel(lang, "siteDownloadsNotes")
        )}</h2><article class="md">${options.readmeHtml}</article></section>`
      : "";
  const body = `<section class="card">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(
    pageLabel(lang, "siteDownloadsCount", { count: files.length, size: formatSiteBytes(total) })
  )}</p>
  ${table}
</section>
${notes}
<style>
.files td.hash { font-size: .78rem; word-break: break-all; max-width: 28rem; }
.files td.hash code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background: var(--hover); padding: .15em .4em; border-radius: 6px;
}
.notes { margin-top: 16px; }
.notes h2 { font-size: 1.05rem; margin: 0 0 10px; }
.notes .md > *:first-child { margin-top: 0; }
.notes .md p { margin: 0 0 .8em; }
.notes .md ul, .notes .md ol { margin: 0 0 .8em; padding-left: 1.3em; }
.notes .md pre {
  background: var(--hover); padding: 12px 14px; border-radius: 10px; overflow: auto;
}
.notes .md code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .88em;
  background: var(--hover); padding: .1em .35em; border-radius: 5px;
}
.notes .md pre code { background: transparent; padding: 0; }
.notes .md a { color: var(--brand); }
.notes .md hr { border: 0; border-top: 1px solid var(--line); margin: 1.2em 0; }
</style>`;
  return docShell(lang, options.title, body);
}

// —— PDF 资料库 / 电子书架（kind: bookshelf）——
export const BOOKSHELF_MAX_FILES = 200;
export const BOOKSHELF_MAX_BYTES = 512 * 1024 * 1024;

const BOOKSHELF_MIME: Record<string, string> = {
  pdf: "application/pdf",
  epub: "application/epub+zip",
};

const BOOKSHELF_EXTS = new Set(Object.keys(BOOKSHELF_MIME));

/** 顶层 PDF / EPUB（可选）才进书架；跳过隐藏文件与其它类型。 */
export function isBookshelfAssetName(filename: string): boolean {
  const name = filename.trim();
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) return false;
  if (name.startsWith(".")) return false;
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return false;
  return BOOKSHELF_EXTS.has(name.slice(dot + 1).toLowerCase());
}

export function bookshelfMimeType(filename: string): string {
  const base = filename.split(/[/\\]/).pop() || filename;
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "application/octet-stream";
  const ext = base.slice(dot + 1).toLowerCase();
  return BOOKSHELF_MIME[ext] || "application/octet-stream";
}

/** attempt 从 1 起；保留 index.html / 清单名 / covers/。 */
export function bookshelfNameCandidate(filename: string, attempt: number): string | null {
  if (!isBookshelfAssetName(filename) || !Number.isInteger(attempt) || attempt < 1 || attempt > 10000) {
    return null;
  }
  const base = filename.split(/[/\\]/).pop() || filename;
  const dot = base.lastIndexOf(".");
  const ext = base.slice(dot + 1).toLowerCase();
  const stem = albumStem(base, ext);
  const name = attempt === 1 ? `${stem}.${ext}` : `${stem}-${attempt}.${ext}`;
  const lower = name.toLowerCase();
  if (
    lower === "index.html" ||
    lower === ALBUM_MANIFEST_NAME ||
    lower === ".davflare-manifest.json" ||
    lower === "feed.xml" ||
    lower.startsWith("covers/")
  ) {
    return null;
  }
  if (name.includes("/") || name.includes("\\") || name.includes("..")) return null;
  return name;
}

/** 封面相对路径：covers/{stem}.png */
export function bookshelfCoverRel(publishedName: string): string {
  const base = publishedName.split(/[/\\]/).pop() || publishedName;
  const dot = base.lastIndexOf(".");
  const hasExt = dot > 0 && dot < base.length - 1;
  const ext = hasExt ? base.slice(dot + 1).toLowerCase() : "bin";
  const stem = albumStem(hasExt ? base : `${base}.bin`, ext);
  return `covers/${stem}.png`;
}

export function checkBookshelfLimits(
  count: number,
  bytes: number
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(count) || count <= 0) return { ok: false, error: "no bookshelf assets" };
  if (count > BOOKSHELF_MAX_FILES) {
    return {
      ok: false,
      error: `bookshelf file limit exceeded: ${count} > ${BOOKSHELF_MAX_FILES}`,
    };
  }
  if (!Number.isFinite(bytes) || bytes < 0) return { ok: false, error: "bad bookshelf" };
  if (bytes > BOOKSHELF_MAX_BYTES) {
    return {
      ok: false,
      error: `bookshelf size limit exceeded: ${bytes} > ${BOOKSHELF_MAX_BYTES}`,
    };
  }
  return { ok: true };
}

export type BookshelfAsset = {
  name: string;
  size: number;
  uploaded: string;
  contentType: string;
  url: string;
  /** 相对站点根的封面图；没有缩略图时为 null */
  cover: string | null;
};

/** Reuse podcastPublicBase for https://host/slug */
export const bookshelfPublicBase = podcastPublicBase;

export function renderBookshelfPage(options: {
  lang: PageLang;
  title: string;
  files: BookshelfAsset[];
}): string {
  if (options.files.length > BOOKSHELF_MAX_FILES) {
    throw new Error(
      `bookshelf file limit exceeded: ${options.files.length} > ${BOOKSHELF_MAX_FILES}`
    );
  }
  const lang = options.lang === "zh" ? "zh" : "en";
  const files = options.files.filter((file) => file.name);
  const total = files.reduce((sum, file) => sum + (Number.isFinite(file.size) ? file.size : 0), 0);
  const cards = files
    .map((file) => {
      const name = escapeHtml(file.name);
      const href = escapeHtml(file.url || encodeURIComponent(file.name));
      const size = escapeHtml(formatSiteBytes(file.size));
      const cover = file.cover
        ? `<img class="cover" src="${escapeHtml(file.cover)}" alt="" loading="lazy" />`
        : `<div class="cover placeholder" aria-hidden="true">${escapeHtml(
            pageLabel(lang, "siteBookshelfNoCover")
          )}</div>`;
      return `<article class="book">
  <a class="cover-link" href="${href}" target="_blank" rel="noopener noreferrer">${cover}</a>
  <div class="info">
    <h2 class="title"><a href="${href}" target="_blank" rel="noopener noreferrer">${name}</a></h2>
    <p class="size">${size}</p>
    <p class="actions">
      <a class="open" href="${href}" target="_blank" rel="noopener noreferrer">${escapeHtml(
        pageLabel(lang, "siteBookshelfOpen")
      )}</a>
      <a class="dl" href="${href}" download="${name}">${escapeHtml(
        pageLabel(lang, "siteBookshelfDownload")
      )}</a>
    </p>
  </div>
</article>`;
    })
    .join("\n");
  const grid = cards
    ? `<div class="shelf">${cards}</div>`
    : `<p class="empty">${escapeHtml(pageLabel(lang, "siteBookshelfEmpty"))}</p>`;
  const body = `<section class="card">
  <h1>${escapeHtml(options.title)}</h1>
  <p class="meta">${escapeHtml(
    pageLabel(lang, "siteBookshelfCount", { count: files.length, size: formatSiteBytes(total) })
  )}</p>
  ${grid}
</section>
<style>
.shelf {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 14px;
}
.book {
  display: flex; flex-direction: column; gap: 8px;
  background: var(--hover); border-radius: 14px; padding: 10px;
  border: 1px solid var(--line);
}
.cover-link { display: block; text-decoration: none; color: inherit; }
.cover {
  display: block; width: 100%; aspect-ratio: 3 / 4; object-fit: cover;
  border-radius: 10px; background: var(--paper);
}
.cover.placeholder {
  display: flex; align-items: center; justify-content: center;
  font-size: .78rem; color: var(--muted); text-align: center; padding: 8px;
}
.info .title {
  font-size: .92rem; margin: 0; line-height: 1.35;
  overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
}
.info .title a { color: inherit; text-decoration: none; }
.info .title a:hover { color: var(--brand); }
.info .size { margin: 0; color: var(--muted); font-size: .8rem; }
.info .actions {
  margin: 2px 0 0; display: flex; flex-wrap: wrap; gap: 8px; font-size: .82rem;
}
.info .actions a {
  color: var(--brand); text-decoration: none; font-weight: 600;
}
.info .actions a:hover { text-decoration: underline; }
</style>`;
  return docShell(lang, options.title, body);
}
