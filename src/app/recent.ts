import { useEffect, useState } from "react";

// Legacy unscoped paths cannot safely be attributed to the current account.
export function recentKey(instance: string, username: string) {
  return (
    "davflare.recent:" +
    JSON.stringify([instance.replace(/\/+$/, ""), username])
  );
}
const MAX_RECENT = 20;
const EVENT = "flaredrive-recent";

export interface RecentEntry {
  key: string;
  name: string;
  isDir: boolean;
  at: number;
}

export function loadRecent(scope: string): RecentEntry[] {
  try {
    const raw = localStorage.getItem(scope);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item && typeof item.key === "string" && typeof item.name === "string",
      )
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function pushRecent(
  scope: string,
  entry: {
    key: string;
    name: string;
    isDir: boolean;
  },
): RecentEntry[] {
  const next = [
    { ...entry, at: Date.now() },
    ...loadRecent(scope).filter((item) => item.key !== entry.key),
  ].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(scope, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // ignore quota
  }
  return next;
}

export function removeRecent(scope: string, key: string) {
  try {
    localStorage.setItem(
      scope,
      JSON.stringify(loadRecent(scope).filter((item) => item.key !== key)),
    );
  } catch {
    return;
  }
  window.dispatchEvent(new Event(EVENT));
}

export function clearRecent(scope: string) {
  try {
    localStorage.removeItem(scope);
  } catch {
    return;
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useRecent(scope: string): RecentEntry[] {
  const [snapshot, setSnapshot] = useState(() => ({
    scope,
    items: loadRecent(scope),
  }));
  useEffect(() => {
    const sync = () => setSnapshot({ scope, items: loadRecent(scope) });
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener(EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(EVENT, sync);
    };
  }, [scope]);
  return snapshot.scope === scope ? snapshot.items : loadRecent(scope);
}
