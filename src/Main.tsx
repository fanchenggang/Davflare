import { AddMembers } from "./CollectionControls";
import { isPreviewable } from "./app/preview";
import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import { FolderOpen as FolderOpenIcon, SearchOff as SearchOffIcon } from "@mui/icons-material";

import OrganizeDialog, { moveFiles } from "./OrganizeDialog";
import ConfirmDialog from "./ConfirmDialog";
import CreateFolderDialog from "./CreateFolderDialog";
import EmptyState from "./EmptyState";
import ExplorerBar, { ExplorerSection } from "./ExplorerBar";
import FileActionSheet, { FileAction } from "./FileActionSheet";
import FileGrid, { FileGridSkeleton } from "./FileGrid";
import FileInfoSidebar from "./FileInfoSidebar";
import MobileNav from "./MobileNav";
import MoveDialog from "./MoveDialog";
import MultiSelectToolbar from "./MultiSelectToolbar";
import PathBar, { SearchScope } from "./PathBar";
import RenameDialog from "./RenameDialog";
import type { DocsPublishSource } from "./PublishDocsDialog";
import type { PublishRequest } from "./PublishDialog";
const PublishDialog = lazy(() => import("./PublishDialog"));
import { isMarkdownName } from "./app/docsSite";
import ShareDialog from "./ShareDialog";
import CollectDialog from "./CollectDialog";
import TextPadDrawer from "./TextPadDrawer";
import PasteDialog from "./PasteDialog";
import WebDavPanel from "./WebDavPanel";
import { useClipboard } from "./app/clipboard";
import { NotifyFn } from "./app/notify";
import { Route } from "./app/route";
import { ThemeModePreference, Density, FileTypeFilter, SortPref, usePersistedState, ViewMode } from "./app/prefs";
import { useFolderShortcuts, normalizeFolderPath } from "./app/shortcuts";
import { Z_INDEX, warmShadow } from "./app/theme";
import { useAuth, getApiBase } from "./app/auth";
import {
  removeRecent,
  clearRecent,
  recentKey,
  pushRecent,
  RecentEntry,
  useRecent,
} from "./app/recent";
import { strings, translate } from "./app/strings";
import {
  albumPublishBlockReason,
  isRasterFileName,
  partitionMarkdownFiles,
  partitionRasterFiles,
} from "./app/sites";
import {
  createFolder,
  fetchPath,
  downloadFolderArchive,
  downloadSelectionArchive,
  downloadFile,
  openFile,
  selectDirectoryFiles,
} from "./app/transfer";
import { useUploadInputs } from "./app/useUploadInputs";
import { useDragDropUpload } from "./app/useDragDropUpload";
import { useFolderCounts } from "./app/useFolderCounts";
import { useFolderListing } from "./app/useFolderListing";
import { useKeyboardShortcuts } from "./app/useKeyboardShortcuts";
import { useMultiSelect } from "./app/useMultiSelect";
import { usePasteUpload } from "./app/usePasteUpload";
import { useFeatures } from "./app/features";
import { FileItem } from "./app/types";
import { errorMessage } from "./app/utils";
import { parentKey } from "./app/interaction";
import { useFileOperations } from "./app/useFileOperations";
import { useListingStats, useVisibleFiles } from "./app/useVisibleFiles";

// 重组件按需加载：只有真正打开预览 / 进入对应 section 时才拉取对应 chunk
const PreviewDialog = lazy(() => import("./PreviewDialog"));
const LibraryDialog = lazy(() => import("./LibraryDialog"));
const MountPanel = lazy(() => import("./MountPanel"));
const SharesView = lazy(() => import("./SharesView"));
const SettingsView = lazy(() => import("./SettingsView"));
const SetupView = lazy(() => import("./SetupView"));
const McpPlaygroundView = lazy(() => import("./McpPlaygroundView"));
const TrashView = lazy(() => import("./TrashView"));
const SitesView = lazy(() => import("./SitesView"));
const ImagesView = lazy(() => import("./ImagesView"));
const IconSubscriptionsView = lazy(() => import("./IconSubscriptionsView"));

function SectionLoading() {
  return (
    <Box sx={{ display: "flex", justifyContent: "center", padding: 6 }}>
      <CircularProgress size={28} />
    </Box>
  );
}

/** 多选 .md 发布时的站点标题：当前文件夹名，根目录用「文档」。 */
function docsTitleFor(cwd: string): string {
  return cwd.split("/").filter(Boolean).pop() || translate("siteDocsHeading");
}

const Collections = lazy(() => import("./Collections"));
const WorkspaceHome = lazy(() => import("./WorkspaceHome"));
function Main({
  onGlobalSearch,
  openBookmarks,
  onOpenShortcut,
  compactNavigation = true,
  themeMode,
  onThemeModeChange,
  search,
  onSearchChange,
  onNotify,
  view,
  onViewChange,
  sort,
  onSortChange,
  route,
  navigate,
  onOpenApi,
  onContentScroll,
}: {
  onGlobalSearch?: () => void;
  openBookmarks?: () => void;
  onOpenShortcut?: (item: import("./app/shortcuts").FolderShortcut) => void;
  compactNavigation?: boolean;
  themeMode?: ThemeModePreference;
  onThemeModeChange?: (mode: ThemeModePreference) => void;
  search: string;
  onSearchChange: (search: string) => void;
  onNotify: NotifyFn;
  view: ViewMode;
  onViewChange: (view: ViewMode) => void;
  sort: SortPref;
  onSortChange: (sort: SortPref) => void;
  route: Route;
  navigate: (route: Route) => void;
  onOpenApi: () => void;
  onContentScroll?: (scrolled: boolean) => void;
}) {
  const {
    clipboard,
    copy: copyToClipboard,
    cut: cutToClipboard,
    clear: clearClipboard,
  } = useClipboard();
  const { username } = useAuth();
  const recentScope = recentKey(getApiBase(), username ?? "");
  const recents = useRecent(recentScope);
  const shortcuts = useFolderShortcuts();
  const { flags, config } = useFeatures();

  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchScope, setSearchScope] = useState<SearchScope>("folder");
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [showTextPadDrawer, setShowTextPadDrawer] = useState(false);
  const [showPasteDialog, setShowPasteDialog] = useState(false);
  const [showWebDav, setShowWebDav] = useState(false);
  const [days, setDays] = useState(0);
  const [sizeBand, setSizeBand] = useState<"" | "small" | "large">("");
  const [typeFilter, setTypeFilter] = useState<FileTypeFilter>("all");
  const [showHidden, setShowHidden] = usePersistedState("flaredrive.showHidden", false);
  const [density, setDensity] = usePersistedState<Density>("flaredrive.density", "standard");
  const [pendingOpen, setPendingOpen] = useState<{ key: string; scope: string } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    file: FileItem;
  } | null>(null);
  const [renameTarget, setRenameTarget] = useState<FileItem | null>(null);
  const [shareTarget, setShareTarget] = useState<FileItem | null>(null);
  const [collectTarget, setCollectTarget] = useState<FileItem | null>(null);
  const [adding,setAdding]=useState<string[]>();
  const [organize, setOrganize] = useState<{ id: string; label: string }[]>();
  const [publish, setPublish] = useState<PublishRequest | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [detailsFile, setDetailsFile] = useState<FileItem | null>(null);
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [moveTarget, setMoveTarget] = useState<string[] | null>(null);
  const lastFolderPath = useRef("");

  // 跨 hook 的桥接：useFolderListing 在选择/计数 hook 之前声明，
  // 通过 ref 转发其回调到后声明的 setter。
  const folderCountsSetterRef = useRef<
    (update: (prev: Record<string, number>) => Record<string, number>) => void
  >(() => {});
  const clearSelectionRef = useRef<() => void>(() => {});
  const onListingLoaded = useCallback((path: string, count: number) => {
    folderCountsSetterRef.current((prev) => ({ ...prev, [path]: count }));
  }, []);
  const onListingChanged = useCallback(() => {
    clearSelectionRef.current();
  }, []);
  const clearSelection = useCallback(() => {
    clearSelectionRef.current();
  }, []);

  const cwd =
    route.kind === "folder" ? route.path : route.kind === "home" ? "" : lastFolderPath.current;
  const section: ExplorerSection =
    route.kind === "mounts" ||
    route.kind === "shares" ||
    route.kind === "trash" ||
    route.kind === "sites" ||
    route.kind === "images" ||
    route.kind === "iconSubscriptions" ||
    route.kind === "settings" ||
    route.kind === "setup" ||
    route.kind === "mcp"
      ? route.kind
      : "folder";

  const {
    files,
    listingPending,
    isGlobalSearch,
    loadListing,
    searchHasMore,
    pageError,
    retryPage,
    loadMoreSentinelRef,
  } = useFolderListing({
    route,
    cwd,
    debouncedSearch,
    searchScope,
    onNotify,
    onListingLoaded,
    onListingChanged,
  });

  const { transferQueue, takenForCwd, enqueueToDir } = useUploadInputs({
    cwd,
    files,
  });

  useEffect(() => {
    if (route.kind === "folder") lastFolderPath.current = route.path;
  }, [route]);

  useEffect(() => {
    if (route.kind === "sites" && !flags.sites) {
      navigate({ kind: "folder", path: lastFolderPath.current });
    }
    if ((route.kind === "images" || route.kind === "iconSubscriptions") && !flags.imageHost) {
      navigate({ kind: "folder", path: lastFolderPath.current });
    }
  }, [flags.imageHost, flags.sites, navigate, route.kind]);

  const handleContentScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      onContentScroll?.(event.currentTarget.scrollTop > 8);
    },
    [onContentScroll],
  );

  useEffect(() => {
    setSearchScope(cwd ? "folder" : "global");
  }, [cwd]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (search.trim() && route.kind !== "folder") {
      navigate({ kind: "folder", path: lastFolderPath.current });
    }
  }, [navigate, route.kind, search]);

  const activeUploads = transferQueue.filter(
    (task) => task.type === "upload" && ["pending", "in-progress", "paused"].includes(task.status),
  ).length;
  const previousActive = useRef(0);

  useEffect(() => {
    if (previousActive.current > 0 && activeUploads === 0) {
      loadListing();
    }
    previousActive.current = activeUploads;
  }, [activeUploads, loadListing]);

  const { visibleFiles } = useVisibleFiles({
    files,
    sort,
    showHidden,
    typeFilter, days, sizeBand,
    debouncedSearch,
    searchScope,
  });

  const listingStats = useListingStats(visibleFiles);

  const {
    selectedKeys,
    setSelectedKeys,
    focusedKey,
    setFocusedKey,
    toggleSelect,
    selectAll,
    jumpFocused,
    moveFocused,
  } = useMultiSelect(visibleFiles);

  useEffect(() => {
    setFocusedKey(null);
  }, [cwd, section, setFocusedKey]);

  const { folderCounts, setFolderCounts } = useFolderCounts({
    active: route.kind === "folder" && !isGlobalSearch,
    visibleFiles,
  });
  folderCountsSetterRef.current = setFolderCounts;
  clearSelectionRef.current = () => setSelectedKeys([]);
  useEffect(() => {
    clearSelection();
  }, [clearSelection, debouncedSearch, searchScope, typeFilter, days, sizeBand, showHidden]);

  useEffect(() => {
    if (focusedKey && !visibleFiles.some((file) => file.key === focusedKey)) {
      setFocusedKey(null);
    }
  }, [focusedKey, setFocusedKey, visibleFiles]);

  const navigateFolder = useCallback(
    (path: string) => {
      setDebouncedSearch("");
      const normalized = path && !path.endsWith("/") ? `${path}/` : path;
      navigate({ kind: "folder", path: normalized });
      if (search) onSearchChange("");
    },
    [navigate, onSearchChange, search],
  );

  const openRecent = useCallback(
    (entry: RecentEntry) => {
      if (entry.isDir) {
        navigateFolder(entry.key);
        return;
      }
      navigateFolder(parentKey(entry.key));
      setPendingOpen({ key: entry.key, scope: recentScope });
    },
    [navigateFolder, recentScope],
  );

  const rememberFolder = useCallback(
    (key: string) => {
      const file = files.find((item) => item.key === key);
      if (file?.isDir) {
        pushRecent(recentScope, { key: file.key, name: file.name, isDir: true });
      }
      navigateFolder(key);
    },
    [files, navigateFolder, recentScope],
  );

  const handleOpenMenu = useCallback(
    (position: { clientX: number; clientY: number }, file: FileItem) => {
      setContextMenu({
        x: position.clientX,
        y: position.clientY,
        file,
      });
    },
    [],
  );

  const handleOpen = useCallback(
    (key: string) => {
      const file = files.find((item) => item.key === key);
      if (!file) return;
      pushRecent(recentScope, { key: file.key, name: file.name, isDir: false });
      if (isPreviewable(file)) {
        setPreviewFile(file);
      } else {
        openFile(key).catch((error) => onNotify(errorMessage(error), "error"));
      }
    },
    [files, onNotify, recentScope],
  );

  const previewSiblings = useMemo(() => {
    if (!previewFile) return [];
    if (!visibleFiles.some(item => item.key === previewFile.key)) return [];
    return visibleFiles.filter(
      (item) => !item.isDir && isPreviewable(item),
    );
  }, [previewFile, visibleFiles]);

  const enqueueToCwd = useCallback(
    (incoming: File[]) => enqueueToDir(incoming, cwd, takenForCwd),
    [cwd, enqueueToDir, takenForCwd],
  );

  useKeyboardShortcuts({
    route,
    visibleFiles,
    selectedKeys,
    focusedKey,
    setSelectedKeys: clearSelection,
    setFocusedKey,
    moveFocused,
    jumpFocused,
    toggleSelect,
    selectAll,
    navigateFolder,
    onOpen: handleOpen,
    onRename: setRenameTarget,
    onDetails: setDetailsFile,
    onDelete: setConfirmDelete,
  });

  usePasteUpload({
    active: route.kind === "folder" || route.kind === "settings",
    enqueueToCwd: route.kind === "folder" ? enqueueToCwd : undefined,
    onNotify,
    imageHostEnabled: flags.imageHost,
    alsoSaveImagesToCwd: route.kind === "folder",
  });

  const dropActive = useDragDropUpload({
    active: route.kind === "folder",
    enqueueToCwd,
  });

  const handleContextAction = useCallback(
    async (action: FileAction, file: FileItem) => {
      setContextMenu(null);
      try {
        if (action === "open") {
          if (file.isDir) navigateFolder(file.key);
          else handleOpen(file.key);
        } else if (action === "shortcut") {
          shortcuts.toggle(file.key, file.name);
        } else if (action === "download") {
          if (file.isDir) await downloadFolderArchive(file.key);
          else await downloadFile(file.key);
        } else if (action === "details") {
          setDetailsFile(file);
        } else if (action === "rename") {
          window.setTimeout(() => setRenameTarget(file), 50);
        } else if (action === "move") {
          window.setTimeout(() => setMoveTarget([file.key]), 50);
        } else if (action === "delete") {
          window.setTimeout(() => setConfirmDelete([file.key]), 50);
        } else if (action === "share") {
          window.setTimeout(() => setShareTarget(file), 50);
        } else if (action === "collect") {
          if (file.isDir) window.setTimeout(() => setCollectTarget(file), 50);
        } else if (action === "publishSite") {
          if (!file.isDir) {
            onNotify(translate("publishSiteOnlyFolder"), "error");
            return;
          }
          window.setTimeout(() => setPublish({ kind: "site", folder: file }), 50);
        } else if (action === "publishPodcast") {
          if (file.isDir)
            window.setTimeout(() => setPublish({ kind: "podcast", folder: file }), 50);
        } else if (action === "publishDownloads") {
          if (file.isDir)
            window.setTimeout(() => setPublish({ kind: "downloads", folder: file }), 50);
        } else if (action === "publishBookshelf") {
          if (file.isDir)
            window.setTimeout(() => setPublish({ kind: "bookshelf", folder: file }), 50);
        } else if (action === "publishDir") {
          if (!file.isDir) {
            onNotify(translate("publishSiteOnlyFolder"), "error");
            return;
          }
          window.setTimeout(() => setPublish({ kind: "dir", folder: file }), 50);
        } else if (action === "publishDocs") {
          const source: DocsPublishSource | null = file.isDir
            ? { kind: "folder", folder: file }
            : isMarkdownName(file.name)
              ? { kind: "files", files: [file], ignored: 0, title: docsTitleFor(cwd) }
              : null;
          if (!source) return;
          window.setTimeout(() => setPublish({ kind: "docs", source }), 50);
        } else if (action === "copy") {
          copyToClipboard([file.key]);
          onNotify(translate("copiedToClipboard"), "success");
        } else if (action === "cut") {
          cutToClipboard([file.key]);
          onNotify(translate("cutToClipboard"), "success");
        }
      } catch (error) {
        onNotify(errorMessage(error), "error");
      }
    },
    [shortcuts, copyToClipboard, cutToClipboard, handleOpen, navigateFolder, onNotify],
  );

  const { handleRenameSubmit, handleConfirmDelete, handlePaste, handleMove, handleDropOnFolder } =
    useFileOperations({
      folderActive: route.kind === "folder",
      cwd,
      clipboard,
      renameTarget,
      confirmDelete,
      moveTarget,
      onNotify,
      loadListing,
      clearClipboard,
      setSelectedKeys,
      setFocusedKey,
      setPreviewFile,
      setMoveTarget,
      setConfirmDelete,
      setRenameTarget,
      enqueueToDir,
    });

  const currentUser = useRef(username);
  currentUser.current = username;
  const enqueuePicked = useCallback(
    (picked: File[]) => {
      if (route.kind !== "home") {
        enqueueToCwd(picked);
        return;
      }
      const owner = username;
      void fetchPath("")
        .then((existing) => {
          if (owner !== currentUser.current) return;
          enqueueToDir(picked, "", new Set([...takenForCwd, ...existing.map((f) => f.name)]));
          navigate({ kind: "folder", path: "" });
        })
        .catch((error) => onNotify(errorMessage(error), "error"));
    },
    [enqueueToCwd, enqueueToDir, route.kind, username, navigate, takenForCwd, onNotify],
  );

  const openFilePicker = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "*/*";
    input.multiple = true;
    input.value = "";
    input.style.display = "none";
    document.body.appendChild(input);
    input.onchange = () => {
      const picked = input.files ? Array.from(input.files) : [];
      input.value = "";
      input.remove();
      if (!picked.length) return;
      enqueuePicked(picked);
    };
    input.click();
  }, [enqueuePicked]);

  const openFolderPicker = useCallback(async () => {
    const picked = await selectDirectoryFiles();
    if (picked.length) enqueuePicked(picked);
  }, [enqueuePicked]);

  const handleDownload = useCallback(
    (file: FileItem) => {
      (file.isDir ? downloadFolderArchive(file.key) : downloadFile(file.key)).catch((error) =>
        onNotify(errorMessage(error), "error"),
      );
    },
    [onNotify],
  );

  const emptyMessage = useMemo(
    () =>
      typeFilter !== "all" || days || sizeBand ? (
        <EmptyState
          variant="search"
          icon={<SearchOffIcon />}
          title={strings.noSearchResult}
          actions={
            <Button variant="outlined" onClick={() => { setTypeFilter("all"); setDays(0); setSizeBand(""); }}>
              {strings.resetFileFilter}
            </Button>
          }
        />
      ) : debouncedSearch ? (
        <EmptyState
          variant="search"
          icon={<SearchOffIcon />}
          title={strings.noSearchResult}
          description={strings.noSearchResultHint}
          actions={
            <Button variant="outlined" onClick={() => onSearchChange("")}>
              {strings.clearSearch}
            </Button>
          }
        />
      ) : (
        <EmptyState
          variant="folder"
          icon={<FolderOpenIcon />}
          title={strings.noFiles}
          description={strings.noFilesHint}
          actions={
            <Box sx={{ display: { xs: "none", sm: "flex" }, gap: 1 }}>
              <Button variant="contained" onClick={openFilePicker}>
                {strings.upload}
              </Button>
              <Button variant="outlined" onClick={() => setShowCreateFolder(true)}>
                {strings.createFolder}
              </Button>
            </Box>
          }
        />
      ),
    [debouncedSearch, onSearchChange, openFilePicker, typeFilter, days, sizeBand],
  );

  const handleSectionChange = (next: ExplorerSection) => {
    onSearchChange("");
    if (next === "folder") {
      navigate({ kind: "folder", path: lastFolderPath.current });
    } else {
      navigate({ kind: next });
    }
  };

  const cutKeys = clipboard?.mode === "cut" ? new Set(clipboard.keys) : undefined;
  const canPaste = Boolean(clipboard && clipboard.keys.length > 0 && route.kind === "folder");

  useEffect(() => {
    if (!pendingOpen || listingPending) return;
    if (pendingOpen.scope !== recentScope) {
      setPendingOpen(null);
      return;
    }
    if (route.kind !== "folder" || cwd !== parentKey(pendingOpen.key)) return;
    const found = files.find((item) => item.key === pendingOpen.key);
    if (found) {
      if (isPreviewable(found)) setPreviewFile(found);
      else {
        openFile(found.key).catch((error) => onNotify(errorMessage(error), "error"));
      }
    } else {
      onNotify(translate("recentMissing"), "error", {
        action: {
          label: strings.removeShortcut,
          onClick: () => removeRecent(recentScope, pendingOpen.key),
        },
      });
    }
    setPendingOpen(null);
  }, [files, listingPending, onNotify, pendingOpen, route.kind, cwd, recentScope]);

  return (
    <Box
      sx={{
        flexGrow: 1,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          flexShrink: 0,
          backgroundColor: "background.paper",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        {route.kind === "folder" && (
          <PathBar
            cwd={cwd}
            onNavigate={navigateFolder}
            stats={listingStats}
            itemCount={visibleFiles.length}
            searchScope={searchScope}
            onSearchScopeChange={setSearchScope}
            searchQuery={debouncedSearch}
            onNotify={onNotify}
          />
        )}
        {route.kind !== "home" && route.kind !== "collections" && (
          <ExplorerBar
            onWorkspace={() => navigate({ kind: "home" })}
            onLibrary={() => setLibraryOpen(true)}
            showSections={compactNavigation}
            onOpenShortcut={async (item) => {
              try {
                await fetchPath(item.path);
                onSearchChange("");
                navigateFolder(item.path);
              } catch {
                onNotify(strings.shortcutUnavailable, "error", {
                  action: {
                    label: strings.removeShortcut,
                    onClick: () => shortcuts.remove(item.path),
                  },
                });
              }
            }}
            section={section}
            onSectionChange={handleSectionChange}
            onUploadFile={openFilePicker}
            onUploadFolder={openFolderPicker}
            onCreateFolder={() => setShowCreateFolder(true)}
            onOpenTextPad={() => setShowTextPadDrawer(true)}
            onOpenPasteShare={() => setShowPasteDialog(true)}
            onPaste={handlePaste}
            canPaste={canPaste}
            clipboardCount={clipboard?.keys.length ?? 0}
            clipboardMode={clipboard?.mode ?? null}
            view={view}
            onViewChange={onViewChange}
            sort={sort}
            onSortChange={onSortChange}
            onOpenWebDav={() => setShowWebDav(true)}
            onOpenApi={onOpenApi}
            days={days} setDays={setDays} sizeBand={sizeBand} setSizeBand={setSizeBand}
            typeFilter={typeFilter}
            onTypeFilterChange={setTypeFilter}
            showHidden={showHidden}
            onShowHiddenChange={setShowHidden}
            density={density}
            onDensityChange={setDensity}
            recents={recents}
            onClearRecent={() => clearRecent(recentScope)}
            onOpenRecent={openRecent}
          />
        )}
      </Box>

      {route.kind === "home" && username && onGlobalSearch && onOpenShortcut && (
        <Suspense fallback={<SectionLoading />}>
          <WorkspaceHome
            key={username}
            user={username}
            recents={recents}
            shortcuts={shortcuts.items}
            openFolder={onOpenShortcut}
            openRecent={openRecent}
            upload={openFilePicker}
            navigate={navigate}
            library={openBookmarks}
            search={onGlobalSearch}
            clear={() => clearRecent(recentScope)}
          />
        </Suspense>
      )}
      {route.kind === "collections" && <Suspense fallback={<SectionLoading/>}>
        <Collections key={JSON.stringify([username,route.id])} id={route.id} go={navigate} openBooks={openBookmarks}
          openFile={key=>openRecent({key,name:key.split("/").pop()!,isDir:false,at:Date.now()})}/>
      </Suspense>}
      {route.kind === "mounts" && (
        <Box sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto" }}>
          {config?.mountsEnabled ? (
            <Suspense fallback={<SectionLoading />}>
              <MountPanel mode="browse" route={route} navigate={navigate} />
            </Suspense>
          ) : (
            <Box sx={{ p: 3 }}>
              <a href="#/">{strings.files}</a>
            </Box>
          )}
        </Box>
      )}
      {route.kind === "trash" && (
        <Box
          onScroll={handleContentScroll}
          sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", pb: { xs: 8, sm: 0 } }}
        >
          <Suspense fallback={<SectionLoading />}>
            <TrashView
              onNotify={onNotify}
              onGoFiles={() => navigate({ kind: "folder", path: lastFolderPath.current })}
            />
          </Suspense>
        </Box>
      )}
      {route.kind === "shares" && (
        <Box
          onScroll={handleContentScroll}
          sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", pb: { xs: 8, sm: 0 } }}
        >
          <Suspense fallback={<SectionLoading />}>
            {config?.mountsEnabled && <MountPanel mode="links" navigate={navigate} />}
            <SharesView
              onNotify={onNotify}
              onGoFiles={() => navigate({ kind: "folder", path: lastFolderPath.current })}
            />
          </Suspense>
        </Box>
      )}
      {route.kind === "sites" && flags.sites && (
        <Box
          onScroll={handleContentScroll}
          sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", pb: { xs: 8, sm: 0 } }}
        >
          <Suspense fallback={<SectionLoading />}>
            <SitesView
              onNotify={onNotify}
              onGoFiles={() => navigate({ kind: "folder", path: lastFolderPath.current })}
              onManageFiles={(slug) => navigate({ kind: "folder", path: `sites/${slug}/` })}
            />
          </Suspense>
        </Box>
      )}
      {route.kind === "images" && flags.imageHost && (
        <Box
          onScroll={handleContentScroll}
          sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", pb: { xs: 8, sm: 0 } }}
        >
          <Suspense fallback={<SectionLoading />}>
            <ImagesView
              onNotify={onNotify}
              onGoFiles={() => navigate({ kind: "folder", path: lastFolderPath.current })}
            />
          </Suspense>
        </Box>
      )}
      {route.kind === "iconSubscriptions" && flags.imageHost && (
        <Box onScroll={handleContentScroll} sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", pb: { xs: 8, sm: 0 } }}>
          <Suspense fallback={<SectionLoading />}><IconSubscriptionsView onNotify={onNotify} /></Suspense>
        </Box>
      )}
      {route.kind === "settings" && (
        <Box
          onScroll={handleContentScroll}
          sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", pb: { xs: 8, sm: 0 } }}
        >
          <Suspense fallback={<SectionLoading />}>
            {config?.mountsEnabled && <MountPanel mode="settings" navigate={navigate} />}
            <SettingsView
              startupUser={!compactNavigation ? (username ?? undefined) : undefined}
              themeMode={themeMode}
              onThemeModeChange={onThemeModeChange}
              onNotify={onNotify}
              onOpenSetup={() => navigate({ kind: "setup" })}
              onOpenMcp={() => navigate({ kind: "mcp" })}
            />
          </Suspense>
        </Box>
      )}
      {route.kind === "setup" && (
        <Box
          onScroll={handleContentScroll}
          sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", pb: { xs: 8, sm: 0 } }}
        >
          <Suspense fallback={<SectionLoading />}>
            <SetupView onNotify={onNotify} />
          </Suspense>
        </Box>
      )}
      {route.kind === "mcp" && (
        <Box
          onScroll={handleContentScroll}
          sx={{ flexGrow: 1, minHeight: 0, overflowY: "auto", pb: { xs: 8, sm: 0 } }}
        >
          <Suspense fallback={<SectionLoading />}>
            <McpPlaygroundView
              onNotify={onNotify}
              onOpenSettings={() => navigate({ kind: "settings" })}
            />
          </Suspense>
        </Box>
      )}

      {route.kind === "folder" && (
        <>
          {listingPending ? (
            <Box sx={{ flexGrow: 1, overflowY: "auto", minHeight: 220 }}>
              <FileGridSkeleton view={view} density={density} />
            </Box>
          ) : (
            <Box
              onScroll={handleContentScroll}
              sx={{
                flexGrow: 1,
                minHeight: 0,
                overflowY: "auto",
                backgroundColor: "background.default",
                pb: { xs: 8, sm: 0 },
              }}
            >
              {(!searchHasMore || files.length > 0) && (
                <FileGrid
                  files={visibleFiles}
                  view={view}
                  density={density}
                  folderCounts={folderCounts}
                  selectedKeys={selectedKeys}
                  dimmedKeys={cutKeys}
                  focusedKey={focusedKey}
                  highlight={debouncedSearch}
                  onToggleSelect={toggleSelect}
                  onNavigate={rememberFolder}
                  onOpen={handleOpen}
                  onOpenMenu={handleOpenMenu}
                  onDropOnFolder={handleDropOnFolder}
                  onDetails={setDetailsFile}
                  onDownload={handleDownload}
                  onShareFile={(file) => setShareTarget(file)}
                  onDeleteFile={(file) => setConfirmDelete([file.key])}
                  emptyMessage={emptyMessage}
                />
              )}
              {searchHasMore && (
                <Stack
                  alignItems="center"
                  ref={loadMoreSentinelRef}
                  sx={{ padding: 2, marginBottom: "48px" }}
                >
                  {pageError ? (
                    <Button onClick={retryPage}>{strings.retry}</Button>
                  ) : (
                    <CircularProgress size={22} />
                  )}
                </Stack>
              )}
              {isGlobalSearch && !searchHasMore && files.length > 0 && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  textAlign="center"
                  display="block"
                  sx={{ paddingBottom: 6 }}
                >
                  {strings.allLoaded}
                </Typography>
              )}
            </Box>
          )}
        </>
      )}

      <WebDavPanel open={showWebDav} onClose={() => setShowWebDav(false)} onNotify={onNotify} />

      <CreateFolderDialog
        open={showCreateFolder}
        onClose={() => setShowCreateFolder(false)}
        onSubmit={async (name) => {
          try {
            await createFolder(cwd, name);
            setShowCreateFolder(false);
            onNotify(translate("folderCreated"), "success");
            await loadListing();
          } catch (error) {
            onNotify(errorMessage(error), "error");
          }
        }}
      />

      <TextPadDrawer
        open={showTextPadDrawer}
        setOpen={setShowTextPadDrawer}
        cwd={cwd}
        onUpload={loadListing}
      />

      <PasteDialog
        open={showPasteDialog}
        cwd={cwd}
        onClose={() => setShowPasteDialog(false)}
        onNotify={onNotify}
        onCreated={loadListing}
      />

      <FileActionSheet
        shortcutPinned={Boolean(
          contextMenu &&
          shortcuts.items.some((item) => item.path === normalizeFolderPath(contextMenu.file.key)),
        )}
        file={contextMenu?.file ?? null}
        anchorPosition={contextMenu ? { top: contextMenu.y, left: contextMenu.x } : null}
        onClose={() => setContextMenu(null)}
        onAction={handleContextAction}
        sitesEnabled={flags.sites}
      />

      <RenameDialog
        open={Boolean(renameTarget)}
        currentName={renameTarget?.name ?? ""}
        onClose={() => setRenameTarget(null)}
        onSubmit={handleRenameSubmit}
      />

      {libraryOpen && (
        <Suspense fallback={<SectionLoading />}>
          <LibraryDialog
            onClose={() => setLibraryOpen(false)}
            onOpen={openRecent}
            onTrash={setConfirmDelete}
          />
        </Suspense>
      )}
      <FileInfoSidebar
        onRestore={() => {
          setDetailsFile(null);
          void loadListing();
        }}
        open={Boolean(detailsFile)}
        file={detailsFile}
        onClose={() => setDetailsFile(null)}
        onNotify={onNotify}
        onShare={(file) => {
          setDetailsFile(null);
          setShareTarget(file);
        }}
        onRename={(file) => {
          setDetailsFile(null);
          setRenameTarget(file);
        }}
        onMove={(file) => {
          setDetailsFile(null);
          setMoveTarget([file.key]);
        }}
        onDelete={(file) => {
          setDetailsFile(null);
          setConfirmDelete([file.key]);
        }}
      />

      <ShareDialog
        open={Boolean(shareTarget)}
        file={shareTarget}
        onClose={() => setShareTarget(null)}
        onNotify={onNotify}
      />

      <CollectDialog
        open={Boolean(collectTarget)}
        folder={collectTarget}
        onClose={() => setCollectTarget(null)}
        onNotify={onNotify}
      />

      {publish && (
        <Suspense fallback={<SectionLoading />}>
          <PublishDialog request={publish} onClose={() => setPublish(null)} onNotify={onNotify} />
        </Suspense>
      )}

      {dropActive && route.kind === "folder" && (
        <Box
          sx={{
            position: "fixed",
            inset: 0,
            zIndex: Z_INDEX.dragOverlay,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "surface.overlay",
            border: "3px dashed",
            borderColor: "primary.main",
            pointerEvents: "none",
          }}
        >
          <Box
            sx={{
              px: 3,
              py: 2,
              borderRadius: 2,
              backgroundColor: "background.paper",
              boxShadow: (theme) => warmShadow(theme.palette.mode === "dark", "0 8px 24px", 0.12),
            }}
          >
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {strings.dropToUpload}
            </Typography>
          </Box>
        </Box>
      )}

      <Suspense fallback={null}>
        <PreviewDialog
          file={previewFile}
          siblings={previewSiblings}
          onSibling={(file) => {
            pushRecent(recentScope, { key: file.key, name: file.name, isDir: false });
            setPreviewFile(file);
          }}
          onClose={() => setPreviewFile(null)}
          onNotify={onNotify}
          onShare={() => {
            if (previewFile) setShareTarget(previewFile);
          }}
          onRename={() => {
            if (previewFile) {
              setRenameTarget(previewFile);
              setPreviewFile(null);
            }
          }}
          onDelete={() => {
            if (previewFile) {
              setConfirmDelete([previewFile.key]);
            }
          }}
          onSaved={loadListing}
        />
      </Suspense>

      <MoveDialog
        open={Boolean(moveTarget)}
        sourceKeys={moveTarget ?? []}
        onClose={() => setMoveTarget(null)}
        onMove={handleMove}
        onError={(error) => onNotify(error.message, "error")}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={translate("confirmDeleteTitle")}
        message={translate("confirmDeleteMsg", { count: confirmDelete?.length ?? 0 })}
        confirmText={translate("confirmAction")}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
      />

      {adding && <AddMembers sources={adding.map(key=>({kind:"file",key}))} close={()=>setAdding(undefined)}/>}
      <MobileNav
        onBookmarks={openBookmarks}
        onCollections={()=>{onSearchChange("");navigate({kind:"collections"})}}
        collectionsActive={route.kind==="collections"}
        visible={selectedKeys.length === 0}
        homeActive={route.kind === "home"}
        onHome={
          !compactNavigation
            ? () => {
                onSearchChange("");
                navigate({ kind: "home" });
              }
            : undefined
        }
        filesActive={route.kind === "folder"}
        onGoFiles={() => navigate({ kind: "folder", path: lastFolderPath.current })}
        onUploadFile={openFilePicker}
        onUploadFolder={openFolderPicker}
        onCreateFolder={() => setShowCreateFolder(true)}
        onOpenTextPad={() => setShowTextPadDrawer(true)}
        onOpenPasteShare={() => setShowPasteDialog(true)}
      />

      {organize && (
        <OrganizeDialog
          files
          items={organize}
          onApply={moveFiles}
          onClose={() => {
            setOrganize(undefined);
            setSelectedKeys([]);
            void loadListing();
          }}
        />
      )}
      <MultiSelectToolbar
        onCollect={()=>{
          const keys=selectedKeys.filter(k=>files.some(f=>f.key===k&&!f.isDir));
          if(keys.length!==selectedKeys.length)return onNotify(strings.mainSelectIndividualFilesNotFolders,"info");
          setAdding(keys);
        }}
        onOrganize={() => {
          const picked = new Set(selectedKeys);
          const batch = files.filter(
            (f) => picked.has(f.key) && !f.isDir && !f.key.startsWith("sites/"),
          );
          if (!batch.length || batch.length > 50 || batch.length !== picked.size) {
            onNotify(strings.aiFilesLimit, "info");
            return;
          }
          setOrganize(batch.map((f) => ({ id: f.key, label: f.name })));
        }}
        selectedKeys={selectedKeys}
        onClose={() => setSelectedKeys([])}
        onSelectAll={selectAll}
        onDownload={async () => {
          if (!selectedKeys.length) return;
          try {
            const single =
              selectedKeys.length === 1
                ? files.find((file) => file.key === selectedKeys[0])
                : undefined;
            if (single?.isDir === false) {
              await downloadFile(selectedKeys[0]);
            } else if (single?.isDir) {
              await downloadFolderArchive(single.key);
            } else {
              await downloadSelectionArchive(selectedKeys, cwd);
            }
          } catch (error) {
            onNotify(errorMessage(error), "error");
          }
        }}
        onRename={() => {
          if (selectedKeys.length !== 1) return;
          const file = files.find((item) => item.key === selectedKeys[0]);
          if (file) setRenameTarget(file);
        }}
        onDelete={() => setConfirmDelete(selectedKeys)}
        onShare={() => {
          if (selectedKeys.length !== 1) return;
          const file = files.find((item) => item.key === selectedKeys[0]);
          if (file) setShareTarget(file);
        }}
        onCopy={() => {
          copyToClipboard(selectedKeys);
          onNotify(translate("copiedToClipboard"), "success");
        }}
        onCut={() => {
          cutToClipboard(selectedKeys);
          onNotify(translate("cutToClipboard"), "success");
        }}
        onMove={() => setMoveTarget(selectedKeys)}
        canPublish={
          flags.sites &&
          selectedKeys.length === 1 &&
          files.find((item) => item.key === selectedKeys[0])?.isDir === true
        }
        onPublish={() => {
          if (selectedKeys.length !== 1) return;
          const file = files.find((item) => item.key === selectedKeys[0]);
          if (!file?.isDir) {
            onNotify(translate("publishSiteOnlyFolder"), "error");
            return;
          }
          setPublish({ kind: "site", folder: file });
        }}
        onPublishDir={() => {
          if (selectedKeys.length !== 1) return;
          const file = files.find((item) => item.key === selectedKeys[0]);
          if (!file?.isDir) {
            onNotify(translate("publishSiteOnlyFolder"), "error");
            return;
          }
          setPublish({ kind: "dir", folder: file });
        }}
        canPublishDocs={
          flags.sites &&
          (selectedKeys.some((key) => {
            const file = files.find((item) => item.key === key);
            return Boolean(file && !file.isDir && isMarkdownName(file.name));
          }) ||
            (selectedKeys.length === 1 &&
              Boolean(files.find((item) => item.key === selectedKeys[0])?.isDir)))
        }
        onPublishDocs={() => {
          const selected = selectedKeys
            .map((key) => files.find((item) => item.key === key))
            .filter((item): item is FileItem => Boolean(item));
          const { docs, ignored } = partitionMarkdownFiles(selected);
          if (docs.length === 0) {
            if (selected.length === 1 && selected[0].isDir) {
              setPublish({ kind: "docs", source: { kind: "folder", folder: selected[0] } });
            }
            return;
          }
          setPublish({
            kind: "docs",
            source: {
              kind: "files",
              files: docs,
              ignored: ignored + (selectedKeys.length - selected.length),
              title: docsTitleFor(cwd),
            },
          });
        }}
        canPublishAlbum={
          flags.sites &&
          selectedKeys.some((key) => {
            const file = files.find((item) => item.key === key);
            return Boolean(file && !file.isDir && isRasterFileName(file.name));
          })
        }
        onPublishAlbum={() => {
          const selected = selectedKeys
            .map((key) => files.find((item) => item.key === key))
            .filter((item): item is FileItem => Boolean(item));
          const { images, ignored } = partitionRasterFiles(selected);
          const reason = albumPublishBlockReason(images);
          if (reason) {
            onNotify(reason, "error");
            return;
          }
          setPublish({
            kind: "album",
            images,
            ignored: ignored + (selectedKeys.length - selected.length),
          });
        }}
        canPublishPodcast={
          flags.sites &&
          selectedKeys.length === 1 &&
          Boolean(files.find((item) => item.key === selectedKeys[0])?.isDir)
        }
        onPublishPodcast={() => {
          if (selectedKeys.length !== 1) return;
          const file = files.find((item) => item.key === selectedKeys[0]);
          if (file?.isDir) setPublish({ kind: "podcast", folder: file });
        }}
        canPublishDownloads={
          flags.sites &&
          selectedKeys.length === 1 &&
          Boolean(files.find((item) => item.key === selectedKeys[0])?.isDir)
        }
        onPublishDownloads={() => {
          if (selectedKeys.length !== 1) return;
          const file = files.find((item) => item.key === selectedKeys[0]);
          if (file?.isDir) setPublish({ kind: "downloads", folder: file });
        }}
        canPublishBookshelf={
          flags.sites &&
          selectedKeys.length === 1 &&
          Boolean(files.find((item) => item.key === selectedKeys[0])?.isDir)
        }
        onPublishBookshelf={() => {
          if (selectedKeys.length !== 1) return;
          const file = files.find((item) => item.key === selectedKeys[0]);
          if (file?.isDir) setPublish({ kind: "bookshelf", folder: file });
        }}
      />
    </Box>
  );
}

export default Main;
