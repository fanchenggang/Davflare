import type { Handler } from "../../worker/http";
import { versionPrefix } from "../_history";
import { withStorageQuota } from "../_storage";
import { isInternalKey, verifyBasicAuth, jsonResponse } from "./_apikey";

interface Env {
  BUCKET: R2Bucket;
  FILE_INDEX?: D1Database;
  AUDIT_LOG?: string;
  HISTORY?: R2Bucket;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
}

export const onRequest: Handler<Env> = async ({ request, env }) => {
  if (!verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD))
    return new Response(null, { status: 401 });
  if (!env.HISTORY)
    return jsonResponse(
      { enabled: false, versions: [] },
      request.method === "GET" ? 200 : 409
    );
  const params = new URL(request.url).searchParams;
  const key = params.get("key");
  if (!key || isInternalKey(key) || /(^|\/)\.{0,2}(\/|$)/.test(key))
    return new Response(null, { status: 400 });
  const prefix = await versionPrefix(key);
  if (request.method === "GET") {
    const page = await env.HISTORY.list({
      prefix,
      limit: 50,
      cursor: params.get("cursor") || undefined,
    });
    return jsonResponse({
      enabled: true,
      versions: page.objects.map((v) => ({
        id: v.key.slice(prefix.length),
        size: v.size,
        at: v.uploaded,
      })),
      cursor: page.truncated ? page.cursor : null,
    });
  }
  const id = params.get("id");
  if (request.method !== "POST" || !id || !/^\d{13}-[a-f0-9-]{36}$/.test(id))
    return new Response(null, { status: 400 });
  const source = await env.HISTORY.get(prefix + id);
  if (!source) return new Response(null, { status: 404 });
  const { bucket } = withStorageQuota(env.BUCKET, request, undefined, env.HISTORY, source, env.FILE_INDEX, env.AUDIT_LOG === "1");
  await bucket.put(key, source.body, {
    httpMetadata: source.httpMetadata,
    customMetadata: source.customMetadata,
  });
  return jsonResponse({ restored: true });
};
