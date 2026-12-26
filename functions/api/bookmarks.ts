import { BookmarkError, codec, operate } from "../_bookmarks";
import { storageContext, StorageError } from "../_storage";
import { assertLockPermission, getPreservedCustomMetadata } from "../webdav/davLock";
import {
  authorizeApiKey,
  ensureFolderMarkers,
  isCollectionObject,
  jsonResponse,
  normalizeDirKey,
  touchLastUsed,
} from "./_apikey";

function options(previous: R2Object | null, contentType: string) {
  return {
    onlyIf: previous ? { etagMatches: previous.etag } : { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: contentType + "; charset=utf-8" },
    customMetadata: getPreservedCustomMetadata(previous?.customMetadata),
  };
}

function readLibrary(html: string, jsonText: string, etag: string) {
  // Older exports may only have HTML. Give those rows repeatable ids until
  // the first successful write persists them in the sidecar.
  const marker = /<!-- Davflare revision ([\w-]+) paired -->\s*$/.exec(html);
  const ids = new Set<string>();
  if (jsonText) {
    let sidecar;
    try {
      sidecar = JSON.parse(jsonText);
    } catch {
      throw new BookmarkError("Invalid bookmarks.json", 409);
    }
    if (!Array.isArray(sidecar?.bookmarks)) throw new BookmarkError("Invalid bookmarks.json", 409);
    if (marker && marker[1] !== sidecar.davflareRevision)
      throw new BookmarkError("Inconsistent bookmark files. Reload or repair the sidecar.", 409);
    for (const row of sidecar.bookmarks) {
      if (typeof row?.url !== "string" || !row.url) throw new BookmarkError("Invalid bookmark row", 409);
      if (row.id) ids.add(row.id);
    }
  } else if (marker) throw new BookmarkError("Missing bookmark metadata", 409);
  if (html && !/<dl\b/i.test(html)) throw new BookmarkError("Invalid bookmarks.html", 409);
  const model = codec.parseRemoteLibrary({ html, jsonText });
  model.bookmarks.forEach((item, i) => {
    if (ids.has(item.id)) return;
    let id = "legacy-" + etag + "-" + i;
    while (ids.has(id)) id += "-";
    item.id = id;
    ids.add(id);
  });
  return model;
}

export const onRequestPost: PagesFunction<{ BUCKET: R2Bucket }> = async (context) => {
  const { request, env } = storageContext(context);
  const bucket = env.BUCKET;
  const auth = await authorizeApiKey(request, bucket);
  if (auth instanceof Response) return auth;
  const body = await request.json<Record<string, unknown>>().catch(() => null);
  if (!body || Array.isArray(body) || typeof body !== "object")
    return jsonResponse({ error: "Expected a JSON object" }, 400);
  const raw = body.library === undefined ? "bookmarks" : body.library;
  const library = normalizeDirKey(typeof raw === "string" ? raw : null);
  if (library instanceof Response) return library;
  const htmlKey = library + "/bookmarks.html",
    jsonKey = library + "/bookmarks.json";
  const conflict = () => jsonResponse({ error: "Library changed. Reload before retrying." }, 409);
  try {
    const [html, json] = await Promise.all([bucket.get(htmlKey), bucket.get(jsonKey)]);
    if ((html && isCollectionObject(html)) || (json && isCollectionObject(json)))
      throw new BookmarkError("Bookmark file path is a directory", 409);
    const version = [html?.etag ?? "-", json?.etag ?? "-"].join(":");
    if (body.version !== undefined && body.version !== version) return conflict();
    const [text, sidecar] = await Promise.all([html?.text(), json?.text()]);
    if ((json && !sidecar) || (html && !text)) throw new BookmarkError("Empty bookmark file", 409);
    const model = readLibrary(text ?? "", sidecar ?? "", html?.etag ?? json?.etag ?? "");
    const { data, next } = operate(model, body);
    await touchLastUsed(bucket, auth);
    if (!next || JSON.stringify(next) === JSON.stringify(model))
      return jsonResponse({ library, version, ...data });

    for (const key of [htmlKey, jsonKey]) {
      const denied = await assertLockPermission(request, bucket, key);
      if (denied) return denied;
    }
    for (let path = library; path; path = path.split("/").slice(0, -1).join("/")) {
      const parent = await bucket.head(path);
      if (parent && !isCollectionObject(parent))
        throw new BookmarkError("Library path contains a file", 409);
    }
    await ensureFolderMarkers(bucket, library);
    // HTML is the compare-and-swap gate even for changes confined to JSON.
    // The paired marker prevents readers accepting mixed generations.
    const revision = crypto.randomUUID();
    const htmlText = codec.serializeHtml(next) + "\n<!-- Davflare revision " + revision + " paired -->";
    const jsonText = JSON.stringify({ ...next, davflareRevision: revision });
    const saved = await bucket.put(htmlKey, htmlText, options(html, "text/html"));
    if (!saved) return conflict();
    try {
      const meta = await bucket.put(jsonKey, jsonText, options(json, "application/json"));
      if (meta) return jsonResponse({ library, version: saved.etag + ":" + meta.etag, ...data });
    } catch {
      // An exception after writing HTML must not look like an atomic failure.
    }
    const partial = jsonResponse(
      {
        library,
        partial: true,
        htmlSaved: true,
        jsonSaved: false,
        error: "HTML saved but metadata write failed. Check both files before retrying.",
      },
      503,
    );
    partial.headers.set("X-Davflare-Partial", "1");
    return partial;
  } catch (error) {
    if (error instanceof BookmarkError || error instanceof StorageError)
      return jsonResponse({ error: error.message }, error.status);
    throw error;
  }
};
