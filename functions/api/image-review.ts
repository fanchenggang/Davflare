import type { Handler } from "../../worker/http";
import { isInternalKey, verifyBasicAuth, jsonResponse } from "./_apikey";
import { loadFeatureFlags } from "../_flags";
import { storageContext } from "../_storage";
import { isImageId, imageObjectKey } from "../_images";
type Env = { BUCKET: R2Bucket; WEBDAV_USERNAME: string; WEBDAV_PASSWORD: string };
const recovery = "_$flaredrive$/image-recovery/";
export const onRequest: Handler<Env> = async (context) => {
  const { request, env } = storageContext(context);
  if (!verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD))
    return new Response(null, { status: 401 });
  if (!(await loadFeatureFlags(env.BUCKET)).imageHost)
    return new Response(null, { status: 404 });
  const params = new URL(request.url).searchParams;
  if (request.method === "GET") {
    const page = await env.BUCKET.list({
      limit: 25,
      cursor: params.get("cursor") || undefined,
      include: ["customMetadata"],
    });
    const refs = new Set<string>();
    const hidden = [];
    let skipped = 0;
    for (const item of page.objects) {
      if (item.key.startsWith(recovery))
        hidden.push({ id: item.key.slice(recovery.length), name: item.customMetadata?.name });
      if (isInternalKey(item.key)) continue;
      if (
        item.size > 512 * 1024 ||
        !/[.](md|mdx|txt|html?|css|json|js|xml|yaml|yml)$/i.test(item.key)
      ) {
        skipped++;
        continue;
      }
      const data = await env.BUCKET.get(item.key);
      if (data)
        for (const m of (await data.text()).matchAll(/\/i\/([0-9a-f]{32})/g)) refs.add(m[1]);
    }
    return jsonResponse({
      refs: [...refs],
      hidden,
      skipped,
      cursor: page.truncated ? page.cursor : null,
    });
  }
  const id = params.get("id") || "";
  if (!isImageId(id) || request.method !== "POST") return new Response(null, { status: 400 });
  const [from, to] =
    params.get("restore") === "1"
      ? [recovery + id, imageObjectKey(id)]
      : [imageObjectKey(id), recovery + id];
  const source = await env.BUCKET.get(from);
  if (!source) return new Response(null, { status: 404 });
  const saved = await env.BUCKET.put(to, source.body, {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: source.httpMetadata,
    customMetadata: source.customMetadata,
  });
  if (!saved) return new Response(null, { status: 409 });
  await env.BUCKET.delete(from);
  return new Response(null, { status: 204 });
};
