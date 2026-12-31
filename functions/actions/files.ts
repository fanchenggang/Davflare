import { listMetadata } from "../api/_scope";
import { inScope } from "../../shared/keyPolicy";
import { isCollectionObject, isInternalKey, sha256Hex } from "../api/_apikey";
import { onRequestPost as rename } from "../api/rename";
import { onRequestPost as mkdir } from "../api/mkdir";
import { onRequestDelete as remove } from "../api/delete";
import { onRequestPost as bookmarks } from "../api/bookmarks";
import { onRequestGet as trash } from "../api/trash";
import { onRequest as history } from "../api/history";
import { versionPrefix } from "../_history";
import type { Entry } from "../_bookmarks";
import { withStorageQuota } from "../_storage";
import { decodeUploadContent, encodeBase64 } from "../_mcpBytes";
import {
  check,
  definition,
  invoke,
  need,
  path,
  prepare,
  query,
  text,
  type Params,
  type Runtime,
} from "./base";
import { findCollections } from "./groups";

async function scan(r: Runtime, p: Params, report = false) {
  const prefix = p.path ? path(p.path) : "";
  if (prefix) need(r, "read", prefix);
  const q = String(p.query ?? "").toLowerCase();
  const limit = Number(p.limit ?? 200);
  check(Number.isSafeInteger(limit) && limit > 0 && limit <= 500);
  const page = await listMetadata(
    r.ctx.env.BUCKET,
    r.key.policy,
    prefix ? prefix + "/" : "",
    limit,
    p.cursor ? text(p.cursor) : undefined,
  );
  const files = page.objects
    .filter(
      (o) =>
        !isInternalKey(o.key) &&
        inScope(r.key.policy, o.key) &&
        o.key.toLowerCase().includes(q) &&
        o.size >= Number(p.minBytes ?? 0) &&
        o.size <= Number(p.maxBytes ?? Number.MAX_SAFE_INTEGER) &&
        (!p.type || o.httpMetadata?.contentType?.startsWith(text(p.type))) &&
        (!p.since || o.uploaded.getTime() >= Date.parse(text(p.since))),
    )
    .map((o) => ({
      path: o.key,
      size: o.size,
      updated: o.uploaded,
      folder: isCollectionObject(o),
      type: o.httpMetadata?.contentType,
      ...(report ? { etag: o.etag } : {}),
    }));
  const items = files.filter((i) => !i.folder);
  const stats = {
    files: items.length,
    folders: files.length - items.length,
    bytes: items.reduce((sum, i) => sum + i.size, 0),
  };
  const cursor = page.truncated ? page.cursor : null;
  if (!report) return { files, stats, cursor };
  const groups = new Map<string, string[]>();
  for (const item of items) {
    const key = item.size + ":" + item.etag;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item.path);
  }
  return {
    stats,
    cursor,
    largest: items.sort((a, b) => b.size - a.size).slice(0, 20),
    duplicateCandidates: [...groups.values()].filter((g) => g.length > 1),
    files: items,
  };
}

async function libraryPage(r: Runtime, p: Params) {
  const library = path(p.library ?? "bookmarks");
  need(r, "read", library);
  return invoke<{ items: Entry[]; version: string; nextOffset: number | null }>(
    r,
    bookmarks,
    "bookmarks",
    "POST",
    { action: "list", library, limit: 500, offset: p.offset ?? 0 },
  );
}

async function findBookmarks(r: Runtime, p: Params) {
  const library = path(p.library ?? "bookmarks");
  if (!inScope(r.key.policy, library)) return { items: [], nextOffset: null };
  const page = await libraryPage(r, p);
  const q = String(p.query ?? "").toLowerCase();
  return {
    items: page.items
      .filter((x) => [x.title, ...x.tags].join(" ").toLowerCase().includes(q))
      .map(({ id, title, tags }) => ({ id, title, tags, library })),
    nextOffset: page.nextOffset,
    version: page.version,
  };
}

async function regular(r: Runtime, key: string) {
  const obj = await r.ctx.env.BUCKET.head(key);
  check(obj && !isCollectionObject(obj), "Expected an existing file", 404);
  return obj;
}

async function duplicates(r: Runtime, p: Params) {
  const library = path(p.library ?? "bookmarks");
  need(r, "read", library);
  const { items, version, nextOffset } = await invoke<{
    items: { items: Entry[] }[];
    version: string;
    nextOffset: number | null;
  }>(r, bookmarks, "bookmarks", "POST", {
    action: "duplicates",
    library,
    limit: 100,
    offset: p.offset ?? 0,
  });
  return { items: items.map((g) => g.items.map(({ id, title }) => ({ id, title }))), version, nextOffset };
}

export const fileActions = {
  find: query(
    "source?: all|bookmarks|collections|files, query?, path?, type? (MIME prefix), minBytes?, maxBytes?, since?, library?, cursor?, offset?, collectionCursor?, limit?; page by source.",
    async (r, p) => {
      const source = p.source ?? "all";
      check(
        typeof source === "string" && ["all", "files", "bookmarks", "collections"].includes(source),
        "Invalid search source",
      );
      return {
        ...(["all", "files"].includes(String(source)) ? await scan(r, p) : {}),
        ...(["all", "bookmarks"].includes(String(source)) ? { bookmarks: await findBookmarks(r, p) } : {}),
        ...(["all", "collections"].includes(String(source)) && r.key.policy
          ? { collections: await findCollections(r, p) }
          : {}),
      };
    },
  ),
  storage_report: query(
    "path?, cursor?, limit?; page totals, largest files and duplicate candidates by size + ETag (not proof of equality)",
    (r, p) => scan(r, p, true),
  ),
  file_upload: definition(
    "write",
    ["upload"],
    "path, content, encoding?: utf8|base64; new small files only, 64 KiB request limit",
    async (r, p) => {
      const key = path(p.path);
      need(r, "upload", key);
      check(typeof p.content === "string" && (!p.encoding || typeof p.encoding === "string"));
      const decoded = decodeUploadContent(p.content, String(p.encoding || "utf8"));
      check(decoded.ok, "Invalid upload encoding");
      const bucket = r.ctx.env.BUCKET;
      check(
        !(await bucket.list({ prefix: key + "/", limit: 1 })).objects.length && !(await bucket.head(key)),
        "Cannot create file",
        409,
      );
      return prepare(
        { path: key, size: decoded.bytes.length },
        async () => {
          const saved = await bucket.put(key, decoded.bytes, {
            onlyIf: { etagDoesNotMatch: "*" },
            httpMetadata: { contentType: "application/octet-stream" },
          });
          check(saved, "Cannot create file", 409);
          return { path: key, size: saved.size };
        },
        await sha256Hex(p.content),
      );
    },
  ),
  file_move: definition(
    "write",
    ["modify"],
    "path, to; move or rename a file without overwrite",
    async (r, p) => {
      const from = path(p.path),
        to = path(p.to);
      need(r, "modify", from, to);
      const obj = await regular(r, from);
      check(
        from !== to &&
          !to.startsWith(from + "/") &&
          !(await r.ctx.env.BUCKET.head(to)) &&
          !(await r.ctx.env.BUCKET.list({ prefix: to + "/", limit: 1 })).objects.length,
        "Destination conflict: " + to,
        409,
      );
      return prepare({ from, to }, () => invoke(r, rename, "rename", "POST", { from, to }), obj.etag);
    },
  ),
  folder_create: definition("write", ["upload"], "path", async (r, p) => {
    const key = path(p.path);
    need(r, "upload", key);
    return prepare({ path: key }, () => invoke(r, mkdir, "mkdir", "POST", { path: key }));
  }),
  file_delete: definition("delete", ["delete"], "path; trash a file", async (r, p) => {
    const key = path(p.path);
    need(r, "delete", key);
    const obj = await regular(r, key);
    check(
      !(await r.ctx.env.BUCKET.list({ prefix: key + "/", limit: 1 })).objects.length,
      "File also contains descendants",
      409,
    );
    return prepare(
      { path: key },
      () => invoke(r, remove, "delete", "DELETE", undefined, { path: key, soft: "1" }),
      obj.etag,
    );
  }),
  file_read: definition(
    "content",
    ["read"],
    "path, purpose, offset? (bytes); reads one 256 KiB chunk",
    async (r, p) => {
      const key = path(p.path),
        purpose = text(p.purpose);
      need(r, "read", key);
      const obj = await regular(r, key),
        offset = Number(p.offset ?? 0);
      check(Number.isSafeInteger(offset) && offset >= 0 && offset <= obj.size);
      return prepare(
        { path: key, purpose, offset, size: obj.size },
        async () => {
          if (offset === obj.size) return { content: "", nextOffset: null };
          const file = await r.ctx.env.BUCKET.get(key, {
            range: { offset, length: 262144 },
            onlyIf: { etagMatches: obj.etag },
          });
          check(file && "body" in file, "Changed", 409);
          const bytes = new Uint8Array(await file.arrayBuffer());
          return {
            encoding: "base64",
            content: encodeBase64(bytes),
            nextOffset: offset + bytes.length < obj.size ? offset + bytes.length : null,
          };
        },
        obj.etag,
      );
    },
  ),
  trash_entries: query("List deleted files and folders visible to this key", async (r) => {
    const rows = await invoke<Array<{ originalKey: string }>>(r, trash, "trash");
    return rows.filter((i) => inScope(r.key.policy, i.originalKey));
  }),
  bookmark_report: query("library?, offset?; category and tag counts for this page", async (r, p) => {
    const page = await libraryPage(r, p);
    function counts(values: string[]) {
      const map = new Map<string, number>();
      for (const x of values) map.set(x, (map.get(x) || 0) + 1);
      return Object.fromEntries(map);
    }
    return {
      nextOffset: page.nextOffset,
      folders: counts(page.items.map((b) => b.folder)),
      tags: counts(page.items.flatMap((b) => b.tags)),
    };
  }),
  bookmark_read: definition(
    "content",
    ["read"],
    "library?, id, purpose; return URL and notes",
    async (r, p) => {
      const library = path(p.library ?? "bookmarks"),
        id = text(p.id);
      need(r, "read", library);
      const { item, version } = await invoke<{ item: Entry; version: string }>(
        r,
        bookmarks,
        "bookmarks",
        "POST",
        { library, id, action: "get" },
      );
      check(!item.deleted, "Deleted bookmark", 404);
      return prepare(
        { library, id, title: item.title, purpose: text(p.purpose) },
        async () => item,
        version,
      );
    },
  ),
  bookmark_add: definition(
    "write",
    ["read", "modify"],
    "library?, url, title?, folder?, tags?; merges existing URLs",
    async (r, p) => {
      const library = path(p.library ?? "bookmarks");
      need(r, "read", library);
      need(r, "modify", library);
      const { version } = await libraryPage(r, { library });
      const body = {
        action: "add",
        library,
        url: text(p.url),
        title: p.title,
        folder: p.folder,
        tags: p.tags,
        version,
      };
      return prepare(
        body,
        async () => {
          const { item, status } = await invoke<{ item: Entry; status: string }>(
            r,
            bookmarks,
            "bookmarks",
            "POST",
            body,
          );
          return { status, id: item.id };
        },
        version,
      );
    },
  ),
  bookmark_duplicates: query("library?, offset?; duplicate URL groups by ID and title", async (r, p) =>
    duplicates(r, p),
  ),
  bookmark_dedupe: definition(
    "delete",
    ["read", "modify", "delete"],
    "library?, version from bookmark_duplicates; merge and trash duplicates",
    async (r, p) => {
      const library = path(p.library ?? "bookmarks");
      need(r, "modify", library);
      need(r, "delete", library);
      const { items, version, nextOffset } = await duplicates(r, { library });
      check(
        version === p.version && !nextOffset && items.length,
        "Review up to 100 current groups before merging",
        409,
      );
      return prepare(
        { library, items },
        () => invoke(r, bookmarks, "bookmarks", "POST", { action: "dedupe", library, version }),
        version,
      );
    },
  ),
  bookmark_edit: definition(
    "write",
    ["read", "modify"],
    "library?, ids[], folder OR tags[]; use ids and version from find",
    async (r, p) => {
      const library = path(p.library ?? "bookmarks");
      need(r, "modify", library);
      need(r, "read", library);
      check(Array.isArray(p.ids) && p.ids.length > 0 && p.ids.length <= 100);
      const ids = p.ids.map(text),
        version = text(p.version);
      const op =
        p.folder !== undefined
          ? { action: "move", folder: text(p.folder) }
          : { action: "tag", tags: Array.isArray(p.tags) ? p.tags.map(text) : [] };
      check(p.folder !== undefined || (Array.isArray(p.tags) && p.tags.length), "Choose a folder or tags");
      const body = { ...op, library, ids, version };
      return prepare(body, () => invoke(r, bookmarks, "bookmarks", "POST", body), version);
    },
  ),
  history_list: query("path, cursor?; requires HISTORY", async (r, p) => {
    const key = path(p.path);
    need(r, "read", key);
    check(r.key.policy, "Use a policy key", 403);
    check(r.ctx.env.HISTORY, "History not configured", 409);
    return invoke(r, history, "history", "GET", undefined, { key, cursor: String(p.cursor ?? "") });
  }),
  history_diff: definition(
    "content",
    ["read"],
    "path, id, purpose; text diff by line up to 256 KiB",
    async (r, p) => historyTask(r, p, false),
  ),
  history_restore: definition(
    "write",
    ["read", "modify"],
    "path, id; restore a version over the current file",
    async (r, p) => historyTask(r, p, true),
  ),
};

async function historyTask(r: Runtime, p: Params, restore: boolean) {
  check(r.key.policy, "Use a policy key", 403);
  const key = path(p.path),
    id = text(p.id);
  need(r, "read", key);
  if (restore) need(r, "modify", key);
  const { HISTORY: archive, BUCKET: bucket } = r.ctx.env;
  check(archive, "History not configured", 409);
  check(/^\d{13}-[a-f0-9-]{36}$/.test(id));
  const name = (await versionPrefix(key)) + id;
  const old = await archive.head(name),
    now = await regular(r, key);
  check(old, "Missing version", 404);
  const summary = {
    path: key,
    id,
    currentBytes: now.size,
    versionBytes: old.size,
    ...(restore ? {} : { purpose: text(p.purpose) }),
  };
  return prepare(
    summary,
    async () => {
      if (restore) {
        const source = await archive.get(name);
        check(source, "Missing version", 404);
        const target = withStorageQuota(bucket, r.ctx.request, undefined, archive, source).bucket;
        const saved = await target.put(key, source.body, {
          onlyIf: { etagMatches: now.etag },
          httpMetadata: source.httpMetadata,
          customMetadata: source.customMetadata,
        });
        check(saved, "File changed", 409);
        return { restored: true };
      }
      if (Math.max(old.size, now.size) > 262144) return { ...summary, preview: "too_large" };
      const pair = await Promise.all([
        archive.get(name, { onlyIf: { etagMatches: old.etag } }),
        bucket.get(key, { onlyIf: { etagMatches: now.etag } }),
      ]);
      const [before, after] = await Promise.all(
        pair.map(async (o) => {
          check(o && "body" in o, "Version changed", 409);
          return o.text();
        }),
      );
      if ([before, after].some((s) => /[\0\ufffd]/.test(s))) return { ...summary, preview: "binary" };
      const left = before.split("\n"),
        right = after.split("\n");
      const changes = [];
      for (let i = 0; i < Math.max(left.length, right.length) && changes.length < 200; i++)
        if (left[i] !== right[i]) changes.push({ line: i + 1, archived: left[i], current: right[i] });
      return { ...summary, changes, truncated: changes.length === 200 };
    },
    await sha256Hex(old.etag + ":" + now.etag),
  );
}
