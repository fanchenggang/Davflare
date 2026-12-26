import { useState, useEffect, useMemo } from "react";
import { authFetch } from "./app/auth";
import { useLang } from "./app/strings";
import "../extension/bookmarks.js";
import "../extension/dav.js";
import "../extension/libraryTools.js";

export type Entry = {
  id: string;
  title: string;
  url: string;
  folder: string;
  tags: string[];
  note: string;
  deleted: boolean;
  pinned: boolean;
  added: number;
  reading?: string;
};
type Model = { bookmarks: Entry[]; folders: string[] };
type Pair = {
  html: string | null;
  metadata?: string | null;
  revision?: string;
};
type Pending = { revision: string; etag?: string; json: string };
type Result = {
  pair?: Pair;
  pending?: Pending;
  stored?: boolean;
  ok: boolean;
  kind?: string;
  etag?: string;
  missing?: boolean;
  jsonSaved?: boolean;
};
interface Codec {
  normalizeModel(raw: unknown): Model;
  parseRemoteLibrary(r: Result): Model;
  duplicateGroups(model: Model): { items: Entry[] }[];
  deduplicate(model: Model): {
    model: Model;
    removed: string[];
    failed: string[];
  };
  serializeHtml(m: Model): string;
  modelToJsonText(m: Model): string;
  addBookmark(
    m: Model,
    e: Partial<Entry> & { added: number },
  ): { model: Model; added: boolean; merged?: boolean; overflow?: boolean };
  updateBookmark(m: Model, id: string, patch: Partial<Entry>): Model;
  softDeleteBookmarks(m: Model, ids: string[], at: number): Model;
  restoreFromTrash(m: Model, ids: string[]): Model;
}
declare global {
  interface Window {
    DavflareBookmarks: Codec;
    DavflareLibraryTools: {
      createMatcher(options: {
        query: string;
        group: string;
      }): (item: Entry) => boolean;
      domainOf(url: string): string;
    };
    DavflareDav: {
      createDavClient(cfg: {
        instanceUrl: string;
        recoveryUser: string;
        basePath: string;
        fetchImpl: typeof fetch;
      }): {
        pendingWrite(): Promise<Pending | null>;
        forgetPending(saved: Pending): Promise<void>;
        retryMetadata(saved: Pending): Promise<Result>;
        getBookmarks(): Promise<Result>;
        putBookmarks(body: {
          pair?: Pair;
          html: string;
          json: string;
          etag?: string;
        }): Promise<Result>;
      };
    };
  }
}
export const empty = {
  reading: "",
  title: "",
  url: "",
  folder: "",
  tags: "",
  note: "",
  id: "",
};
function libraryReader(user: string, path: string) {
  return window.DavflareDav.createDavClient({
    instanceUrl: location.origin,
    recoveryUser: user,
    basePath: path.split("/").map(encodeURIComponent).join("/"),
    fetchImpl: (url, init) => authFetch(url, { ...init, redirect: "error" }),
  });
}
export async function readForSearch(user: string, path: string) {
  const client = libraryReader(user, path);
  const saved = await client.pendingWrite();
  if (saved)
    return {
      entries: window.DavflareBookmarks.normalizeModel(JSON.parse(saved.json)).bookmarks,
      pending: true,
    };
  const result = await client.getBookmarks();
  if (!result.ok || (!result.etag && !result.missing)) throw Error("Unavailable library");
  return { entries: window.DavflareBookmarks.parseRemoteLibrary(result).bookmarks, pending: false };
}
export function useBookmarkSync(user: string, path: string) {
  const codec = window.DavflareBookmarks;
  const zh = useLang() === "zh";
  const l = (a: string, b: string) => (zh ? a : b);
  // Version validators always belong to the displayed model.
  const [snapshot, setSnapshot] = useState<{ model: Model; pair?: Pair }>();
  const { model, pair } = snapshot || {};
  const [persisted, setPersisted] = useState(true);
  const [pending, setPending] = useState<Pending>();
  const [remote, setRemote] = useState<{ model: Model; pair?: Pair }>();
  const [undo, setUndo] = useState<Model>();
  const [draft, setDraft] = useState<typeof empty>();
  const [busy, setBusy] = useState(false);
  const locked = busy || !!pending || !!remote;
  const remoteEntry = remote?.model.bookmarks.find(
    (b) => b.id === draft?.id && b.url === draft?.url && !b.deleted,
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const client = useMemo(() => libraryReader(user, path), [path, user]);
  const [revision, reload] = useState(0);
  const partialText = l(
    "网页地址已保存，标签、备注和阅读状态待同步。以下为本机待保存版本，暂时只读。",
    "HTML saved. Retry to sync metadata. The local draft is read-only.",
  );
  useEffect(() => {
    let ignore = false;
    setBusy(true);
    setError("");
    setNotice("");
    setUndo(undefined);
    setRemote(undefined);
    setSnapshot(undefined);
    setPersisted(true);
    setDraft(undefined);
    setPending(undefined);

    async function read() {
      const saved = await client.pendingWrite();
      if (ignore) return;
      if (saved) {
        setPending(saved);
        setSnapshot({ model: codec.normalizeModel(JSON.parse(saved.json)) });
        setError(partialText);
        return;
      }
      const result = await client.getBookmarks();
      if (ignore) return;
      if (!result.ok || (!result.etag && !result.missing)) {
        setError(
          result.kind === "conflict"
            ? l(
                "书签和备注版本不一致，请在原设备重试同步。",
                "The bookmark files do not match. Retry on the original device.",
              )
            : l(
                "读取失败，请检查 WebDAV 目录和登录状态",
                "Check WebDAV folder and sign-in.",
              ),
        );
        return;
      }
      setSnapshot({
        model: codec.parseRemoteLibrary(result),
        pair: result.pair,
      });
    }
    read()
      .catch(() => {
        if (!ignore)
          setError(l("读取失败，请重试", "Cannot read bookmarks. Retry."));
      })
      .finally(() => {
        if (!ignore) setBusy(false);
      });
    return () => {
      ignore = true;
    };
  }, [client, revision, codec, zh]);

  async function checkConflict() {
    setError(
      l(
        "远端已变化，本机修改未覆盖远端。请核对后再保存。",
        "Remote changed. Review the changes before saving.",
      ),
    );
    const latest = await client.getBookmarks();
    if (latest.ok && latest.etag)
      setRemote({ model: codec.parseRemoteLibrary(latest), pair: latest.pair });
  }
  function acceptRemote() {
    if (!remote) return;
    setSnapshot(remote);
    setRemote(undefined);
    setError("");
    setDraft(undefined);
  }
  function mergeDraft() {
    if (!draft || !remoteEntry || !remote) return;
    const old = model?.bookmarks.find((b) => b.id === draft.id);
    if (!old) return;
    const merged = { ...draft };
    for (const k of ["title", "folder", "reading", "note"] as const)
      if (draft[k] === (old[k] || "")) merged[k] = remoteEntry[k] || "";
    if (
      draft.note !== old.note &&
      remoteEntry.note !== old.note &&
      remoteEntry.note !== draft.note
    )
      merged.note = [remoteEntry.note, draft.note].filter(Boolean).join("\n\n");
    const tags = draft.tags
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    merged.tags = (
      JSON.stringify(tags) === JSON.stringify(old.tags)
        ? remoteEntry.tags
        : JSON.stringify(remoteEntry.tags) === JSON.stringify(old.tags)
          ? tags
          : [...new Set([...remoteEntry.tags, ...tags])]
    ).join(", ");
    acceptRemote();
    setDraft(merged);
  }
  async function retry() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      const result = await client.retryMetadata(pending);
      if (!result.ok) {
        if (result.kind === "conflict") await checkConflict();
        else setError(partialText);
        return;
      }
      setSnapshot({
        model: codec.normalizeModel(JSON.parse(pending.json)),
        pair: result.pair,
      });
      setError("");
      setPending(undefined);
      setDraft(undefined);
      setNotice(l("同步完成", "Sync complete"));
    } catch {
      setError(l("同步失败，请重试", "Sync failed. Retry."));
    } finally {
      setBusy(false);
    }
  }
  async function save(next: Model, message = "", reversible = false) {
    if (locked) return;
    setNotice("");
    setUndo(undefined);
    setBusy(true);
    setError("");
    try {
      const r = await client.putBookmarks({
        html: codec.serializeHtml(next),
        json: codec.modelToJsonText(next),
        etag: pair?.html ?? undefined,
        pair,
      });
      if (!r.ok) {
        if (r.kind === "conflict") await checkConflict();
        else setError(l("写入失败，请重试", "Save failed. Retry."));
        return;
      }
      setSnapshot({ model: next, pair: r.pair });
      if (r.pending) {
        setPersisted(!!r.stored);
        setPending(r.pending);

        setError(
          partialText +
            (r.stored
              ? ""
              : l(
                  "本机空间不足，请保留此页面。",
                  " Keep this page open. Local storage is full.",
                )),
        );
        return;
      }
      if (reversible) setUndo(model);

      setNotice(message);
      setDraft(undefined);
    } catch {
      setError(l("同步失败，请重试", "Sync failed. Retry."));
    } finally {
      setBusy(false);
    }
  }
  async function discardPending() {
    if (!pending) return;
    await client.forgetPending(pending);
    setPending(undefined);
  }
  return {
    codec,
    l,
    model,
    busy,
    locked,
    persisted,
    pending,
    remote,
    remoteEntry,
    draft,
    setDraft,
    undo,
    error,
    setError,
    notice,
    setNotice,
    reload,
    acceptRemote,
    mergeDraft,
    retry,
    save,
    discardPending,
  };
}
