import { authFetch } from "./auth";
import { translate } from "./strings";
import type { LocaleId as Lang } from "../../shared/i18n/resolve.mjs";
import { getLocale } from "./strings";
import pLimit from "p-limit";
import {
  ALBUM_MAX_BYTES,
  ALBUM_MAX_IMAGES,
  DIR_MAX_BYTES,
  DIR_MAX_FILES,
  DOCS_MAX_BYTES,
  DOCS_MAX_FILES,
  BOOKSHELF_MAX_BYTES,
  BOOKSHELF_MAX_FILES,
  DOWNLOADS_MAX_BYTES,
  DOWNLOADS_MAX_FILES,
  PODCAST_FEED_NAME,
  PODCAST_MAX_BYTES,
  PODCAST_MAX_EPISODES,
  checkAlbumLimits,
  checkBookshelfLimits,
  checkDirLimits,
  checkDownloadsLimits,
  checkPodcastLimits,
  isBookshelfAssetName,
  isDownloadsAssetName,
  isDownloadsReadmeName,
  isMediaFileName,
  isRasterFileName,
  podcastPublicBase,
} from "../../functions/sitePages";
import {
  DocsLookupIO,
  DocsMarkdown,
  ParsedDoc,
  desiredPageName,
  docsScopeOf,
  isImageNameShortened,
  isPageNameShortened,
  isMarkdownName,
  loadDocsMarkdown,
  parseDoc,
  renderDocsSite,
  resolveDocImages,
  sortDocs,
} from "./docsSite";
import { fetchPath, searchFiles } from "./transfer";
import { WEBDAV_ENDPOINT } from "./uploadTransfer";
import { FileItem } from "./types";
import { encodeKey, humanReadableSize } from "./utils";

export {
  ALBUM_MAX_BYTES,
  ALBUM_MAX_IMAGES,
  BOOKSHELF_MAX_BYTES,
  BOOKSHELF_MAX_FILES,
  DIR_MAX_BYTES,
  DIR_MAX_FILES,
  DOCS_MAX_BYTES,
  DOCS_MAX_FILES,
  DOWNLOADS_MAX_BYTES,
  DOWNLOADS_MAX_FILES,
  PODCAST_FEED_NAME,
  PODCAST_MAX_BYTES,
  PODCAST_MAX_EPISODES,
  isBookshelfAssetName,
  isDownloadsAssetName,
  isDownloadsReadmeName,
  isMediaFileName,
  isRasterFileName,
};

export interface SiteStats {
  objects: number;
  size: number;
  cachedAt: string;
  truncated?: boolean;
}

export interface SiteInfo {
  slug: string;
  spa: boolean;
  /** True when an access password is set (hash never exposed). */
  passwordProtected?: boolean;
  /** Optional custom hostname served at domain root (e.g. blog.example.com). */
  hostname?: string | null;
  stats: SiteStats | null;
}

export interface SitesResponse {
  sitesHost: string | null;
  sites: SiteInfo[];
}

export async function listSites(withStats = false): Promise<SitesResponse> {
  const response = await authFetch(`/api/sites${withStats ? "?stats=1" : ""}`);
  if (!response.ok) throw new Error(translate("loadSitesFailed"));
  return response.json();
}

export interface SiteConfigPatch {
  spa?: boolean;
  /** Set a new access password; null or "" clears protection. */
  password?: string | null;
  /** Set custom hostname; null or "" clears it. */
  hostname?: string | null;
}

export async function updateSiteConfig(
  slug: string,
  patch: SiteConfigPatch
): Promise<{
  slug: string;
  spa: boolean;
  passwordProtected: boolean;
  hostname: string | null;
}> {
  const body: Record<string, unknown> = { slug };
  if (typeof patch.spa === "boolean") body.spa = patch.spa;
  if (Object.prototype.hasOwnProperty.call(patch, "password")) {
    body.password = patch.password;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "hostname")) {
    body.hostname = patch.hostname;
  }
  const response = await authFetch("/api/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error((await response.text()) || translate("siteConfigFailed"));
  }
  return response.json();
}

/** clear=true 只删文件（保留配置）；purge 连配置一起删，用于彻底移除站点 */
export async function deleteSite(slug: string, options?: { purge?: boolean }): Promise<number> {
  const params = new URLSearchParams({ slug });
  if (options?.purge) params.set("purge", "1");
  const response = await authFetch(`/api/sites?${params.toString()}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error((await response.text()) || translate("deleteSiteFailed"));
  }
  const data = (await response.json()) as { deleted?: number };
  return data.deleted ?? 0;
}

/** 发布时这次属于哪种站点：普通文件夹复制 / 相册 / 公开目录 / 文档站 */
export type SitePublishKind = "static" | "album" | "dir" | "docs" | "podcast" | "downloads" | "bookshelf";

export interface SiteSlugCheck {
  slug: string;
  exists: boolean;
  /** "static" | "album" | "dir" | "docs" | 未来的其它 kind；不存在时为 null */
  kind: string | null;
  /** 上次从哪个网盘文件夹发布（普通静态站 / 公开目录）；未知为 null */
  source: string | null;
}

/** 发布前查询地址是否已被占用（#151）。 */
export async function checkSiteSlug(slug: string): Promise<SiteSlugCheck> {
  const response = await authFetch(`/api/sites?check=${encodeURIComponent(slug)}`);
  if (!response.ok) throw new Error((await response.text()) || translate("loadSitesFailed"));
  return response.json();
}

function siteKindLabel(kind: string | null): string {
  if (kind === "static") return translate("siteKindStatic");
  if (kind === "album") return translate("siteKindAlbum");
  if (kind === "dir") return translate("siteKindDir");
  if (kind === "docs") return translate("siteKindDocs");
  if (kind === "podcast") return translate("siteKindPodcast");
  if (kind === "downloads") return translate("siteKindDownloads");
  if (kind === "bookshelf") return translate("siteKindBookshelf");
  return translate("siteKindUnknown");
}

/**
 * 占用检查结果 → 需要提示的文案；null 表示可以直接发布。
 * - 地址未占用：直接发布。
 * - 已有站点的类型不同：提示（会换掉首页 / 覆盖同名文件）。
 * - 同类型：相册、文档站的重新发布只替换自己上次发布的文件，不打扰；
 *   普通静态站、公开目录按源文件夹判断，同一文件夹重新发布不打扰，换了文件夹或来源未知（普通站）才提示。
 */
export function siteSlugConflictMessage(
  check: SiteSlugCheck,
  kind: SitePublishKind,
  source: string | null
): string | null {
  if (!check.exists) return null;
  if (check.kind !== kind) {
    return translate("siteSlugTakenKind", { slug: check.slug, kind: siteKindLabel(check.kind) });
  }
  if (kind === "album" || kind === "docs" || kind === "podcast" || kind === "downloads" || kind === "bookshelf") return null;
  if (check.source && source && check.source === source) return null;
  if (check.source && source && check.source !== source) {
    return translate("siteSlugTakenSource", { slug: check.slug, source: check.source });
  }
  if (kind === "static") return translate("siteSlugTakenStatic", { slug: check.slug });
  return null;
}

/** 站点访问地址；SITES_HOST 未配置时返回 null */
export function siteUrl(sitesHost: string | null, slug: string): string | null {
  if (!sitesHost) return null;
  return `${window.location.protocol}//${sitesHost}/${slug}/`;
}

/** Custom hostname URL at domain root; null when unset. */
export function siteHostnameUrl(hostname: string | null | undefined): string | null {
  const host = (hostname || "").trim().toLowerCase();
  if (!host) return null;
  return `${window.location.protocol}//${host}/`;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function isValidSiteSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

/** Turn a folder name into a default site slug (lowercase, dashes, max 63). */
export function suggestSiteSlug(folderName: string): string {
  const normalized = folderName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const started = normalized.replace(/^[^a-z0-9]+/, "");
  const clipped = (started || "site").slice(0, 63).replace(/-+$/, "");
  return clipped || "site";
}

export interface PublishSiteResult {
  slug: string;
  source: string;
  copied: number;
  sitesHost: string | null;
}

/** Copy a drive folder onto sites/{slug}/ (overwrite same names; SPA config kept). */
export async function publishSite(
  source: string,
  slug: string
): Promise<PublishSiteResult> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!isValidSiteSlug(normalizedSlug)) {
    throw new Error(translate("publishSiteBadSlug"));
  }
  const response = await authFetch("/api/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug: normalizedSlug, source }),
  });
  if (!response.ok) {
    throw new Error((await response.text()) || translate("publishSiteFailed"));
  }
  return response.json();
}

export interface PublishGeneratedResult {
  slug: string;
  kind: "nav" | "album" | "dir" | "docs" | "podcast" | "downloads" | "bookshelf";
  copied: number;
  sitesHost: string | null;
  count?: number;
  bytes?: number;
}

export interface NavPublishGroup {
  name: string;
  links: Array<{ title: string; href: string }>;
}

/** 书签数据生成导航页并写入 sites/{slug}/index.html（不拷贝网盘文件夹）。 */
export async function publishNavSite(
  slug: string,
  nav: { lang?: Lang; title?: string; groups: NavPublishGroup[] }
): Promise<PublishGeneratedResult> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!isValidSiteSlug(normalizedSlug)) {
    throw new Error(translate("publishSiteBadSlug"));
  }
  const response = await authFetch("/api/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug: normalizedSlug, nav }),
  });
  if (!response.ok) {
    throw new Error((await response.text()) || translate("publishSiteFailed"));
  }
  return response.json();
}

export function partitionRasterFiles(files: FileItem[]): {
  images: FileItem[];
  ignored: number;
} {
  const images: FileItem[] = [];
  let ignored = 0;
  for (const file of files) {
    if (!file || file.isDir || !isRasterFileName(file.name)) ignored += 1;
    else images.push(file);
  }
  return { images, ignored };
}

export function albumSelectionBytes(files: FileItem[]): number {
  return files.reduce((sum, file) => sum + (Number.isFinite(file.size) ? file.size : 0), 0);
}

/** 客户端预检。超限返回可展示的原因；通过返回 null。 */
export function albumPublishBlockReason(images: FileItem[]): string | null {
  const bytes = albumSelectionBytes(images);
  const verdict = checkAlbumLimits(images.length, bytes);
  if (verdict.ok) return null;
  if (verdict.error === "no album images") return translate("publishAlbumNoImages");
  if (verdict.error.startsWith("album image limit exceeded")) {
    return translate("publishAlbumTooMany", { count: images.length, max: ALBUM_MAX_IMAGES });
  }
  if (verdict.error.startsWith("album size limit exceeded")) {
    return translate("publishAlbumTooLarge", {
      size: humanReadableSize(bytes),
      max: humanReadableSize(ALBUM_MAX_BYTES),
    });
  }
  return translate("publishAlbumFailed");
}

/** 把选中的光栅图片复制进 sites/{slug}/ 并生成相册首页。 */
export async function publishAlbumSite(
  slug: string,
  files: string[],
  options?: { lang?: Lang; title?: string }
): Promise<PublishGeneratedResult> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!isValidSiteSlug(normalizedSlug)) {
    throw new Error(translate("publishSiteBadSlug"));
  }
  const response = await authFetch("/api/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: normalizedSlug,
      album: { lang: options?.lang, title: options?.title, files },
    }),
  });
  if (!response.ok) {
    const text = (await response.text()) || translate("publishAlbumFailed");
    throw new Error(text);
  }
  return response.json();
}
export function partitionMediaFiles(items: FileItem[]): { media: FileItem[]; ignored: number } {
  const media = items.filter((item) => !item.isDir && isMediaFileName(item.name));
  return { media, ignored: items.length - media.length };
}

export function podcastPublishBlockReason(media: FileItem[]): string | null {
  const bytes = albumSelectionBytes(media);
  const verdict = checkPodcastLimits(media.length, bytes);
  if (verdict.ok) return null;
  if (verdict.error === "no podcast media") return translate("publishPodcastNoMedia");
  if (verdict.error.startsWith("podcast episode limit exceeded")) {
    return translate("publishPodcastTooMany", { count: media.length, max: PODCAST_MAX_EPISODES });
  }
  if (verdict.error.startsWith("podcast size limit exceeded")) {
    return translate("publishPodcastTooLarge", {
      size: humanReadableSize(bytes),
      max: humanReadableSize(PODCAST_MAX_BYTES),
    });
  }
  return translate("publishPodcastFailed");
}

export interface PublishPodcastResult extends PublishGeneratedResult {
  feed?: string;
}

/** 把选中的音视频复制进 sites/{slug}/，生成 feed.xml + 播放页。 */
export async function publishPodcastSite(
  slug: string,
  files: string[],
  options?: { lang?: Lang; title?: string; description?: string }
): Promise<PublishPodcastResult> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!isValidSiteSlug(normalizedSlug)) {
    throw new Error(translate("publishSiteBadSlug"));
  }
  const response = await authFetch("/api/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: normalizedSlug,
      podcast: {
        lang: options?.lang,
        title: options?.title,
        description: options?.description,
        files,
      },
    }),
  });
  if (!response.ok) {
    const text = (await response.text()) || translate("publishPodcastFailed");
    throw new Error(text);
  }
  return response.json();
}

/** 播客 RSS 地址：https://<SITES_HOST>/{slug}/feed.xml */
export function podcastFeedUrl(sitesHost: string | null, slug: string): string | null {
  const base = podcastPublicBase(sitesHost, slug);
  return base ? `${base}/${PODCAST_FEED_NAME}` : null;
}

export function partitionDownloadsFiles(items: FileItem[]): {
  assets: FileItem[];
  readme: FileItem | null;
  ignored: number;
} {
  const assets: FileItem[] = [];
  let readme: FileItem | null = null;
  let ignored = 0;
  for (const item of items) {
    if (item.isDir) {
      ignored += 1;
      continue;
    }
    if (isDownloadsReadmeName(item.name)) {
      if (!readme) readme = item;
      else ignored += 1;
      continue;
    }
    if (isDownloadsAssetName(item.name)) assets.push(item);
    else ignored += 1;
  }
  return { assets, readme, ignored };
}

export function downloadsPublishBlockReason(assets: FileItem[]): string | null {
  const bytes = albumSelectionBytes(assets);
  const verdict = checkDownloadsLimits(assets.length, bytes);
  if (verdict.ok) return null;
  if (verdict.error === "no downloads assets") return translate("publishDownloadsNoAssets");
  if (verdict.error.startsWith("downloads file limit exceeded")) {
    return translate("publishDownloadsTooMany", { count: assets.length, max: DOWNLOADS_MAX_FILES });
  }
  if (verdict.error.startsWith("downloads size limit exceeded")) {
    return translate("publishDownloadsTooLarge", {
      size: humanReadableSize(bytes),
      max: humanReadableSize(DOWNLOADS_MAX_BYTES),
    });
  }
  return translate("publishDownloadsFailed");
}

/** 把选中安装包复制进 sites/{slug}/，生成带 SHA-256 的下载页；可选 README.md。 */
export async function publishDownloadsSite(
  slug: string,
  files: string[],
  options?: { lang?: Lang; title?: string; readmeKey?: string | null }
): Promise<PublishGeneratedResult> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!isValidSiteSlug(normalizedSlug)) {
    throw new Error(translate("publishSiteBadSlug"));
  }
  const response = await authFetch("/api/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: normalizedSlug,
      downloads: {
        lang: options?.lang,
        title: options?.title,
        files,
        readmeKey: options?.readmeKey || undefined,
      },
    }),
  });
  if (!response.ok) {
    const text = (await response.text()) || translate("publishDownloadsFailed");
    throw new Error(text);
  }
  return response.json();
}




export function partitionBookshelfFiles(items: FileItem[]): {
  assets: FileItem[];
  ignored: number;
} {
  const assets: FileItem[] = [];
  let ignored = 0;
  for (const item of items) {
    if (item.isDir) {
      ignored += 1;
      continue;
    }
    if (isBookshelfAssetName(item.name)) assets.push(item);
    else ignored += 1;
  }
  return { assets, ignored };
}

export function bookshelfPublishBlockReason(assets: FileItem[]): string | null {
  const bytes = albumSelectionBytes(assets);
  const verdict = checkBookshelfLimits(assets.length, bytes);
  if (verdict.ok) return null;
  if (verdict.error === "no bookshelf assets") return translate("publishBookshelfNoAssets");
  if (verdict.error.startsWith("bookshelf file limit exceeded")) {
    return translate("publishBookshelfTooMany", { count: assets.length, max: BOOKSHELF_MAX_FILES });
  }
  if (verdict.error.startsWith("bookshelf size limit exceeded")) {
    return translate("publishBookshelfTooLarge", {
      size: humanReadableSize(bytes),
      max: humanReadableSize(BOOKSHELF_MAX_BYTES),
    });
  }
  return translate("publishBookshelfFailed");
}

/** 把选中 PDF/EPUB 复制进 sites/{slug}/，生成书架页；有缩略图时复制为封面。 */
export async function publishBookshelfSite(
  slug: string,
  files: string[],
  options?: { lang?: Lang; title?: string }
): Promise<PublishGeneratedResult> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!isValidSiteSlug(normalizedSlug)) {
    throw new Error(translate("publishSiteBadSlug"));
  }
  const response = await authFetch("/api/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: normalizedSlug,
      bookshelf: {
        lang: options?.lang,
        title: options?.title,
        files,
      },
    }),
  });
  if (!response.ok) {
    const text = (await response.text()) || translate("publishBookshelfFailed");
    throw new Error(text);
  }
  return response.json();
}

/** 公开目录客户端分批大小：每批约 50 个文件，串行发送。 */
export const DIR_PUBLISH_BATCH = 50;

/** 文件夹当前层：只取文件，子文件夹单独计数（不发布）。 */
export function partitionDirListing(items: FileItem[]): { files: FileItem[]; subdirs: number } {
  const files: FileItem[] = [];
  let subdirs = 0;
  for (const item of items) {
    if (item.isDir) subdirs += 1;
    else files.push(item);
  }
  return { files, subdirs };
}

/** 客户端预检（服务端会再复核）。超限返回可展示的原因；通过返回 null。 */
export function dirPublishBlockReason(files: FileItem[]): string | null {
  const bytes = albumSelectionBytes(files);
  const verdict = checkDirLimits(files.length, bytes);
  if (verdict.ok) return null;
  if (verdict.error === "no files") return translate("publishDirEmpty");
  if (verdict.error.startsWith("file limit exceeded")) {
    return translate("publishDirTooMany", { count: files.length, max: DIR_MAX_FILES });
  }
  if (verdict.error.startsWith("size limit exceeded")) {
    return translate("publishDirTooLarge", {
      size: humanReadableSize(bytes),
      max: humanReadableSize(DIR_MAX_BYTES),
    });
  }
  return translate("publishDirFailed");
}

/** plan 成功之后的失败：sites/{slug}/ 可能已部分更新，需要提示「重新发布即可修复」。 */
export class SitePublishInterruptedError extends Error {
  readonly reason: string;
  constructor(reason: string, kind: "dir" | "docs" = "dir") {
    super(translate(kind === "docs" ? "publishDocsInterrupted" : "publishDirInterrupted", { reason }));
    this.name = "SitePublishInterruptedError";
    this.reason = reason;
  }
}

export type DirPublishProgress =
  | { phase: "plan" }
  | { phase: "copy"; done: number; total: number }
  | { phase: "finish"; done: number; total: number };

async function postSites(body: unknown): Promise<Response> {
  return authFetch("/api/sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/**
 * 把文件夹当前层文件分批复制进 sites/{slug}/ 并生成列表页：
 * plan（服务端列目录、复核上限、分配文件名）→ copy × N（每批 batchSize 个，串行）→ finish（写 index.html 与清单）。
 */
export async function publishDirSite(
  slug: string,
  source: string,
  options?: {
    lang?: Lang;
    title?: string;
    batchSize?: number;
    onProgress?: (progress: DirPublishProgress) => void;
  }
): Promise<PublishGeneratedResult> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!isValidSiteSlug(normalizedSlug)) {
    throw new Error(translate("publishSiteBadSlug"));
  }
  options?.onProgress?.({ phase: "plan" });
  const planResponse = await postSites({
    slug: normalizedSlug,
    dir: { phase: "plan", source, lang: options?.lang, title: options?.title },
  });
  if (!planResponse.ok) {
    throw new Error((await planResponse.text()) || translate("publishDirFailed"));
  }
  const plan = (await planResponse.json()) as {
    planId: string;
    files: string[];
    total: number;
  };
  const total = plan.files.length;
  const batchSize = Math.max(1, Math.min(options?.batchSize ?? DIR_PUBLISH_BATCH, 60));
  let done = 0;
  options?.onProgress?.({ phase: "copy", done, total });
  try {
    for (let start = 0; start < total; start += batchSize) {
      const files = plan.files.slice(start, start + batchSize);
      const response = await postSites({
        slug: normalizedSlug,
        dir: { phase: "copy", planId: plan.planId, files },
      });
      if (!response.ok) {
        throw new Error((await response.text()) || translate("publishDirFailed"));
      }
      done += files.length;
      options?.onProgress?.({ phase: "copy", done, total });
    }
    options?.onProgress?.({ phase: "finish", done, total });
    const finish = await postSites({
      slug: normalizedSlug,
      dir: { phase: "finish", planId: plan.planId },
    });
    if (!finish.ok) {
      throw new Error((await finish.text()) || translate("publishDirFailed"));
    }
    return (await finish.json()) as PublishGeneratedResult;
  } catch (error) {
    const reason = error instanceof Error && error.message ? error.message : translate("publishDirFailed");
    throw new SitePublishInterruptedError(reason);
  }
}

// ---------------------------------------------------------------- 文档站

export const DOCS_PUBLISH_BATCH = 50;
/** 每次 put 请求里 html 的总字节上限（远低于 Pages 100MB 请求体上限）。 */
export const DOCS_PUT_BATCH_BYTES = 4 * 1024 * 1024;

export function partitionMarkdownFiles(items: FileItem[]): { docs: FileItem[]; ignored: number } {
  const docs = items.filter((item) => !item.isDir && isMarkdownName(item.name));
  return { docs, ignored: items.length - docs.length };
}

function docsLimitReason(docs: number, images: number, bytes: number): string | null {
  if (docs <= 0) return translate("publishDocsEmpty");
  if (docs + images > DOCS_MAX_FILES) {
    return translate("publishDocsTooMany", {
      count: docs + images,
      docs,
      images,
      max: DOCS_MAX_FILES,
    });
  }
  if (bytes > DOCS_MAX_BYTES) {
    return translate("publishDocsTooLarge", {
      size: humanReadableSize(bytes),
      max: humanReadableSize(DOCS_MAX_BYTES),
    });
  }
  return null;
}

/** 读 Markdown 之前先按数量/大小挡一次，免得下载一大堆再报超限。 */
export function docsSourceBlockReason(docs: FileItem[]): string | null {
  return docsLimitReason(docs.length, 0, albumSelectionBytes(docs));
}

export interface DocsPrepared {
  md: DocsMarkdown;
  docs: ParsedDoc[];
  images: FileItem[];
  byRef: Map<string, string>;
  missing: number;
  /** 指到所选文件夹之外、不会公开的图片引用数（#153） */
  outOfScope: number;
  /** 文件名过长、页面名被缩短的笔记数（#153） */
  shortened: number;
  /** 文件名过长、复制到 assets/ 时会被缩短的图片数（#158） */
  shortenedImages: number;
  /**
   * 估算的发布字节数：按预计文件名试渲染一遍的 html（含每页的样式和目录）+ 首页 + 图片，
   * 和服务端复核的口径一致（以前只算 Markdown 原文，接近上限时会到 put 阶段才被拒，#147）。
   */
  bytes: number;
}

export function docsPublishBlockReason(prepared: Pick<DocsPrepared, "docs" | "images" | "bytes">): string | null {
  return docsLimitReason(prepared.docs.length, prepared.images.length, prepared.bytes);
}

export interface DocsPrepareIO extends DocsLookupIO {
  readText: (key: string) => Promise<string>;
}

async function readDriveText(key: string): Promise<string> {
  const response = await authFetch(`${WEBDAV_ENDPOINT}${encodeKey(key)}`);
  if (!response.ok) throw new Error(key.split("/").pop() || key);
  return response.text();
}

export const defaultDocsIO: DocsPrepareIO = {
  readText: readDriveText,
  listDir: (dir) => fetchPath(dir ? `${dir}/` : ""),
  search: async (name, prefix) => (await searchFiles(name, undefined, 50, prefix, { exactName: true })).items,
};

/** 读 Markdown、解析、在网盘里找被引用的栅格图片。 */
export async function prepareDocsPublish(
  files: FileItem[],
  io: DocsPrepareIO = defaultDocsIO
): Promise<DocsPrepared> {
  const md = await loadDocsMarkdown();
  const limit = pLimit(4);
  const parsed = await Promise.all(
    files.map((file) =>
      limit(async () => parseDoc(md, file, await io.readText(file.key)))
    )
  );
  const docs = sortDocs(parsed);
  // 发布范围 = 所选笔记的公共目录：图片只从这里（含子文件夹）复制，服务端用同一规则复核（#153）
  const resolved = await resolveDocImages(docs, io, docsScopeOf(files.map((file) => file.key)));
  const bytes = estimateDocsPublishBytes(md, docs, resolved.images, resolved.byRef);
  return {
    md,
    docs,
    images: resolved.images,
    byRef: resolved.byRef,
    missing: resolved.missing,
    outOfScope: resolved.outOfScope,
    shortened: docs.filter(isPageNameShortened).length,
    shortenedImages: resolved.images.filter(isImageNameShortened).length,
    bytes,
  };
}

/** 页面外壳里会随语言 / 站点标题变化的部分留出的余量（每页）。 */
const DOCS_PAGE_SLACK_BYTES = 512;

/**
 * 发布字节数估算：用预计的页面名 / assets 名把整站试渲染一遍，按 UTF-8 计 html 字节，再加图片大小。
 * 真正发布时服务端可能给重名的页面加 -2，标题、语言也可能不同，所以每页加一点余量。
 */
export function estimateDocsPublishBytes(
  md: DocsMarkdown,
  docs: ParsedDoc[],
  images: FileItem[],
  byRef: Map<string, string>
): number {
  const encoder = new TextEncoder();
  const site = renderDocsSite(md, {
    lang: getLocale(),
    title: translate("siteDocsHeading"),
    docs,
    pageNames: docs.map(desiredPageName),
    byRef,
    imageRels: new Map(images.map((image) => [image.key, `assets/${image.name}`])),
  });
  const htmlBytes =
    site.pages.reduce((sum, page) => sum + encoder.encode(page.html).length, 0) +
    encoder.encode(site.index).length;
  return htmlBytes + (docs.length + 1) * DOCS_PAGE_SLACK_BYTES + albumSelectionBytes(images);
}

export type DocsPublishProgress =
  | { phase: "plan" }
  | { phase: "upload"; done: number; total: number }
  | { phase: "finish"; done: number; total: number };

function chunkPages(pages: Array<{ name: string; html: string }>, maxItems: number) {
  const encoder = new TextEncoder();
  const batches: Array<Array<{ name: string; html: string }>> = [];
  let current: Array<{ name: string; html: string }> = [];
  let bytes = 0;
  for (const page of pages) {
    const size = encoder.encode(page.html).length;
    if (current.length && (current.length >= maxItems || bytes + size > DOCS_PUT_BATCH_BYTES)) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(page);
    bytes += size;
  }
  if (current.length) batches.push(current);
  return batches;
}

export async function publishDocsSite(
  slug: string,
  prepared: DocsPrepared,
  options?: {
    lang?: Lang;
    title?: string;
    batchSize?: number;
    theme?: "default" | "ink";
    onProgress?: (progress: DocsPublishProgress) => void;
  }
): Promise<PublishGeneratedResult> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!isValidSiteSlug(normalizedSlug)) {
    throw new Error(translate("publishSiteBadSlug"));
  }
  const reason = docsPublishBlockReason(prepared);
  if (reason) throw new Error(reason);
  const lang = options?.lang ?? getLocale();
  const title = (options?.title || "").trim() || translate("siteDocsHeading");
  options?.onProgress?.({ phase: "plan" });
  const planResponse = await postSites({
    slug: normalizedSlug,
    docs: {
      phase: "plan",
      pages: prepared.docs.map(desiredPageName),
      // 服务端由笔记源 key 推出发布范围，复核每张图片都在范围内（#153）
      sources: prepared.docs.map((doc) => doc.key),
      images: prepared.images.map((image) => image.key),
      lang,
      title,
    },
  });
  if (!planResponse.ok) {
    throw new Error((await planResponse.text()) || translate("publishDocsFailed"));
  }
  const plan = (await planResponse.json()) as { planId: string; pages: string[]; images: string[] };
  if (plan.pages.length !== prepared.docs.length || plan.images.length !== prepared.images.length) {
    throw new Error(translate("publishDocsFailed"));
  }
  const imageRels = new Map(prepared.images.map((image, index) => [image.key, plan.images[index]]));
  const site = renderDocsSite(prepared.md, {
    lang,
    title,
    docs: prepared.docs,
    theme: options?.theme,
    pageNames: plan.pages,
    byRef: prepared.byRef,
    imageRels,
  });
  const batchSize = Math.max(1, Math.min(options?.batchSize ?? DOCS_PUBLISH_BATCH, 60));
  const total = plan.images.length + site.pages.length + 1;
  let done = 0;
  options?.onProgress?.({ phase: "upload", done, total });
  const send = async (body: Record<string, unknown>) => {
    const response = await postSites({ slug: normalizedSlug, docs: { planId: plan.planId, ...body } });
    if (!response.ok) throw new Error((await response.text()) || translate("publishDocsFailed"));
    return response;
  };
  try {
    for (let start = 0; start < plan.images.length; start += batchSize) {
      const files = plan.images.slice(start, start + batchSize);
      await send({ phase: "copy", files });
      done += files.length;
      options?.onProgress?.({ phase: "upload", done, total });
    }
    // 首页最后上传：中途失败时旧首页还在，不会指向半套新页面
    for (const batch of [...chunkPages(site.pages, batchSize), [{ name: "index.html", html: site.index }]]) {
      await send({ phase: "put", pages: batch });
      done += batch.length;
      options?.onProgress?.({ phase: "upload", done, total });
    }
    options?.onProgress?.({ phase: "finish", done, total });
    const finish = await send({ phase: "finish" });
    return (await finish.json()) as PublishGeneratedResult;
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : translate("publishDocsFailed");
    throw new SitePublishInterruptedError(message, "docs");
  }
}
