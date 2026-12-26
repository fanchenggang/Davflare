import { useState, useEffect } from "react";
import { libraryPath } from "./app/bookmarkPreference";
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
type Result = { ok: boolean; etag?: string; missing?: boolean };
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
        getBookmarks(): Promise<Result>;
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
  const result = await client.getBookmarks();
  if (!result.ok || (!result.etag && !result.missing))
    throw Error("Unavailable library");
  return {
    entries: window.DavflareBookmarks.parseRemoteLibrary(result).bookmarks,
    pending: false,
  };
}

// The workspace preview and command palette are read-only consumers. All
// edits and recovery actions live in the shared library.
export function useBookmarkSync(user: string) {
  const zh = useLang() === "zh";
  const l = (a: string, b: string) => (zh ? a : b);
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
      ? l("书签加载失败", "Could not load bookmarks")
      : data?.pending
        ? l(
            "本机有待同步的书签，请打开书签库重试。",
            "Pending changes. Open the library to retry.",
          )
        : "";
  return { entries: data?.entries, pending: data?.pending, error, l, reload };
}
