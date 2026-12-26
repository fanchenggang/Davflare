// The same classic scripts run in the browser, MV3 service worker and Pages.
import "../extension/bookmarks.js";
import "../extension/hamhome.js";
import "../extension/libraryTools.js";

export type Entry = {
  id: string;
  url: string;
  title: string;
  folder: string;
  tags: string[];
  note: string;
  added: number;
  deleted: boolean;
  pinned: boolean;
};
export type Model = { version: number; bookmarks: Entry[]; folders: string[] };
type Patch = Partial<Pick<Entry, "title" | "folder" | "note" | "tags">>;
type Body = Record<string, unknown>;
type Codec = {
  revisionOf(html: string): string | undefined;
  encodePair(html: string, json: string): {html: string; json: string; revision: string};
  parseRemoteLibrary(input: { html: string; jsonText: string }): Model;
  serializeHtml(model: Model): string;
  modelToJsonText(model: Model): string;
  folderPaths(model: Model): string[];
  addFolder(model: Model, path: string): Model;
  renameFolder(model: Model, path: string, to: string): Model;
  deleteFolderTree(model: Model, path: string): { model: Model; moved: number };
  addBookmark(
    model: Model,
    item: Patch & { url: string; added: number },
  ): {
    model: Model;
    added: boolean;
    restored?: boolean;
    merged?: boolean;
    overflow?: boolean;
    id: string;
  };
  setBookmarkUrl(model: Model, id: string, url: string): { ok: boolean; model: Model };
  updateBookmark(model: Model, id: string, patch: Patch): Model;
  softDeleteBookmarks(model: Model, ids: string[], now: number): Model;
  restoreFromTrash(model: Model, ids: string[]): Model;
  removeBookmarks(model: Model, ids: string[]): Model;
  moveBookmarks(model: Model, ids: string[], folder: string): Model;
  adjustTags(model: Model, ids: string[], add: string[], remove: string[]): Model;
  setPinned(model: Model, ids: string[], pinned: boolean): Model;
  duplicateGroups(model: Model): { key: string; items: Entry[] }[];
  deduplicate(model: Model): { model: Model; merged: number; removed: string[]; failed: string[] };
  importBackup(
    content: string,
    hamhome: unknown,
  ): { ok: boolean; model: Model; failed: number; skipped: number };
  mergeModels(model: Model, incoming: Model, stats: Record<string, number>): Model;
};
const { DavflareBookmarks: codec, DavflareHamHome, DavflareLibraryTools } = globalThis as unknown as {
  DavflareBookmarks: Codec;
  DavflareHamHome: unknown;
  DavflareLibraryTools: { createMatcher(options: {query:string}): (item: Entry) => boolean };
};
export { codec };
export class BookmarkError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
function check(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw new BookmarkError(message, status);
}
function field(value: unknown, name: string, empty = false): string {
  check(typeof value === "string" && (empty || value.trim()), "Invalid " + name);
  return value.trim();
}
function folder(value: unknown, empty = false) {
  const path = field(value, "folder", empty);
  check(
    !path || path.split("/").every((p) => p.trim() && p !== "." && p !== ".."),
    "Invalid folder path",
  );
  check(path.split("/").length <= 100, "Folder too deep");
  return path;
}
function webUrl(value: unknown) {
  const url = field(value, "url");
  check(/^https?:\/\//i.test(url), "Expected HTTP(S) URL");
  try {
    new URL(url);
  } catch {
    throw new BookmarkError("Invalid URL");
  }
  return url;
}
function tags(value: unknown) {
  check(Array.isArray(value) && value.length <= 32, "Expected up to 32 tags");
  return [
    ...new Set(
      value.map((v) => {
        const tag = field(v, "tag");
        check(tag.length <= 64, "Tag exceeds 64 characters");
        return tag;
      }),
    ),
  ];
}
function patch(b: Body) {
  const result: Patch = {};
  if (b.title !== undefined) result.title = field(b.title, "title", true);
  if (b.note !== undefined) result.note = field(b.note, "note", true);
  if (b.folder !== undefined) result.folder = folder(b.folder, true);
  if (b.tags !== undefined) result.tags = tags(b.tags);
  return result;
}
function selection(model: Model, b: Body, trash = false) {
  const raw = b.ids ?? [b.id];
  check(Array.isArray(raw) && raw.length, "Specify id or nonempty ids");
  const ids = new Set(raw.map((v) => field(v, "id")));
  const items = model.bookmarks.filter((item) => ids.has(item.id) && item.deleted === trash);
  check(items.length === ids.size, "Unknown id or wrong trash state", 404);
  return { ids: [...ids], items };
}
function page(items: unknown[], b: Body) {
  const offset = b.offset ?? 0,
    limit = b.limit ?? 100;
  check(typeof offset === "number" && Number.isSafeInteger(offset) && offset >= 0, "Invalid offset");
  check(
    typeof limit === "number" && Number.isInteger(limit) && limit >= 1 && limit <= 1000,
    "Invalid limit",
  );
  return {
    total: items.length,
    items: items.slice(offset, offset + limit),
    nextOffset: offset + limit < items.length ? offset + limit : null,
  };
}

export function operate(model: Model, b: Body): { next?: Model; data: Body } {
  const { action } = b;
  switch (action) {
    case "list":
    case "search":
    case "trash": {
      const matches = DavflareLibraryTools.createMatcher({
        query: field(b.query ?? "", "query", action !== "search"),
      });
      const path = b.folder === undefined ? undefined : folder(b.folder, true);
      const tag = b.tag === undefined ? undefined : field(b.tag, "tag");
      const found = model.bookmarks.filter((item) => {
        if (
          item.deleted !== (action === "trash") ||
          (path !== undefined && item.folder !== path) ||
          (tag && !item.tags.includes(tag))
        )
          return false;
        return matches(item);
      });
      return { data: page(found, b) };
    }
    case "get": {
      const id = field(b.id, "id");
      const item = model.bookmarks.find((i) => i.id === id);
      check(item, "Unknown id", 404);
      return { data: { item } };
    }
    case "folders":
      return { data: { folders: codec.folderPaths(model) } };
    case "folder-add":
    case "folder-rename":
    case "folder-delete": {
      const path = folder(b.folder);
      const paths = codec.folderPaths(model);
      if (action === "folder-add") return { next: codec.addFolder(model, path), data: { folder: path } };
      check(paths.includes(path), "Unknown folder", 404);
      if (action === "folder-delete") {
        const { model: next, moved } = codec.deleteFolderTree(model, path);
        return { next, data: { moved } };
      }
      const to = folder(b.to);
      check(!to.startsWith(path + "/") && !paths.includes(to), "Invalid or existing destination", 409);
      return { next: codec.renameFolder(model, path, to), data: { folder: to } };
    }
    case "add": {
      const url = webUrl(b.url);
      const result = codec.addBookmark(model, { title: url, ...patch(b), url, added: Date.now() });
      check(!result.overflow, "Merge exceeds 32 tags", 409);
      const status = result.restored
        ? "restored"
        : result.added
          ? "added"
          : result.merged
            ? "merged"
            : "unchanged";
      return {
        next: result.model,
        data: { status, item: result.model.bookmarks.find((i) => i.id === result.id) },
      };
    }
    case "update": {
      const id = field(b.id, "id");
      selection(model, { id });
      const fields = patch(b);
      check(Object.keys(fields).length || b.url !== undefined, "Empty update");
      let next = codec.updateBookmark(model, id, fields);
      if (b.url !== undefined) {
        const result = codec.setBookmarkUrl(next, id, webUrl(b.url));
        check(result.ok, "URL already exists", 409);
        next = result.model;
      }
      return { next, data: { item: next.bookmarks.find((i) => i.id === id) } };
    }
    case "purge":
    case "empty-trash": {
      check(b.confirm === true, "Permanent deletion requires confirm=true", 400);
      const ids =
        action === "purge"
          ? selection(model, b, true).ids
          : model.bookmarks.filter((i) => i.deleted).map((i) => i.id);
      return { next: codec.removeBookmarks(model, ids), data: { removed: ids.length } };
    }
    case "move":
    case "tag":
    case "pin":
    case "unpin":
    case "delete":
    case "restore": {
      const { ids, items } = selection(model, b, action === "restore");
      let next: Model;
      if (action === "move") next = codec.moveBookmarks(model, ids, folder(b.folder, true));
      else if (action === "delete") next = codec.softDeleteBookmarks(model, ids, Date.now());
      else if (action === "restore") next = codec.restoreFromTrash(model, ids);
      else if (action === "tag") {
        const add = tags(b.tags ?? []),
          remove = tags(b.removeTags ?? []);
        check(add.length || remove.length, "Specify tags or removeTags");
        for (const item of items) {
          const result = new Set([...item.tags, ...add].filter((t) => !remove.includes(t)));
          check(result.size <= 32, "Update exceeds 32 tags", 409);
        }
        next = codec.adjustTags(model, ids, add, remove);
      } else next = codec.setPinned(model, ids, action === "pin");
      return { next, data: { count: ids.length } };
    }
    case "duplicates":
      return { data: page(codec.duplicateGroups(model), b) };
    case "dedupe": {
      const { model: next, merged, removed, failed } = codec.deduplicate(model);
      return { next, data: { merged, removed, failed } };
    }
    case "import": {
      const input = codec.importBackup(field(b.content, "content"), DavflareHamHome);
      check(input.ok, "Invalid or empty bookmark file");
      const stats: Record<string, number> = {};
      const next = codec.mergeModels(model, input.model, stats);
      stats.failed += input.failed;
      stats.skipped += input.skipped;
      return {
        next,
        data: { ...stats, total: input.model.bookmarks.length + input.failed + input.skipped },
      };
    }
    case "export": {
      const format = b.format ?? "html";
      check(format === "html" || format === "json", "Expected html or json");
      return {
        data: {
          format,
          content: format === "html" ? codec.serializeHtml(model) : codec.modelToJsonText(model),
        },
      };
    }
    default:
      throw new BookmarkError("Unknown bookmark action");
  }
}
