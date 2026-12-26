import type { Handler } from "../../../worker/http";
import { storageContext } from "../../_storage";
import {
  bindings,
  checkOwner,
  cleanPath,
  failure,
  MountEnv,
  MountError,
  prepare,
  publicMount,
  readStore,
  resolveMount,
  saveStore,
} from "../../_mounts/store";
import { content, provider } from "../../_mounts/provider";
import { createLink, links } from "../../_mounts/links";

function json(value: unknown) {
  return Response.json(value, { headers: { "Cache-Control": "private, no-store" } });
}

async function body(request: Request): Promise<Record<string, unknown>> {
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new MountError(400, "INVALID_FIELD");
  return input as Record<string, unknown>;
}

export async function handleMounts(env: MountEnv, request: Request) {
  checkOwner(request, env);
  const url = new URL(request.url);
  const { origin, searchParams: query } = url;
  const [id, action, extra] = url.pathname.replace(/^\/api\/mounts\/?/, "").split("/");
  if (extra !== undefined) throw new MountError(404, "NOT_FOUND");
  const method = request.method;
  if (id === "shares") {
    if (!action && method === "GET") return json(await links(env.BUCKET));
    if (action && method === "DELETE") return json(await links(env.BUCKET, action));
    throw new MountError(405, "UNSUPPORTED");
  }
  const { mounts, revision } = await readStore(env);
  const config = (etag: string) =>
    json({ revision: etag, bindings: bindings(env), mounts: mounts.map(publicMount) });
  if (id === "manage" && !action && method === "GET") return config(revision);

  if (id === "manage" && action && method === "POST") {
    const input = await body(request);
    if (input.revision !== revision) throw new MountError(409, "STALE_CONFIG");
    const index = mounts.findIndex((m) => m.id === input.id);
    if ((input.id || action === "remove") && index < 0) throw new MountError(404, "NOT_FOUND");
    if (action === "remove") {
      mounts.splice(index, 1);
    } else if (action === "save" || action === "test") {
      const candidate = await prepare(env, origin, input, mounts[index]);
      if (action === "test") {
        const source = await provider(env, candidate, origin);
        await source.list("");
        return json({ readable: true });
      }
      if (index < 0) mounts.push(candidate);
      else mounts[index] = candidate;
    } else throw new MountError(405, "UNSUPPORTED");
    return config(await saveStore(env, mounts, revision));
  }

  if (action === "shares" && method === "POST")
    return json(await createLink(env, origin, mounts, id, await body(request)));
  if (method !== "GET" && !(method === "HEAD" && action === "content"))
    throw new MountError(405, "UNSUPPORTED");
  const mount = resolveMount(mounts, id, Number(query.get("targetRevision")));
  const path = cleanPath(query.get("path") || "");
  const source = await provider(env, mount, origin);
  if (action === "list") return json(await source.list(path, query.get("cursor") || ""));
  if (action === "stat") return json(await source.stat(path));
  if (action === "content" && path)
    return content(source, path, await source.stat(path), request, query.get("mode") === "download");
  throw new MountError(404, "NOT_FOUND");
}

export const onRequest: Handler<MountEnv> = async (context) => {
  try {
    return await handleMounts(storageContext(context).env, context.request);
  } catch (error) {
    return failure(error);
  }
};
