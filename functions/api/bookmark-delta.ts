import type { Handler, Env } from "../../worker/http";
import { codec } from "../_bookmarks";
import { loadFeatureFlags } from "../_flags";
import { normalizeDirKey, sha256Hex, verifyBasicAuth } from "./_apikey";

// Stateless pull protocol. The client sends only block digests, never local
// unsynced rows. Both strong ETags still guard the existing paired PUT path.
export const onRequestPost: Handler<Env> = async ({ request, env }) => {
  if (!verifyBasicAuth(request, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD))
    return new Response(null, { status: 401 });
  if (!(await loadFeatureFlags(env.BUCKET)).webdav) return new Response(null, { status: 404 });
  const fallback = () => new Response(null, { status: 409 });
  if (Number(request.headers.get("Content-Length")) > 100000) return fallback();
  const body = await request
    .json<{ library: string; html: string; metadata: string; blocks: string[] }>()
    .catch(() => null);
  if (
    !body ||
    typeof body.library !== "string" ||
    !Array.isArray(body.blocks) ||
    body.blocks.length > 1024 ||
    !body.blocks.every((hash) => typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash))
  )
    return fallback();
  const library = normalizeDirKey(body.library);
  if (library instanceof Response || library !== body.library) return fallback();
  const bucket = env.BUCKET;
  const paths = [library + "/bookmarks.html", library + "/bookmarks.json"];
  const [h, j] = await Promise.all(paths.map((key) => bucket.head(key)));
  if (!h || !j || h.size + j.size > 16 * 1024 * 1024) return fallback();
  const headers = { "Cache-Control": "private, no-store" };
  if (h.httpEtag === body.html && j.httpEtag === body.metadata)
    return Response.json({ unchanged: true }, { headers });
  const [html, json] = await Promise.all(paths.map((key) => bucket.get(key)));
  if (!html || !json || html.etag !== h.etag || json.etag !== j.etag) return fallback();
  try {
    const [text, sidecar] = await Promise.all([html.text(), json.text()]);
    const revision = codec.revisionOf(text);
    const raw = JSON.parse(sidecar);
    // Third-party edits and unpaired legacy exports use the original parser.
    if (
      !revision ||
      raw.davflareRevision !== revision ||
      !Array.isArray(raw.bookmarks) ||
      raw.bookmarks.length > 32768 ||
      text !== codec.serializeHtml(raw) + "\n<!-- Davflare revision " + revision + " paired -->"
    )
      return fallback();
    const model = codec.parseRemoteLibrary({ html: text, jsonText: sidecar });
    const blocks = await Promise.all(
      Array.from({ length: Math.ceil(model.bookmarks.length / 32) }, async (_, index) => {
        const rows = model.bookmarks.slice(index * 32, index * 32 + 32);
        return body.blocks[index] === (await sha256Hex(JSON.stringify(rows))) ? null : rows;
      }),
    );
    const digest = await sha256Hex(JSON.stringify([model.folders, model.bookmarks]));
    return Response.json(
      {
        blocks,
        folders: model.folders,
        digest,
        pair: { html: h.httpEtag, metadata: j.httpEtag, revision, delta: 1 },
      },
      { headers },
    );
  } catch {
    return fallback();
  }
};
