import { codec, type Entry } from "../_bookmarks";
import {
  isCollectionObject,
  normalizeFileKey,
  normalizeDirKey,
} from "../api/_apikey";
import type { Member, Source } from "../../shared/collections";

// A normal overwrite starts a new lineage. Only a version-checked in-app edit
// can carry the previous lineage forward. Legacy objects are never rewritten.
export function lineage(object: R2Object) {
  return (
    object.customMetadata?.dfLineage ||
    [object.version, object.uploaded.getTime(), object.etag].join(":")
  );
}
export function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function sources(bucket: R2Bucket) {
  const cache = new Map<string, Promise<Map<string, Entry>>>();
  async function library(path: string) {
    const [html, sidecar] = await Promise.all([
      bucket.get(path + "/bookmarks.html"),
      bucket.get(path + "/bookmarks.json"),
    ]);
    const rows = new Map<string, Entry>();
    if (!html || !sidecar) return rows;
    const marker = codec.revisionOf(await html.text());
    const data = await sidecar.json<{
      bookmarks: Entry[];
      davflareRevision?: string;
    }>();
    if (
      !marker ||
      data.davflareRevision !== marker ||
      !Array.isArray(data.bookmarks)
    )
      return rows;
    const seen = new Set<string>();
    for (const b of data.bookmarks) {
      if (typeof b?.id !== "string") continue;
      if (seen.has(b.id)) {
        rows.delete(b.id);
        continue;
      }
      seen.add(b.id);
      if (b.id && !b.deleted && typeof b.title === "string" && safeUrl(b.url))
        rows.set(b.id, b);
    }
    return rows;
  }
  return async (
    src: Source,
    id: string = crypto.randomUUID(),
  ): Promise<Member | null> => {
    if (
      src?.kind === "bookmark" &&
      typeof src.library === "string" &&
      normalizeDirKey(src.library) === src.library
    ) {
      if (!cache.has(src.library)) cache.set(src.library, library(src.library));
      const row = (await cache.get(src.library)!).get(src.bookmarkId);
      if (!row) return null;
      return {
        kind: "bookmark",
        id,
        library: src.library,
        bookmarkId: row.id,
        title: row.title || row.url,
        url: row.url,
        identity: row.url,
      };
    }
    if (
      src?.kind !== "file" ||
      typeof src.key !== "string" ||
      normalizeFileKey(src.key) !== src.key
    )
      return null;
    const object = await bucket.head(src.key);
    if (!object || isCollectionObject(object)) return null;
    const type =
      object.httpMetadata?.contentType?.split(";")[0].toLowerCase() || "";
    return {
      kind: "file",
      id,
      key: src.key,
      title: src.key.split("/").pop()!,
      identity: lineage(object),
      version: object.httpEtag,
      snapshotOnly:
        (!object.version && !object.customMetadata?.dfLineage) || undefined,
      size: object.size,
      image: /^image\/(png|jpeg|gif|webp|avif)$/.test(type) ? type : undefined,
    };
  };
}

export async function resolveMembers(bucket: R2Bucket, items: Member[]) {
  const read = sources(bucket);
  const result: Member[] = [];
  for (const item of items) {
    const current = await read(item, item.id).catch(() => null);
    if (current && current.identity === item.identity) result.push(current);
  }
  return result;
}
