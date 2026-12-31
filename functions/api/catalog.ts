import type { Handler } from "../../worker/http";
import { verifyBasicAuth, isCollectionObject, jsonResponse } from "./_apikey";
import { canQueryIndex, afterKey, catalogIndex, internalGroup } from "../_fileIndex";
import { indexed, STORAGE_KEY } from "../_storage";

type Env = { BUCKET: R2Bucket; FILE_INDEX?: D1Database; FILE_INDEX_HOST?: string; WEBDAV_USERNAME: string; WEBDAV_PASSWORD: string };
export const onRequestGet: Handler<Env> = async ({ request, env }) => {
  if (!verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD))
    return new Response(null, { status: 401 });
  const cursor = new URL(request.url).searchParams.get("cursor") || undefined;
  const startAfter = afterKey(cursor);
  if (canQueryIndex(env, request) && (!cursor || startAfter !== undefined)) {
    const result = await indexed(env, index => catalogIndex(index, startAfter ?? ""));
    if (result) {
      const response = jsonResponse(result);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
  }
  const page = await env.BUCKET.list({
    ...(startAfter !== undefined ? { startAfter } : { cursor }),
    limit: 500,
    include: ["httpMetadata", "customMetadata"],
  });
  const totals = { trash: 0, images: 0, internal: 0 };
  const items = [];
  for (const o of page.objects) {
    if (o.key === STORAGE_KEY) continue;
    const group = internalGroup(o.key);
    if (group) {
      totals[group] += o.size;
    } else {
      items.push({
        key: o.key,
        name: o.key.split("/").pop(),
        isDir: isCollectionObject(o),
        size: o.size,
        uploaded: o.uploaded,
        contentType: o.httpMetadata?.contentType || "",
        etag: o.etag,
      });
    }
  }
  const result = jsonResponse({ items, totals, cursor: page.truncated ? page.cursor : null });
  result.headers.set("Cache-Control", "no-store");
  return result;
};
