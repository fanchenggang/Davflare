import type { Handler } from "../../worker/http";
import { storageBucket, storageContext } from "../_storage";
import {
  ensureFolderMarkers,
  boundActionPolicy,
  isInternalKey,
  isSessionOrKeyAuthorized,
  sha256Hex,
  textResponse,
} from "./_apikey";

interface TrashEnv {
  BUCKET: R2Bucket;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
  /** 回收站保留天数，默认 30；设为 -1 关闭自动清理；0 表示全部视为过期 */
  TRASH_RETENTION_DAYS?: string;
}

const TRASH_PREFIX = "_$flaredrive$/trash/";
const PURGE_BATCH_MAX = 200;
const DELETE_LOCK_TTL_MS = 60 * 60 * 1000;

function retentionDaysFrom(env: TrashEnv): number {
  const raw = env.TRASH_RETENTION_DAYS;
  if (raw === undefined || raw === "") return 30;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 30;
}

function basename(key: string) {
  return key.replace(/\/$/, "").split("/").pop() ?? "";
}

async function listObjects(bucket: R2Bucket, prefix: string) {
  const objects: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const listing = await bucket.list({
      prefix,
      cursor,
      include: ["httpMetadata", "customMetadata"],
    });
    objects.push(...listing.objects);
    if (!listing.truncated) break;
    cursor = listing.cursor;
  } while (true);
  return objects;
}

function createTrashId() {
  const random =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(36).slice(2);
  return `${Date.now()}-${random}`;
}

// One pass over top-level markers. A folder with thousands of discarded files
// contributes one prefix, not thousands of metadata reads.
async function listTrashItems(bucket: R2Bucket, retention: number, query: URLSearchParams) {
  const paged = query.has("limit") || query.has("cursor");
  const limit = paged ? Number(query.get("limit") ?? 100) : 1000;
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) return textResponse("Invalid limit", 400);
  const cutoff = retention < 0 ? -Infinity : Date.now() - retention * 86400000;
  const items: Array<Record<string, unknown>> = [];
  let cursor = query.get("cursor") || undefined;
  let purged = 0;
  do {
    const page: R2Objects = await bucket.list({prefix: TRASH_PREFIX, delimiter: "/", cursor, limit});
    for (const object of page.objects) {
      const rest = object.key.slice(TRASH_PREFIX.length);
      if (!rest.endsWith(".json") || rest.includes("/")) continue;
      const data = await bucket.get(object.key);
      if (!data) continue;
      let meta: Record<string, unknown>;
      try { meta = await data.json(); } catch { continue; }
      const trashKey = rest.slice(0, -5);
      if (purged < PURGE_BATCH_MAX && Date.parse(String(meta?.deletedAt)) <= cutoff) {
        const children = await listObjects(bucket, TRASH_PREFIX + trashKey + "/");
        for (let index = 0; index < children.length; index += 100) {
          await bucket.delete(children.slice(index, index + 100).map(item => item.key));
        }
        await bucket.delete(object.key);
        purged++;
        continue;
      }
      if (!meta?.originalKey) continue;
      items.push({ trashKey, originalKey: meta.originalKey,
        name: meta.name || basename(String(meta.originalKey)), deletedAt: meta.deletedAt,
        size: Number(meta.size) || 0 });
    }
    const next = page.truncated ? page.cursor : undefined;
    if (next && next === cursor) throw Error("Trash cursor did not advance");
    cursor = next;
  } while (cursor && (!paged || !items.length));
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cursor) headers.set("X-Next-Cursor", cursor);
  return new Response(JSON.stringify(items), { headers });
}

export const onRequestGet: Handler<TrashEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await isSessionOrKeyAuthorized(
    request,
    env.BUCKET,
    env.WEBDAV_USERNAME,
    env.WEBDAV_PASSWORD
  ))) {
    return textResponse("Unauthorized", 401);
  }
  // A scoped listing must never purge expired items in another directory.
  return listTrashItems(env.BUCKET, boundActionPolicy(request) ? -1 : retentionDaysFrom(env), new URL(request.url).searchParams);
};

export const onRequestPost: Handler<TrashEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await isSessionOrKeyAuthorized(
    request,
    env.BUCKET,
    env.WEBDAV_USERNAME,
    env.WEBDAV_PASSWORD
  ))) {
    return textResponse("Unauthorized", 401);
  }

  const url = new URL(request.url);
  if (url.searchParams.get("action") === "restore") {
    return handleRestore(request, env);
  }
  return handleSoftDelete(request, env);
};

export const onRequestDelete: Handler<TrashEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await isSessionOrKeyAuthorized(
    request,
    env.BUCKET,
    env.WEBDAV_USERNAME,
    env.WEBDAV_PASSWORD
  ))) {
    return textResponse("Unauthorized", 401);
  }

  let body: { trashKeys?: string[]; all?: boolean };
  try {
    body = await request.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  if (body.all) {
    const objects = await listObjects(env.BUCKET, TRASH_PREFIX);
    for (const object of objects) {
      await env.BUCKET.delete(object.key);
    }
    return new Response(null, { status: 204 });
  }

  for (const trashKey of body.trashKeys || []) {
    const objects = await listObjects(
      env.BUCKET,
      `${TRASH_PREFIX}${trashKey}/`
    );
    for (const object of objects) {
      await env.BUCKET.delete(object.key);
    }
    await env.BUCKET.delete(`${TRASH_PREFIX}${trashKey}.json`);
  }
  return new Response(null, { status: 204 });
};

// 软删除核心：复制到回收站前缀再删原对象。供网页回收站与开放接口 /api/delete?soft=1 共用。
// 支持两类目录：带 0 字节 marker 的真实目录，以及只有前缀的虚拟目录（head 为空但后代存在）。
export async function softDeleteKeys(bucket: R2Bucket, keys: string[]) {
  const locks = storageBucket(bucket);
  const results: Array<{ key: string; id: string }> = [];
  for (const rawKey of keys) {
    const key = String(rawKey).replace(/\/$/, "");
    if (!key || isInternalKey(key)) continue;

    // 同一路径的读取、复制和删除只能由一个 Worker 执行。零字节锁独立于回收站，
    // 避免清空回收站时被删除，也无需占用配额或生成历史版本。
    const lockKey = `_$flaredrive$/trash-locks/${await sha256Hex(key)}`;
    const owner = createTrashId();
    const options = { customMetadata: { owner } };
    const claim = await locks.put(lockKey, null, {
      ...options,
      onlyIf: { etagDoesNotMatch: "*" },
    }) ?? await locks.put(lockKey, null, {
      ...options,
      // Worker 异常终止后允许接管过期锁。
      onlyIf: { uploadedBefore: new Date(Date.now() - DELETE_LOCK_TTL_MS) },
    });
    if (!claim) continue;
    try {
      const id = await softDeleteKey(bucket, key);
      if (id) results.push({ key, id });
    } finally {
      if ((await locks.head(lockKey))?.customMetadata?.owner === owner) {
        await locks.delete(lockKey);
      }
    }
  }
  return results;
}

async function softDeleteKey(bucket: R2Bucket, key: string) {
  const head = await bucket.head(key);
  const descendants = (await listObjects(bucket, `${key}/`)).filter(
    (object) => !object.key.startsWith("_$flaredrive$/")
  );
  // 虚拟目录：对象本体不存在，但有后代内容；两者皆无才是真不存在
  const virtualDir = head === null && descendants.length > 0;
  if (head === null && !virtualDir) return null;

  const id = createTrashId();
  const root = `${TRASH_PREFIX}${id}`;
  const items: Array<{
    source: string;
    target: string;
    httpMetadata?: R2Object["httpMetadata"];
    customMetadata?: R2Object["customMetadata"];
    size: number;
  }> = [];

  if (head !== null) {
    items.push({
      source: key,
      target: `${root}/${basename(key)}`,
      httpMetadata: head.httpMetadata,
      customMetadata: head.customMetadata,
      size: head.size,
    });
  }

  for (const object of descendants) {
    const relative = object.key.slice(`${key}/`.length);
    items.push({
      source: object.key,
      target: `${root}/${relative}`,
      httpMetadata: object.httpMetadata,
      customMetadata: object.customMetadata,
      size: object.size,
    });
  }

  let totalSize = 0;
  for (const item of items) {
    const source = await bucket.get(item.source);
    if (source === null) continue;
    await bucket.put(item.target, source.body, {
      httpMetadata: source.httpMetadata,
      customMetadata: source.customMetadata,
    });
    totalSize += source.size;
  }

  for (const item of items) {
    await bucket.delete(item.source);
  }

  await bucket.put(
    `${TRASH_PREFIX}${id}.json`,
    JSON.stringify({
      originalKey: key,
      name: basename(key),
      deletedAt: new Date().toISOString(),
      size: totalSize,
      // 虚拟目录没有可搬运的 marker，还原时需要补建
      virtualDir,
      items: items.map(({ source, target }) => ({
        source,
        target,
      })),
    }),
    { httpMetadata: { contentType: "application/json" } }
  );

  return id;
}

async function handleSoftDelete(request: Request, env: TrashEnv) {
  let body: { keys?: string[] };
  try {
    body = await request.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  const keys = body.keys || [];
  if (keys.length === 0) return new Response("Bad Request", { status: 400 });

  const results = await softDeleteKeys(env.BUCKET, keys);

  return new Response(JSON.stringify({ results }), {
    headers: { "Content-Type": "application/json" },
  });
}

async function handleRestore(request: Request, env: TrashEnv) {
  let body: { trashKeys?: string[] };
  try {
    body = await request.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  const results: Array<{
    trashKey: string;
    status: string;
    message?: string;
  }> = [];

  for (const trashKey of body.trashKeys || []) {
    const metadataKey = `${TRASH_PREFIX}${trashKey}.json`;
    const metadataObject = await env.BUCKET.get(metadataKey);
    if (metadataObject === null) {
      results.push({ trashKey, status: "error", message: "回收站项目不存在" });
      continue;
    }

    // 与 listTrashItems 一致：单个损坏的回收站元数据不应让整个请求 500。
    let metadata: {
      originalKey?: string;
      virtualDir?: boolean;
      items?: Array<{ source: string; target: string }>;
    };
    try {
      metadata = (await metadataObject.json()) as typeof metadata;
    } catch {
      results.push({ trashKey, status: "error", message: "回收站项目损坏" });
      continue;
    }
    if (!metadata.originalKey || !metadata.items) {
      results.push({ trashKey, status: "error", message: "回收站项目损坏" });
      continue;
    }

    if (await env.BUCKET.head(metadata.originalKey)) {
      results.push({
        trashKey,
        status: "conflict",
        message: `目标位置已存在：${metadata.originalKey}`,
      });
      continue;
    }

    for (const item of metadata.items) {
      const source = await env.BUCKET.get(item.target);
      if (source === null) continue;
      await env.BUCKET.put(item.source, source.body, {
        httpMetadata: source.httpMetadata,
        customMetadata: source.customMetadata,
      });
      await env.BUCKET.delete(item.target);
    }
    await env.BUCKET.delete(metadataKey);

    // 还原目录内容后，父级目录 marker 可能已随其他删除动作消失，逐级补建；
    // 虚拟目录本身没有可还原的 marker，也要补上。
    const originalKey = metadata.originalKey;
    const parent = originalKey.includes("/")
      ? originalKey.slice(0, originalKey.lastIndexOf("/"))
      : "";
    if (parent) await ensureFolderMarkers(env.BUCKET, parent, boundActionPolicy(request));
    if (
      metadata.virtualDir &&
      (await env.BUCKET.head(originalKey)) === null
    ) {
      await env.BUCKET.put(originalKey, new Uint8Array(), {
        httpMetadata: { contentType: "application/x-directory" },
        customMetadata: { resourcetype: "<collection />" },
      });
    }
    results.push({ trashKey, status: "restored" });
  }

  return new Response(JSON.stringify(results), {
    headers: { "Content-Type": "application/json" },
  });
}
