import type { IconDraft, IconLibrary } from "../shared/iconLibrary";
import { loadFeatureFlags } from "./_flags";
import { storageContext } from "./_storage";
import { isSessionOrKeyAuthorized, jsonResponse, textResponse } from "./api/_apikey";
import type { Handler } from "../worker/http";

export interface IconEnv {
  BUCKET: R2Bucket;
  WEBDAV_USERNAME: string;
  WEBDAV_PASSWORD: string;
}

// One conditional write covers both the private draft and its published snapshot.
export interface StoredLibrary {
  draft: IconDraft;
  published?: { token: string; snapshot: IconDraft };
}
export const prefix = "_$flaredrive$/icon-libraries/";
export const validId = /^[0-9a-f]{32}$/;
export const newId = () => crypto.randomUUID().replaceAll("-", "");
export const conflict = () => textResponse("Library changed", 412);

export function owner(handler: Handler<IconEnv>): Handler<IconEnv> {
  return async (context) => {
    const scoped = storageContext(context);
    const { request, env } = scoped;
    if (!(await isSessionOrKeyAuthorized(request, env.BUCKET, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD)))
      return textResponse("Unauthorized", 401);
    if (!(await loadFeatureFlags(env.BUCKET)).imageHost) return textResponse("Not Found", 404);
    return handler(scoped);
  };
}

function view(origin: string, id: string, record: StoredLibrary, etag: string): IconLibrary {
  const url = record.published
    ? origin + "/api/icon-subscriptions?id=" + id + "." + record.published.token
    : null;
  return { ...record.draft, id, etag, url };
}

export async function listLibraries(bucket: R2Bucket, origin: string) {
  const libraries: IconLibrary[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    for (const object of page.objects) {
      const item = await bucket.get(object.key);
      const record = await item?.json<StoredLibrary | null>();
      if (item && record?.draft)
        libraries.push(view(origin, item.key.slice(prefix.length), record, item.etag));
    }
    if (!page.truncated) break;
    cursor = page.cursor;
  } while (cursor);
  return libraries;
}

export async function writeLibrary(
  bucket: R2Bucket,
  origin: string,
  id: string,
  record: StoredLibrary,
  etag?: string,
) {
  const saved = await bucket.put(prefix + id, JSON.stringify(record), {
    onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "application/json" },
  });
  return saved ? jsonResponse({ library: view(origin, id, record, saved.etag) }) : conflict();
}

export async function currentLibrary(request: Request, bucket: R2Bucket, id: string) {
  if (!validId.test(id)) return null;
  const item = await bucket.get(prefix + id);
  if (!item || request.headers.get("If-Match") !== item.httpEtag) return null;
  const record = await item.json<StoredLibrary | null>();
  return record?.draft ? { record, etag: item.etag } : null;
}
