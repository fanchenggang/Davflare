import { Dialog } from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import libraryHtml from "virtual:davflare-library";
import { authFetch, getCredentials } from "./app/auth";
import { getLocale, strings, useLang } from "./app/strings";
import type { ThemeModePreference } from "./app/prefs";
import SponsorButton from "./SponsorButton";
import { libraryConfig, libraryCache } from "./useBookmarkSync";
import { libraryPath, libraryPathKey } from "./app/bookmarkPreference";

type Props = {
  user: string;
  close: () => void;
  themeMode: ThemeModePreference;
  onThemeModeChange: (mode: ThemeModePreference) => void;
};

export function driveLibraryHost(
  props: Props,
  path: string,
  lang: string,
  changePath: (path: string) => void,
) {
  const { user } = props;
  const config = libraryConfig(user, path);
  const prefix = "davflare.library.prefs." + JSON.stringify([user, path]) + ".";
  const session = getCredentials();
  const cache = libraryCache(user, path);
  let connected = true;
  // Overlap the first WebDAV round trip with loading the frame's JS and CSS.
  // A warm library already has something to paint and uses both ETags instead.
  type Client = ReturnType<typeof window.DavflareDav.createDavClient>;
  let initial:
    | Promise<Awaited<ReturnType<Client["getBookmarks"]>> | undefined>
    | undefined;
  return {
    lang,
    icons: cache.icons,
    preload() {
      if (cache.read()) return;
      const client = window.DavflareDav.createDavClient(this.config);
      initial = client
        .pendingWrite()
        .then((pending) =>
          pending || !connected ? undefined : client.getBookmarks(),
        )
        .catch(() => undefined);
    },
    takeInitial() {
      const request = initial;
      initial = undefined;
      return request;
    },
    cache: {
      read: () => (connected ? cache.read() : undefined),
      write: (value: Parameters<typeof cache.write>[0]) => {
        // Do not retain the frame or its editable objects once closed.
        if (connected) cache.write(structuredClone(value));
      },
    },
    settings: {
      instanceUrl: location.origin,
      bookmarkPath: path,
      toolbarMode: "bookmarks",
    },
    config: {
      ...config,
      username: user,
      async fetchImpl(input: RequestInfo | URL, init: RequestInit = {}) {
        const url = new URL(
          typeof input === "string" || input instanceof URL ? input : input.url,
        );
        if (
          !connected ||
          session?.username !== user ||
          getCredentials() !== session ||
          url.origin !== location.origin ||
          !(
            url.pathname.startsWith("/webdav/") ||
            url.pathname === "/api/sites" ||
            (url.pathname === "/api/bookmark-delta" && init.method === "POST") ||
            (url.pathname === "/api/collections" && ["GET","POST","PATCH"].includes(init.method || "GET"))
          )
        )
          throw Error("Invalid library request");
        const response = await authFetch(url.href, { ...init, redirect: "error" });
        if (connected && url.pathname === "/api/collections" && init.method && init.method !== "GET" && response.ok) {
          window.dispatchEvent(new Event("davflare-collections"));
          window.dispatchEvent(new Event("davflare-library-change"));
        }
        return response;
      },
    },
    preferences: {
      async get(keys: string[]) {
        return Object.fromEntries(
          keys.map((key) => [
            key,
            JSON.parse(localStorage.getItem(prefix + key) || "null"),
          ]),
        );
      },
      async set(values: Record<string, unknown>) {
        for (const [key, value] of Object.entries(values))
          localStorage.setItem(prefix + key, JSON.stringify(value));
      },
    },
    theme: props.themeMode,
    setTheme: props.onThemeModeChange,
    close: props.close,
    requestClose: props.close,
    changePath(value: string) {
      localStorage.setItem(libraryPathKey(user), value);
      changePath(value);
    },
    disconnect() {
      connected = false;
    },
  };
}

// A trusted, same-origin srcdoc isolates the extension's document-wide CSS,
// dialogs and keyboard shortcuts. No instance URL is framed and no secrets
// are serialized into the template, fragment or query string.
export default function BookmarkLibrary(props: Props) {
  const lang = useLang();
  const [path, setPath] = useState(() => libraryPath(props.user));
  const [sponsor, setSponsor] = useState<HTMLButtonElement | null>(null);
  const current = useRef(props);
  current.current = props;
  const host = useRef<ReturnType<typeof driveLibraryHost>>();
  const embedded = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => {
    if (!host.current) return;
    host.current.lang = lang;
    const child = embedded.current?.contentWindow as (Window & {
      DavflareI18n?: { setHostLocale?: (id: string) => void };
    }) | null;
    child?.DavflareI18n?.setHostLocale?.(lang);
  }, [lang]);
  const attach = useCallback(
    (frame: HTMLIFrameElement | null) => {
      host.current?.disconnect();
      embedded.current = frame;
      if (!frame) return;
      host.current = driveLibraryHost(current.current, path, getLocale(), setPath);
      host.current.preload();
      Object.assign(frame, { davflareLibrary: host.current });
      frame.srcdoc = libraryHtml;
    },
    [path],
  );
  const title = strings.settingsViewBookmarks;
  return (
    <Dialog
      fullScreen
      open
      aria-label={title}
      transitionDuration={0}
      slotProps={{ paper: { sx: { borderRadius: "0 !important" } } }}
      onClose={() => host.current?.requestClose()}
    >
      <iframe
        key={path}
        title={title}
        ref={attach}
        onLoad={(event) => {
          const button =
            event.currentTarget.contentDocument?.querySelector<HTMLButtonElement>(
              "[data-sponsor]",
            );
          if (button) setSponsor(button);
        }}
        style={{ border: 0, width: "100%", flex: 1 }}
      />
      {sponsor && <SponsorButton trigger={sponsor} />}
    </Dialog>
  );
}
