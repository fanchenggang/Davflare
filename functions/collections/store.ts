import { INTERNAL_PREFIX, sha256Hex } from "../api/_apikey";
import type { Env } from "../../worker/http";
import type { CollectionRecord, Publication } from "../../shared/collections";
import { lineage } from "./sources";

export const validId = (s: unknown): s is string =>
  typeof s === "string" && /^[a-f0-9-]{36}$/.test(s);
export const root = async (env: Env) =>
  INTERNAL_PREFIX +
  "collections/" +
  (await sha256Hex(env.WEBDAV_USERNAME)) +
  "/";
export const copyKey = (prefix: string, pub: Publication, id: string) =>
  prefix + "copies/" + pub.generation + "/" + id;

export async function load(bucket: R2Bucket, prefix: string, id: string) {
  if (!validId(id)) return null;
  const obj = await bucket.get(prefix + "records/" + id + ".json");
  if (!obj) return null;
  const doc = await obj.json<CollectionRecord>();
  if (doc.schema !== 1 || doc.id !== id) throw Error("Unsupported collection");
  return { doc, etag: obj.httpEtag };
}

export async function copySelection(
  bucket: R2Bucket,
  prefix: string,
  pub: Publication,
  owner: string,
) {
  if (!pub.items.some((m) => m.kind === "file")) return;
  const start = Date.now();
  if (!(await bucket.put(markerKey(prefix, pub.generation), owner)))
    throw new Changed();
  for (const m of pub.items) {
    if (m.kind !== "file") continue;
    const src = await bucket.get(m.key);
    if (!src || lineage(src) !== m.identity || src.httpEtag !== m.version)
      throw new Changed();
    const copied = await bucket.put(copyKey(prefix, pub, m.id), src.body, {
      httpMetadata: { contentType: m.image || "application/octet-stream" },
    });
    if (!copied || copied.size !== src.size) throw new Changed();
    // Never allow an abandoned copy job to become active during collection.
    if (Date.now() - start >= hour) throw new Changed();
  }
}
export class Changed extends Error {}
export async function cleanup(
  bucket: R2Bucket,
  prefix: string,
  pub?: Publication,
) {
  if (pub?.mode !== "snapshot") return;
  const keys = pub.items
    .filter((m) => m.kind === "file")
    .map((m) => copyKey(prefix, pub, m.id));
  if (!keys.length) return;
  for (let i = 0; i < keys.length; i += 32)
    await bucket.delete(keys.slice(i, i + 32));
  await bucket.delete(markerKey(prefix, pub.generation));
}

// Each publication has a fresh, server-generated generation. A marker is
// written before copying, and removed only after the entire generation is gone.
const markerKey = (prefix: string, generation: string) =>
  prefix + "staging/" + generation;
const hour = 3600000;
export async function collectSnapshots(
  bucket: R2Bucket,
  prefix: string,
  cursor?: string,
) {
  const staging = prefix + "staging/";
  const markers = await bucket.list({ prefix: staging, cursor, limit: 8 });
  let removed = 0;
  for (const entry of markers.objects) {
    const generation = entry.key.slice(staging.length);
    if (
      !validId(generation) ||
      !(Date.now() - entry.uploaded.getTime() >= 24 * hour)
    )
      continue;
    const owner = await (await bucket.get(entry.key))?.text();
    if (!validId(owner)) continue;
    const current = await load(bucket, prefix, owner);
    if (!current || current.doc.publication?.generation === generation)
      continue;
    const path = prefix + "copies/" + generation + "/";
    const files = await bucket.list({ prefix: path, limit: 32 });
    const keys = files.objects.map((o) => o.key);
    if (!keys.every((k) => k.startsWith(path) && validId(k.slice(path.length))))
      continue;
    if (keys.length) await bucket.delete(keys);
    removed += keys.length;
    // Retry this marker on a new request to bound subrequests per invocation.
    if (files.truncated) return { removed, cursor: cursor || "" };
    await bucket.delete(entry.key);
  }
  return { removed, cursor: markers.truncated ? markers.cursor : null };
}
