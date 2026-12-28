// 文档站：Markdown 只在浏览器里渲染（markdown-it，html:false，保留它默认的危险链接拦截），
// Pages Functions 只负责分批写入（functions/sitePublish.ts 的 kind:"docs"）。
//
// 流程：读 .md → 解析一次 token（顺便收集图片引用与标题）→ 在网盘里找被引用的栅格图片 →
// 服务端分配页面/图片文件名 → 用同一份 token 渲染成 html（渲染规则从 env 取解析结果）。
import type { MarkdownIt as MarkdownItType, StateInline, Token } from "markdown-it";
import pLimit from "p-limit";

import {
  docsScopeOf,
  isInDocsScope,
  rasterExtension,
  renderDocsIndex,
  renderDocsPage,
  shortenFileName,
  type DocsNavItem,
  pageLabel,
  type PageLang,
} from "../../functions/sitePages";

export { docsScopeOf, isInDocsScope };
import { FileItem } from "./types";

export type DocsMarkdown = MarkdownItType;

/** 被引用的图片：md 是 ![](相对路径)，wiki 是 Obsidian 的 ![[x.png]]。 */
export type ImageRefKind = "md" | "wiki";

export interface ParsedDoc {
  key: string;
  name: string;
  size: number;
  dir: string;
  title: string;
  tokens: Token[];
  refs: Array<{ kind: ImageRefKind; target: string }>;
}

/** 渲染时从 env 读的解析结果。 */
export interface DocsRenderEnv {
  docKey: string;
  docDir: string;
  /** refId(kind, docDir, target) → assets/ 下的相对路径；没有映射就保留原文 */
  images: Map<string, string>;
  /** md key → 页面文件名 */
  pages: Map<string, string>;
  /** wikilink 目标（小写、不带 .md 的文件名）→ md key */
  wikiTargets: Map<string, string>;
}

export function isMarkdownName(name: string): boolean {
  return /\.(md|markdown)$/i.test(name);
}

export function dirOfKey(key: string): string {
  const index = key.lastIndexOf("/");
  return index < 0 ? "" : key.slice(0, index);
}

function stemOf(name: string): string {
  return name.replace(/\.(md|markdown)$/i, "");
}

export function refId(kind: ImageRefKind, docDir: string, target: string): string {
  return `${kind}\u0000${docDir}\u0000${target}`;
}

/** 外链或带协议的地址（http:、data:、//host）：不当作网盘相对路径。 */
export function isExternalUrl(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//");
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** 相对 base 目录解析路径；越过网盘根目录或为空时返回 null。以 / 开头的路径从网盘根算起。 */
export function resolveRelativeKey(baseDir: string, path: string): string | null {
  const clean = path.split(/[?#]/)[0];
  if (!clean || clean.includes("\\") || /[\u0000-\u001f]/.test(clean)) return null;
  const parts = clean.startsWith("/") ? [] : baseDir.split("/").filter(Boolean);
  for (const segment of clean.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return null;
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  if (!parts.length) return null;
  const key = parts.join("/");
  return key.includes("_$flaredrive$") ? null : key;
}

/**
 * 路径是否明确指到网盘根目录之外或内部目录（`../` 越过根、`_$flaredrive$`）：
 * 这类引用不是「没找到」，而是「在所选文件夹之外」（#158）。
 */
export function escapesDrive(baseDir: string, path: string): boolean {
  const clean = path.split(/[?#]/)[0];
  if (!clean) return false;
  if (clean.includes("_$flaredrive$")) return true;
  let depth = clean.startsWith("/") ? 0 : baseDir.split("/").filter(Boolean).length;
  for (const segment of clean.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (depth === 0) return true;
      depth -= 1;
    } else {
      depth += 1;
    }
  }
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function assetHref(rel: string): string {
  return rel.split("/").map(encodeURIComponent).join("/");
}

// ---------------------------------------------------------------- markdown-it 配置

function obsidianEmbedRule(state: StateInline, silent: boolean): boolean {
  const { src, pos } = state;
  if (src.charCodeAt(pos) !== 0x21 /* ! */ || !src.startsWith("[[", pos + 1)) return false;
  const end = src.indexOf("]]", pos + 3);
  if (end < 0) return false;
  const inner = src.slice(pos + 3, end);
  if (!inner.trim() || /[\n[\]]/.test(inner)) return false;
  if (!silent) {
    const [target, ...rest] = inner.split("|");
    const token = state.push("obsidian_embed", "img", 0);
    token.meta = { target: target.trim(), option: rest.join("|").trim(), raw: src.slice(pos, end + 2) };
  }
  state.pos = end + 2;
  return true;
}

function wikilinkRule(state: StateInline, silent: boolean): boolean {
  const { src, pos } = state;
  if (!src.startsWith("[[", pos)) return false;
  const end = src.indexOf("]]", pos + 2);
  if (end < 0) return false;
  const inner = src.slice(pos + 2, end);
  if (!inner.trim() || /[\n[\]]/.test(inner)) return false;
  if (!silent) {
    const [targetPart, ...aliasParts] = inner.split("|");
    const hashIndex = targetPart.indexOf("#");
    const target = (hashIndex >= 0 ? targetPart.slice(0, hashIndex) : targetPart).trim();
    const token = state.push("wikilink", "a", 0);
    token.meta = {
      target,
      alias: aliasParts.join("|").trim(),
      raw: src.slice(pos, end + 2),
    };
  }
  state.pos = end + 2;
  return true;
}

function wikiKey(name: string): string {
  return stemOf(name.split("/").pop() || name).trim().toLowerCase();
}

/** 用给定的 MarkdownIt 构造器建实例（测试可直接传入），html:false + 默认 validateLink。 */
export function createDocsMarkdown(MarkdownIt: new (options?: object) => MarkdownItType): DocsMarkdown {
  const md = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: false });
  md.inline.ruler.before("image", "obsidian_embed", obsidianEmbedRule);
  md.inline.ruler.before("link", "wikilink", wikilinkRule);

  const defaultImage = md.renderer.rules.image!;
  md.renderer.rules.image = (tokens, idx, options, env: DocsRenderEnv, self) => {
    const token = tokens[idx];
    const src = token.attrGet("src") || "";
    if (isExternalUrl(src)) return defaultImage(tokens, idx, options, env, self);
    const target = md.normalizeLinkText(src);
    const rel = env?.images?.get(refId("md", env.docDir, target));
    if (rel) {
      // 只在这次渲染里替换 src，渲染完还原：同一份 token 可以重复渲染（重试发布）
      token.attrSet("src", assetHref(rel));
      try {
        return defaultImage(tokens, idx, options, env, self);
      } finally {
        token.attrSet("src", src);
      }
    }
    // 找不到（或不是栅格图片）：保留原文
    return escapeHtml(`![${token.content}](${target})`);
  };

  md.renderer.rules.obsidian_embed = (tokens, idx, _options, env: DocsRenderEnv) => {
    const meta = tokens[idx].meta as { target: string; option: string; raw: string };
    const rel = env?.images?.get(refId("wiki", env.docDir, meta.target));
    if (!rel) return escapeHtml(meta.raw);
    const alt = (meta.target.split("/").pop() || meta.target).replace(/\.[^.]+$/, "");
    const width = /^(\d{1,4})(x\d{1,4})?$/.exec(meta.option)?.[1];
    const widthAttr = width ? ` width="${width}"` : "";
    return `<img src="${escapeHtml(assetHref(rel))}" alt="${escapeHtml(alt)}"${widthAttr}>`;
  };

  md.renderer.rules.wikilink = (tokens, idx, _options, env: DocsRenderEnv) => {
    const meta = tokens[idx].meta as { target: string; alias: string; raw: string };
    const docKey = env?.wikiTargets?.get(wikiKey(meta.target));
    const page = docKey ? env.pages.get(docKey) : undefined;
    if (!page) return escapeHtml(meta.raw);
    const label = meta.alias || meta.target;
    return `<a href="${escapeHtml(encodeURIComponent(page))}">${escapeHtml(label)}</a>`;
  };

  const defaultLinkOpen =
    md.renderer.rules.link_open ??
    ((tokens: Token[], idx: number, options: object, _env: unknown, self: { renderToken: (t: Token[], i: number, o: object) => string }) =>
      self.renderToken(tokens, idx, options));
  md.renderer.rules.link_open = (tokens, idx, options, env: DocsRenderEnv, self) => {
    const token = tokens[idx];
    const href = token.attrGet("href") || "";
    const target = markdownLinkTarget(href, env);
    if (target === null) return defaultLinkOpen(tokens, idx, options, env, self);
    // 指向没发布的笔记：站点里没有这一页，只留链接文字（和没命中的 [[wikilink]] 一样不生成死链）
    if (!target) return "";
    token.attrSet("href", target);
    try {
      return defaultLinkOpen(tokens, idx, options, env, self);
    } finally {
      token.attrSet("href", href);
    }
  };
  const defaultLinkClose =
    md.renderer.rules.link_close ??
    ((tokens: Token[], idx: number, options: object, _env: unknown, self: { renderToken: (t: Token[], i: number, o: object) => string }) =>
      self.renderToken(tokens, idx, options));
  md.renderer.rules.link_close = (tokens, idx, options, env: DocsRenderEnv, self) => {
    // Markdown 链接不嵌套：往前最近的 link_open 就是配对的那个
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (tokens[i].type !== "link_open") continue;
      if (markdownLinkTarget(tokens[i].attrGet("href") || "", env) === "") return "";
      break;
    }
    return defaultLinkClose(tokens, idx, options, env, self);
  };
  return md;
}

/**
 * 相对的 .md 链接改写成什么：
 * - null：不是站内 md 链接（外链、锚点、非 md 文件），照常渲染；
 * - ""：md 链接，但目标不在这次发布里 → 只留文字；
 * - 其它：改写后的 href（目标页面 + 原锚点）。
 */
function markdownLinkTarget(href: string, env: DocsRenderEnv | undefined): string | null {
  if (!env?.pages || !href || isExternalUrl(href) || href.startsWith("#")) return null;
  const hashIndex = href.indexOf("#");
  const pathPart = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const hash = hashIndex >= 0 ? href.slice(hashIndex) : "";
  const decoded = safeDecode(pathPart);
  if (!isMarkdownName(decoded.split("?")[0])) return null;
  const key = resolveRelativeKey(env.docDir, decoded);
  const page = key ? env.pages.get(key) : undefined;
  return page ? `${encodeURIComponent(page)}${hash}` : "";
}

let markdownPromise: Promise<DocsMarkdown> | null = null;

/** 按需加载 markdown-it（单独分包，不进首屏）。 */
export function loadDocsMarkdown(): Promise<DocsMarkdown> {
  markdownPromise ??= import("markdown-it").then((module) => createDocsMarkdown(module.default));
  return markdownPromise;
}

// ---------------------------------------------------------------- 解析

function inlineText(token: Token): string {
  return (token.children ?? [])
    .map((child) => {
      if (child.type === "text" || child.type === "code_inline") return child.content;
      if (child.type === "softbreak" || child.type === "hardbreak") return " ";
      if (child.type === "image") return child.content;
      if (child.type === "wikilink") return (child.meta?.alias as string) || (child.meta?.target as string) || "";
      return "";
    })
    .join("")
    .trim();
}

export function parseDoc(md: DocsMarkdown, file: { key: string; name: string; size: number }, text: string): ParsedDoc {
  const dir = dirOfKey(file.key);
  const tokens = md.parse(text, {});
  let title = "";
  const refs: ParsedDoc["refs"] = [];
  const seen = new Set<string>();
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!title && token.type === "heading_open" && token.tag === "h1" && tokens[i + 1]?.type === "inline") {
      title = inlineText(tokens[i + 1]);
    }
    if (token.type !== "inline") continue;
    for (const child of token.children ?? []) {
      let ref: { kind: ImageRefKind; target: string } | null = null;
      if (child.type === "image") {
        const src = child.attrGet("src") || "";
        if (src && !isExternalUrl(src)) ref = { kind: "md", target: md.normalizeLinkText(src) };
      } else if (child.type === "obsidian_embed") {
        ref = { kind: "wiki", target: String(child.meta?.target ?? "") };
      }
      if (!ref || !ref.target) continue;
      const id = refId(ref.kind, dir, ref.target);
      if (seen.has(id)) continue;
      seen.add(id);
      refs.push(ref);
    }
  }
  return {
    key: file.key,
    name: file.name,
    size: file.size,
    dir,
    title: title.slice(0, 200) || stemOf(file.name),
    tokens,
    refs,
  };
}

export function sortDocs<T extends { name: string }>(docs: T[]): T[] {
  return [...docs].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

// ---------------------------------------------------------------- 找图片

/** Obsidian 常见附件目录名（相对笔记所在目录或其上级）。 */
export const ATTACHMENT_DIRS = ["attachments", "Attachments", "assets", "images", "img", "附件", "_resources"];
/** 每次发布最多用搜索兜底找几个文件名（搜索只扫发布范围的子树，但仍是逐个列举）。 */
export const DOCS_SEARCH_LOOKUPS = 20;

export interface DocsLookupIO {
  listDir: (dir: string) => Promise<FileItem[]>;
  /** 按文件名搜索；prefix 是「范围目录/」，只在这个子树里搜 */
  search?: (name: string, prefix: string) => Promise<FileItem[]>;
}

export interface ResolvedImages {
  /** refId → 网盘图片 key */
  byRef: Map<string, string>;
  /** 去重后的图片（按首次出现顺序） */
  images: FileItem[];
  /** 发布范围内没找到的栅格图片引用数（![[笔记]]、pdf、svg 等非栅格嵌入不计入） */
  missing: number;
  /** 路径指到发布范围之外、因此不会复制的图片引用数（#153） */
  outOfScope: number;
}

function ancestorsOf(dir: string): string[] {
  const parts = dir.split("/").filter(Boolean);
  const out: string[] = [];
  for (let i = parts.length; i >= 0; i -= 1) out.push(parts.slice(0, i).join("/"));
  return out;
}

/**
 * 在网盘里找被引用的栅格图片，只在发布范围（scope，默认取笔记的公共目录）里找（#153）：
 * - `../`、`/` 开头等解析到范围之外的路径不读、不复制，计入 outOfScope；
 * - ![[x.png]] 的上级目录 / 附件目录查找不越过范围；
 * - 搜索兜底只在范围子树里搜；范围是网盘根目录时不搜（否则等于全盘搜索）。
 */
export async function resolveDocImages(
  docs: ParsedDoc[],
  io: DocsLookupIO,
  scopeArg?: string
): Promise<ResolvedImages> {
  const scope = scopeArg ?? docsScopeOf(docs.map((doc) => doc.key));
  const inScope = (key: string | null): key is string => Boolean(key) && isInDocsScope(key as string, scope);
  // 笔记所在目录及其上级，截止到范围目录（范围是根目录时只有根目录本身）
  const scopedAncestors = (dir: string) =>
    ancestorsOf(dir).filter((ancestor) => (scope ? ancestor === scope || ancestor.startsWith(`${scope}/`) : ancestor === ""));
  // 引用并行查找，但同时发出的列目录 / 搜索请求最多 4 个
  const ioLimit = pLimit(4);
  const listings = new Map<string, Promise<FileItem[]>>();
  const list = (dir: string) => {
    let pending = listings.get(dir);
    if (!pending) {
      pending = ioLimit(() => io.listDir(dir)).catch(() => [] as FileItem[]);
      listings.set(dir, pending);
    }
    return pending;
  };
  const fileAt = async (key: string): Promise<FileItem | null> => {
    const listing = await list(dirOfKey(key));
    return listing.find((item) => !item.isDir && item.key === key) ?? null;
  };
  const hasSubdir = async (dir: string, name: string) =>
    (await list(dir)).some((item) => item.isDir && item.name === name);

  const searchCache = new Map<string, Promise<FileItem[]>>();
  let searches = 0;
  const searchByName = (name: string): Promise<FileItem[]> => {
    if (!io.search || !scope) return Promise.resolve([]);
    let pending = searchCache.get(name);
    if (!pending) {
      if (searches >= DOCS_SEARCH_LOOKUPS) return Promise.resolve([]);
      searches += 1;
      const search = io.search;
      pending = ioLimit(() => search(name, `${scope}/`)).catch(() => [] as FileItem[]);
      searchCache.set(name, pending);
    }
    return pending;
  };

  type RefResult = { kind: "skip" } | { kind: "out" } | { kind: "missing" } | { kind: "found"; item: FileItem };

  const resolveRef = async (doc: ParsedDoc, ref: ParsedDoc["refs"][number]): Promise<RefResult> => {
    // 非栅格嵌入（![[笔记]]、pdf、svg…）本来就不复制、保留原文，不算「没找到」
    if (!rasterExtension(ref.target)) return { kind: "skip" };
    let found: FileItem | null = null;
    if (ref.kind === "md") {
      const key = resolveRelativeKey(doc.dir, ref.target);
      // 越过网盘根目录的 ../ 或内部目录：同样是「所选文件夹之外」，不是「没找到」（#158）
      if ((key && !inScope(key)) || (!key && escapesDrive(doc.dir, ref.target))) return { kind: "out" };
      if (key) found = await fileAt(key);
    } else {
      const target = ref.target.replace(/^\/+/, "");
      const candidates: string[] = [];
      const relative = resolveRelativeKey(doc.dir, target);
      if (inScope(relative)) candidates.push(relative);
      for (const ancestor of scopedAncestors(doc.dir)) {
        const key = resolveRelativeKey(ancestor, target);
        if (inScope(key) && !candidates.includes(key)) candidates.push(key);
      }
      for (const key of candidates) {
        found = await fileAt(key);
        if (found) break;
      }
      if (!found && !target.includes("/")) {
        outer: for (const ancestor of scopedAncestors(doc.dir)) {
          for (const sub of ATTACHMENT_DIRS) {
            const key = ancestor ? `${ancestor}/${sub}/${target}` : `${sub}/${target}`;
            if (!inScope(key)) continue;
            if (!(await hasSubdir(ancestor, sub))) continue;
            found = await fileAt(key);
            if (found) break outer;
          }
        }
      }
      if (!found) {
        const base = target.split("/").pop() || target;
        const matches = (await searchByName(base)).filter(
          (item) =>
            !item.isDir &&
            item.name === base &&
            (target.includes("/") ? item.key.endsWith(`/${target}`) || item.key === target : true) &&
            inScope(item.key) &&
            !item.key.startsWith("sites/")
        );
        // 优先离笔记最近的（共同目录前缀最长），再按路径短，最后按 key 排，结果稳定
        const score = (key: string) => {
          const a = doc.dir.split("/");
          const b = key.split("/");
          let common = 0;
          while (common < a.length && common < b.length - 1 && a[common] === b[common]) common += 1;
          return common;
        };
        matches.sort(
          (x, y) =>
            score(y.key) - score(x.key) || x.key.length - y.key.length || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0)
        );
        found = matches[0] ?? null;
      }
      if (!found) {
        // 明确写了 ../ 或以 / 开头的路径：解析到发布范围之外（或越过网盘根目录、碰到内部目录）
        // 算「超出范围」而不是「缺失」，与 Markdown 图片的统计一致（#183）。
        // 只在没找到时判断：在范围内找到的照常发布。
        const explicitPath = ref.target.startsWith("/") || ref.target.split(/[?#]/)[0].split("/").includes("..");
        const key = resolveRelativeKey(doc.dir, ref.target);
        if (escapesDrive(doc.dir, ref.target) || (explicitPath && key && !inScope(key))) return { kind: "out" };
      }
    }
    return found && rasterExtension(found.name) && inScope(found.key) ? { kind: "found", item: found } : { kind: "missing" };
  };

  // 各引用并行查找（列目录、搜索都有缓存）：搜索兜底不再一个接一个地等（#147）。
  // 统计和图片顺序仍按笔记 / 引用的原始顺序汇总，结果与串行时一致。
  const pending = new Map<string, Promise<RefResult>>();
  const order: Array<{ id: string; result: Promise<RefResult> }> = [];
  for (const doc of docs) {
    for (const ref of doc.refs) {
      const id = refId(ref.kind, doc.dir, ref.target);
      if (pending.has(id)) continue;
      const result = resolveRef(doc, ref);
      pending.set(id, result);
      order.push({ id, result });
    }
  }

  const byRef = new Map<string, string>();
  const images = new Map<string, FileItem>();
  let missing = 0;
  let outOfScope = 0;
  for (const { id, result } of order) {
    const outcome = await result;
    if (outcome.kind === "out") outOfScope += 1;
    else if (outcome.kind === "missing") missing += 1;
    else if (outcome.kind === "found") {
      byRef.set(id, outcome.item.key);
      if (!images.has(outcome.item.key)) images.set(outcome.item.key, outcome.item);
    }
  }
  return { byRef, images: [...images.values()], missing, outOfScope };
}

// ---------------------------------------------------------------- 渲染

/** 页面文件名上限（与服务端 sanitizeSiteName 一致）；更长的文件名缩短而不是让整次发布失败（#153）。 */
export const DOCS_PAGE_NAME_MAX = 200;

export function desiredPageName(doc: { name: string }): string {
  const stem = stemOf(doc.name).trim() || "page";
  return shortenFileName(`${stem}.html`, DOCS_PAGE_NAME_MAX);
}

export function isPageNameShortened(doc: { name: string }): boolean {
  const stem = stemOf(doc.name).trim() || "page";
  return desiredPageName(doc) !== `${stem}.html`;
}

/** 图片复制到 assets/ 时文件名是否会被缩短（服务端同样按 DOCS_PAGE_NAME_MAX 截短，#158）。 */
export function isImageNameShortened(image: { name: string }): boolean {
  return shortenFileName(image.name, DOCS_PAGE_NAME_MAX) !== image.name;
}

export interface RenderedDocsSite {
  pages: Array<{ name: string; html: string }>;
  index: string;
}

/**
 * 用服务端分配好的文件名渲染整站。docs 需已按侧边栏顺序排好；
 * pageNames[i] 对应 docs[i]；imageRels 是 网盘图片 key → assets/ 相对路径。
 */
export function renderDocsSite(
  md: DocsMarkdown,
  options: {
    lang: PageLang;
    title: string;
    docs: ParsedDoc[];
    theme?: "default" | "ink";
    pageNames: string[];
    byRef: Map<string, string>;
    imageRels: Map<string, string>;
  }
): RenderedDocsSite {
  const pages = new Map<string, string>();
  const wikiTargets = new Map<string, string>();
  options.docs.forEach((doc, index) => {
    pages.set(doc.key, options.pageNames[index]);
    const wiki = wikiKey(doc.name);
    if (!wikiTargets.has(wiki)) wikiTargets.set(wiki, doc.key);
  });
  const nav: DocsNavItem[] = options.docs.map((doc, index) => ({
    href: options.pageNames[index],
    title: doc.title,
    file: doc.name,
  }));
  const incoming = new Map<string, Set<number>>();
  const edges: [number, number][] = [];
  options.docs.forEach((doc, from) => {
    for (const token of doc.tokens) for (const child of token.children ?? []) {
      if (child.type !== "wikilink") continue;
      const target = wikiTargets.get(wikiKey(child.meta.target));
      if (!target || target === doc.key) continue;
      const refs = incoming.get(target) ?? new Set<number>();
      if (!refs.has(from)) edges.push([from, options.docs.findIndex(d => d.key === target)]);
      refs.add(from);
      incoming.set(target, refs);
    }
  });
  const style = (html: string) => options.theme === "ink"
    ? html.replace("</head>", "<style>body{font-family:Georgia,serif;--brand:#468a81}.md{line-height:1.9}</style></head>")
    : html;
  const out: RenderedDocsSite["pages"] = [];
  options.docs.forEach((doc, index) => {
    const images = new Map<string, string>();
    for (const ref of doc.refs) {
      const id = refId(ref.kind, doc.dir, ref.target);
      const imageKey = options.byRef.get(id);
      const rel = imageKey ? options.imageRels.get(imageKey) : undefined;
      if (rel) images.set(id, rel);
    }
    const env: DocsRenderEnv = { docKey: doc.key, docDir: doc.dir, images, pages, wikiTargets };
    const refs = incoming.get(doc.key);
    const links = refs ? [...refs].map(i =>
      '<li><a href="' + escapeHtml(encodeURIComponent(nav[i].href)) + '">' + escapeHtml(nav[i].title) + '</a></li>').join("") : "";
    const bodyHtml = md.renderer.render(doc.tokens, md.options, env) +
      (links ? "<hr><h2>" + pageLabel(options.lang, "siteBacklinks") + "</h2><ul>" + links + "</ul>" : "");
    out.push({
      name: options.pageNames[index],
      html: style(renderDocsPage({
        lang: options.lang,
        siteTitle: options.title,
        pageTitle: doc.title,
        nav,
        current: options.pageNames[index],
        bodyHtml,
      })),
    });
  });
  let index = renderDocsIndex({ lang: options.lang, siteTitle: options.title, nav });
  // Keep dense libraries readable through the list and per-page backlinks.
  if (edges.length && nav.length <= 48) {
    const dots = nav.map((_,i)=>{
      const a=i*2*Math.PI/nav.length;
      return {x:160+128*Math.cos(a),y:160+128*Math.sin(a)};
    });
    const lines=edges.map(([a,b])=>`<line x1="${dots[a].x}" y1="${dots[a].y}" x2="${dots[b].x}" y2="${dots[b].y}" stroke="currentColor" opacity=".4"/>`).join("");
    const nodes=dots.map(({x,y},i)=>`<a href="${escapeHtml(encodeURIComponent(nav[i].href))}"><title>${escapeHtml(nav[i].title)}</title><circle cx="${x}" cy="${y}" r="7" fill="var(--brand)"/></a>`).join("");
    const label=pageLabel(options.lang, "siteGraph");
    const graph=`<details open><summary>${label}</summary><svg aria-label="${label}" viewBox="0 0 320 320" width="100%" height="300">${lines}${nodes}</svg></details>`;
    index=index.replace("</main>",()=>graph+"</main>");
  }
  return { pages: out, index: style(index) };
}
