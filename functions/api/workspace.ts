import type { Handler, Env } from "../../worker/http";
import { workspace, workspaceLimit } from "../../shared/workspace";
import { storageContext, recentActivity } from "../_storage";
import { verifyBasicAuth, INTERNAL_PREFIX } from "./_apikey";

const key = INTERNAL_PREFIX + "workspace/v1.json";
export async function readWorkspace(bucket: R2Bucket) {
  const object = await bucket.get(key);
  if (!object) return { version: null, marks: [], folders: [] };
  if (object.size > workspaceLimit) throw Error("Too large");
  return { version: object.etag, ...workspace(await object.json()) };
}

export const onRequest: Handler<Env> = async (context) => {
  const { request, env } = storageContext(context);
  if (!verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD))
    return new Response(null, { status: 401 });
  const headers = { "Cache-Control": "private, no-store" };
  if (request.method === "GET") {
    try {
      if (new URL(request.url).searchParams.has("activity"))
        return Response.json(
          {
            enabled: env.AUDIT_LOG === "1",
            events: env.AUDIT_LOG === "1" ? await recentActivity(env.BUCKET) : [],
          },
          { headers },
        );
      return Response.json(await readWorkspace(env.BUCKET), { headers });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  if (request.method !== "PUT")
    return new Response(null, { status: 405, headers: { Allow: "GET, PUT" } });
  if (Number(request.headers.get("Content-Length")) > workspaceLimit + 512)
    return new Response(null, { status: 413 });
  let data, version;
  try {
    const input = await request.json<{ version: unknown }>();
    version = input.version;
    if (version !== null && (typeof version !== "string" || !version || version.length > 256))
      throw Error();
    data = workspace(input);
  } catch {
    return new Response(null, { status: 400 });
  }
  const saved = await env.BUCKET.put(key, JSON.stringify(data), {
    onlyIf: version === null ? { etagDoesNotMatch: "*" } : { etagMatches: version },
    httpMetadata: { contentType: "application/json" },
  });
  return saved
    ? Response.json({ version: saved.etag }, { headers })
    : new Response(null, { status: 409 });
};
