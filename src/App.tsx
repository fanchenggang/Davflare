import {
  Alert,
  Box,
  Button,
  CssBaseline,
  Drawer,
  Snackbar,
  Stack,
  ThemeProvider,
  useMediaQuery,
} from "@mui/material";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LibraryProvider } from "./app/library";
import WorkspaceNavigation from "./WorkspaceNavigation";
import { useBookmarkVisibility } from "./app/bookmarkPreference";
const BookmarkLibrary = import.meta.env.VITE_EXTENSION_BUILD
  ? null
  : lazy(() => import("./BookmarkLibrary"));
import {
  FolderShortcutsProvider,
  FolderShortcut,
  useFolderShortcuts,
} from "./app/shortcuts";
import { fetchPath } from "./app/transfer";
import ApiKeysPanel from "./ApiKeysPanel";
import CommandPalette from "./CommandPalette";
import Header from "./Header";
import LoginDialog from "./LoginDialog";
import Main from "./Main";
import TransferManager from "./TransferManager";
import { directEntry, loadStartPage, startPageKey } from "./app/startPage";
import { AuthProvider, useAuth, getApiBase } from "./app/auth";
import { installThumbnailCacheCleanup } from "./app/thumbnailCache";
import { FeaturesProvider, useFeatures } from "./app/features";
import { ClipboardProvider } from "./app/clipboard";
import {
  NoticeAction,
  NoticeOptions,
  NoticeSeverity,
  NotifyFn,
} from "./app/notify";
import { strings, translate, useLang } from "./app/strings";
import {
  SortPref,
  ThemeModePreference,
  usePersistedState,
  ViewMode,
} from "./app/prefs";
import { useHashRoute } from "./app/route";
import { deDE, jaJP, koKR, ruRU, zhCN, zhTW } from "@mui/material/locale";
import { MOTION, Z_INDEX, createAppTheme } from "./app/theme";
import { TransferQueueProvider, useTransferQueue } from "./app/transferQueue";

export interface SnackbarMessage {
  key: number;
  message: string;
  severity: NoticeSeverity;
  action?: NoticeAction;
  duration?: number;
}

/** error 排队；success/info 立刻顶到队首并丢掉已排队的非 error。 */
export function enqueueSnack(
  queue: SnackbarMessage[],
  next: SnackbarMessage,
): SnackbarMessage[] {
  if (next.severity === "error") {
    return [...queue, next];
  }
  return [next, ...queue.filter((s) => s.severity === "error")];
}

const DEFAULT_SNACK_MS = 5000;
const ERROR_SNACK_MS = 8000;

function isTypingTarget(target: EventTarget | null) {
  const el =
    target instanceof HTMLElement
      ? target
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  if (!el) return false;
  const field = el.closest("input, textarea, select, [contenteditable='true']");
  if (field instanceof HTMLInputElement) {
    return !["checkbox", "radio", "button", "submit"].includes(field.type);
  }
  if (
    field instanceof HTMLTextAreaElement ||
    field instanceof HTMLSelectElement
  ) {
    return true;
  }
  return Boolean(field) || el.isContentEditable;
}

function AppContent({
  themeMode,
  onThemeModeChange,
  layout = "standalone",
}: {
  layout?: "standalone" | "embedded";
  themeMode: ThemeModePreference;
  onThemeModeChange: (mode: ThemeModePreference) => void;
}) {
  useLang(); // 语言切换时触发整树重渲染
  const { username, logout } = useAuth();
  const { flags, config } = useFeatures();
  const transferQueue = useTransferQueue();
  const startup = useRef(layout === "standalone" && directEntry(new URL(location.href)));
  const [hashRoute, navigate] = useHashRoute();
  const start =
    username && startup.current ? loadStartPage(startPageKey(getApiBase(), username)) : "files";
  const route =
    layout === "embedded" && hashRoute.kind === "home"
      ? { kind: "folder" as const, path: "" }
      : start !== "files" && directEntry(new URL(location.href))
        ? { kind: "home" as const }
        : hashRoute;
  const [libraryOpen,setLibraryOpen]=useState(false);
  const showLibrary=useBookmarkVisibility();
  const [navOpen, setNavOpen] = useState(false);
  const desktopNavigation = useMediaQuery("(min-width:1024px)");
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  useEffect(() => {
    if (desktopNavigation) setNavOpen(false);
  }, [desktopNavigation]);
  const { remove: removeShortcut } = useFolderShortcuts();
  const [search, setSearch] = useState("");
  const [showTransfers, setShowTransfers] = useState(false);
  const [showApiKeys, setShowApiKeys] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [contentScrolled, setContentScrolled] = useState(false);
  const [snackQueue, setSnackQueue] = useState<SnackbarMessage[]>([]);
  const [snackOpen, setSnackOpen] = useState(false);
  const snackKeyRef = useRef(0);
  const currentSnack = snackQueue[0] ?? null;
  const phone = useMediaQuery("(max-width:599.95px)");
  const [view, setView] = usePersistedState<ViewMode>(
    "flaredrive.view",
    phone ? "list" : "grid",
  );
  const [sort, setSort] = usePersistedState<SortPref>("flaredrive.sort", {
    field: "name",
    order: "asc",
  });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const notified = useRef(new Set<string>());
  const shownSnackKeyRef = useRef<number | null>(null);

  const pushSnack = useCallback((snack: Omit<SnackbarMessage, "key">) => {
    snackKeyRef.current += 1;
    const next = { ...snack, key: snackKeyRef.current };
    setSnackQueue((queue) => enqueueSnack(queue, next));
  }, []);

  // 队列化展示：上一条退出动画结束后再弹下一条，连续消息不再互相覆盖。
  // onExited 是队列消费点；退场期间队首仍是已展示过的消息，用 shownSnackKeyRef
  // 挡住重开——否则 effect 会在退出动画完成前把 Snackbar 重新打开，onExited
  // 永不触发，消息每轮 autoHideDuration 重闪一次。
  useEffect(() => {
    if (snackOpen || snackQueue.length === 0) return;
    const head = snackQueue[0];
    if (shownSnackKeyRef.current === head.key) return;
    shownSnackKeyRef.current = head.key;
    setSnackOpen(true);
  }, [snackOpen, snackQueue]);

  useEffect(() => {
    transferQueue.forEach((task) => {
      if (notified.current.has(task.id)) return;
      if (task.status === "completed") {
        notified.current.add(task.id);
        pushSnack({
          message: translate("uploadedToast", { name: task.name }),
          severity: "success",
        });
      } else if (task.status === "failed") {
        notified.current.add(task.id);
        pushSnack({
          message: translate("uploadFailedToast", { name: task.name }),
          severity: "error",
          action: {
            label: translate("transfers"),
            onClick: () => setShowTransfers(true),
          },
        });
      }
    });
  }, [transferQueue, pushSnack]);

  const onNotify: NotifyFn = useCallback(
    (message, severity = "info", options?: NoticeOptions) => {
      pushSnack({
        message,
        severity,
        action: options?.action,
        duration:
          options?.duration ??
          (severity === "error" ? ERROR_SNACK_MS : undefined),
      });
    },
    [pushSnack],
  );

  const libraryEnabled = layout === "standalone" && showLibrary && flags.webdav;
  useEffect(() => {
    if (!username) {
      setLibraryOpen(false);
      setShowPalette(false);
      return;
    }
    if (!startup.current || !directEntry(new URL(location.href))) {
      startup.current = false;
      return;
    }
    if (start === "bookmarks" && config.username !== username) {
      const fallback = setTimeout(() => {
        if (!startup.current || !directEntry(new URL(location.href))) return;
        startup.current = false;
        history.replaceState(history.state, "", "#workspace:");
        navigate({ kind: "home" });
        onNotify(
          strings.appBookmarkSettingsUnavailableOpenedYourWorkspace,
          "info",
        );
      }, 6000);
      return () => clearTimeout(fallback);
    }
    startup.current = false;
    if (start === "files") return;
    history.replaceState(history.state, "", "#workspace:");
    navigate({ kind: "home" });
    if (start === "bookmarks") {
      if (libraryEnabled) setLibraryOpen(true);
      else
        onNotify(
          strings.settingsTitle +
            " · " +
            (strings.appBookmarksUnavailable),
          "info",
        );
    }
  }, [username, start, navigate, libraryEnabled, config.username, onNotify]);
  const goTo = (next: Parameters<typeof navigate>[0]) => {
    navigate(next);
    setSearch("");
    setNavOpen(false);
  };
  const openShortcut = async (item: FolderShortcut) => {
    setNavOpen(false);
    try {
      await fetchPath(item.path);
      goTo({ kind: "folder", path: item.path });
    } catch {
      onNotify(strings.shortcutUnavailable, "error", {
        action: {
          label: strings.removeShortcut,
          onClick: () => removeShortcut(item.path),
        },
      });
    }
  };
  const navigation = (
    <WorkspaceNavigation
      route={route}
      navigate={goTo}
      onOpenShortcut={openShortcut}
      onBookmarks={showLibrary && flags.webdav ? ()=>{setNavOpen(false);setLibraryOpen(true)} : undefined}
      storageUser={desktopNavigation || navOpen ? username : null}
      uploads={transferQueue.filter(task => task.type === "upload" &&
        ["completed", "failed", "canceled"].includes(task.status)).length}
    />
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.key === "Process") return;
      const cmdK =
        (event.key === "k" || event.key === "K") &&
        (event.metaKey || event.ctrlKey);
      if (cmdK) {
        // 命令面板快捷键即使在输入框聚焦时也要生效，故先于 isTypingTarget 判断
        event.preventDefault();
        setShowPalette(true);
        return;
      }
      if (
        isTypingTarget(event.target) ||
        isTypingTarget(document.activeElement)
      ) {
        return;
      }
      const slash =
        event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (slash) {
        event.preventDefault();
        if (!searchInputRef.current) setShowPalette(true);
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <Stack
      sx={{
        height: "100%",
        minHeight: 0,
        overflow: "hidden",
        backgroundColor: "background.default",
      }}
    >
      <Button
        href="#main-content"
        sx={{
          position: "absolute",
          left: 16,
          top: -48,
          zIndex: Z_INDEX.dragOverlay,
          transition: `top ${MOTION.fast}ms ease`,
          "&:focus-visible": { top: 8 },
        }}
      >
        {strings.skipToContent}
      </Button>
      <Header
        onGlobalSearch={() => setShowPalette(true)}
        home={route.kind === "home"}
        onOpenNavigation={layout === "standalone" ? () => setNavOpen(true) : undefined}
        search={search}
        onSearchChange={setSearch}
        searchInputRef={searchInputRef}
        username={username}
        onLogout={logout}
        onOpenTransfers={() => setShowTransfers(true)}
        onOpenApi={() => flags.apiKey && setShowApiKeys(true)}
        onOpenSettings={() => navigate({ kind: "settings" })}
        themeMode={themeMode}
        onThemeModeChange={onThemeModeChange}
        elevated={contentScrolled}
      />
      <Box sx={{ display: "flex", flex: 1, minHeight: 0, overflow: "hidden" }}>
        {layout === "standalone" && (
          <>
            <Box
              sx={{
                display: "none",
                "@media (min-width:1024px)": { display: "flex" },
                flexShrink: 0,
              }}
            >
              {navigation}
            </Box>
            <Drawer
              open={navOpen && !desktopNavigation}
              onClose={() => setNavOpen(false)}
              sx={{ "@media (min-width:1024px)": { display: "none" } }}
            >
              {navigation}
            </Drawer>
          </>
        )}
        <Box
          component="main"
          sx={{
            display: "flex",
            flexDirection: "column",
            flexGrow: 1,
            minWidth: 0,
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          <Main
            onGlobalSearch={() => setShowPalette(true)}
            openBookmarks={libraryEnabled ? () => setLibraryOpen(true) : undefined}
            onOpenShortcut={openShortcut}
            compactNavigation={layout === "embedded"}
            themeMode={themeMode}
            onThemeModeChange={onThemeModeChange}
            search={search}
            onSearchChange={setSearch}
            onNotify={onNotify}
            view={view}
            onViewChange={setView}
            sort={sort}
            onSortChange={setSort}
            route={route}
            navigate={navigate}
            onOpenApi={() => flags.apiKey && setShowApiKeys(true)}
            onContentScroll={setContentScrolled}
          />
        </Box>
      </Box>
      {username !== null &&
        BookmarkLibrary &&
        libraryOpen &&
        flags.webdav &&
        showLibrary &&
        layout === "standalone" && (
          <Suspense fallback={null}>
            <BookmarkLibrary
              key={username}
              user={username}
              themeMode={themeMode}
              onThemeModeChange={onThemeModeChange}
              close={() => {
                setLibraryOpen(false);
                window.dispatchEvent(new Event("davflare:library-closed"));
              }}
            />
          </Suspense>
        )}
      {username === null && <LoginDialog />}
      <Snackbar
        key={currentSnack?.key}
        autoHideDuration={
          currentSnack?.duration ??
          (currentSnack?.severity === "error" ? ERROR_SNACK_MS : DEFAULT_SNACK_MS)
        }
        open={snackOpen}
        onClose={() => setSnackOpen(false)}
        TransitionProps={{
          onExited: () => setSnackQueue((queue) => queue.slice(1)),
        }}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        sx={{ top: { xs: 64, sm: 72 } }}
      >
        <Alert
          severity={currentSnack?.severity ?? "info"}
          onClose={() => setSnackOpen(false)}
          action={
            currentSnack?.action ? (
              <Button
                disabled={!snackOpen}
                color="inherit"
                size="small"
                onClick={() => {
                  const action = currentSnack.action;
                  setSnackOpen(false);
                  action?.onClick();
                }}
              >
                {currentSnack.action.label}
              </Button>
            ) : undefined
          }
          sx={{ width: "100%" }}
        >
          {currentSnack?.message}
        </Alert>
      </Snackbar>
      <TransferManager open={showTransfers} onClose={() => setShowTransfers(false)} />
      <CommandPalette
        key={username ?? ""}
        bookmarkUser={
          libraryEnabled && username && config.username === username ? username : undefined
        }
        open={showPalette}
        onClose={() => setShowPalette(false)}
        onNavigate={navigate}
        onNotify={onNotify}
        onOpenTransfers={() => setShowTransfers(true)}
        onThemeToggle={() =>
          onThemeModeChange(
            themeMode === "dark" || (themeMode === "system" && systemDark) ? "light" : "dark",
          )
        }
      />
      {flags.apiKey && (
        <ApiKeysPanel
          open={showApiKeys}
          onClose={() => setShowApiKeys(false)}
          onNotify={onNotify}
        />
      )}
    </Stack>
  );
}

export interface AppProps {
  layout?: "standalone" | "embedded";
  themeMode?: ThemeModePreference;
  onThemeModeChange?: (mode: ThemeModePreference) => void;
}
function ThemedApp(props: AppProps) {
  const [localThemeMode, setLocalThemeMode] =
    usePersistedState<ThemeModePreference>("flaredrive.themeMode", "system");
  const themeMode = props.themeMode ?? localThemeMode;
  const setThemeMode = props.onThemeModeChange ?? setLocalThemeMode;
  const systemPrefersDark = useMediaQuery("(prefers-color-scheme: dark)", {
    noSsr: true,
  });
  const effectiveMode =
    themeMode === "system" ? (systemPrefersDark ? "dark" : "light") : themeMode;
  const [dusk, setDusk] = useState(false);
  useEffect(() => {
    const sync = (event: Event) => setDusk((event as CustomEvent<boolean>).detail);
    window.addEventListener("davflare:appearance", sync);
    return () => window.removeEventListener("davflare:appearance", sync);
  }, []);
  const locale = useLang();
  const theme = useMemo(() => createAppTheme(effectiveMode, dusk, {
    en: undefined, zh: zhCN, "zh-TW": zhTW, ja: jaJP, ko: koKR, de: deDE, ru: ruRU,
  }[locale]), [effectiveMode, dusk, locale]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AppContent
        layout={props.layout}
        themeMode={themeMode}
        onThemeModeChange={setThemeMode}
      />
    </ThemeProvider>
  );
}

function App(props: AppProps) {
  // 退出登录清缩略图缓存要在启动时就挂上，不能等第一次加载缩略图（#184）
  useEffect(() => {
    installThumbnailCacheCleanup();
  }, []);
  return (
    <AuthProvider>
      <FeaturesProvider>
        <TransferQueueProvider>
          <ClipboardProvider>
            <FolderShortcutsProvider>
              <LibraryProvider>
                <ThemedApp {...props} />
              </LibraryProvider>
            </FolderShortcutsProvider>
          </ClipboardProvider>
        </TransferQueueProvider>
      </FeaturesProvider>
    </AuthProvider>
  );
}

export default App;
