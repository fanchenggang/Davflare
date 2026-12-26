import type { Handler } from "../../worker/http";
import { isInlineSafeMedia } from "../_contentType";
import { externalToken, getGrant } from "../_mounts/links";
import { provider, boundedText, content } from "../_mounts/provider";
import { cleanPath, MountEnv as ShareEnv, MountError, readStore, resolveMount } from "../_mounts/store";

import { buildZipStream } from "../api/_zip";
import { contentDisposition } from "../api/_disposition";
import { isCollectionObject, isInternalKey, sha256Hex, timingSafeEqual } from "../api/_apikey";
import { withUtf8Charset } from "../_contentType";

const SHARES_PREFIX = "_$flaredrive$/shares/";
const SHARE_COOKIE = "fd_share_code";

type Lang = "zh" | "en";

function inlineContentType(contentType: string) {
  return (
    contentType.startsWith("image/") ||
    contentType.startsWith("video/") ||
    contentType.startsWith("audio/") ||
    contentType === "application/pdf" ||
    contentType.startsWith("text/")
  );
}

// 分享内容来自用户上传、Content-Type 由上传方控制（可含 text/html、image/svg+xml）。
// CSP sandbox 使响应文档运行在 opaque origin 且默认禁脚本，杜绝同源 XSS 读取站内凭据；
// nosniff 防止浏览器嗅探改判类型。图片/音视频/PDF/纯文本预览不受影响。
function applyShareHardening(headers: Headers) {
  headers.set("Content-Security-Policy", "sandbox");
  headers.set("X-Content-Type-Options", "nosniff");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function acceptLanguage(request: Request): Lang {
  return (request.headers.get("Accept-Language") || "")
    .toLowerCase()
    .includes("zh")
    ? "zh"
    : "en";
}

function tokenFromParams(params: Record<string, unknown>): string | null {
  const token = params.token;
  if (typeof token === "string") return token;
  if (Array.isArray(token)) return token[0] || null;
  return null;
}

function sharePath(token: string): string {
  return `/share/${encodeURIComponent(token)}`;
}

// 落地页内的下载/预览链接要继承 ?code=（旧式门禁直链），
// 让这些子请求能通过与页面相同的提取码授予（cookie 之外的路径）
function actionHref(request: Request, token: string, extra: Record<string, string>): string {
  const current = new URL(request.url).searchParams;
  const code = current.get("code");
  const params = new URLSearchParams(extra);
  if (!params.has("path") && current.has("path")) params.set("path", current.get("path")!);
  if (code) params.set("code", code);
  const query = params.toString();
  return query ? `${sharePath(token)}?${query}` : sharePath(token);
}

const PAGE_TEXT = {
  zh: {
    title: "文件分享",
    download: "下载",
    preview: "在线预览",
    copy: "复制全文",
    copied: "已复制",
    truncated: "内容较长，仅预览前一部分；完整内容请下载 .txt。",
    sizeLabel: "大小",
    sharedAtLabel: "分享时间",
    folderBadge: "文件夹",
    incorrectCode: "提取码不正确",
    formTitle: "提取文件",
    formHint: "请输入提取码后查看文件",
    formPlaceholder: "提取码",
    formSubmit: "提取",
  },
  en: {
    title: "Shared file",
    download: "Download",
    preview: "Preview",
    copy: "Copy all",
    copied: "Copied",
    truncated: "Preview shows the beginning only — download the .txt for the full text.",
    sizeLabel: "Size",
    sharedAtLabel: "Shared at",
    folderBadge: "Folder",
    incorrectCode: "Incorrect extract code",
    formTitle: "Extract file",
    formHint: "Enter the extract code to view the file",
    formPlaceholder: "Extract code",
    formSubmit: "Extract",
  },
};

const PAGE_CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
  padding: 24px; font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  background: #f4f1ec; color: #1a1714; }
.card { background: #fff; border-radius: 16px; padding: 32px 28px; width: min(92vw, 520px);
  box-shadow: 0 8px 24px rgba(26, 23, 20, .08); }
h1 { font-size: 1.2rem; margin: 10px 0 6px; word-break: break-all; line-height: 1.45; }
.bmark { display: flex; align-items: center; gap: 7px; font-weight: 700; font-size: .95rem;
  letter-spacing: -.02em; color: #f38020; margin-bottom: 14px; }
.bmark img { width: 20px; height: 20px; display: block; }
.badge { display: inline-block; font-size: .78rem; font-weight: 600; color: #c45f10;
  background: rgba(243, 128, 32, .12); border-radius: 999px; padding: 3px 10px; }
p { color: rgba(26, 23, 20, .64); font-size: .9rem; margin: 0 0 16px; }
.err { color: #c4472c; }
.meta { margin: 14px 0 0; }
.meta div { display: flex; gap: 10px; font-size: .9rem; padding: 3px 0; }
.meta dt { color: rgba(26, 23, 20, .64); flex: 0 0 auto; }
.meta dd { margin: 0; word-break: break-all; }
.ptitle { font-size: .95rem; margin: 20px 0 8px; }
.preview { border-radius: 8px; overflow: hidden; background: rgba(243, 128, 32, .06);
  display: flex; justify-content: center; }
.preview img, .preview video { display: block; max-width: 100%; max-height: 60vh; }
.preview audio { width: 100%; }
.preview iframe { display: block; width: 100%; height: 320px; border: 0; background: #fff; }
input { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(28, 22, 16, .16);
  font-size: 1rem; margin-bottom: 12px; background: transparent; color: inherit; }
button { width: 100%; border: 0; border-radius: 8px; padding: 11px 12px;
  background: #f38020; color: #fff; font-weight: 600; font-size: 1rem; cursor: pointer; }
.btn { display: block; margin-top: 20px; border-radius: 8px; padding: 11px 12px;
  background: #f38020; color: #fff; font-weight: 600; font-size: 1rem; cursor: pointer;
  text-align: center; text-decoration: none; }
.btn-row { display: flex; gap: 10px; margin-top: 20px; flex-wrap: wrap; }
.btn-row .btn, .btn-row button.copy { flex: 1 1 140px; margin-top: 0; width: auto; }
button.copy { border: 1px solid rgba(28, 22, 16, .16); border-radius: 8px; padding: 11px 12px;
  background: transparent; color: inherit; font-weight: 600; font-size: 1rem; cursor: pointer; }
button.copy:hover { background: rgba(243, 128, 32, .1); }
.card.paste { width: min(94vw, 720px); }
.paste-body { margin: 0; max-height: 60vh; overflow: auto; padding: 14px 16px;
  border-radius: 8px; background: rgba(243, 128, 32, .06);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  font-size: .88rem; line-height: 1.55; white-space: pre-wrap; word-break: break-word; }
.hint { font-size: .82rem; color: rgba(26, 23, 20, .58); margin: 10px 0 0; }
button:hover, .btn:hover { background: #a94408; }
body {padding:clamp(12px,4vw,56px);background:linear-gradient(145deg,#fff1e3,#f6f7fa 50%,#edf3fc)}
.card {width:min(100%,660px);border:1px solid #8882;border-radius:22px;box-shadow:0 18px 64px #30211612}
.card h1{letter-spacing:-.025em;overflow-wrap:anywhere}
.preview{border-radius:14px}
button,.btn {background:#b84c09}
:focus-visible {outline:3px solid currentColor;outline-offset:3px}
@media(max-width:500px){.card{padding:22px 16px}.card h1{font-size:20px}.preview img{height:auto}}
@media (prefers-color-scheme: dark) {
  body { background: #171310; color: #f1ece5; }
  .card { background: #211c17; box-shadow: 0 8px 24px rgba(0, 0, 0, .45); }
  .badge { color: #ff9a45; background: rgba(243, 128, 32, .2); }
  .bmark { color: #ff9a45; }
  p, .meta dt, .hint { color: rgba(241, 236, 229, .66); }
  input { border-color: rgba(255, 255, 255, .18); }
  .preview iframe { background: #171310; }
  button.copy { border-color: rgba(255, 255, 255, .18); }
  button.copy:hover { background: rgba(243, 128, 32, .18); }
}
`;

function htmlResponse(html: string, status = 200) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function typeLabel(contentType: string, lang: Lang): string {
  const t = contentType.toLowerCase();
  const zh = lang === "zh";
  if (t.startsWith("image/")) return zh ? "图片" : "Image";
  if (t.startsWith("video/")) return zh ? "视频" : "Video";
  if (t.startsWith("audio/")) return zh ? "音频" : "Audio";
  if (t === "application/pdf") return zh ? "PDF 文档" : "PDF document";
  if (t.startsWith("text/")) return zh ? "文本文件" : "Text file";
  if (t === "application/zip" || t === "application/gzip") {
    return zh ? "压缩包" : "Archive";
  }
  if (t === "application/json") return zh ? "JSON 文件" : "JSON file";
  return zh ? "文件" : "File";
}

// 与前端 inlineContentType 对齐的预览形态；embed = iframe（PDF/文本）
function previewKind(contentType: string): "image" | "video" | "audio" | "embed" | null {
  const t = contentType.toLowerCase();
  if (t.startsWith("image/")) return "image";
  if (t.startsWith("video/")) return "video";
  if (t.startsWith("audio/")) return "audio";
  // text/plain gets an inline monospace paste preview on the landing page
  if (isPlainText(contentType)) return null;
  if (t === "application/pdf" || t.startsWith("text/")) return "embed";
  return null;
}

/** text/plain (+ optional charset) — Paste / notepad shares */
function isPlainText(contentType: string): boolean {
  return contentType.split(";")[0].trim().toLowerCase() === "text/plain";
}

/** Cap inline paste preview so huge notes still get a fast landing page */
const TEXT_PREVIEW_MAX_BYTES = 512 * 1024;

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${i === 0 ? value : value.toFixed(1)} ${units[i]}`;
}

// 无 JS 的稳定时间格式（服务端一律 UTC）
function formatUtcDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

function previewElement(kind: "image" | "video" | "audio" | "embed", href: string, name: string, previewText: string) {
  const src = escapeHtml(href);
  switch (kind) {
    case "image":
      return `<img src="${src}" alt="${escapeHtml(name)}" />`;
    case "video":
      return `<video src="${src}" controls preload="metadata"></video>`;
    case "audio":
      return `<audio src="${src}" controls preload="metadata"></audio>`;
    case "embed":
      return `<iframe src="${src}" title="${escapeHtml(previewText)}"></iframe>`;
  }
}

type LandingPage = {
  theme?: ShareMeta;
  lang: Lang;
  name: string;
  isDir: boolean;
  contentType: string;
  size: number | null;
  createdAt: string | null;
  downloadHref: string;
  previewHref: string;
  /** Escaped-ready raw text for text/plain paste preview (already decoded) */
  textBody?: string | null;
  textTruncated?: boolean;
  navigation?: string;
  directory?: string;
};

function renderLandingPage(options: LandingPage) {
  const t = PAGE_TEXT[options.lang];
  const name = escapeHtml(options.name);
  const brand = escapeHtml(options.theme?.brand || "Davflare");
  const accent = options.theme?.accent;
  const logo = options.theme?.logo
    ? escapeHtml(options.theme.logo)
    : '<img src="/favicon.png" alt="" width="20" height="20">';
  const badge = options.isDir ? t.folderBadge : typeLabel(options.contentType, options.lang);
  const created = options.createdAt ? formatUtcDate(options.createdAt) : "";
  const kind = options.isDir ? null : previewKind(options.contentType);
  const showPaste = typeof options.textBody === "string";
  const pasteMarkup = showPaste
    ? `<h2 class="ptitle">${t.preview}</h2>
  <pre id="paste-body" class="paste-body">${escapeHtml(options.textBody!)}</pre>
  ${options.textTruncated ? `<p class="hint">${t.truncated}</p>` : ""}`
    : "";
  const previewMarkup =
    !showPaste && kind && options.previewHref
      ? `<h2 class="ptitle">${t.preview}</h2>
  <div class="preview">${previewElement(kind, options.previewHref, options.name, t.preview)}</div>`
      : "";
  const actions = !options.downloadHref && options.isDir ? "" : showPaste
    ? `<div class="btn-row">
    <button type="button" class="copy" id="paste-copy" data-copied="${escapeHtml(t.copied)}">${t.copy}</button>
    <a class="btn" href="${escapeHtml(options.downloadHref)}" download>${t.download}</a>
  </div>
  <script>
(function () {
  var btn = document.getElementById("paste-copy");
  var pre = document.getElementById("paste-body");
  if (!btn || !pre) return;
  var label = btn.textContent;
  var copied = btn.getAttribute("data-copied") || "Copied";
  function ok() {
    btn.textContent = copied;
    setTimeout(function () { btn.textContent = label; }, 1500);
  }
  function fallback() {
    var range = document.createRange();
    range.selectNodeContents(pre);
    var sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    sel.addRange(range);
    try { document.execCommand("copy"); ok(); } catch (e) {}
    sel.removeAllRanges();
  }
  btn.addEventListener("click", function () {
    var text = pre.textContent || "";
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok).catch(fallback);
    } else {
      fallback();
    }
  });
})();
  </script>`
    : `<a class="btn" href="${escapeHtml(options.downloadHref)}" download>${t.download}${options.isDir ? " ZIP" : ""}</a>`;
  const html = `<!DOCTYPE html>
<html lang="${options.lang === "zh" ? "zh-CN" : "en"}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${name} · ${t.title}</title>
  <link rel="icon" href="/favicon.png" />
  <style>${PAGE_CSS}
  ${accent && /^#[0-9a-f]{6}$/i.test(accent) ? `body { background: linear-gradient(145deg,${accent}44,transparent); } .card { border-top: 5px solid ${accent}; }` : ""}
  .card.browser { width: min(1200px, 100%); max-width: 1200px; }
  .browser .preview iframe { height: 75vh; }
  .browser .preview img, .browser .preview video { max-height: 75vh; margin: auto; }
  .entries { list-style: none; padding: 0; text-align: left; }
  .entries li { display: flex; gap: 16px; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #8884; }
  .entries a { overflow-wrap: anywhere; }
  .entries small { white-space: nowrap; }
  </style>
</head>
<body>
  <main class="card${showPaste ? " paste" : ""}${options.navigation !== undefined || options.directory !== undefined ? " browser" : ""}">
    <header class="bmark">${logo} ${brand}</header>
    ${options.navigation || ""}
    <span class="badge">${escapeHtml(badge)}</span>
    <h1>${name}</h1>
    <dl class="meta">
      ${options.size !== null ? `<div><dt>${t.sizeLabel}</dt><dd>${escapeHtml(formatSize(options.size))}</dd></div>` : ""}
      ${created ? `<div><dt>${t.sharedAtLabel}</dt><dd>${escapeHtml(created)}</dd></div>` : ""}
    </dl>
    ${pasteMarkup}
    ${previewMarkup}
    ${options.directory || ""}
    ${actions}
    ${options.theme && !options.theme.hideAttribution ? '<footer style="margin-top:24px;font-size:13px"><a style="color:inherit" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" href="https://github.com/fanchenggang/Davflare">' + (options.lang === "zh" ? "用 Davflare 搭建自己的网盘 ↗" : "Host your own drive with Davflare ↗") + '</a></footer>' : ""}
  </main>
</body>
</html>`;
  return htmlResponse(html);
}

function extractForm(error: string | undefined, action: string, lang: Lang) {
  const t = PAGE_TEXT[lang];
  const message = error
    ? `<p class="err">${escapeHtml(error)}</p>`
    : `<p>${t.formHint}</p>`;
  const html = `<!DOCTYPE html>
<html lang="${lang === "zh" ? "zh-CN" : "en"}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${t.formTitle} · Davflare</title>
  <link rel="icon" href="/favicon.png" />
  <style>${PAGE_CSS}</style>
</head>
<body>
  <form class="card" method="post" action="${escapeHtml(action)}">
    <header class="bmark"><img src="/favicon.png" alt="" width="20" height="20">Davflare</header>
    <h1>${t.formTitle}</h1>
    ${message}
    <input name="code" type="text" maxlength="32" autocomplete="off" placeholder="${t.formPlaceholder}" autofocus />
    <button type="submit">${t.formSubmit}</button>
  </form>
</body>
</html>`;
  return htmlResponse(html, error ? 403 : 200);
}

type ShareMeta = {
  hideAttribution?: boolean;
  brand?: string;
  logo?: string;
  accent?: string;
  limit?: number;
  track?: boolean;
  views?: string;
  downloads?: string;
  key?: string;
  isDir?: boolean;
  expiresAt?: string | null;
  createdAt?: string | null;
  extractCode?: string;
};

async function loadMeta(bucket: R2Bucket, token: string): Promise<ShareMeta | null> {
  const metadataObject = await bucket.get(`${SHARES_PREFIX}${token}.json`);
  if (metadataObject === null) return null;
  const parsed = (await metadataObject.json()) as ShareMeta;
  // 防御性：拒绝历史遗留/绕过校验创建的内部对象分享（apikeys、trash 等元数据）
  if (parsed && typeof parsed.key === "string" && isInternalKey(parsed.key)) {
    return null;
  }
  return parsed;
}

async function selectSharePath(bucket: R2Bucket, request: Request, metadata: ShareMeta): Promise<Response | void> {
  const relative = new URL(request.url).searchParams.get("path") || "";
  if (!relative) return;
  if (!metadata.isDir || relative.split("/").some((part) => !part || part === "." || part === "..") ||
      /[\\\u0000-\u001f]/.test(relative) || isInternalKey(relative)) {
    return new Response("Invalid share path", { status: 400 });
  }
  const key = `${metadata.key!.replace(/\/$/, "")}/${relative}`;
  const object = await bucket.head(key);
  const isDir = isCollectionObject(object) || (object === null &&
    (await bucket.list({ prefix: `${key}/`, limit: 1 })).objects.length > 0);
  if (object === null && !isDir) return new Response("File not found", { status: 404 });
  metadata.key = key;
  metadata.isDir = isDir;
}

function shareNavigation(request: Request, token: string): string {
  const relative = new URL(request.url).searchParams.get("path") || "";
  if (!relative) return "";
  const parent = relative.split("/").slice(0, -1).join("/");
  return `<nav><a href="${escapeHtml(actionHref(request, token, { path: parent }))}">${acceptLanguage(request) === "zh" ? "返回上级目录" : "Back to folder"}</a></nav>`;
}

async function directoryEntries(bucket: R2Bucket, request: Request, token: string, key: string): Promise<string> {
  const params = new URL(request.url).searchParams;
  const relative = params.get("path") || "";
  const prefix = `${key.replace(/\/$/, "")}/`;
  const listing = await bucket.list({ prefix, delimiter: "/", limit: 200, cursor: params.get("cursor") || undefined, include: ["httpMetadata", "customMetadata"] });
  const entries = new Map<string, { directory: boolean; size: number }>();
  for (const folder of listing.delimitedPrefixes) entries.set(folder.slice(prefix.length).replace(/\/$/, ""), { directory: true, size: 0 });
  for (const object of listing.objects) {
    const name = object.key.slice(prefix.length);
    if (name) entries.set(name, { directory: entries.get(name)?.directory || isCollectionObject(object), size: object.size });
  }
  const rows = [...entries].filter(([name]) => !isInternalKey(name) && name !== "." && name !== "..").sort(([first, left], [second, right]) =>
    Number(right.directory) - Number(left.directory) || first.localeCompare(second)).map(([name, entry]) => {
    const href = actionHref(request, token, { path: relative ? `${relative}/${name}` : name });
    return `<li><a href="${escapeHtml(href)}">${escapeHtml(name)}${entry.directory ? "/" : ""}</a><small>${entry.directory ? "" : escapeHtml(formatSize(entry.size))}</small></li>`;
  });
  const zh = acceptLanguage(request) === "zh";
  const next = listing.truncated ? `<a href="${escapeHtml(actionHref(request, token, { cursor: listing.cursor }))}">${zh ? "下一页" : "Next page"}</a>` : "";
  return `<ul class="entries">${rows.join("") || `<li>${zh ? "空文件夹" : "Empty folder"}</li>`}</ul>${next}`;
}

// 与 /api/download、WebDAV GET 相同的 Content-Range 计算（R2 range 语义）
function calcContentRange(object: R2ObjectBody) {
  let rangeOffset = 0;
  let rangeEnd = object.size - 1;
  if (object.range) {
    if ("suffix" in object.range) {
      rangeOffset = Math.max(object.size - object.range.suffix, 0);
    } else {
      rangeOffset = object.range.offset ?? 0;
      const length = object.range.length ?? object.size - rangeOffset;
      rangeEnd = Math.min(rangeOffset + length - 1, object.size - 1);
    }
  }
  return { rangeOffset, rangeEnd };
}

function getCookieValue(cookieHeader: string | null, name: string): string {
  if (!cookieHeader) return "";
  for (const pair of cookieHeader.split(";")) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    if (pair.slice(0, eq).trim() === name) return pair.slice(eq + 1).trim();
  }
  return "";
}

// 提取码门禁：兼容 ?code= 查询参数（旧链接/直链），也接受表单 POST 成功后
// 种下的 path 级 cookie（cookie 里存的是码的 SHA-256，不回存明文）。
async function gateExtractCode(request: Request, metadata: ShareMeta, action: string) {
  const required = String(metadata.extractCode || "").trim();
  if (!required) return null;
  const provided = new URL(request.url).searchParams.get("code") || "";
  if (provided === required) return null;
  const cookieHash = getCookieValue(request.headers.get("Cookie"), SHARE_COOKIE);
  if (cookieHash && timingSafeEqual(cookieHash, await sha256Hex(required))) return null;
  const lang = acceptLanguage(request);
  return extractForm(
    provided || cookieHash ? PAGE_TEXT[lang].incorrectCode : undefined,
    action,
    lang
  );
}

async function loadFormCode(request: Request): Promise<string> {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/x-www-form-urlencoded")) {
    return "";
  }
  try {
    return (new URLSearchParams(await request.text()).get("code") || "").trim();
  } catch {
    return "";
  }
}


async function externalShare(request: Request, env: ShareEnv, token: string): Promise<Response> {
  const head = request.method === "HEAD";
  const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (!env.MOUNTS_KEY) return empty(404);
  try {
    const grant = await getGrant(env.BUCKET, token);
    const url = new URL(request.url);
    const relative = cleanPath(url.searchParams.get("path") || "");
    if (relative && !grant.isDir) return empty(404);
    if (request.method === "POST" || (grant.hasExtractCode &&
        !timingSafeEqual(getCookieValue(request.headers.get("Cookie"), SHARE_COOKIE), grant.cookie!))) {
      if (head) return empty(403);
      const code = request.method === "POST" ? await loadFormCode(request) : url.searchParams.get("code");
      const lang = acceptLanguage(request);
      const clean = sharePath(token) + (relative ? "?" + new URLSearchParams({ path: relative }) : "");
      if (grant.hasExtractCode && (!code || !timingSafeEqual(await sha256Hex(token + ":" + code), grant.codeHash!)))
        return extractForm(code ? PAGE_TEXT[lang].incorrectCode : undefined, clean, lang);
      const headers = new Headers({ Location: clean, "Cache-Control": "no-store" });
      if (grant.cookie) headers.set("Set-Cookie", SHARE_COOKIE + "=" + grant.cookie +
        "; Path=" + sharePath(token) + "; HttpOnly; SameSite=Lax" + (url.protocol === "https:" ? "; Secure" : ""));
      return new Response(null, { status: 303, headers });
    }

    const mount = resolveMount((await readStore(env)).mounts, grant.mountId, grant.targetRevision);
    const source = await provider(env, mount, url.origin);
    const root = await source.stat(cleanPath(grant.path, false));
    if (root.isDir !== grant.isDir) return empty(404);
    const path = relative ? grant.path + "/" + relative : grant.path;
    const file = relative ? await source.stat(path) : root;
    const download = url.searchParams.get("download") === "1";
    if (download || url.searchParams.get("raw") === "1") {
      if (file.isDir) return empty(400);
      return await content(source, path, file, request, download);
    }
    if (head) return new Response(null, { headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    } });
    const lang = acceptLanguage(request);
    let directory: string | undefined;
    let textBody: string | undefined;
    if (file.isDir) {
      const page = await source.list(path, url.searchParams.get("cursor") || "");
      const rows = page.items.map(item => {
        const child = relative ? relative + "/" + item.name : item.name;
        const href = actionHref(request, token, { path: child });
        const size = item.isDir || item.size === null ? "" : formatSize(item.size);
        return '<li><a href="' + escapeHtml(href) + '">' + escapeHtml(item.name) +
          (item.isDir ? "/" : "") + '</a><small>' + escapeHtml(size) + '</small></li>';
      });
      directory = '<ul class="entries">' + (rows.join("") || (lang === "zh" ? "空文件夹" : "Empty folder")) + '</ul>';
      if (page.nextCursor) directory += '<a href="' + escapeHtml(actionHref(request, token,
        { cursor: page.nextCursor })) + '">' + (lang === "zh" ? "下一页" : "Next page") + '</a>';
    } else if (isPlainText(file.contentType) && file.size !== null && file.size <= TEXT_PREVIEW_MAX_BYTES) {
      textBody = await boundedText(await content(source, path, file, request, false), TEXT_PREVIEW_MAX_BYTES);
    }
    return renderLandingPage({
      lang, name: path.split("/").pop()!, isDir: file.isDir,
      contentType: file.contentType, size: file.isDir ? null : file.size,
      createdAt: grant.createdAt, textBody, directory,
      downloadHref: file.isDir ? "" : actionHref(request, token, { download: "1" }),
      previewHref: !file.isDir && isInlineSafeMedia(file.contentType) ? actionHref(request, token, { raw: "1" }) : "",
      navigation: shareNavigation(request, token),
    });
  } catch (error) {
    const status = error instanceof MountError && [400, 404, 410, 416].includes(error.status) ? error.status : 503;
    if (head) return empty(status);
    const zh = acceptLanguage(request) === "zh";
    return new Response(status === 503 ? (zh ? "网盘暂不可用" : "Storage temporarily unavailable")
      : (zh ? "分享内容不可用或已过期" : "Share unavailable or expired"),
      { status, headers: { "Cache-Control": "no-store" } });
  }
}

export const onRequestPost: Handler<ShareEnv> = async (context) => {
  const { request, env, params } = context;
  const token = tokenFromParams(params);
  if (token && externalToken.test(token)) return externalShare(request, env, token);
  if (!token) return new Response("Not found", { status: 404 });
  const relative = new URL(request.url).searchParams.get("path");
  const target = relative ? `${sharePath(token)}?${new URLSearchParams({ path: relative })}` : sharePath(token);

  const metadata = await loadMeta(env.BUCKET, token);
  if (metadata === null || !metadata.key) {
    return new Response("分享链接不存在或已撤销", { status: 404 });
  }
  if (
    metadata.expiresAt &&
    new Date(metadata.expiresAt).getTime() <= Date.now()
  ) {
    return new Response("分享链接已过期", { status: 410 });
  }

  const required = String(metadata.extractCode || "").trim();
  if (!required) {
    return new Response(null, { status: 303, headers: { Location: target } });
  }

  const provided = await loadFormCode(request);
  if (!provided) return extractForm(undefined, target, acceptLanguage(request));
  if (!timingSafeEqual(provided, required)) {
    return extractForm(PAGE_TEXT[acceptLanguage(request)].incorrectCode, target, acceptLanguage(request));
  }

  // 校验通过：种下 Path 限定到本分享的 HttpOnly 会话 cookie（存码的哈希），
  // 303 回不带 code 的干净链接。后续 GET/HEAD（含视频拖动的 Range 请求）
  // 自动带上 cookie，提取码不再出现在 URL、浏览器历史和访问日志里。
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  const headers = new Headers({ Location: target });
  headers.append(
    "Set-Cookie",
    `${SHARE_COOKIE}=${await sha256Hex(required)}; Path=${sharePath(token)}; HttpOnly; SameSite=Lax${secure}`
  );
  return new Response(null, { status: 303, headers });
};

export const onRequestGet: Handler<ShareEnv> = async (context) => {
  const { request, env, params } = context;
  const token = tokenFromParams(params);
  if (token && externalToken.test(token)) return externalShare(request, env, token);
  if (!token) return new Response("Not found", { status: 404 });

  const metadata = await loadMeta(env.BUCKET, token);
  if (metadata === null) {
    return new Response("分享链接不存在或已撤销", { status: 404 });
  }
  if (!metadata.key) return new Response("Not found", { status: 404 });

  if (metadata.expiresAt && new Date(metadata.expiresAt).getTime() <= Date.now()) {
    return new Response("分享链接已过期", { status: 410 });
  }

  const gated = await gateExtractCode(request, metadata, actionHref(request, token, {}));
  if (gated) return gated;

  const originalKey = metadata.key;
  const folderShare = metadata.isDir;
  const invalidPath = await selectSharePath(env.BUCKET, request, metadata);
  if (invalidPath) return invalidPath;

  const url = new URL(request.url);
  const wantsDownload = url.searchParams.get("download") === "1";
  const wantsRaw = url.searchParams.get("raw") === "1";
  // Counters are fixed-width so these conditional writes never change the
  // accounted byte length. Fail closed on conflicts for limited downloads.
  if (metadata.track && (!wantsRaw || wantsDownload || metadata.limit)) {
    const key = SHARES_PREFIX + token + ".json";
    const latest = await env.BUCKET.get(key);
    if (!latest) return new Response(null, { status: 404 });
    const data = await latest.json<ShareMeta>();
    if (
      data.key !== originalKey ||
      data.extractCode !== metadata.extractCode ||
      data.limit !== metadata.limit ||
      data.track !== metadata.track
    )
      return new Response(null, { status: 409 });
    const field = wantsDownload || wantsRaw ? "downloads" : "views";
    if (field === "downloads" && data.limit && Number(data.downloads) >= data.limit)
      return new Response("Download limit reached", { status: 410 });
    data[field] = String(Number(data[field]) + 1).padStart(15, "0");
    const saved = await env.BUCKET.put(key, JSON.stringify(data), {
      onlyIf: { etagMatches: latest.etag },
      httpMetadata: { contentType: "application/json" },
    });
    if (!saved) return new Response("Retry later", { status: 409 });
  }
  const name = metadata.key.split("/").pop() || "download";
  const downloadHref = actionHref(request, token, { download: "1" });

  if (metadata.isDir) {
    if (!wantsDownload && !wantsRaw) {
      return renderLandingPage({
        theme: metadata,
        lang: acceptLanguage(request),
        name,
        isDir: true,
        contentType: "application/x-directory",
        size: null,
        createdAt: metadata.createdAt ?? null,
        downloadHref,
        previewHref: "",
        navigation: shareNavigation(request, token),
        directory: await directoryEntries(env.BUCKET, request, token, metadata.key),
      });
    }
    const stream = await buildZipStream(env.BUCKET, [metadata.key], {
      stripPrefix: metadata.key,
    });
    const headers = new Headers();
    headers.set("Content-Type", "application/zip");
    headers.set("Cache-Control", "no-store");
    applyShareHardening(headers);
    headers.set(
      "Content-Disposition",
      contentDisposition(`${name}.zip`, "attachment", "download.zip")
    );
    return new Response(stream, { headers });
  }

  if (!wantsDownload && !wantsRaw) {
    const head = await env.BUCKET.head(metadata.key);
    if (head === null) return new Response("File not found", { status: 404 });
    const contentType = head.httpMetadata?.contentType || "application/octet-stream";
    let textBody: string | null = null;
    let textTruncated = false;
    if (!metadata.limit && isPlainText(contentType)) {
      if (head.size <= TEXT_PREVIEW_MAX_BYTES) {
        const full = await env.BUCKET.get(metadata.key);
        if (full === null) return new Response("File not found", { status: 404 });
        textBody = await full.text();
      } else {
        const partial = await env.BUCKET.get(metadata.key, {
          range: { offset: 0, length: TEXT_PREVIEW_MAX_BYTES },
        });
        if (partial === null || !("text" in partial)) {
          return new Response("File not found", { status: 404 });
        }
        textBody = await partial.text();
        textTruncated = true;
      }
    }
    return renderLandingPage({
      theme: metadata,
      lang: acceptLanguage(request),
      name,
      isDir: false,
      contentType,
      size: head.size,
      createdAt: metadata.createdAt ?? null,
      downloadHref,
      previewHref: metadata.limit ? "" : actionHref(request, token, { raw: "1" }),
      textBody,
      textTruncated,
      navigation: folderShare ? shareNavigation(request, token) : undefined,
    });
  }

  const object = await env.BUCKET.get(metadata.key, {
    range: request.headers,
  });
  if (object === null || !("body" in object)) {
    return new Response("File not found", { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Cache-Control", "no-store");
  applyShareHardening(headers);

  const contentType = withUtf8Charset(
    object.httpMetadata?.contentType || "application/octet-stream"
  );
  headers.set("Content-Type", contentType);
  // ?download=1 固定 attachment 直链下载；?raw=1 内联给落地页预览，
  // 非预览安全类型回退 attachment（octet-stream 等浏览器也不会内联渲染）
  const disposition =
    wantsDownload || !inlineContentType(contentType) ? "attachment" : "inline";
  // 与 /api/download、/api/archive 同一 helper：ASCII filename= 回退 + filename*（老版 curl -OJ 不再存成 token）
  headers.set("Content-Disposition", contentDisposition(name, disposition, "download"));

  // Range 支持（视频拖动/断点续传）：R2 返回部分对象时给出 206 与正确的
  // Content-Range/Content-Length，覆盖 writeHttpMetadata 写入的全量 Content-Length。
  const rangeRequested = request.headers.has("Range") && object.range !== undefined;
  let status = 200;
  if (rangeRequested) {
    const { rangeOffset, rangeEnd } = calcContentRange(object);
    headers.set("Content-Range", `bytes ${rangeOffset}-${rangeEnd}/${object.size}`);
    headers.set("Content-Length", String(rangeEnd - rangeOffset + 1));
    status = 206;
  }

  return new Response(object.body, { status, headers });
};

export const onRequestHead: Handler<ShareEnv> = async (context) => {
  const { request, env, params } = context;
  const token = tokenFromParams(params);
  if (token && externalToken.test(token)) return externalShare(request, env, token);
  if (!token) return new Response(null, { status: 404 });
  const target = sharePath(token);

  const metadata = await loadMeta(env.BUCKET, token);
  if (metadata === null || !metadata.key) return new Response(null, { status: 404 });
  if (
    metadata.expiresAt &&
    new Date(metadata.expiresAt).getTime() <= Date.now()
  ) {
    return new Response(null, { status: 410 });
  }
  if (await gateExtractCode(request, metadata, target)) {
    return new Response(null, { status: 403 });
  }

  const invalidPath = await selectSharePath(env.BUCKET, request, metadata);
  if (invalidPath) return new Response(null, { status: invalidPath.status });

  const url = new URL(request.url);
  const wantsDownload = url.searchParams.get("download") === "1";
  const wantsRaw = url.searchParams.get("raw") === "1";

  // HEAD 与 GET 语义对齐：默认落地页 text/html；?download=1 / ?raw=1 才是 zip/文件本体
  if (!wantsDownload && !wantsRaw) {
    return new Response(null, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  // 目录分享下载的是 zip 流，无固定长度
  if (metadata.isDir) {
    return new Response(null, {
      headers: {
        "Content-Type": "application/zip",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const object = await env.BUCKET.head(metadata.key);
  if (object === null) return new Response(null, { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set(
    "Content-Type",
    withUtf8Charset(object.httpMetadata?.contentType || "application/octet-stream")
  );
  headers.set("Cache-Control", "no-store");
  applyShareHardening(headers);
  return new Response(null, { headers });
};
