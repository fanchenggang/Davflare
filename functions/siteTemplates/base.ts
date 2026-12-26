// 导航站 / 相册站 / 公开目录 / 文档站的静态页：自包含 HTML，视觉对齐 WebDAV 目录页暖纸感
// （#f4f1ec / #f38020，prefers-color-scheme）。只做校验、转义与渲染；
// 写入 sites/{slug}/ 由 functions/api/sites.ts 负责。
import dictionary from "../../src/app/stringsDictionary";
import { ALBUM_MANIFEST_NAME, isSafeManifestRel, parseSiteManifest } from "../siteManifest";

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

export function albumStem(filename: string, ext: string): string {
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
.grid:has(.tile) {gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr))}
.grid .tile {border-radius:16px;overflow:hidden;text-align:left}
.grid .tile img {height:auto;aspect-ratio:4/3}
.grid .tile:focus-visible {outline:3px solid currentColor;outline-offset:2px}
@media(min-width:660px){
  .grid:has(.tile) li:first-child {grid-column:span 2;grid-row:span 2}
  .grid li:first-child .tile img{aspect-ratio:1.22}
}
@media(max-width:500px){.grid:has(.tile){grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.grid li:first-child{grid-column:1/-1}}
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

export function docShell(lang: PageLang, title: string, body: string, extraScript = ""): string {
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

/** 频道页 link / enclosure 基址：有 SITES_HOST 时 https://host/slug */
export function podcastPublicBase(sitesHost: string | null, slug: string): string | null {
  const host = (sitesHost || "").trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (!host || !slug) return null;
  return `https://${host}/${slug}`;
}
