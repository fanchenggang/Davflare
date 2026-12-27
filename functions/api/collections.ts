import type { Handler, Env } from "../../worker/http";
import { storageContext, StorageError } from "../_storage";
import { verifyBasicAuth, sha256Hex } from "./_apikey";
import { sources, resolveMembers } from "../collections/sources";
import {
  root,
  validId,
  load,
  cleanup,
  copySelection,
  collectSnapshots,
  Changed,
} from "../collections/store";
import {
  sourceId,
  type CollectionRecord,
  type Publication,
  type Source,
} from "../../shared/collections";

function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
const fail = (error: string, status = 400) => json({ error }, status);
const name = (value: unknown) =>
  typeof value === "string" ? value.trim().slice(0, 120) : "";
const uuid = () => crypto.randomUUID();
type Input = {
  review?: string;
  id: string;
  mutationId: string;
  title?: string;
  pinned?: boolean;
  add?: Source[];
  remove?: string;
  order?: string[];
  relink?: string;
  selection?: string[];
  mode?: Publication["mode"];
  attribution?: boolean;
  action?: string;
};
async function list(bucket: R2Bucket, prefix: string, cursor?: string) {
  const page = await bucket.list({
    prefix: prefix + "records/",
    limit: 32,
    cursor,
  });
  const collections = [];
  for (const o of page.objects) {
    const id = o.key.slice((prefix + "records/").length, -".json".length);
    const current = await load(bucket, prefix, id);
    if (!current || current.doc.deleted) continue;
    const { items, publication, ...meta } = current.doc;
    collections.push({
      ...meta,
      etag: current.etag,
      count: items.length,
      shared: !!publication,
      refs: items.map(sourceId),
    });
  }
  return json({ collections, cursor: page.truncated ? page.cursor : null });
}

async function details(bucket: R2Bucket, doc: CollectionRecord, etag: string) {
  const valid = await resolveMembers(bucket, doc.items);
  const live = new Map(valid.map((x) => [x.id, x]));
  return json({
    ...doc,
    etag,
    items: doc.items.map((x) => live.get(x.id) ?? x),
    unavailable: doc.items.filter((x) => !live.has(x.id)).map((x) => x.id),
  });
}

async function edit(bucket: R2Bucket, doc: CollectionRecord, input: Input) {
  const read = sources(bucket);
  const failures: number[] = [];
  let duplicates = 0;
  if (input.title !== undefined) {
    if (!name(input.title)) return fail("title");
    doc.title = name(input.title);
  }
  if (typeof input.pinned === "boolean") doc.pinned = input.pinned;
  if (input.remove) {
    doc.items = doc.items.filter((x) => x.id !== input.remove);
    if (doc.publication?.mode === "live") {
      doc.publication.items = doc.publication.items.filter(
        (x) => x.id !== input.remove,
      );
      if (!doc.publication.items.length) delete doc.publication;
    }
  }
  if (input.relink) {
    const index = doc.items.findIndex((x) => x.id === input.relink);
    if (index < 0) return fail("missing", 404);
    const current = await read(doc.items[index], input.relink);
    if (!current) return fail("unavailable", 409);
    // Reconnecting the private reference never grants public access.
    doc.items[index] = current;
    if (doc.publication?.mode === "live")
      doc.publication.items = doc.publication.items.filter(
        (x) => x.id !== input.relink,
      );
  }
  if (input.add !== undefined) {
    if (!Array.isArray(input.add) || input.add.length > 100)
      return fail("batch", 413);
    const seen = new Set(doc.items.map(sourceId));
    for (const [index, src] of input.add.entries()) {
      const item = await read(src).catch(() => null);
      if (!item) {
        failures.push(index);
        continue;
      }
      const key = sourceId(item);
      if (seen.has(key)) {
        duplicates++;
        continue;
      }
      seen.add(key);
      doc.items.push(item);
    }
  }
  if (input.order !== undefined) {
    const byId = new Map(doc.items.map((x) => [x.id, x]));
    if (
      !Array.isArray(input.order) ||
      input.order.length !== byId.size ||
      new Set(input.order).size !== byId.size ||
      input.order.some((id) => !byId.has(id))
    )
      return fail("order");
    doc.items = input.order.map((id) => byId.get(id)!);
  }
  return { failures, duplicates };
}

async function publish(bucket: R2Bucket, doc: CollectionRecord, input: Input) {
  const { selection, mode } = input;
  if (
    !Array.isArray(selection) ||
    !selection.length ||
    new Set(selection).size !== selection.length ||
    !["live", "snapshot"].includes(mode || "") ||
    !name(input.title)
  )
    return fail("selection");
  const items = doc.items.filter((m) => selection.includes(m.id));
  if (items.length !== selection.length) return fail("selection");
  const checked = await resolveMembers(bucket, items);
  if (
    checked.length !== items.length ||
    checked.some(
      (item, i) => item.title !== items[i].title && item.kind !== "bookmark",
    )
  )
    return fail("unavailable", 409);
  if (mode === "live" && checked.some((item) => item.snapshotOnly))
    return fail("snapshot-only", 409);
  const pub: Publication = {
    token: doc.publication?.token || uuid(),
    mode: mode!,
    generation: uuid(),
    items: checked,
    title: name(input.title),
    attribution: input.attribution !== false,
    publishedAt: new Date().toISOString(),
  };
  doc.publication = pub;
  return pub;
}
export const onRequest: Handler<Env> = async (ctx) => {
  const { env, request: req } = storageContext(ctx);
  if (!verifyBasicAuth(req, env.WEBDAV_USERNAME, env.WEBDAV_PASSWORD))
    return fail("auth", 401);
  const url = new URL(req.url),
    bucket = env.BUCKET,
    prefix = await root(env);
  const sharing = url.pathname.replace(/\/$/, "") === "/api/collection-shares";
  const method = req.method;
  if (method === "GET") {
    const id = url.searchParams.get("id");
    if (!id)
      return list(bucket, prefix, url.searchParams.get("cursor") || undefined);
    const current = await load(bucket, prefix, id);
    if (!current || current.doc.deleted) return fail("missing", 404);
    return details(bucket, current.doc, current.etag);
  }
  if (!["POST", "DELETE", ...(sharing ? [] : ["PATCH"])].includes(method))
    return fail("method", 405);
  if (
    req.headers.get("X-Davflare-UI") !== "1" ||
    !req.headers.get("Content-Type")?.startsWith("application/json")
  )
    return fail("origin", 403);
  const input = await req.json<Input>().catch(() => null);
  if (!input) return fail("invalid");
  const adapter = bucket as R2Bucket & {
    checkCollectionWrites?: () => Promise<boolean>;
  };
  if (adapter.checkCollectionWrites && !(await adapter.checkCollectionWrites()))
    return fail("conditional-write", 503);
  if (sharing && method === "POST" && input.action === "cleanup") {
    return json(
      await collectSnapshots(
        bucket,
        prefix,
        url.searchParams.get("cursor") || undefined,
      ),
    );
  }
  if (!validId(input.id) || !validId(input.mutationId)) return fail("invalid");
  const { id, mutationId } = input;
  const now = new Date().toISOString();
  const current = await load(bucket, prefix, id);
  const create = !sharing && method === "POST";
  if (current?.doc.revision === mutationId)
    return json({ ...current.doc, etag: current.etag, repeated: true });
  if (create && current) return fail("exists", 409);
  if (create && !name(input.title)) return fail("title");
  if (!create && (!current || current.doc.deleted)) return fail("missing", 404);
  if (current && req.headers.get("If-Match") !== current.etag)
    return fail("conflict", 412);
  const doc: CollectionRecord = current?.doc ?? {
    schema: 1,
    id,
    title: name(input.title),
    pinned: false,
    items: [],
    revision: mutationId,
    updatedAt: now,
  };
  const old = doc.publication;
  let prepared: Publication | undefined;
  let outcome: { failures: number[]; duplicates: number } | undefined;
  if (sharing) {
    if (method === "DELETE") delete doc.publication;
    else {
      const pub = await publish(bucket, doc, input);
      if (pub instanceof Response) return pub;
      const review = await sha256Hex(
        JSON.stringify([
          doc.revision,
          pub.title,
          pub.mode,
          pub.attribution,
          pub.items,
        ]),
      );
      if (input.action === "preview")
        return json({
          review,
          title: pub.title,
          items: pub.items.map(({ id, title, url, version }) => ({
            id,
            title,
            url,
            version,
          })),
        });
      if (input.action !== "publish") return fail("action");
      if (input.review !== review) return fail("unavailable", 409);
      prepared = pub;
    }
  } else if (method === "DELETE") {
    if (old) return fail("published", 409);
    doc.deleted = true;
    doc.items = [];
    doc.title = "";
  } else {
    const result = await edit(bucket, doc, input);
    if (result instanceof Response) return result;
    outcome = result;
  }
  doc.revision = mutationId;
  doc.updatedAt = now;
  if (new TextEncoder().encode(JSON.stringify(doc)).length > 1024 * 1024)
    return fail("size", 413);
  const discard = async (pub?: Publication) =>
    cleanup(bucket, prefix, pub).catch(() =>
      console.warn("Collection copy cleanup pending"),
    );
  if (prepared?.mode === "snapshot") {
    try {
      await copySelection(bucket, prefix, prepared, id);
    } catch (err) {
      await discard(prepared);
      return fail(
        "snapshot",
        err instanceof Changed
          ? 409
          : err instanceof StorageError
            ? err.status
            : 503,
      );
    }
  }
  let saved;
  try {
    saved = await bucket.put(
      prefix + "records/" + id + ".json",
      JSON.stringify(doc),
      {
        onlyIf: current
          ? { etagMatches: current.etag.replace(/^"|"$/g, "") }
          : { etagDoesNotMatch: "*" },
        httpMetadata: { contentType: "application/json" },
      },
    );
  } catch (err) {
    // The store may have committed despite a transport error. Never discard
    // a potentially active generation, or replay an unconfirmed mutation.
    const check = await load(bucket, prefix, id).catch(() => null);
    if (check?.doc.revision === mutationId) {
      if (old && old.generation !== check.doc.publication?.generation)
        await discard(old);
      return json({ ...check.doc, etag: check.etag, ...outcome });
    }
    if (err instanceof StorageError && err.status === 507)
      await discard(prepared);
    return fail("unconfirmed", err instanceof StorageError ? err.status : 503);
  }
  if (!saved) {
    await discard(prepared);
    return fail("conflict", 412);
  }
  if (old && old.generation !== doc.publication?.generation) await discard(old);
  return json({ ...doc, etag: saved.httpEtag, ...outcome });
};
