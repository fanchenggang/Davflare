import { strings } from "./app/strings";
import { useState, useEffect } from "react";
import { libraryPath } from "./app/bookmarkPreference";
import { authFetch, getCredentials } from "./app/auth";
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
  delta?: number;
  html: string | null;
  metadata?: string | null;
  revision?: string;
};
type Result = {
  ok: boolean;
  etag?: string;
  missing?: boolean;
  notModified?: boolean;
  pair?: Pair;
  html?: string;
  jsonText?: string;
};
type Snapshot = {
  model: Model;
  etag?: string;
  pair?: Pair;
  syncedAt: number;
  bytes: number;
};
// Keep only the active library in memory. Signing back in creates a different
// credentials object, even for the same username. Never retain the password.
type IconIndex = { icons: Map<string, string>; etag?: string };
const snapshots = new WeakMap<
  object,
  { key: string; value: Snapshot; icons?: IconIndex }
>();
export function libraryCache(user: string, path: string) {
  const session = getCredentials();
  const key = JSON.stringify([location.origin, user, path]);
  const active = () =>
    session?.username === user && session === getCredentials();
  return {
    read() {
      const entry = session && active() && snapshots.get(session);
      return entry && entry.key === key ? entry.value : undefined;
    },
    write(value: Snapshot) {
      if (!session || !active()) return;
      const current = snapshots.get(session);
      snapshots.set(session, {
        key,
        value,
        icons: current?.key === key ? current.icons : undefined,
      });
    },
    icons: {
      read() {
        const current =
          session && active() ? snapshots.get(session) : undefined;
        return current?.key === key ? current.icons : undefined;
      },
      write(icons: IconIndex) {
        const current =
          session && active() ? snapshots.get(session) : undefined;
        if (current?.key === key) current.icons = structuredClone(icons);
      },
    },
  };
}
declare global {
  interface Window {
    DavflareBookmarks: {
      normalizeModel(raw: unknown): Model;
      parseRemoteLibrary(r: Result): Model;
    };
    DavflareLibraryTools: {
      createMatcher(options: {
        query: string;
        group: string;
      }): (item: Entry) => boolean;
      domainOf(url: string): string;
    };
    DavflareDav: {
      createDavClient(cfg: ReturnType<typeof libraryConfig>): {
        pendingWrite(): Promise<{ json: string } | null>;
        getBookmarks(options?: {
          ifNoneMatch: string;
          pair?: Pair;
          base?: Model;
        }): Promise<Result>;
      };
    };
  }
}
export function libraryConfig(user: string, path: string) {
  return {
    instanceUrl: location.origin,
    recoveryUser: user,
    basePath: path.split("/").map(encodeURIComponent).join("/"),
    fetchImpl: (url: RequestInfo | URL, init?: RequestInit) =>
      authFetch(url, { ...init, redirect: "error" }),
  };
}
export async function readForSearch(user: string, path: string) {
  const client = window.DavflareDav.createDavClient(libraryConfig(user, path));
  const saved = await client.pendingWrite();
  if (saved)
    return {
      entries: window.DavflareBookmarks.normalizeModel(JSON.parse(saved.json))
        .bookmarks,
      pending: true,
    };
  const cache = libraryCache(user, path);
  const previous = cache.read();
  const result = await client.getBookmarks(
    previous?.etag
      ? { ifNoneMatch: previous.etag, pair: previous.pair, ...(previous.pair?.delta === 1 ? { base: previous.model } : {}) }
      : undefined,
  );
  if (result.notModified && previous)
    return { entries: previous.model.bookmarks, pending: false };
  if (!result.ok || (!result.etag && !result.missing))
    throw Error("Unavailable library");
  const model = window.DavflareBookmarks.parseRemoteLibrary(result);
  cache.write({
    model,
    etag: result.etag,
    pair: result.pair,
    syncedAt: Date.now(),
    bytes: (result.html?.length || 0) + (result.jsonText?.length || 0),
  });
  return { entries: model.bookmarks, pending: false };
}

// The workspace preview and command palette are read-only consumers. All
// edits and recovery actions live in the shared library.
export function useBookmarkSync(user: string) {
  useLang();
  const [data, setData] = useState<Awaited<
    ReturnType<typeof readForSearch>
  > | null>();
  const [revision, reload] = useState(0);
  useEffect(() => {
    const refresh = () => reload((n) => n + 1);
    window.addEventListener("davflare:library-closed", refresh);
    return () => window.removeEventListener("davflare:library-closed", refresh);
  }, []);
  useEffect(() => {
    let current = true;
    setData(undefined);
    void readForSearch(user, libraryPath(user)).then(
      (result) => {
        if (current) setData(result);
      },
      () => {
        if (current) setData(null);
      },
    );
    return () => {
      current = false;
    };
  }, [user, revision]);
  const error =
    data === null
      ? strings.useBookmarkSyncCouldNotLoadBookmarks
      : data?.pending
        ? strings.useBookmarkSyncPendingChangesOpenTheLibraryTo
        : "";
  return { entries: data?.entries, pending: data?.pending, error, reload };
}
