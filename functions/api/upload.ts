import { direct } from "../../shared/keyPolicy";
import type { Handler } from "../../worker/http";
import { storageContext } from "../_storage";
import {
  authorizeApiKey,
  ensureFolderMarkers,
  INTERNAL_PREFIX,
  isCollectionObject,
  isInternalKey,
  isTruthyParam,
  jsonResponse,
  textResponse,
  touchLastUsed,
} from "./_apikey";

interface UploadEnv {
  BUCKET: R2Bucket;
  WEBDAV_USERNAME?: string;
}

const MAX_BYTES = 100 * 1024 * 1024;
const MULTIPART_PART_MAX = 10000;

function tooLarge() {
  return textResponse(
    "单次上传超过 Cloudflare Workers 约 100MB 的请求限制。更大的文件请改用网页端分块上传。",
    413
  );
}

function normalizeFolder(raw: string | null): string | Response {
  // 查询参数已由 URLSearchParams 解码一次，这里不再解码（文件名里的字面量 %XX 保持原样）
  let path = (raw || "").trim();
  path = path.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!path) return "";
  const parts = path.split("/").filter((part) => part && part !== ".");
  if (parts.some((part) => part === "..")) {
    return textResponse("路径不合法", 400);
  }
  const joined = parts.join("/");
  if (isInternalKey(joined)) {
    return textResponse("禁止写入内部目录", 400);
  }
  return `${joined}/`;
}

function sanitizeFileName(name: string) {
  // CLI 可能对 X-File-Name 做百分号编码（Node fetch ByteString）。仅当
  // encodeURIComponent(decoded) === name 时才接受 decode，字面量 "%2e" 保持原样；
  // 原始 UTF-8（curl）不变。非法 % 序列 → 保留原文。
  let decoded = name;
  try {
    const once = decodeURIComponent(name);
    if (encodeURIComponent(once) === name) {
      decoded = once;
    }
  } catch {
    decoded = name;
  }
  const cleaned = decoded.replace(/\\/g, "/").split("/").pop() || "";
  return cleaned.replace(/[\u0000-\u001f]/g, "").trim();
}

function uniqueName(name: string, taken: Set<string>) {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let index = 2;
  while (taken.has(`${stem} (${index})${ext}`)) index++;
  return `${stem} (${index})${ext}`;
}

async function listTakenNames(bucket: R2Bucket, folder: string) {
  const taken = new Set<string>();
  let cursor: string | undefined;
  do {
    const listing = await bucket.list({
      prefix: folder,
      delimiter: "/",
      cursor,
    });
    for (const object of listing.objects) {
      const name = object.key.slice(folder.length);
      if (name && !name.includes("/")) taken.add(name);
    }
    const prefixes = (listing as { delimitedPrefixes?: string[] })
      .delimitedPrefixes;
    if (prefixes) {
      for (const prefix of prefixes) {
        const name = prefix.slice(folder.length).replace(/\/$/, "");
        if (name) taken.add(name);
      }
    }
    if (!listing.truncated) break;
    cursor = listing.cursor;
  } while (true);
  return taken;
}

async function readUpload(
  request: Request
): Promise<{ name: string; body: ArrayBuffer; contentType: string } | Response> {
  const contentLength = Number(request.headers.get("Content-Length") || "0");
  if (Number.isFinite(contentLength) && contentLength >= MAX_BYTES) {
    return tooLarge();
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (contentType.toLowerCase().includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return textResponse("无法解析上传内容", 400);
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return textResponse("请使用 multipart 字段 file 上传文件", 400);
    }
    if (file.size >= MAX_BYTES) return tooLarge();
    const name = sanitizeFileName(file.name);
    if (!name) return textResponse("文件名无效", 400);
    return {
      name,
      body: await file.arrayBuffer(),
      contentType: file.type || "application/octet-stream",
    };
  }

  const name = sanitizeFileName(request.headers.get("X-File-Name") || "");
  if (!name) {
    return textResponse("原始请求体上传需要提供 X-File-Name 头", 400);
  }
  const body = await request.arrayBuffer();
  if (body.byteLength >= MAX_BYTES) return tooLarge();
  if (body.byteLength === 0) return textResponse("文件内容为空", 400);
  return {
    name,
    body,
    contentType: contentType || "application/octet-stream",
  };
}

// 分块上传：path 为完整文件键（目录/文件名）
function multipartFileKey(raw: string | null): string | Response {
  // 同 normalizeFolder：只依赖 URLSearchParams 的一次解码
  const path = (raw || "").trim();
  if (!path) return textResponse("分块上传需要 path 指向完整文件键", 400);
  const parts = path
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== ".");
  if (parts.some((part) => part === "..")) {
    return textResponse("路径不合法", 400);
  }
  const key = parts.join("/");
  if (!key) return textResponse("分块上传需要 path 指向完整文件键", 400);
  if (isInternalKey(key)) {
    return textResponse("禁止写入内部目录", 400);
  }
  return key;
}

function parsePartNumber(raw: string | null): number | Response {
  if (!raw || !/^\d+$/.test(raw)) {
    return textResponse("partNumber 不合法", 400);
  }
  const partNumber = parseInt(raw, 10);
  if (partNumber < 1 || partNumber > MULTIPART_PART_MAX) {
    return textResponse(`partNumber 需在 1-${MULTIPART_PART_MAX}`, 400);
  }
  return partNumber;
}

export const onRequestPost: Handler<UploadEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  const auth = await authorizeApiKey(request, env.BUCKET, "policy-aware", env.WEBDAV_USERNAME);
  if (auth instanceof Response) return auth;

  const url = new URL(request.url);

  // —— 分块上传 ①：创建（POST /api/upload?uploads&path=<文件键>）——
  if (url.searchParams.has("uploads")) {
    const key = multipartFileKey(url.searchParams.get("path"));
    if (key instanceof Response) return key;
    // Multipart completion can replace existing keys.
    if (!direct(auth.policy, "upload", key) || !direct(auth.policy, "modify", key)) return textResponse("Multipart requires upload and modify", 403);
    const slash = key.lastIndexOf("/");
    if (slash > 0) await ensureFolderMarkers(env.BUCKET, key.slice(0, slash + 1), auth.policy);
    const contentType = request.headers.get("Content-Type") || "";
    const multipart = await env.BUCKET.createMultipartUpload(key, {
      httpMetadata: {
        contentType: contentType || "application/octet-stream",
      },
    });
    await touchLastUsed(env.BUCKET, auth);
    return jsonResponse(
      { key: multipart.key, uploadId: multipart.uploadId },
      201
    );
  }

  // —— 分块上传 ③：完成（POST /api/upload?path=&uploadId=，body { parts }）——
  const completeUploadId = url.searchParams.get("uploadId");
  if (completeUploadId) {
    const key = multipartFileKey(url.searchParams.get("path"));
    if (key instanceof Response) return key;
    // Multipart completion can replace existing keys.
    if (!direct(auth.policy, "upload", key) || !direct(auth.policy, "modify", key)) return textResponse("Multipart requires upload and modify", 403);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return textResponse("无法解析 JSON", 400);
    }
    if (!body || typeof body !== "object" || !Array.isArray((body as { parts?: unknown }).parts)) {
      return textResponse("parts 参数不合法", 400);
    }
    const parts = (
      (body as { parts: Array<{ partNumber?: unknown; etag?: unknown }> }).parts
    ).map((part) => ({
      partNumber: Number(part.partNumber),
      etag: String(part.etag ?? ""),
    }));
    // R2 要求分块按 partNumber 升序且不重复，提前校验给出明确错误
    const ascending = parts.every(
      (part, index) =>
        index === 0 || part.partNumber > parts[index - 1].partNumber
    );
    const invalid =
      parts.length === 0 ||
      !ascending ||
      parts.length > MULTIPART_PART_MAX ||
      parts.some(
        (part) =>
          !Number.isInteger(part.partNumber) ||
          part.partNumber < 1 ||
          part.partNumber > MULTIPART_PART_MAX ||
          !part.etag
      );
    if (invalid) {
      return textResponse("parts 参数不合法", 400);
    }
    try {
      const multipart = env.BUCKET.resumeMultipartUpload(key, completeUploadId);
      const object = await multipart.complete(parts);
      await touchLastUsed(env.BUCKET, auth);
      return jsonResponse({
        key: object.key,
        size: object.size,
        etag: (object as { httpEtag?: string }).httpEtag ?? "",
      });
    } catch (error) {
      return textResponse((error as Error)?.message || "完成分块上传失败", 400);
    }
  }

  const folder = normalizeFolder(url.searchParams.get("path"));
  if (folder instanceof Response) return folder;

  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  if (upload.body.byteLength >= MAX_BYTES) return tooLarge();

  const overwrite = isTruthyParam(url.searchParams.get("overwrite"));

  const target = folder + upload.name;
  if (!direct(auth.policy, "upload", target)) return textResponse("Upload not permitted", 403);
  if (auth.policy && !auth.policy.permissions.includes("modify")) {
    if ((await env.BUCKET.list({ prefix: target + "/", limit: 1 })).objects.length)
      return textResponse("Cannot create file", 409);
    const saved = await env.BUCKET.put(target, upload.body, {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: upload.contentType },
    });
    if (!saved) return textResponse("Cannot create file", 409);
    await touchLastUsed(env.BUCKET, auth);
    return jsonResponse(
      {
        key: target,
        name: upload.name,
        path: folder || "/",
        size: upload.body.byteLength,
        overwritten: false,
      },
      201
    );
  }
  await ensureFolderMarkers(env.BUCKET, folder, auth.policy);
  let fileName = upload.name;
  let overwritten = false;
  if (overwrite) {
    const existing = await env.BUCKET.head(`${folder}${fileName}`);
    if (existing && isCollectionObject(existing)) {
      return textResponse("目标已存在且为目录，无法覆盖", 409);
    }
    if (existing) overwritten = true;
    else {
      const listing = await env.BUCKET.list({
        prefix: `${folder}${fileName}/`,
        limit: 1,
      });
      if (listing.objects.length > 0) {
        return textResponse("目标已存在且为目录，无法覆盖", 409);
      }
    }
  } else {
    const taken = await listTakenNames(env.BUCKET, folder);
    fileName = uniqueName(upload.name, taken);
  }
  const key = `${folder}${fileName}`;
  if (!direct(auth.policy, "upload", key)) return textResponse("Upload not permitted", 403);
  if (key.startsWith(INTERNAL_PREFIX)) {
    return textResponse("禁止写入内部目录", 400);
  }

  await env.BUCKET.put(key, upload.body, {
    httpMetadata: { contentType: upload.contentType },
  });
  await touchLastUsed(env.BUCKET, auth);

  return jsonResponse(
    {
      key,
      name: fileName,
      size: upload.body.byteLength,
      path: folder || "/",
      overwritten,
    },
    201
  );
};

// —— 分块上传 ②：上传分块（PUT /api/upload?path=&uploadId=&partNumber=，原始请求体）——
export const onRequestPut: Handler<UploadEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  const auth = await authorizeApiKey(request, env.BUCKET, "policy-aware", env.WEBDAV_USERNAME);
  if (auth instanceof Response) return auth;

  const url = new URL(request.url);
  const key = multipartFileKey(url.searchParams.get("path"));
  if (key instanceof Response) return key;
  // Multipart completion can replace existing keys.
  if (!direct(auth.policy, "upload", key) || !direct(auth.policy, "modify", key))
    return textResponse("Multipart requires upload and modify", 403);
  const uploadId = url.searchParams.get("uploadId");
  if (!uploadId) return textResponse("缺少 uploadId", 400);
  const partNumber = parsePartNumber(url.searchParams.get("partNumber"));
  if (partNumber instanceof Response) return partNumber;
  if (!request.body) return textResponse("缺少分块内容", 400);

  try {
    const multipart = env.BUCKET.resumeMultipartUpload(key, uploadId);
    const part = await multipart.uploadPart(partNumber, request.body);
    await touchLastUsed(env.BUCKET, auth);
    return jsonResponse({ partNumber: part.partNumber, etag: part.etag });
  } catch (error) {
    return textResponse((error as Error)?.message || "上传分块失败", 400);
  }
};

// —— 分块上传 ④：放弃（DELETE /api/upload?path=&uploadId=）——
export const onRequestDelete: Handler<UploadEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  const auth = await authorizeApiKey(request, env.BUCKET, "policy-aware", env.WEBDAV_USERNAME);
  if (auth instanceof Response) return auth;

  const url = new URL(request.url);
  const key = multipartFileKey(url.searchParams.get("path"));
  if (key instanceof Response) return key;
  // Multipart completion can replace existing keys.
  if (!direct(auth.policy, "upload", key) || !direct(auth.policy, "modify", key))
    return textResponse("Multipart requires upload and modify", 403);
  const uploadId = url.searchParams.get("uploadId");
  if (!uploadId) return textResponse("缺少 uploadId", 400);

  try {
    const multipart = env.BUCKET.resumeMultipartUpload(key, uploadId);
    await multipart.abort();
  } catch {
    // 未知的 uploadId 视为已失效，幂等返回
  }
  await touchLastUsed(env.BUCKET, auth);
  return new Response(null, { status: 204 });
};
