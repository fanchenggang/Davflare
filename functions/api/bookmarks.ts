import type { Handler } from "../../worker/http";
import { BookmarkError, codec, operate } from "../_bookmarks";
import { reconcileFailedPut, storageContext, StorageError } from "../_storage";
import { assertLockPermission, getPreservedCustomMetadata } from "../webdav/davLock";
import {
  authorizeApiKey,
  INTERNAL_PREFIX,
  sha256Hex,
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

type Recovery = {
  library: string;
  htmlHash: string;
  previousMetadata: string | null;
  json: string;
};

function recoveryKey(revision: string) {
  return INTERNAL_PREFIX + "bookmarks-recovery/" + revision + ".json";
}

function incomplete(library: string, revision: string, status: number) {
  const response = jsonResponse({
    library, revision, partial: true, htmlSaved: true, jsonSaved: false,
    error: "Metadata pending. Retry with action repair and this revision.",
  }, status);
  response.headers.set("X-Davflare-Partial", "1");
  return response;
}

async function discard(bucket: R2Bucket, key: string) {
  // Failure to collect a journal must not turn an already committed edit into a retry.
  try { await bucket.delete(key); }
  catch { console.warn("bookmark recovery cleanup failed"); }
}

function readLibrary(html: string, jsonText: string, etag: string) {
  // Older exports may only have HTML. Give those rows repeatable ids until
  // the first successful write persists them in the sidecar.
  const marker = codec.revisionOf(html);
  const ids = new Set<string>();
  if (jsonText) {
    let sidecar;
    try {
      sidecar = JSON.parse(jsonText);
    } catch {
      throw new BookmarkError("Invalid bookmarks.json", 409);
    }
    if (!Array.isArray(sidecar?.bookmarks)) throw new BookmarkError("Invalid bookmarks.json", 409);
    if (marker && marker !== sidecar.davflareRevision)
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

export const onRequestPost: Handler<{ BUCKET: R2Bucket }> = async (context) => {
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
    const marker = codec.revisionOf(text ?? "");
    if (body.action === "repair") {
      if (typeof body.revision !== "string" || !body.revision) throw new BookmarkError("Missing revision");
      if (!marker || marker !== body.revision || !html || !text) return conflict();
      const key = recoveryKey(marker);
      const record = await bucket.get(key);
      const pending = await record?.json<Recovery>();
      if (pending && (pending.library !== library || pending.htmlHash !== await sha256Hex(text))) return conflict();
      await touchLastUsed(bucket, auth);
      if (!pending || sidecar === pending.json) {
        // Repeated repair after a successful PUT (including a lost response).
        readLibrary(text, sidecar ?? "", html.etag);
        if (pending) {
          await reconcileFailedPut(bucket, jsonKey);
          await discard(bucket, key);
        }
        return jsonResponse({ library, version, repaired: false });
      }
      if (pending.previousMetadata !== (json?.etag ?? null)) return conflict();
      readLibrary(text, pending.json, html.etag);
      for (const path of [htmlKey, jsonKey]) {
        const denied = await assertLockPermission(request, bucket, path);
        if (denied) return denied;
      }
      await reconcileFailedPut(bucket, jsonKey);
      if ((await bucket.head(htmlKey))?.etag !== html.etag) return conflict();
      let saved;
      try { saved = await bucket.put(jsonKey, pending.json, options(json, "application/json")); }
      catch { return incomplete(library, marker, 503); }
      if (!saved) return conflict();
      await discard(bucket, key);
      return jsonResponse({ library, repaired: true, version: html.etag + ":" + saved.etag });
    }
    let model;
    try {
      model = readLibrary(text ?? "", sidecar ?? "", html?.etag ?? json?.etag ?? "");
    } catch (error) {
      // A revision string inside a note is not proof of a matching sidecar.
      if (marker) {
        const pending = await bucket.get(recoveryKey(marker));
        if (pending && (await pending.json<Recovery>()).library === library)
          return incomplete(library, marker, 409);
      }
      throw error;
    }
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
    const {revision, html: htmlText, json: jsonText} =
      codec.encodePair(codec.serializeHtml(next), JSON.stringify(next));
    // Stage recovery before either public file changes. Use the quota wrapper;
    // concurrent writers have independent journals and still compete on HTML.
    const key = recoveryKey(revision);
    const recovery: Recovery = { library, htmlHash: await sha256Hex(htmlText),
      previousMetadata: json?.etag ?? null, json: jsonText };
    await bucket.put(key, JSON.stringify(recovery));
    let saved;
    try { saved = await bucket.put(htmlKey, htmlText, options(html, "text/html")); }
    catch (error) {
      // A lost response may have committed the HTML. Keep its recovery data.
      await reconcileFailedPut(bucket, htmlKey);
      const current = await bucket.get(htmlKey);
      if (current && await current.text() === htmlText) return incomplete(library, revision, 503);
      await discard(bucket, key);
      throw error;
    }
    if (!saved) {
      await discard(bucket, key);
      return conflict();
    }
    try {
      const meta = await bucket.put(jsonKey, jsonText, options(json, "application/json"));
      if (meta) {
        await discard(bucket, key);
        return jsonResponse({ library, version: saved.etag + ":" + meta.etag, ...data });
      }
    } catch {
      // Retain the journal even when the metadata PUT outcome is uncertain.
    }
    return incomplete(library, revision, 503);
  } catch (error) {
    if (error instanceof BookmarkError || error instanceof StorageError)
      return jsonResponse({ error: error.message }, error.status);
    throw error;
  }
};
