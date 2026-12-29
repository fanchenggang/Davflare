import { useCallback, useEffect, useState } from "react";

export type Route =
  | { kind: "home" }
  | { kind: "collections"; id?: string }
  | { kind: "folder"; path: string }
  | { kind: "mounts"; id?: string; path?: string }
  | { kind: "trash" }
  | { kind: "shares" }
  | { kind: "sites" }
  | { kind: "images" }
  | { kind: "iconSubscriptions" }
  | { kind: "settings" }
  | { kind: "setup" }
  | { kind: "mcp" };

function encodeRoute(route: Route): string {
  switch (route.kind) {
    case "collections": return "#collection:" + (route.id || "");
    case "home":
      return "#workspace:";
    case "folder":
      return `#/${route.path.split("/").map(encodeURIComponent).join("/")}`;
    case "mounts":
      return (
        "#mount:" +
        [route.id || "", ...(route.path || "").split("/")].map(encodeURIComponent).join("/")
      );
    case "trash":
      return "#/trash";
    case "shares":
      return "#/shares";
    case "sites":
      return "#/sites";
    case "images":
      return "#/images";
    case "iconSubscriptions":
      return "#/icon-subscriptions";
    case "settings":
      return "#/settings";
    case "setup":
      return "#/setup";
    case "mcp":
      return "#/mcp";
  }
}

function decodeRoute(hash: string): Route {
  if (/^#collection:[a-f0-9-]*$/.test(hash)) return {kind:"collections", id: hash.slice(12) || undefined};
  if (hash === "#workspace:") return { kind: "home" };
  if (hash.startsWith("#mount:")) {
    try {
      const [id, ...parts] = hash.slice(7).split("/").map(decodeURIComponent);
      return { kind: "mounts", id, path: parts.join("/") };
    } catch { return { kind: "mounts" }; }
  }
  const raw = hash.replace(/^#\/?/, "");
  if (raw === "trash") return { kind: "trash" };
  if (raw === "shares") return { kind: "shares" };
  if (raw === "sites") return { kind: "sites" };
  if (raw === "images") return { kind: "images" };
  if (raw === "icon-subscriptions") return { kind: "iconSubscriptions" };
  if (raw === "settings") return { kind: "settings" };
  if (raw === "setup") return { kind: "setup" };
  if (raw === "mcp") return { kind: "mcp" };

  const path = raw
    .split("/")
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    })
    .join("/");

  return { kind: "folder", path: path ? `${path}/` : "" };
}

function hashIsEmpty(hash: string) {
  return !hash || hash === "#" || hash === "#/";
}

/**
 * Shared links may use `?p=folder` instead of `#/folder/`.
 * Map that query onto the hash router and drop `p` so hash stays canonical.
 */
function applyQueryPathToHash(): Route | null {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("p")) return null;

  const queryPath = url.searchParams.get("p") ?? "";
  const hashEmpty = hashIsEmpty(url.hash);

  url.searchParams.delete("p");

  if (!hashEmpty || !queryPath) {
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, "", next);
    return null;
  }

  const route = decodeRoute(`#/${queryPath.replace(/^\/+/, "")}`);
  const nextHash = encodeRoute(route);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${nextHash}`);
  return route;
}

function resolveInitialRoute(): Route {
  return applyQueryPathToHash() ?? decodeRoute(window.location.hash);
}

export function useHashRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState<Route>(() => resolveInitialRoute());

  useEffect(() => {
    const onHashChange = () => setRoute(decodeRoute(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((next: Route) => {
    const nextHash = encodeRoute(next);
    if (window.location.hash === nextHash) {
      setRoute(next);
      return;
    }
    window.location.hash = nextHash;
  }, []);

  return [route, navigate];
}
