import { createContext, ReactNode, useContext, useState } from "react";
import { getApiBase, useAuth, authFetch } from "./auth";
import { FileItem } from "./types";
import { fileTypeCategory } from "./utils";
import { strings } from "./strings";

export type Mark = {
  key: string;
  isDir: boolean;
  star?: boolean;
  tags?: string;
  color?: string;
  cover?: string;
};
export type Entry = FileItem & { etag: string };
export type Sample = { date: string; bytes: number };
export type Catalog = { items: Entry[]; totals: Record<string, number>; at: string };
type Library = {
  marks: Mark[];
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
  const [data, setData] = useState<{ marks: Mark[]; samples: Sample[] }>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(scope) || "null");
      if (Array.isArray(parsed?.marks) && Array.isArray(parsed?.samples)) return parsed;
    } catch {}
    return { marks: [], samples: [] };
  });
  function commit(next: typeof data) {
    setData(next);
    try {
      localStorage.setItem(scope, JSON.stringify(next));
      setError(false);
    } catch {
      setError(true);
    }
  }
  function save(mark: Mark) {
    const marks = data.marks.filter((m) => m.key !== mark.key);
    if (mark.star || mark.tags?.trim() || mark.color || mark.cover) marks.push(mark);
    commit({ ...data, marks });
  }
  function update(index: Catalog) {
    setCatalog(index);
    const date = index.at.slice(0, 10);
    const bytes = Object.values(index.totals).reduce((a, b) => a + b, 0);
    const samples = data.samples.filter(
      (s) => s.date !== date && Date.parse(date) - Date.parse(s.date) < 30 * 86400000
    );
    commit({ ...data, samples: [...samples, { date, bytes }] });
  }
  return (
    <LibraryContext.Provider value={{ ...data, catalog, update, save, error }}>
      {children}
    </LibraryContext.Provider>
  );
}
export async function scan(
  signal: AbortSignal,
  progress: (n: number) => void
): Promise<Catalog> {
  const items: Entry[] = [];
  const totals: Record<string, number> = {};
  let cursor = "";
  do {
    const r = await authFetch("/api/catalog?cursor=" + encodeURIComponent(cursor), { signal });
    if (!r.ok) throw new Error(strings.storageUnavailable);
    const page: { items: Entry[]; cursor: string; totals: Record<string, number> } =
      await r.json();
    for (const [group, size] of Object.entries(page.totals))
      totals[group] = (totals[group] || 0) + size;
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
