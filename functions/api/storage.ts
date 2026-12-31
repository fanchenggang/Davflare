import { canQueryIndex } from "../_fileIndex";
import type { Handler } from "../../worker/http";
import { fileIndexStatus, recountStorage, setStorageLimit, storageStatus } from "../_storage";
import { jsonResponse, verifyBasicAuth } from "./_apikey";

interface StorageEnv {
  BUCKET: R2Bucket;
  FILE_INDEX?: D1Database;
  FILE_INDEX_HOST?: string;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
}

export const onRequest: Handler<StorageEnv> = async ({ request, env }) => {
  if (!verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD)) return new Response("Unauthorized", { status: 401 });
  let result;
  let reset = false;
  if (request.method === "GET") result = await storageStatus(env.BUCKET);
  else if (request.method === "PATCH") {
    let body: { limitBytes?: number | null; action?: string };
    try { body = await request.json(); } catch { return new Response("Bad Request", { status: 400 }); }
    if (!body || typeof body !== "object") return new Response("Bad Request", { status: 400 });
    if (body.action === "recount" || body.action === "recover") result = await recountStorage(env.BUCKET, body.action === "recover");
    else if (canQueryIndex(env, request) && body.action === "rebuildIndex") {
      reset = true;
      result = await storageStatus(env.BUCKET);
    }
    else if (Object.prototype.hasOwnProperty.call(body, "limitBytes")) result = await setStorageLimit(env.BUCKET, body.limitBytes!);
    else return new Response("Bad Request", { status: 400 });
  } else return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, PATCH" } });
  if (canQueryIndex(env, request)) {
    const status = await fileIndexStatus(env, reset);
    if (reset && status?.phase === "busy") return new Response("Storage busy", { status: 409 });
    if (status) Object.assign(result, { fileIndex: { phase: status.phase, scanned: status.scanned } });
  }
  const response = jsonResponse(result);
  response.headers.set("Cache-Control", "no-store");
  return response;
};
