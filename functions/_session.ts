import { timingSafeEqual, utf8ToBase64, verifyBasicAuth } from "./api/_apikey";

type Account = { WEBDAV_USERNAME?: string; WEBDAV_PASSWORD?: string };
const cookie = "__Host-davflare";
const lifetime = 12 * 3600;

async function sign(env: Account, origin: string, payload: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.WEBDAV_PASSWORD),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const tag = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(JSON.stringify([origin, env.WEBDAV_USERNAME, payload]))
  );
  return btoa(String.fromCharCode(...new Uint8Array(tag)));
}

export async function session(request: Request, env: Account) {
  const { origin, protocol, hostname } = new URL(request.url);
  if (protocol !== "https:" && !["localhost", "127.0.0.1"].includes(hostname))
    return new Response(null, { status: 403 });
  if (request.headers.get("Origin") !== origin || request.headers.get("X-Davflare-UI") !== "1")
    return new Response(null, { status: 403 });
  const headers = new Headers({ "Cache-Control": "no-store" });
  const attrs = "; Path=/; Secure; HttpOnly; SameSite=Strict";
  if (request.method === "DELETE") {
    headers.set("Set-Cookie", cookie + "=; Max-Age=0" + attrs);
    return new Response(null, { status: 204, headers });
  }
  if (
    request.method !== "POST" ||
    !verifyBasicAuth(request, env.WEBDAV_USERNAME!, env.WEBDAV_PASSWORD!)
  )
    return new Response(null, { status: 401 });
  const nonce = crypto.randomUUID();
  const expiry = Date.now() + lifetime * 1000;
  const signature = await sign(env, origin, nonce + "." + expiry);
  headers.set("Set-Cookie", cookie + "=" + expiry + "." + signature + attrs);
  return Response.json({ nonce }, { headers });
}

// Require both the per-tab handle and the HttpOnly cookie. Only substitute
// credentials for first-party UI requests after host routing and feature gates.
export async function sessionRequest(request: Request, env: Account) {
  const token = request.headers.get("Authorization")?.match(/^Session ([a-f0-9-]{36})$/)?.[1];
  if (!token) return request;
  const { pathname, origin } = new URL(request.url);
  const value = request.headers
    .get("Cookie")
    ?.split(/;\s*/)
    .find((item) => item.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  const [expiry, signature] = value?.split(".") ?? [];
  if (
    !env.WEBDAV_PASSWORD ||
    !env.WEBDAV_USERNAME ||
    !signature ||
    !/^\d{13}$/.test(expiry) ||
    Number(expiry) <= Date.now() ||
    !/^\/(api|webdav)\//.test(pathname) ||
    request.headers.get("X-Davflare-UI") !== "1" ||
    (request.headers.has("Origin") && request.headers.get("Origin") !== origin) ||
    !timingSafeEqual(signature, await sign(env, origin, token + "." + expiry))
  )
    return null;
  const next = new Request(request);
  next.headers.set(
    "Authorization",
    "Basic " + utf8ToBase64(env.WEBDAV_USERNAME + ":" + env.WEBDAV_PASSWORD)
  );
  return next;
}
