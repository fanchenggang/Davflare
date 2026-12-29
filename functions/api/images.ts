import type { Handler } from "../../worker/http";
import { storageContext } from "../_storage";
import {
  isSessionOrKeyAuthorized,
  jsonResponse,
  textResponse,
} from "./_apikey";
import {
  IMAGE_PREFIX,
  createImageId,
  guessImageContentType,
  imageMarkdown,
  imageObjectKey,
  isImageId,
  publicImageUrl,
} from "../_images";
import { loadFeatureFlags } from "../_flags";
import { normalizeSitesHost } from "../_sites";

interface ImagesEnv {
  BUCKET: R2Bucket;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
  SITES_HOST?: string;
}

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

function sanitizeName(name: string) {
  // CLI / PicGo may percent-encode X-File-Name (Node fetch ByteString). Same rule as /api/upload:
  // only decode when encodeURIComponent(decoded) === name; raw UTF-8 (curl) stays unchanged.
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
  return cleaned.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200);
}


interface ImageRecord {
  etag?: string;
  id: string;
  name: string;
  size: number;
  uploaded: string;
  contentType: string;
  url: string | null;
  markdown: string;
}

function toRecord(
  object: R2Object,
  sitesHost: string | null
): ImageRecord | null {
  const id = object.key.slice(IMAGE_PREFIX.length);
  if (!isImageId(id)) return null;
  const name =
    object.customMetadata?.name ||
    object.httpMetadata?.contentDisposition?.match(/filename="([^"]+)"/)?.[1] ||
    id;
  const contentType =
    object.customMetadata?.contentType ||
    object.httpMetadata?.contentType ||
    "application/octet-stream";
  const uploaded =
    object.uploaded instanceof Date && !Number.isNaN(object.uploaded.getTime())
      ? object.uploaded.toISOString()
      : new Date(0).toISOString();
  const url = publicImageUrl(sitesHost, id);
  return {
    id,
    name,
    etag: object.etag,
    size: Number(object.size) || 0,
    uploaded,
    contentType,
    url,
    markdown: imageMarkdown(url),
  };
}

async function listImages(
  bucket: R2Bucket,
  sitesHost: string | null
): Promise<ImageRecord[]> {
  const items: ImageRecord[] = [];
  let cursor: string | undefined;
  do {
    const listing = await bucket.list({
      prefix: IMAGE_PREFIX,
      cursor,
      include: ["httpMetadata", "customMetadata"],
    });
    for (const object of listing.objects) {
      if (object.key.endsWith(".metadata.json")) continue;
      const record = toRecord(object, sitesHost);
      if (!record) continue;
      const metadata = await bucket.get(`${object.key}.metadata.json`);
      if (metadata) {
        try {
          const saved = await metadata.json() as { name?: unknown };
          if (typeof saved.name === "string" && saved.name) record.name = saved.name;
        } catch { /* 忽略损坏的展示名记录 */ }
      }
      items.push(record);
    }
    if (!listing.truncated) break;
    cursor = listing.cursor;
  } while (true);
  items.sort((a, b) => b.uploaded.localeCompare(a.uploaded));
  return items;
}

export const onRequestGet: Handler<ImagesEnv> = async (context) => {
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
  const flags = await loadFeatureFlags(env.BUCKET);
  if (!flags.imageHost) {
    return new Response("Not Found", { status: 404 });
  }
  const sitesHost = normalizeSitesHost(env.SITES_HOST) || null;
  const images = await listImages(env.BUCKET, sitesHost);
  return jsonResponse({ sitesHost, images });
};

export const onRequestPost: Handler<ImagesEnv> = async (context) => {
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
  const flags = await loadFeatureFlags(env.BUCKET);
  if (!flags.imageHost) {
    return new Response("Not Found", { status: 404 });
  }

  const contentTypeHeader = request.headers.get("Content-Type") || "";
  let filename = sanitizeName(request.headers.get("X-File-Name") || "");
  let bytes: ArrayBuffer;
  let declaredType = contentTypeHeader.split(";")[0].trim();

  if (contentTypeHeader.toLowerCase().includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return new Response("缺少 file 字段", { status: 400 });
    }
    filename = sanitizeName(file.name) || filename;
    declaredType = file.type || declaredType;
    bytes = await file.arrayBuffer();
  } else {
    bytes = await request.arrayBuffer();
  }

  if (!bytes || bytes.byteLength === 0) {
    return new Response("空文件", { status: 400 });
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    return new Response("图片超过 20MB 上限", { status: 413 });
  }

  const contentType = guessImageContentType(declaredType, filename);
  if (!contentType) {
    return new Response("仅支持图片文件", { status: 400 });
  }

  const id = createImageId();
  const name = filename || `image-${id}`;
  const stored = await env.BUCKET.put(imageObjectKey(id), bytes, {
    httpMetadata: { contentType },
    customMetadata: { name, contentType },
  });

  const sitesHost = normalizeSitesHost(env.SITES_HOST) || null;
  const url = publicImageUrl(sitesHost, id);
  return jsonResponse(
    {
      id,
      name,
      etag: stored.etag,
      size: bytes.byteLength,
      uploaded: new Date().toISOString(),
      contentType,
      url,
      markdown: imageMarkdown(url),
    },
    201
  );
};

export const onRequestPatch: Handler<ImagesEnv> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await isSessionOrKeyAuthorized(request, env.BUCKET, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD))) return textResponse("Unauthorized", 401);
  const flags = await loadFeatureFlags(env.BUCKET);
  if (!flags.imageHost) return new Response("Not Found", { status: 404 });
  const id = (new URL(request.url).searchParams.get("id") || "").trim();
  if (!isImageId(id)) return new Response("Bad id", { status: 400 });
  const existing = await env.BUCKET.head(imageObjectKey(id));
  if (!existing) return new Response("Not Found", { status: 404 });
  let body: { name?: unknown };
  try { body = await request.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
  const name = sanitizeName(typeof body.name === "string" ? body.name : "");
  if (!name) return new Response("图片名字不能为空", { status: 400 });
  const key = imageObjectKey(id);
  const contentType = existing.customMetadata?.contentType || existing.httpMetadata?.contentType || "application/octet-stream";
  const uploaded = existing.uploaded.toISOString();
  const metadataKey = `${key}.metadata.json`;
  await env.BUCKET.put(metadataKey, JSON.stringify({ name, uploaded, contentType }), { httpMetadata: { contentType: "application/json" } });
  const sitesHost = normalizeSitesHost(env.SITES_HOST) || null;
  const url = publicImageUrl(sitesHost, id);
  return jsonResponse({ id, name, etag: existing.etag, size: Number(existing.size) || 0, uploaded, contentType, url, markdown: imageMarkdown(url) });
};

export const onRequestDelete: Handler<ImagesEnv> = async (context) => {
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
  const flags = await loadFeatureFlags(env.BUCKET);
  if (!flags.imageHost) {
    return new Response("Not Found", { status: 404 });
  }

  const id = (new URL(request.url).searchParams.get("id") || "").trim();
  if (!isImageId(id)) {
    return new Response("Bad id", { status: 400 });
  }
  const key = imageObjectKey(id);
  const existing = await env.BUCKET.head(key);
  if (existing === null) {
    return new Response("Not Found", { status: 404 });
  }
  await env.BUCKET.delete([key, `${key}.metadata.json`]);
  return jsonResponse({ id, deleted: true });
};
