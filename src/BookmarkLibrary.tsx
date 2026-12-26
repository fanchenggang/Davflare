import { Dialog } from "@mui/material";
import { useCallback, useRef, useState } from "react";
import libraryHtml from "virtual:davflare-library";
import { authFetch, getCredentials } from "./app/auth";
import { useLang } from "./app/strings";
import type { ThemeModePreference } from "./app/prefs";
import SponsorButton from "./SponsorButton";
import { libraryConfig } from "./useBookmarkSync";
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
  let connected = true;
  return {
    lang,
    settings: {
      instanceUrl: location.origin,
      bookmarkPath: path,
      toolbarMode: "bookmarks",
    },
    config: {
      ...config,
      username: user,
      async fetchImpl(input: string, init: RequestInit) {
        const url = new URL(input);
        if (
          !connected ||
          getCredentials()?.username !== user ||
          url.origin !== location.origin ||
          !(
            url.pathname.startsWith("/webdav/") || url.pathname === "/api/sites"
          )
        )
          throw Error("Invalid library request");
        return authFetch(url.href, { ...init, redirect: "error" });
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
  const attach = useCallback(
    (frame: HTMLIFrameElement | null) => {
      host.current?.disconnect();
      if (!frame) return;
      host.current = driveLibraryHost(current.current, path, lang, setPath);
      Object.assign(frame, { davflareLibrary: host.current });
      frame.srcdoc = libraryHtml;
    },
    [path, lang],
  );
  const title = lang === "zh" ? "书签库" : "Bookmarks";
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
