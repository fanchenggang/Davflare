import { createContext, ReactNode, useContext, useState, useEffect, useRef } from "react";
import { getApiBase, useAuth, authFetch } from "./auth";
import { FileItem } from "./types";
import { fileTypeCategory } from "./utils";
import { strings } from "./strings";

import { workspace, mergeWorkspace, type Workspace, type Mark } from "../../shared/workspace";
export type { Mark } from "../../shared/workspace";
type Local = Workspace & { samples: Sample[]; cloud?: boolean; base?: Workspace };
type Sync = "local" | "syncing" | "synced" | "offline" | "conflict";
const empty = { marks: [], folders: [] };
export type Entry = FileItem & { etag: string };
export type Sample = { date: string; bytes: number };
export type Catalog = { items: Entry[]; totals: Record<string, number>; at: string };
type Library = Workspace & {
  sync: Sync;
  enable: (value: boolean) => void;
  refresh: (replace?: boolean) => void;
  replace: (next: Workspace) => void;
  save: (item: Mark) => void;
  catalog?: Catalog;
  update: (index: Catalog) => void;
  samples: Sample[];
  error: boolean;
};
const LibraryContext = createContext<Library | null>(null);
export function useLibrary() {
  return useContext(LibraryContext);
}
export function LibraryProvider({ children }: { children: ReactNode }) {
  const { username } = useAuth();
  if (!username) return <>{children}</>;
  const scope = JSON.stringify([getApiBase(), username]);
  return (
    <Scoped key={scope} scope={"davflare.library." + scope}>
      {children}
    </Scoped>
  );
}
function Scoped({ scope, children }: { scope: string; children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState(false);
  const [sync, setSync] = useState<Sync>("local");
  const [data, setData] = useState<Local>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(scope) || "null");
      if (Array.isArray(parsed?.marks) && Array.isArray(parsed?.samples))
        return { folders: [], ...parsed };
    } catch {}
    return { ...empty, samples: [] };
  });
  const latest = useRef(data);
  const [revision, rerun] = useState(0);
  const pulling = useRef(false);
  function refresh(replace = false) {
    pulling.current = replace;
    rerun((n) => n + 1);
  }
  function commit(next: Local, push = true) {
    latest.current = next;
    if (push && next.cloud) refresh();
    setData(next);
    try {
      localStorage.setItem(scope, JSON.stringify(next));
      setError(false);
    } catch {
      setError(true);
    }
  }
  const cloud = !!data.cloud;
  useEffect(() => {
    if (!cloud) {
      setSync("local");
      return;
    }
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [cloud]);
  useEffect(() => {
    if (!cloud) return;
    const controller = new AbortController();
    const { signal } = controller;
    setSync("syncing");
    const timer = window.setTimeout(
      async () => {
        const local = latest.current;
        const pull = pulling.current;
        pulling.current = false;
        try {
          const r = await authFetch("/api/workspace", { signal, cache: "no-store" });
          if (!r.ok || signal.aborted) throw Error();
          const body = (await r.json()) as Workspace & { version: string | null };
          const remote = workspace(body);
          const merged = pull ? remote : mergeWorkspace(local.base ?? empty, workspace(local), remote);
          if (signal.aborted) return;
          if (JSON.stringify(merged) !== JSON.stringify(remote)) {
            const save = await authFetch("/api/workspace", {
              method: "PUT",
              signal,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...merged, version: body.version }),
            });
            if (save.status === 409) throw Error("conflict");
            if (!save.ok) throw Error();
          }
          if (!signal.aborted) {
            commit({ ...latest.current, ...merged, base: merged }, false);
            setSync("synced");
          }
        } catch (error) {
          if (!signal.aborted)
            setSync(error instanceof Error && error.message === "conflict" ? "conflict" : "offline");
        }
      },
      revision ? 650 : 0,
    );
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [cloud, revision]);
  function replace(next: Workspace) {
    commit({ ...latest.current, ...workspace(next) });
  }
  function save(mark: Mark) {
    const marks = latest.current.marks.filter((m) => m.key !== mark.key);
    if (mark.star || mark.tags?.trim() || mark.color || mark.cover) marks.push(mark);
    commit({ ...latest.current, marks });
  }
  function update(index: Catalog) {
    setCatalog(index);
    const date = index.at.slice(0, 10);
    const bytes = Object.values(index.totals).reduce((a, b) => a + b, 0);
    const samples = data.samples.filter(
      (s) => s.date !== date && Date.parse(date) - Date.parse(s.date) < 30 * 86400000,
    );
    commit({ ...latest.current, samples: [...samples, { date, bytes }] }, false);
  }
  return (
    <LibraryContext.Provider
      value={{
        ...data,
        catalog,
        update,
        save,
        error,
        sync,
        refresh,
        replace,
        enable: (cloud) => commit({ ...latest.current, cloud }),
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
}
export async function scan(signal: AbortSignal, progress: (n: number) => void): Promise<Catalog> {
  const items: Entry[] = [];
  const totals: Record<string, number> = {};
  let cursor = "";
  do {
    const r = await authFetch("/api/catalog?cursor=" + encodeURIComponent(cursor), { signal });
    if (!r.ok) throw new Error(strings.storageUnavailable);
    const page: { items: Entry[]; cursor: string; totals: Record<string, number> } = await r.json();
    for (const [group, size] of Object.entries(page.totals)) totals[group] = (totals[group] || 0) + size;
    for (const item of page.items) {
      const group = item.key.startsWith("sites/") ? "sites" : fileTypeCategory(item);
      totals[group] = (totals[group] || 0) + item.size;
      items.push(item);
    }
    cursor = page.cursor;
    progress(items.length);
  } while (cursor && !signal.aborted);
  return { items, totals, at: new Date().toISOString() };
}
export function duplicates(items: Entry[]) {
  const counts = new Map<string, number>();
  const id = (item: Entry) => item.size + ":" + item.etag;
  for (const item of items)
    if (!item.isDir && item.etag) counts.set(id(item), (counts.get(id(item)) || 0) + 1);
  return items
    .filter((item) => !item.isDir && (counts.get(id(item)) || 0) > 1)
    .sort((a, b) => id(a).localeCompare(id(b)));
}
