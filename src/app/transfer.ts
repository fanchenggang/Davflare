import { relocateShortcuts, shortcutScope } from "./shortcuts";
import { getApiBase, getCredentials, authFetch } from "./auth";
import { DownloadRequest, FileItem } from "./types";
import { basename, encodeKey } from "./utils";
import { translate } from "./strings";
import { isMediaPreviewable, mimeType } from "./preview";
import { withPdfTitle } from "./pdfTitle";

import { WEBDAV_ENDPOINT } from "./uploadTransfer";

// 下载入队桥：TransferQueueProvider 挂载后注册 enqueueDownload 实现。
// 注册前（单测/极端兜底）download* 函数退回直连下载，行为与旧版一致。
let downloadDispatcher: ((request: DownloadRequest) => void) | null = null;

export function registerDownloadDispatcher(
  dispatcher: ((request: DownloadRequest) => void) | null
) {
  downloadDispatcher = dispatcher;
}

function enqueueOrRun(request: DownloadRequest, legacy: () => Promise<void>) {
  if (downloadDispatcher) {
    downloadDispatcher(request);
    return;
  }
  return legacy();
}

function decodeHrefSegment(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Object key from a PROPFIND href, whether relative (`/webdav/a/b`) or absolute. */
export function davHrefToKey(href: string): string {
  const raw = (href || "").trim();
  if (!raw) return "";

  let pathname = raw;
  try {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
      pathname = new URL(raw).pathname;
    }
  } catch {
    const fallback = raw.indexOf("/webdav/");
    if (fallback >= 0) pathname = raw.slice(fallback);
  }

  const marker = "/webdav/";
  const at = pathname.indexOf(marker);
  let rest: string;
  if (at >= 0) {
    rest = pathname.slice(at + marker.length);
  } else if (pathname === "/webdav") {
    rest = "";
  } else if (pathname.startsWith("/")) {
    rest = pathname.slice(1);
  } else {
    rest = pathname;
  }

  return rest.split("/").map(decodeHrefSegment).join("/").replace(/\/$/, "");
}

function firstTag(parent: Element, localName: string): Element | undefined {
  // 服务端返回带 d: 前缀的 DAV 元素；按 localName 匹配，兼容带前缀/默认/无命名空间。
  return parent.getElementsByTagNameNS("*", localName)[0];
}

type DirectoryRead = {
  owner: ReturnType<typeof getCredentials>;
  controller: AbortController;
  promise: Promise<FileItem[]>;
  readers: number;
};
const directories = new Map<string, DirectoryRead>();

// Share only in-flight requests for the same authenticated session. Each caller
// can abandon its own read without cancelling another view's request.
export async function fetchPath(path: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const key = JSON.stringify([getApiBase(), path]);
  const owner = getCredentials();
  let read = directories.get(key);
  if (!read || read.owner !== owner || read.controller.signal.aborted) {
    const controller = new AbortController();
    const next: DirectoryRead = { owner, controller, readers: 0,
      promise: readDirectory(path, controller.signal).finally(() => {
        if (directories.get(key) === next) directories.delete(key);
      }),
    };
    directories.set(key, next);
    read = next;
  }
  const current = read;
  current.readers++;
  if (!signal) return current.promise;
  return new Promise<FileItem[]>((resolve, reject) => {
    const abort = () => {
      if (--current.readers === 0) current.controller.abort();
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    current.promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

async function readDirectory(path: string, signal: AbortSignal) {
  const res = await authFetch(`${WEBDAV_ENDPOINT}${encodeKey(path)}`, {
    method: "PROPFIND",
    signal,
    headers: { Depth: "1" },
  });

  if (!res.ok) throw new Error("Failed to fetch");
  if (!res.headers.get("Content-Type")?.includes("application/xml"))
    throw new Error("Invalid response");

  const parser = new DOMParser();
  const text = await res.text();
  signal.throwIfAborted();
  const document = parser.parseFromString(text, "application/xml");
  const cwdKey = path.replace(/\/$/, "");
  const items: FileItem[] = [];

  for (const response of Array.from(document.getElementsByTagNameNS("*", "response"))) {
    const href = firstTag(response, "href")?.textContent ?? "";
    const key = davHrefToKey(href);
    if (!href) continue;
    if (key === cwdKey) continue;

    const contentType = firstTag(response, "getcontenttype")?.textContent || "";
    const size = firstTag(response, "getcontentlength")?.textContent;
    const lastModified = firstTag(response, "getlastmodified")?.textContent;
    const thumbnail =
      response.getElementsByTagNameNS("flaredrive", "thumbnail")[0]
        ?.textContent || undefined;
    const resourceType = firstTag(response, "resourcetype");
    const isDir =
      contentType === "application/x-directory" ||
      Boolean(resourceType?.getElementsByTagNameNS("*", "collection").length);

    items.push({
      key,
      name: basename(key),
      isDir,
      size: size ? Number(size) : 0,
      uploaded: lastModified || new Date().toUTCString(),
      contentType: contentType || (isDir ? "application/x-directory" : ""),
      thumbnail: thumbnail || undefined,
    });
  }
  return items;
}

export interface SearchResponse {
  items: FileItem[];
  hasMore: boolean;
  nextCursor?: string;
}

// 批量统计文件夹的直接子项数（惰性计数）：单次 POST /api/counts 拿回全部，
// 失败整体返回空（调用方保留占位文案）
export async function fetchFolderCounts(
  keys: string[]
): Promise<Record<string, number>> {
  if (!keys.length) return {};
  try {
    const res = await authFetch("/api/counts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths: keys.slice(0, 100) }),
    });
    if (!res.ok) return {};
    const data = (await res.json()) as { counts?: Record<string, number> };
    return data.counts ?? {};
  } catch {
    return {};
  }
}

export async function searchFiles(
  query: string,
  cursor?: string,
  limit = 100,
  prefix?: string,
  options?: { exactName?: boolean; signal?: AbortSignal }
): Promise<SearchResponse> {
  const params: Record<string, string> = { q: query, limit: String(limit) };
  if (cursor) params.cursor = cursor;
  if (prefix) params.prefix = prefix;
  if (options?.exactName) params.match = "name";
  if (options?.signal) params.paged = "1";
  const res = await authFetch(`/api/search?${new URLSearchParams(params)}`, {
    signal: options?.signal,
  });
  if (!res.ok) throw new Error("Search failed");
  const data = (await res.json()) as {
    items: Array<Record<string, any>>;
    hasMore: boolean;
    nextCursor?: string;
  };
  return {
    items: data.items.map((item) => ({
      key: item.key,
      name: basename(item.key),
      isDir: item.contentType === "application/x-directory",
      size: item.size,
      uploaded: item.uploaded,
      contentType: item.contentType || "",
      thumbnail: item.thumbnail || undefined,
    })),
    hasMore: data.hasMore,
    nextCursor: data.nextCursor,
  };
}

function isTextLikeType(type: string) {
  return (
    type.startsWith("text/") ||
    type === "application/json" ||
    type.endsWith("+json") ||
    type === "application/xml" ||
    type.endsWith("+xml") ||
    type.includes("javascript")
  );
}

/**
 * blob: URL 与网盘同源，新标签页里打开 text/html、image/svg+xml 等会带着网盘凭据
 * （localStorage）执行脚本；文件收集链接让匿名方也能往网盘里放文件。
 * 只有位图/音视频/PDF 原样打开，文本类一律按 text/plain 显示源码，其它类型直接下载。
 */
export function openableBlob(blob: Blob): Blob | null {
  const type = mimeType(blob.type);
  if (isMediaPreviewable({ contentType: type })) return blob;
  if (isTextLikeType(type)) return new Blob([blob], { type: "text/plain;charset=utf-8" });
  return null;
}

export async function openFile(key: string) {
  const res = await authFetch(`${WEBDAV_ENDPOINT}${encodeKey(key)}`);
  if (!res.ok) throw new Error(translate("openFileFailed"));
  const blob = await res.blob();
  const openable = openableBlob(blob);
  if (!openable) {
    saveBlob(blob, basename(key) || "download");
    return;
  }
  // 新标签页里的 PDF：写上文件名作为文档标题，标签页和阅读器标题栏不再显示 UUID（#149 附带问题）
  const shown =
    mimeType(openable.type) === "application/pdf" ? await withPdfTitle(openable, basename(key)) : openable;
  const url = URL.createObjectURL(shown);
  window.open(url, "_blank", "noopener,noreferrer");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadFile(key: string) {
  const name = basename(key) || "download";
  return enqueueOrRun(
    { name, downloadUrl: `${WEBDAV_ENDPOINT}${encodeKey(key)}` },
    () => legacyDownloadFile(key, name)
  );
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** 未注册队列时的直连下载（与入队后的 processDownloadTask 保存逻辑一致）。 */
async function legacyDownloadFile(key: string, name: string) {
  const res = await authFetch(`${WEBDAV_ENDPOINT}${encodeKey(key)}`);
  if (!res.ok) throw new Error(translate("downloadFailed"));
  saveBlob(await res.blob(), name);
}

/** zip 下载名：`<文件夹名>.zip`，网盘根（空键）为 `archive.zip`；与 GET /api/archive 命名一致。 */
export function archiveNameFor(folderKey: string): string {
  const name = basename(folderKey);
  return name ? `${name}.zip` : "archive.zip";
}

/**
 * POST /api/archive 多选打包。`base`（选中项所在文件夹）会让服务端把条目路径改为相对该文件夹；
 * 不传则条目为完整网盘路径（旧行为）。
 */
export async function downloadArchive(keys: string[], name = "archive.zip", base?: string) {
  return enqueueOrRun(
    {
      name,
      downloadUrl: "/api/archive",
      init: {
        method: "POST",
        body: JSON.stringify(base ? { keys, base } : { keys }),
      },
    },
    () => legacyDownloadArchive(keys, name, base)
  );
}

async function legacyDownloadArchive(keys: string[], name: string, base?: string) {
  const res = await authFetch("/api/archive", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(base ? { keys, base } : { keys }),
  });
  if (!res.ok) throw new Error((await res.text()) || translate("archiveFailed"));
  saveBlob(await res.blob(), name);
}

/** 单个文件夹下载：与 `GET /api/archive?path=` 一致——`<文件夹名>.zip`，条目相对该文件夹。 */
export async function downloadFolderArchive(folderKey: string) {
  const key = folderKey.replace(/\/+$/, "");
  return enqueueOrRun(
    {
      name: archiveNameFor(key),
      downloadUrl: `/api/archive?path=${encodeURIComponent(`${key}/`)}`,
    },
    () => legacyDownloadFolderArchive(key)
  );
}

async function legacyDownloadFolderArchive(key: string) {
  const res = await authFetch(`/api/archive?path=${encodeURIComponent(`${key}/`)}`);
  if (!res.ok) throw new Error((await res.text()) || translate("archiveFailed"));
  saveBlob(await res.blob(), archiveNameFor(key));
}

/**
 * 多选下载：选中全在当前文件夹 `cwd` 下时，zip 名为 `<cwd 名>.zip`（根目录为 archive.zip），
 * 条目相对 `cwd`；跨文件夹（如全局搜索结果）时退回完整路径 + archive.zip。
 */
export async function downloadSelectionArchive(keys: string[], cwd: string) {
  const base = cwd && keys.every((key) => key.startsWith(cwd)) ? cwd : "";
  return downloadArchive(keys, archiveNameFor(base), base || undefined);
}

export async function copyPaste(source: string, target: string, move = false, overwrite = true) {
  const owner = move ? getCredentials() : null;
  const ownerScope = owner ? shortcutScope(getApiBase(), owner.username) : null;
  const uploadUrl = `${WEBDAV_ENDPOINT}${encodeKey(source)}`;
  const destinationUrl = new URL(
    `${WEBDAV_ENDPOINT}${encodeKey(target)}`,
    getApiBase()
  );
  const response = await authFetch(uploadUrl, {
    method: move ? "MOVE" : "COPY",
    headers: { Destination: destinationUrl.href, ...(!overwrite ? { Overwrite: "F" } : {}) },
  });
  if (!response.ok) {
    throw new Error(move ? translate("moveFailed") : translate("copyFailed2"));
  }
  if (ownerScope) relocateShortcuts(ownerScope, source, target);
}

export async function createFolder(cwd: string, folderName: string) {
  const name = folderName.trim();
  if (!name) throw new Error(translate("folderNameRequired"));
  if (name.includes("/")) throw new Error(translate("folderNameNoSlash"));
  const folderKey = `${cwd}${name}`;
  const uploadUrl = `${WEBDAV_ENDPOINT}${encodeKey(folderKey)}`;
  const response = await authFetch(uploadUrl, { method: "MKCOL" });
  if (!response.ok) throw new Error(translate("createFolderFailed"));
}


export * from "./uploadTransfer";
