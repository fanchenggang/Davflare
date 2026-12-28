import type { Env, Handler } from "../../worker/http";
import { verifySponsor } from "../../extension/sponsorVerify.js";
import { storageContext } from "../_storage";
import { INTERNAL_PREFIX, verifyBasicAuth } from "./_apikey";

const path = INTERNAL_PREFIX + "sponsor.json";
const headers = { "Cache-Control": "private, no-store" };
const status = (active: boolean) => Response.json({ active }, { headers });
const error = (code: number) => new Response(null, { status: code, headers });

// Only the owner may read or change the badge. Session requests are authenticated
// and translated to Basic by the same middleware as /api/config.
export const onRequest: Handler<Env> = async (context) => {
  const { request, env } = storageContext(context);
  if (!verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD)) return error(401);
  const bucket = env.BUCKET;
  if (request.method === "GET") {
    const object = await bucket.get(path);
    if (!object || object.size > 1024) return status(false);
    const record = await object.json<{ version?: number; sponsorKey?: unknown }>().catch(() => null);
    return status(record?.version === 1 && (await verifySponsor(record.sponsorKey)));
  }
  if (request.headers.get("X-Davflare-UI") !== "1") return error(403);
  if (request.method === "DELETE") {
    await bucket.delete(path);
    return status(false);
  }
  if (request.method !== "PUT") return error(405);
  if (Number(request.headers.get("Content-Length")) > 1024) return error(413);
  const body = await request.json<{ sponsorKey?: unknown }>().catch(() => null);
  const sponsorKey = body?.sponsorKey;
  if (!(await verifySponsor(sponsorKey))) return error(400);
  const record = { version: 1, sponsorKey, activatedAt: new Date().toISOString() };
  await bucket.put(path, JSON.stringify(record));
  return status(true);
};
