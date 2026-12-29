import type { Handler } from "../../worker/http";
import { storageContext } from "../_storage";
import { isSessionOrKeyAuthorized, jsonResponse, textResponse } from "./_apikey";
import { loadFeatureFlags } from "../_flags";

interface Env { BUCKET: R2Bucket; WEBDAV_USERNAME: string; WEBDAV_PASSWORD: string; }
const PREFIX = "_$flaredrive$/icon-libraries/";
const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
async function authorized(request: Request, env: Env) {
  return isSessionOrKeyAuthorized(request, env.BUCKET, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD);
}
function validLibrary(value: unknown): value is { id: string; name: string; description: string; icons: unknown[] } {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).id === "string" &&
    ID_RE.test((value as Record<string, unknown>).id as string) &&
    typeof (value as Record<string, unknown>).name === "string" &&
    typeof (value as Record<string, unknown>).description === "string" &&
    Array.isArray((value as Record<string, unknown>).icons));
}
export const onRequestGet: Handler<Env> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await authorized(request, env))) return textResponse("Unauthorized", 401);
  if (!(await loadFeatureFlags(env.BUCKET)).imageHost) return new Response("Not Found", { status: 404 });
  const libraries: unknown[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix: PREFIX, cursor });
    for (const object of page.objects) {
      const item = await env.BUCKET.get(object.key);
      if (!item) continue;
      try { const value = await item.json(); if (validLibrary(value)) libraries.push(value); } catch { /* 忽略损坏的草稿 */ }
    }
    if (!page.truncated) break;
    cursor = page.cursor;
  } while (true);
  return jsonResponse({ libraries });
};
async function hasNameConflict(env: Env, name: string, exceptId?: string) {
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix: PREFIX, cursor });
    for (const object of page.objects) {
      const id = object.key.slice(PREFIX.length);
      if (id === exceptId) continue;
      const item = await env.BUCKET.get(object.key);
      if (!item) continue;
      try { const value = await item.json() as { name?: unknown }; if (typeof value.name === "string" && value.name.trim() === name) return true; } catch { /* 忽略损坏记录 */ }
    }
    if (!page.truncated) break;
    cursor = page.cursor;
  } while (true);
  return false;
}
export const onRequestPost: Handler<Env> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await authorized(request, env))) return textResponse("Unauthorized", 401);
  if (!(await loadFeatureFlags(env.BUCKET)).imageHost) return new Response("Not Found", { status: 404 });
  let library: unknown;
  try { library = await request.json(); } catch { return textResponse("Bad JSON", 400); }
  if (!validLibrary(library)) return textResponse("Bad library", 400);
  if (await hasNameConflict(env, library.name.trim(), library.id)) return textResponse("Library name already exists", 409);
  const value = JSON.stringify({ ...library, name: library.name.trim() });
  if (value.length > 1024 * 1024) return textResponse("Library too large", 413);
  await env.BUCKET.put(PREFIX + library.id, value, { httpMetadata: { contentType: "application/json; charset=utf-8" } });
  return jsonResponse({ library });
};
export const onRequestDelete: Handler<Env> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await authorized(request, env))) return textResponse("Unauthorized", 401);
  if (!(await loadFeatureFlags(env.BUCKET)).imageHost) return new Response("Not Found", { status: 404 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!ID_RE.test(id)) return textResponse("Bad id", 400);
  if (!(await env.BUCKET.head(PREFIX + id))) return textResponse("Not Found", 404);
  await env.BUCKET.delete(PREFIX + id);
  return jsonResponse({ id, deleted: true });
};
