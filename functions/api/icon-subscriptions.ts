import type { Handler } from "../../worker/http";
import { storageContext } from "../_storage";
import { isSessionOrKeyAuthorized, jsonResponse, textResponse } from "./_apikey";
import { loadFeatureFlags } from "../_flags";

interface Env {
  BUCKET: R2Bucket;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
}
const PREFIX = "_$flaredrive$/icon-subscriptions/";
const TOKEN_RE = /^[a-f0-9]{32}$/;
function makeToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function authorized(request: Request, env: Env) {
  return isSessionOrKeyAuthorized(request, env.BUCKET, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD);
}
export const onRequestGet: Handler<Env> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  const url = new URL(request.url);
  const token = url.searchParams.get("id");
  if (!(await loadFeatureFlags(env.BUCKET)).imageHost) return new Response("Not Found", { status: 404 });
  if (token !== null) {
    if (!TOKEN_RE.test(token)) return textResponse("Not Found", 404);
    const item = await env.BUCKET.get(PREFIX + token);
    if (!item) return textResponse("Not Found", 404);
    return new Response(item.body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" } });
  }
  if (!(await authorized(request, env))) return textResponse("Unauthorized", 401);
  const links: Array<{ id: string; url: string; name: string; libraryId?: string; subscription: unknown }> = [];
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix: PREFIX, cursor });
    for (const object of page.objects) {
      const id = object.key.slice(PREFIX.length);
      if (!TOKEN_RE.test(id)) continue;
      const item = await env.BUCKET.get(object.key);
      if (!item) continue;
      try {
        const value = await item.json() as { name?: unknown; libraryId?: unknown };
        links.push({ id, name: typeof value.name === "string" ? value.name : "", libraryId: typeof value.libraryId === "string" ? value.libraryId : undefined, subscription: value, url: `${url.origin}/api/icon-subscriptions?id=${id}` });
      } catch { /* 忽略损坏记录 */ }
    }
    if (!page.truncated) break;
    cursor = page.cursor;
  } while (true);
  return jsonResponse({ links });
};
export const onRequestPost: Handler<Env> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await authorized(request, env))) return textResponse("Unauthorized", 401);
  if (!(await loadFeatureFlags(env.BUCKET)).imageHost) return new Response("Not Found", { status: 404 });
  let body: { id?: unknown; libraryId?: unknown; subscription?: unknown };
  try { body = await request.json(); } catch { return textResponse("Bad JSON", 400); }
  const id = typeof body.id === "string" && TOKEN_RE.test(body.id) ? body.id : makeToken();
  if (typeof body.id === "string" && TOKEN_RE.test(body.id) && !(await env.BUCKET.head(PREFIX + id))) return textResponse("Subscription not found", 404);
  if (!body.subscription || typeof body.subscription !== "object" || Array.isArray(body.subscription)) return textResponse("Bad subscription", 400);
  const subscription = { ...(body.subscription as Record<string, unknown>), ...(typeof body.libraryId === "string" ? { libraryId: body.libraryId } : {}) };
  const value = JSON.stringify(subscription);
  if (value.length > 1024 * 1024) return textResponse("Subscription too large", 413);
  await env.BUCKET.put(PREFIX + id, value, { httpMetadata: { contentType: "application/json; charset=utf-8" } });
  return jsonResponse({ id, url: `${new URL(request.url).origin}/api/icon-subscriptions?id=${id}` });
};
export const onRequestDelete: Handler<Env> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await authorized(request, env))) return textResponse("Unauthorized", 401);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!TOKEN_RE.test(id)) return textResponse("Bad id", 400);
  if (!(await env.BUCKET.head(PREFIX + id))) return textResponse("Not Found", 404);
  await env.BUCKET.delete(PREFIX + id);
  return jsonResponse({ id, deleted: true });
};
