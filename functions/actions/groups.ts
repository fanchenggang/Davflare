import type { CollectionRecord, Source } from "../../shared/collections";
import { validPath, inScope } from "../../shared/keyPolicy";
import { onRequest as collections } from "../api/collections";
import { load, root } from "../collections/store";
import { sources } from "../collections/sources";
import {
  check,
  definition,
  invoke,
  need,
  params,
  path,
  prepare,
  query,
  taskId,
  text,
  type Params,
  type Runtime,
} from "./base";

function visible(r: Runtime, doc: CollectionRecord) {
  const allowed = (s: Source) => inScope(r.key.policy, s.kind === "file" ? s.key : s.library);
  return (
    !!r.key.policy &&
    !doc.deleted &&
    (r.key.policy.directories === "all" || doc.items.length > 0) &&
    doc.items.every(allowed) &&
    (!doc.publication || doc.publication.items.every(allowed))
  );
}
function summary(doc: CollectionRecord) {
  return {
    id: doc.id,
    title: doc.title,
    count: doc.items.length,
    shared: !!doc.publication,
    updatedAt: doc.updatedAt,
  };
}
export async function findCollections(r: Runtime, p: Params) {
  check(r.key.policy, "Create a key with explicit permissions", 403);
  const prefix = (await root(r.ctx.env)) + "records/";
  const page = await r.ctx.env.BUCKET.list({
    prefix,
    limit: 32,
    cursor: p.collectionCursor ? text(p.collectionCursor) : undefined,
  });
  const items = [];
  for (const item of page.objects) {
    const doc = await (await r.ctx.env.BUCKET.get(item.key))?.json<CollectionRecord>();
    if (doc && visible(r, doc) && doc.title.toLowerCase().includes(String(p.query ?? "").toLowerCase()))
      items.push(summary(doc));
  }
  return { items, cursor: page.truncated ? page.cursor : null };
}
async function current(r: Runtime, id: unknown) {
  check(r.key.policy, "Requires a policy key", 403);
  const row = await load(r.ctx.env.BUCKET, await root(r.ctx.env), text(id));
  check(row && visible(r, row.doc), "Collection unavailable", 404);
  return row;
}
async function add(r: Runtime, p: Params, create: boolean) {
  check(r.key.policy, "Requires a policy key", 403);
  const row = create ? null : await current(r, p.id);
  const id = row?.doc.id ?? taskId();
  const title = row?.doc.title ?? text(p.title);
  check(Array.isArray(p.add) && p.add.length > 0 && p.add.length <= 100);
  const get = sources(r.ctx.env.BUCKET);
  const selected: Source[] = [];
  const revisions = [];
  for (const item of p.add) {
    const s = params(item);
    check(s.kind === "file" || s.kind === "bookmark");
    const src: Source =
      s.kind === "file"
        ? { kind: "file", key: path(s.key) }
        : { kind: "bookmark", library: path(s.library), bookmarkId: text(s.bookmarkId) };
    const location = src.kind === "file" ? src.key : src.library;
    need(r, "read", location);
    const member = await get(src);
    check(member, "Unsynced bookmark or file unavailable", 409);
    selected.push(src);
    revisions.push([member.identity, member.version, member.title]);
  }
  return prepare(
    { title, add: selected },
    async () => {
      const result = await invoke<CollectionRecord & { failures?: number[]; duplicates?: number }>(
        r,
        collections,
        "collections",
        create ? "POST" : "PATCH",
        { id, mutationId: taskId(), add: selected, ...(create ? { title } : {}) },
        {},
        row?.etag,
      );
      return { ...summary(result), failures: result.failures, duplicates: result.duplicates };
    },
    JSON.stringify([row?.etag, revisions]),
  );
}

export const groupActions = {
  collection_list: query("query?, collectionCursor?", findCollections),
  collection_get: query("id; list private references and member IDs", async (r, p) => {
    const { doc } = await current(r, p.id);
    return {
      ...summary(doc),
      items: doc.items.map((x) => ({
        id: x.id,
        title: x.title,
        ...(x.kind === "file" ? { key: x.key } : { library: x.library, bookmarkId: x.bookmarkId }),
      })),
    };
  }),
  collection_create: definition(
    "write",
    ["read", "modify"],
    "title, add: [{kind:file,key} or {kind:bookmark,library,bookmarkId}]",
    (r, p) => add(r, p, true),
  ),
  collection_add: definition(
    "write",
    ["read", "modify"],
    "id, add: [{kind:file,key} or {kind:bookmark,library,bookmarkId}]",
    (r, p) => add(r, p, false),
  ),
  collection_publish: definition(
    "share",
    ["read", "share"],
    "id, title, selection: member IDs, mode?: snapshot|live; preview with dryRun",
    async (r, p) => {
      const { doc, etag } = await current(r, p.id);
      check(Array.isArray(p.selection) && p.selection.length > 0 && p.selection.every(validPath));
      const input = {
        id: doc.id,
        mutationId: taskId(),
        title: text(p.title),
        mode: p.mode ?? "snapshot",
        selection: p.selection,
      };
      const preview = await invoke<{
        review: string;
        items: { id: string; title: string; version: string; url?: string }[];
      }>(r, collections, "collection-shares", "POST", { ...input, action: "preview" }, {}, etag);
      return prepare(
        {
          id: doc.id,
          title: input.title,
          mode: input.mode,
          items: preview.items.map(({ id, title, version, url }) => ({
            id,
            title,
            version,
            ...(url ? { host: new URL(url).hostname, hasPrivateParameters: /[?#]/.test(url) } : {}),
          })),
        },
        async () => {
          const saved = await invoke<CollectionRecord>(
            r,
            collections,
            "collection-shares",
            "POST",
            { ...input, action: "publish", review: preview.review },
            {},
            etag,
          );
          return {
            ...summary(saved),
            url: new URL("/showcase/" + doc.id + "/" + saved.publication!.token, r.ctx.request.url).href,
          };
        },
        preview.review,
      );
    },
  ),
  collection_revoke: definition("share", ["read", "share"], "id; revoke public selection", async (r, p) => {
    const { doc, etag } = await current(r, p.id);
    return prepare(
      summary(doc),
      async () => {
        await invoke(
          r,
          collections,
          "collection-shares",
          "DELETE",
          { id: doc.id, mutationId: taskId() },
          {},
          etag,
        );
        return { revoked: true };
      },
      etag,
    );
  }),
};
