import { emptyTrend, readTrend } from "../_shareTrend";
import type { Handler } from "../../worker/http";
import { storageContext } from "../_storage";
import {
  isCollectionObject,
  isInternalKey,
  isSessionOrKeyAuthorized,
  textResponse,
} from "./_apikey";

interface SharesEnv {
  BUCKET: R2Bucket;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
}

const SHARES_PREFIX = "_$flaredrive$/shares/";

function basename(key: string) {
  return key.replace(/\/$/, "").split("/").pop() ?? "";
}

async function readShares(
  bucket: R2Bucket,
  request: Request
): Promise<Array<Record<string, unknown>>> {
  const shares: Array<Record<string, unknown>> = [];
  let cursor: string | undefined;

  do {
    const listing = await bucket.list({
      prefix: SHARES_PREFIX,
      cursor,
    });
    for (const object of listing.objects) {
      if (!object.key.endsWith(".json")) continue;
      const data = await bucket.get(object.key);
      if (data === null) continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = (await data.json()) as Record<string, unknown>;
      } catch {
        // 单个损坏的分享元数据不应让整个列表 500，跳过即可。
        continue;
      }
      const token = object.key.slice(SHARES_PREFIX.length).replace(/\.json$/, "");
      const extractCode = typeof parsed.extractCode === "string" ? parsed.extractCode : "";
      shares.push({
        ...(parsed.accent || parsed.track
          ? {
              hideAttribution: parsed.hideAttribution,
              brand: parsed.brand,
              logo: parsed.logo,
              accent: parsed.accent,
              track: parsed.track,
              limit: parsed.limit,
              trend: parsed.track ? readTrend(parsed.trend) : undefined,
              views: Number(parsed.views),
              downloads: Number(parsed.downloads),
            }
          : {}),
        token,
        key: parsed.key,
        name: parsed.name || basename(String(parsed.key || "")),
        expiresAt: parsed.expiresAt || null,
        createdAt: parsed.createdAt,
        url: `${new URL(request.url).origin}/share/${token}`,
        extractCode: extractCode || null,
        hasExtractCode: Boolean(extractCode),
        isDir: Boolean(parsed.isDir),
      });
    }
    if (!listing.truncated) break;
    cursor = listing.cursor;
  } while (true);

  return shares;
}

export const onRequestGet: Handler<SharesEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (
    !(await isSessionOrKeyAuthorized(
      request,
      env.BUCKET,
      env.WEBDAV_USERNAME,
      env.WEBDAV_PASSWORD
    ))
  ) {
    return textResponse("Unauthorized", 401);
  }
  return new Response(JSON.stringify(await readShares(env.BUCKET, request)), {
    headers: { "Content-Type": "application/json" },
  });
};

export const onRequestPost: Handler<SharesEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (
    !(await isSessionOrKeyAuthorized(
      request,
      env.BUCKET,
      env.WEBDAV_USERNAME,
      env.WEBDAV_PASSWORD
    ))
  ) {
    return textResponse("Unauthorized", 401);
  }

  let body: { key?: string; expiresInHours?: number; extractCode?: string; limit?:number };
  try {
    body = await request.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  // 与 /api/archive 一致接受目录的尾斜杠写法（"文件夹/"）：去掉首尾斜杠后按规范键存储，
  // 文件键不受影响；内部前缀校验放在归一化之后（"_$flaredrive$/" → "_$flaredrive$" 仍被拒）。
  const key = String(body.key || "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  if (!key) return new Response("Bad Request", { status: 400 });
  if (isInternalKey(key)) return new Response("Bad Request", { status: 400 });

  const limit=body.limit??0;
  if(!Number.isSafeInteger(limit)||limit<0||limit>1000000)return textResponse("Invalid limit",400);
  const object = await env.BUCKET.head(key);
  // 目录判定与其他端点一致：contentType 或 resourcetype 任一标记都算目录
  let isDir = isCollectionObject(object);
  if (object === null) {
    // 目录可能没有标记对象（仅前缀），检查是否有子对象
    const children = await env.BUCKET.list({ prefix: `${key}/`, limit: 1 });
    if (children.objects.length === 0) {
      return new Response("File not found", { status: 404 });
    }
    isDir = true;
  }

  const token =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  const expiresInHours = Number(body.expiresInHours);
  const expiresAt = expiresInHours
    ? new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString()
    : null;
  const createdAt = new Date().toISOString();
  const name = basename(key);
  const extractCode = String(body.extractCode || "")
    .trim()
    .slice(0, 32);
  // 提取码在 /share 端点无限流，过短的码可被秒级爆破，因此强制最短 4 位
  if (extractCode && extractCode.length < 4) {
    return new Response("提取码需为 4–32 位", { status: 400 });
  }

  await env.BUCKET.put(
    `${SHARES_PREFIX}${token}.json`,
    JSON.stringify({
      key,
      name,
      isDir,
      expiresAt,
      createdAt,
      ...(limit ? {limit,track:true,trend:emptyTrend(),views:"000000000000000",downloads:"000000000000000"} : {}),
      ...(extractCode ? { extractCode } : {}),
    }),
    { httpMetadata: { contentType: "application/json" } }
  );

  return new Response(
    JSON.stringify({
      token,
      key,
      name,
      expiresAt,
      createdAt,
      url: `${new URL(request.url).origin}/share/${token}`,
      extractCode: extractCode || null,
      ...(limit?{limit,track:true}:{}),
      hasExtractCode: Boolean(extractCode),
      isDir,
    }),
    { headers: { "Content-Type": "application/json" } }
  );
};

export const onRequestDelete: Handler<SharesEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (
    !(await isSessionOrKeyAuthorized(
      request,
      env.BUCKET,
      env.WEBDAV_USERNAME,
      env.WEBDAV_PASSWORD
    ))
  ) {
    return textResponse("Unauthorized", 401);
  }

  const token = new URL(request.url).searchParams.get("token");
  if (!token) return new Response("Bad Request", { status: 400 });
  await env.BUCKET.delete(`${SHARES_PREFIX}${token}.json`);
  return new Response(null, { status: 204 });
};

// Update one record at a time. An etag conflict must never resurrect a revoked
// share or overwrite a download reservation.
export const onRequestPatch: Handler<SharesEnv> = async (context) => {
  const { env, request } = storageContext(context);
  if (
    !(await isSessionOrKeyAuthorized(
      request,
      env.BUCKET,
      env.WEBDAV_USERNAME,
      env.WEBDAV_PASSWORD
    ))
  )
    return textResponse("Unauthorized", 401);
  const token = new URL(request.url).searchParams.get("token");
  if (!token || !/^[a-zA-Z0-9_-]{1,128}$/.test(token))
    return textResponse("Invalid token", 400);
  const patch = await request.json<Record<string, unknown>>().catch(() => null);
  if (!patch || typeof patch !== "object") return textResponse("Invalid settings", 400);
  const key = SHARES_PREFIX + token + ".json";
  const object = await env.BUCKET.get(key);
  if (!object) return textResponse("Not found", 404);
  const expected = request.headers.get("If-Match");
  if (expected && expected !== object.httpEtag) return textResponse("Share changed", 412);
  const data = await object.json<Record<string, unknown>>();
  if (patch.extendDays === 7) {
    data.expiresAt = new Date(
      Math.max(Date.now(), Date.parse(String(data.expiresAt)) || 0) + 7 * 86400000
    ).toISOString();
  } else {
    const limit = Number(patch.limit);
    if (
      !Number.isSafeInteger(limit) ||
      limit < 0 ||
      limit > 1000000 ||
      typeof patch.accent !== "string" ||
      !/^#[a-f0-9]{6}$/i.test(patch.accent)
    )
      return textResponse("Invalid settings", 400);
    if (typeof patch.hideAttribution === "boolean") data.hideAttribution = patch.hideAttribution;
    data.brand = String(patch.brand || "")
      .trim()
      .slice(0, 80);
    data.logo = String(patch.logo || "")
      .trim()
      .slice(0, 8);
    data.accent = patch.accent;
    data.limit = limit;
    data.track = limit > 0 || patch.track === true;
    if (data.track && !data.trend) data.trend=emptyTrend();
    data.downloads = String(data.downloads || 0).padStart(15, "0");
    data.views = String(data.views || 0).padStart(15, "0");
  }
  const saved = await env.BUCKET.put(key, JSON.stringify(data), {
    onlyIf: { etagMatches: object.etag },
    httpMetadata: { contentType: "application/json" },
  });
  return saved ? new Response(null, { status: 204 }) : textResponse("Please retry", 409);
};
