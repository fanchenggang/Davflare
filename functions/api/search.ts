import { listMetadata } from "./_scope";
import { permits } from "../../shared/keyPolicy";
import type { Handler } from "../../worker/http";
import { canQueryIndex, afterKey, searchIndex } from "../_fileIndex";
import { indexed, storageContext } from "../_storage";
import {
  authorizeApiKey, verifyBasicAuth, isInternalKey,
  textResponse,
} from "./_apikey";

interface SearchEnv {
  BUCKET: R2Bucket;
  FILE_INDEX?: D1Database;
  FILE_INDEX_HOST?: string;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
}

export const onRequestGet: Handler<SearchEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;

  const auth = verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD)
    ? undefined : await authorizeApiKey(request, env.BUCKET, "policy-aware", env.WEBDAV_USERNAME);
  if (auth instanceof Response) return auth;
  if (!permits(auth?.policy, "read")) return textResponse("Read permission required", 403);
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();
  const requestedLimit = Number(url.searchParams.get("limit") || "100");
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(requestedLimit, 1), 500)
    : 100;

  if (!query) {
    return new Response(JSON.stringify({ items: [], hasMore: false, nextCursor: undefined }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const lower = query.toLowerCase();
  // 可选 prefix：只在这个目录子树里扫（文档站图片兜底搜索用，#153），也比全盘扫便宜得多
  const prefixRaw = (url.searchParams.get("prefix") || "").replace(/^\/+/, "");
  // 内部目录不可搜：以前是退回全盘扫描，现在直接返回空（#158）
  if (prefixRaw.startsWith("_$flaredrive$")) {
    return new Response(JSON.stringify({ items: [], hasMore: false, nextCursor: undefined }), {
      headers: { "Content-Type": "application/json" },
    });
  }
  const prefix = prefixRaw || undefined;
  // match=name：只要文件名（不含目录）与 q 完全相同（不区分大小写）的结果。
  // 文档站图片兜底用它，常见文件名的子串命中不会把真正的结果挤出 limit（#147）。
  const exactName = url.searchParams.get("match") === "name";
  const items: Array<Record<string, unknown>> = [];
  let cursor: string | undefined = url.searchParams.get("cursor") || undefined;
  // Scoped keys must enumerate only their grants, including pagination cursors.
  // D1 holds the full drive and remains reserved for unrestricted searches.
  let startAfter = auth?.policy ? undefined : afterKey(cursor);
  if (!auth?.policy && canQueryIndex(env, request) && (!cursor || startAfter !== undefined)) {
    const result = await indexed(env, index => searchIndex(index, lower, exactName, prefixRaw, startAfter ?? "", Math.ceil(limit)));
    if (result) return Response.json(result);
  }
  if (startAfter !== undefined) cursor = undefined;
  let nextCursor: string | undefined;
  let hasMore = false;
  let done = false;

  // 固定小步长扫描：凑满 limit 后继续扫完当前页，保证同页命中不丢；
  // 只有 R2 页还有后续（truncated）时才给 cursor 翻页。最后一页可能返回略多于 limit 条。
  const SCAN_PAGE = 100;

  // Opt-in scan budget keeps existing exact-name and API clients compatible.
  let pages = url.searchParams.get("paged") === "1" ? 5 : Infinity;
  while (!done) {
    const listing = startAfter === undefined
      ? await listMetadata(env.BUCKET, auth?.policy, prefix ?? "", SCAN_PAGE, cursor)
      : await env.BUCKET.list({
          startAfter, prefix, limit: SCAN_PAGE,
          include: ["httpMetadata", "customMetadata"],
        });
    startAfter = undefined;
    for (const object of listing.objects) {
      if (isInternalKey(object.key) || !permits(auth?.policy, "read", object.key)) continue;
      const keyLower = object.key.toLowerCase();
      if (exactName) {
        if (keyLower.slice(keyLower.lastIndexOf("/") + 1) !== lower) continue;
      } else if (!keyLower.includes(lower)) continue;

      items.push({
        key: object.key,
        size: object.size,
        uploaded: object.uploaded.toISOString(),
        contentType: object.httpMetadata?.contentType || "",
        thumbnail: auth?.policy?.confirm ? "" : object.customMetadata?.thumbnail || "",
      });
    }

    if (--pages === 0 || items.length >= limit) {
      if (listing.truncated) {
        hasMore = true;
        nextCursor = listing.cursor;
      }
      done = true;
      break;
    }
    if (!listing.truncated) {
      done = true;
    } else {
      cursor = listing.cursor;
    }
  }

  return new Response(JSON.stringify({ items, hasMore, nextCursor }), {
    headers: { "Content-Type": "application/json" },
  });
};
