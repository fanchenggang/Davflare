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
  if (!(await loadFeatureFlags(env.BUCKET)).imageHost) return new Response("Not Found", { status: 404 });
  const token = new URL(request.url).searchParams.get("id") || "";
  if (!TOKEN_RE.test(token)) return textResponse("Not Found", 404);
  const item = await env.BUCKET.get(PREFIX + token);
  if (!item) return textResponse("Not Found", 404);
  return new Response(item.body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" } });
};
export const onRequestPost: Handler<Env> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await authorized(request, env))) return textResponse("Unauthorized", 401);
  if (!(await loadFeatureFlags(env.BUCKET)).imageHost) return new Response("Not Found", { status: 404 });
  let body: { id?: unknown; subscription?: unknown };
  try { body = await request.json(); } catch { return textResponse("Bad JSON", 400); }
  const id = typeof body.id === "string" && TOKEN_RE.test(body.id) ? body.id : makeToken();
  if (!body.subscription || typeof body.subscription !== "object" || Array.isArray(body.subscription)) return textResponse("Bad subscription", 400);
  const value = JSON.stringify(body.subscription);
  if (value.length > 1024 * 1024) return textResponse("Subscription too large", 413);
  await env.BUCKET.put(PREFIX + id, value, { httpMetadata: { contentType: "application/json; charset=utf-8" } });
  const origin = new URL(request.url).origin;
  return jsonResponse({ id, url: `${origin}/api/icon-subscriptions?id=${id}` });
};
export const onRequestDelete: Handler<Env> = async (context) => {
  context = storageContext(context);
  const { request, env } = context;
  if (!(await authorized(request, env))) return textResponse("Unauthorized", 401);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!TOKEN_RE.test(id)) return textResponse("Bad id", 400);
  await env.BUCKET.delete(PREFIX + id);
  return jsonResponse({ id, deleted: true });
};
