import { useState, useEffect, useMemo, useLayoutEffect, useRef } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogActions,
  DialogTitle,
  IconButton,
  MenuItem,
  Avatar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  Close,
  EditOutlined,
  Add,
  Refresh,
  SettingsOutlined,
  DeleteOutline,
  ArrowBack,
  FolderOutlined,
} from "@mui/icons-material";
import { authFetch } from "./app/auth";
import { useLang } from "./app/strings";
import "../extension/bookmarks.js";
import "../extension/dav.js";
import "../extension/libraryTools.js";

type Entry = {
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
type Pair = { html: string | null; metadata?: string | null; revision?: string };
type Pending = { revision: string; etag?: string; json: string };
type Result = {
  pair?: Pair;
  pending?: Pending;
  stored?: boolean;
  ok: boolean;
  kind?: string;
  etag?: string;
  missing?: boolean;
  jsonSaved?: boolean;
};
interface Codec {
  normalizeModel(raw: unknown): Model;
  parseRemoteLibrary(r: Result): Model;
  duplicateGroups(model: Model): { items: Entry[] }[];
  deduplicate(model: Model): {
    model: Model;
    removed: string[];
    failed: string[];
  };
  serializeHtml(m: Model): string;
  modelToJsonText(m: Model): string;
  addBookmark(
    m: Model,
    e: Partial<Entry> & { added: number },
  ): { model: Model; added: boolean; merged?: boolean; overflow?: boolean };
  updateBookmark(m: Model, id: string, patch: Partial<Entry>): Model;
  softDeleteBookmarks(m: Model, ids: string[], at: number): Model;
  restoreFromTrash(m: Model, ids: string[]): Model;
}
declare global {
  interface Window {
    DavflareBookmarks: Codec;
    DavflareLibraryTools: {
      createMatcher(options: { query: string; group: string }): (item: Entry) => boolean;
      domainOf(url: string): string;
    };
    DavflareDav: {
      createDavClient(cfg: {
        instanceUrl: string;
        recoveryUser: string;
        basePath: string;
        fetchImpl: typeof fetch;
      }): {
        pendingWrite(): Promise<Pending | null>;
        forgetPending(saved: Pending): Promise<void>;
        retryMetadata(saved: Pending): Promise<Result>;
        getBookmarks(): Promise<Result>;
        putBookmarks(body: {
          pair?: Pair;
          html: string;
          json: string;
          etag?: string;
        }): Promise<Result>;
      };
    };
  }
}
const empty = {
  reading: "",
  title: "",
  url: "",
  folder: "",
  tags: "",
  note: "",
  id: "",
};
export default function BookmarkLibrary({
  user,
  close,
}: {
  user: string;
  close: () => void;
}) {
  const codec = window.DavflareBookmarks;
  const zh = useLang() === "zh";
  const l = (a: string, b: string) => (zh ? a : b);
  const key = "davflare.library.path." + user;
  const [path, setPath] = useState(
    () => localStorage.getItem(key) || "bookmarks",
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftPath, setDraftPath] = useState(path);
  const [model, setModel] = useState<Model>();
  const [pair, setPair] = useState<Pair>();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [tag, setTag] = useState("");
  const [folder, setFolder] = useState("");
  const [persisted, setPersisted] = useState(true);
  const [pending, setPending] = useState<Pending>();
  const [remote, setRemote] = useState<{ model: Model; pair?: Pair }>();
  const [undo, setUndo] = useState<Model>();
  const tools = window.DavflareLibraryTools;
  const [trash, setTrash] = useState(false);
  const [draft, setDraft] = useState<typeof empty>();
  const [busy, setBusy] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const editorField = useRef<HTMLInputElement>(null);
  const returnTo = useRef<{ id: string; scroll: number }>();
  const draftId = draft?.id;
  const locked = busy || !!pending || !!remote;
  const remoteEntry = remote?.model.bookmarks.find(
    (b) => b.id === draftId && b.url === draft?.url && !b.deleted,
  );
  const statuses = [
    ["later", l("稍后阅读", "Read later")],
    ["read", l("已读", "Read")],
    ["archive", l("已归档", "Archived")],
  ];
  function resetFilters() {
    setQuery("");
    setTag("");
    setFolder("");
    setGroup("");
    setLimit(100);
  }
  useLayoutEffect(() => {
    const panel = content.current;
    if (!panel) return;
    if (draftId !== undefined) {
      panel.scrollTop = 0;
      editorField.current?.focus({ preventScroll: true });
    } else if (returnTo.current) {
      const { id, scroll } = returnTo.current;
      returnTo.current = undefined;
      panel.scrollTop = scroll;
      const target = Array.from(
        panel
          .closest('[role="dialog"]')!
          .querySelectorAll<HTMLElement>("[data-editor]"),
      ).find((el) => el.dataset.editor === id);
      (
        target || panel.querySelector<HTMLInputElement>('input[type="search"]')
      )?.focus({ preventScroll: true });
    }
  }, [draftId]);
  function openEditor(value: typeof empty) {
    returnTo.current = {
      id: value.id,
      scroll: content.current?.scrollTop || 0,
    };
    setSettingsOpen(false);
    setDraft(value);
  }
  function dismiss() {
    if (busy) return;
    if (
      !draft &&
      pending &&
      !persisted &&
      !window.confirm(
        l(
          "本机未能保存待同步版本。关闭后将无法重试。仍然关闭？",
          "This pending copy could not be stored. Close and lose the retry option?",
        ),
      )
    )
      return;
    if (!draft) return close();
    setDraft(undefined);
    if (remote && !pending) acceptRemote();
    if (!pending) setError("");
  }

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const duplicates = useMemo(
    () => (model ? codec.duplicateGroups(model).length : 0),
    [codec, model],
  );
  useLayoutEffect(() => {
    if (error && content.current) content.current.scrollTop = 0;
  }, [error]);
  const [limit, setLimit] = useState(100);
  const client = useMemo(
    () =>
      window.DavflareDav.createDavClient({
        instanceUrl: location.origin,
        recoveryUser: user,
        basePath: path.split("/").map(encodeURIComponent).join("/"),
        fetchImpl: (url, init) =>
          authFetch(url, { ...init, redirect: "error" }),
      }),
    [path, user],
  );
  const [revision, reload] = useState(0);
  const partialText = l(
    "网页地址已保存，标签、备注和阅读状态待同步。以下为本机待保存版本，暂时只读。",
    "HTML saved. Retry to sync metadata. The local draft is read-only.",
  );
  useEffect(() => {
    let ignore = false;
    setBusy(true);
    setError("");
    setNotice("");
    setUndo(undefined);
    setRemote(undefined);
    setModel(undefined);
    setDraft(undefined);
    setPending(undefined);
    setPair(undefined);
    async function read() {
      const saved = await client.pendingWrite();
      if (ignore) return;
      if (saved) {
        setPending(saved);
        setModel(codec.normalizeModel(JSON.parse(saved.json)));
        setError(partialText);
        return;
      }
      const result = await client.getBookmarks();
      if (ignore) return;
      if (!result.ok || (!result.etag && !result.missing)) {
        setError(
          result.kind === "conflict"
            ? l(
                "书签和备注版本不一致，请在原设备重试同步。",
                "The bookmark files do not match. Retry on the original device.",
              )
            : l(
                "读取失败，请检查 WebDAV 目录和登录状态",
                "Check WebDAV folder and sign-in.",
              ),
        );
        return;
      }
      setModel(codec.parseRemoteLibrary(result));
      setPair(result.pair);
    }
    read()
      .catch(() => {
        if (!ignore)
          setError(l("读取失败，请重试", "Cannot read bookmarks. Retry."));
      })
      .finally(() => {
        if (!ignore) setBusy(false);
      });
    return () => {
      ignore = true;
    };
  }, [client, revision, codec, zh]);

  async function checkConflict() {
    setError(
      l(
        "远端已变化，本机修改未覆盖远端。请核对后再保存。",
        "Remote changed. Review the changes before saving.",
      ),
    );
    const latest = await client.getBookmarks();
    if (latest.ok && latest.etag)
      setRemote({ model: codec.parseRemoteLibrary(latest), pair: latest.pair });
  }
  function acceptRemote() {
    if (!remote) return;
    setModel(remote.model);
    setPair(remote.pair);
    setRemote(undefined);
    setError("");
    setDraft(undefined);
  }
  function mergeDraft() {
    if (!draft || !remoteEntry || !remote) return;
    const old = model?.bookmarks.find((b) => b.id === draft.id);
    if (!old) return;
    const merged = { ...draft };
    for (const k of ["title", "folder", "reading", "note"] as const)
      if (draft[k] === (old[k] || "")) merged[k] = remoteEntry[k] || "";
    if (
      draft.note !== old.note &&
      remoteEntry.note !== old.note &&
      remoteEntry.note !== draft.note
    )
      merged.note = [remoteEntry.note, draft.note].filter(Boolean).join("\n\n");
    const tags = draft.tags
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    merged.tags = (
      JSON.stringify(tags) === JSON.stringify(old.tags)
        ? remoteEntry.tags
        : JSON.stringify(remoteEntry.tags) === JSON.stringify(old.tags)
          ? tags
          : [...new Set([...remoteEntry.tags, ...tags])]
    ).join(", ");
    acceptRemote();
    setDraft(merged);
  }
  async function retry() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      const result = await client.retryMetadata(pending);
      if (!result.ok) {
        if (result.kind === "conflict") await checkConflict();
        else setError(partialText);
        return;
      }
      setModel(codec.normalizeModel(JSON.parse(pending.json)));
      setPair(result.pair);
      setError("");
      setPending(undefined);
      setDraft(undefined);
      setNotice(l("同步完成", "Sync complete"));
    } finally {
      setBusy(false);
    }
  }
  async function save(next: Model, message = "", reversible = false) {
    if (locked) return;
    setNotice("");
    setUndo(undefined);
    setBusy(true);
    setError("");
    try {
      const r = await client.putBookmarks({
        html: codec.serializeHtml(next),
        json: codec.modelToJsonText(next),
        etag: pair?.html ?? undefined, pair,
      });
      if (!r.ok) {
        if (r.kind === "conflict") await checkConflict();
        else setError(l("写入失败，请重试", "Save failed. Retry."));
        return;
      }
      setPair(r.pair);
      if (r.pending) {
        setPersisted(!!r.stored);
        setPending(r.pending);
        setModel(next);
        setError(
          partialText +
            (r.stored
              ? ""
              : l(
                  "本机空间不足，请保留此页面。",
                  " Keep this page open. Local storage is full.",
                )),
        );
        return;
      }
      if (reversible) setUndo(model);
      setModel(next);
      setNotice(message);
      setDraft(undefined);
    } finally {
      setBusy(false);
    }
  }
  const shown = useMemo(() => {
    const matches = tools.createMatcher({ query, group });
    const result =
      model?.bookmarks.filter(
        (b) =>
          !!b.deleted === trash &&
          (!tag || b.tags.includes(tag)) &&
          (!folder || b.folder === folder) &&
          matches(b),
      ) || [];
    return result.sort((a, b) =>
      group === "recent"
        ? b.added - a.added
        : Number(b.pinned) - Number(a.pinned),
    );
  }, [model, trash, query, tag, folder, group, tools]);
  function submit() {
    if (!draft || !model || busy) return;
    const patch = {
      title: draft.title.trim() || draft.url.trim(),
      folder: draft.folder.trim(),
      note: draft.note.trim(),
      reading: draft.reading,
      tags: draft.tags
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean),
    };
    if (
      new Set(patch.tags).size > 32 ||
      patch.tags.some((tag) => tag.length > 64)
    )
      return setError(
        l(
          "最多 32 个标签，每个标签最多 64 个字符。",
          "Use up to 32 tags of 64 characters each.",
        ),
      );
    if (draft.id) return save(codec.updateBookmark(model, draft.id, patch));
    let url;
    try {
      url = new URL(draft.url);
      if (!["https:", "http:"].includes(url.protocol)) throw Error();
    } catch {
      setError(l("请输入有效的网页地址", "Enter an HTTP(S) URL."));
      return;
    }
    const added = codec.addBookmark(model, {
      ...patch,
      url: url.href,
      added: Date.now(),
    });
    if (added.overflow)
      return setError(
        l(
          "合并后超过 32 个标签，请先整理标签。",
          "Merge exceeds the 32-tag limit.",
        ),
      );
    if (!added.added && !added.merged)
      return setError(
        l(
          "已收藏，请编辑原书签。",
          "Already saved. Edit the existing bookmark.",
        ),
      );
    return save(
      added.model,
      added.merged
        ? l("已合并到已有书签。", "Merged into the existing bookmark.")
        : "",
    );
  }
  function mergeDuplicates() {
    if (!model || busy) return;
    const { model: next, removed, failed } = codec.deduplicate(model);
    const count = removed.length;
    const message = l(
      `已合并 ${count} 条重复书签，副本已移至回收站。`,
      `Merged duplicates and moved ${count} to trash.`,
    );
    const warning = failed.length
      ? l(
          `有 ${failed.length} 组超过 32 个标签，已跳过。`,
          `Skipped ${failed.length} groups exceeding 32 tags.`,
        )
      : "";
    if (!count) return setError(warning);
    return save(next, message + " " + warning);
  }
  return (
    <Dialog
      fullScreen
      open
      onClose={dismiss}
      aria-labelledby="webBookmarksTitle"
    >
      <DialogTitle
        sx={{
          display: "flex",
          alignItems: "center",
          gap: { xs: 0, sm: 1 },
          px: { xs: 1.5, sm: 3 },
          py: 1.5,
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Typography
          component="span"
          id="webBookmarksTitle"
          variant="h6"
          sx={{ flex: 1 }}
        >
          {trash ? l("回收站", "Trash") : l("书签库", "Bookmarks")}
        </Typography>
        {!draft && (
          <>
            {!trash && (
              <Button
                variant="contained"
                disabled={!model || locked}
                aria-label={l("添加书签", "Add bookmark")}
                title={l("添加书签", "Add bookmark")}
                data-editor=""
                onClick={() => openEditor(empty)}
                sx={{ minWidth: 40, px: { xs: 1, sm: 1.5 }, mr: 0.75 }}
              >
                <Add fontSize="small" />
                <Box
                  component="span"
                  sx={{ display: { xs: "none", sm: "inline" }, ml: 0.5 }}
                >
                  {l("添加书签", "Add bookmark")}
                </Box>
              </Button>
            )}
            <IconButton
              aria-label={
                trash ? l("返回书签", "All bookmarks") : l("回收站", "Trash")
              }
              title={
                trash ? l("返回书签", "All bookmarks") : l("回收站", "Trash")
              }
              onClick={() => {
                resetFilters();
                setTrash(!trash);
              }}
            >
              {trash ? <ArrowBack /> : <DeleteOutline />}
            </IconButton>
            <IconButton
              aria-label={l("书签目录设置", "Library settings")}
              title={"WebDAV · " + path}
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen(!settingsOpen)}
            >
              <SettingsOutlined />
            </IconButton>
          </>
        )}
        <IconButton
          disabled={locked || !!draft}
          aria-label={l("刷新", "Reload")}
          onClick={() => reload((x) => x + 1)}
        >
          <Refresh />
        </IconButton>
        <IconButton
          disabled={busy}
          aria-label={draft ? l("取消编辑", "Cancel edit") : l("关闭", "Close")}
          onClick={dismiss}
        >
          <Close />
        </IconButton>
      </DialogTitle>
      <DialogContent
        ref={content}
        sx={{
          bgcolor: "background.default",
          px: { xs: 1.75, sm: 3 },
          pt: "14px !important",
        }}
      >
        <Stack spacing={1.5} sx={{ maxWidth: 1150, mx: "auto" }}>
          {settingsOpen && (
            <Box>
              <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                WebDAV · {path}
              </Typography>
              <Stack direction="row" gap={1} mt={2}>
                <TextField
                  size="small"
                  label={l("书签目录", "Folder path")}
                  value={draftPath}
                  onChange={(e) => setDraftPath(e.target.value)}
                />
                <Button
                  disabled={locked || !!draft}
                  onClick={() => {
                    const value = draftPath.trim().replace(/^\/+|\/+$/g, "");
                    if (
                      !value ||
                      value
                        .split("/")
                        .some((x) => !x || x === "." || x === "..")
                    )
                      return setError(l("目录无效", "Invalid path"));
                    localStorage.setItem(key, value);
                    resetFilters();
                    setSettingsOpen(false);
                    setPath(value);
                  }}
                >
                  {l("切换", "Switch")}
                </Button>
              </Stack>
            </Box>
          )}
          {error && (
            <Alert
              severity={pending || remote ? "warning" : "error"}
              sx={{ overflowWrap: "anywhere" }}
            >
              {error}
              {pending && !remote && (
                <Button disabled={busy} onClick={retry}>
                  {l("重试同步", "Retry sync")}
                </Button>
              )}
              {pending && (
                <Button
                  onClick={() => {
                    const url = URL.createObjectURL(
                      new Blob([pending.json], { type: "application/json" }),
                    );
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = "bookmarks-pending.json";
                    link.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                >
                  {l("导出本机草稿", "Export local draft")}
                </Button>
              )}
              {remote && (
                <>
                  {remoteEntry && (
                    <Box sx={{ my: 1, whiteSpace: "pre-wrap" }}>
                      {l("远端版本", "Remote version")} · {remoteEntry.title} ·{" "}
                      {remoteEntry.folder} · {remoteEntry.tags.join(", ")} ·{" "}
                      {statuses.find(([v]) => v === remoteEntry.reading)?.[1]}
                      <br />
                      {remoteEntry.note}
                    </Box>
                  )}
                  {!pending && draft && !draft.id && (
                    <Button
                      onClick={() => {
                        acceptRemote();
                        setDraft(draft);
                      }}
                    >
                      {l("保留草稿，重新核对", "Keep draft and review")}
                    </Button>
                  )}
                  {!pending && remoteEntry && (
                    <Button onClick={mergeDraft}>
                      {l(
                        "合并备注与标签，继续编辑",
                        "Merge notes and tags, then edit",
                      )}
                    </Button>
                  )}
                  <Button
                    onClick={async () => {
                      if (pending) {
                        if (
                          !window.confirm(
                            l(
                              "放弃本机待同步版本并使用远端书签？",
                              "Discard the local pending version and use remote bookmarks?",
                            ),
                          )
                        )
                          return;
                        await client.forgetPending(pending);
                        setPending(undefined);
                      }
                      acceptRemote();
                    }}
                  >
                    {l("使用远端版本", "Use remote version")}
                  </Button>
                </>
              )}
            </Alert>
          )}
          {draft ? (
            <Stack
              spacing={2}
              sx={{ p: 2, bgcolor: "background.paper", borderRadius: 2 }}
            >
              {(
                [
                  ["url", l("网址", "URL")],
                  ["title", l("标题", "Title")],
                  ["folder", l("文件夹", "Folder")],
                  ["tags", l("标签（逗号分隔）", "Comma-separated tags")],
                  ["note", l("备注", "Note")],
                ] as const
              ).map(([k, label]) => (
                <TextField
                  key={k}
                  inputRef={
                    k === (draft.id ? "title" : "url") ? editorField : undefined
                  }
                  disabled={locked || (k === "url" && !!draft.id)}
                  label={label}
                  value={draft[k]}
                  multiline={k === "note"}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                />
              ))}
              <TextField
                select
                label={l("阅读状态", "Reading status")}
                disabled={locked}
                value={draft.reading}
                onChange={(e) =>
                  setDraft({ ...draft, reading: e.target.value })
                }
              >
                <MenuItem value="">{l("未设置", "None")}</MenuItem>
                {statuses.map(([value, label]) => (
                  <MenuItem value={value} key={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          ) : (
            <>
              <Stack direction="row" gap={1}>
                <TextField
                  fullWidth
                  size="small"
                  type="search"
                  placeholder={l(
                    "关键词或 site:域名",
                    "Keywords or site:domain",
                  )}
                  label={l(
                    "搜索书签、标签和备注",
                    "Search bookmarks, tags and notes",
                  )}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setLimit(100);
                  }}
                />
              </Stack>
              <Stack
                direction="row"
                gap={0.75}
                alignItems="center"
                flexWrap="wrap"
                useFlexGap
              >
                {!trash &&
                  [
                    ["", l("全部", "All")],
                    ...statuses,
                    ["recent", l("近 7 天", "Last 7 days")],
                  ].map(([value, label]) => (
                    <Chip
                      key={value}
                      label={label}
                      variant={group === value ? "filled" : "outlined"}
                      color={group === value ? "primary" : "default"}
                      aria-pressed={group === value}
                      onClick={() => {
                        setGroup(value);
                        setLimit(100);
                      }}
                    />
                  ))}
                {folder && (
                  <Chip label={folder} onDelete={() => setFolder("")} />
                )}
                {tag && <Chip label={"# " + tag} onDelete={() => setTag("")} />}
                {(tag || folder || query || group) && (
                  <Button size="small" onClick={resetFilters}>
                    {l("清除筛选", "Clear filters")}
                  </Button>
                )}
              </Stack>
              {notice && (
                <Alert severity="success" onClose={() => setNotice("")}>
                  {undo && (
                    <Button
                      size="small"
                      disabled={locked}
                      onClick={() => save(undo)}
                    >
                      {l("撤销", "Undo")}
                    </Button>
                  )}
                  {notice}
                </Alert>
              )}
              {!trash && duplicates > 0 && (
                <Alert severity="info">
                  {l(
                    `全库有 ${duplicates} 组重复书签。每组保留最早的书签，合并标签和备注，副本移至回收站。`,
                    `Duplicate groups across the library: ${duplicates}. Keep the oldest, merge tags and notes, and move copies to trash.`,
                  )}
                  <Button
                    size="small"
                    disabled={locked}
                    onClick={mergeDuplicates}
                  >
                    {l("合并全库重复项", "Merge duplicates")}
                  </Button>
                </Alert>
              )}
              {(model || busy) && (
                <Typography
                  color="text.secondary"
                  variant="body2"
                  role="status"
                >
                  {busy
                    ? l("同步中…", "Syncing…")
                    : shown.length +
                      " " +
                      l(
                        "条书签",
                        shown.length === 1 ? "bookmark" : "bookmarks",
                      )}
                </Typography>
              )}
              {model &&
                !busy &&
                !shown.length &&
                (query || tag || folder || group) && (
                  <Typography align="center" color="text.secondary" py={4}>
                    {l("没有匹配的书签", "No matching bookmarks")}
                  </Typography>
                )}
              <Box
                display="grid"
                gap={1.5}
                gridTemplateColumns="repeat(auto-fill,minmax(min(100%,280px),1fr))"
              >
                {shown.slice(0, limit).map((b) => (
                  <Box
                    key={b.id}
                    sx={{
                      border: 1,
                      borderColor: "divider",
                      bgcolor: "background.paper",
                      borderRadius: 2,
                      p: 2,
                      minWidth: 0,
                      overflowWrap: "anywhere",
                    }}
                  >
                    <Stack direction="row" alignItems="start" gap={1.25}>
                      <Avatar
                        sx={{
                          width: 34,
                          height: 34,
                          fontSize: 16,
                          fontWeight: 650,
                          color: "primary.main",
                          bgcolor: "action.selected",
                        }}
                        variant="rounded"
                      >
                        {(
                          tools.domainOf(b.url).replace(/^www\./, "")[0] || "•"
                        ).toUpperCase()}
                      </Avatar>
                      <Box flex={1} minWidth={0}>
                        <Typography
                          component="a"
                          color="text.primary"
                          fontWeight={600}
                          flex={1}
                          sx={{
                            textDecoration: "none",
                            "&:hover": { color: "primary.main" },
                          }}
                          href={/^https?:\/\//i.test(b.url) ? b.url : undefined}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {b.title || b.url}
                        </Typography>
                        <Typography
                          noWrap
                          variant="body2"
                          color="text.secondary"
                          title={b.url}
                        >
                          {tools.domainOf(b.url)}
                        </Typography>
                      </Box>
                      {trash ? (
                        <Button
                          disabled={locked}
                          onClick={() =>
                            model && save(codec.restoreFromTrash(model, [b.id]))
                          }
                        >
                          {l("恢复", "Restore")}
                        </Button>
                      ) : (
                        <IconButton
                          size="small"
                          disabled={locked}
                          data-editor={b.id}
                          aria-label={l("编辑", "Edit") + " " + b.title}
                          onClick={() =>
                            openEditor({
                              ...b,
                              reading: b.reading || "",
                              tags: b.tags.join(", "),
                            })
                          }
                        >
                          <EditOutlined fontSize="small" />
                        </IconButton>
                      )}
                    </Stack>
                    {b.note && (
                      <Typography variant="body2" my={1}>
                        {b.note}
                      </Typography>
                    )}
                    <Stack
                      direction="row"
                      useFlexGap
                      flexWrap="wrap"
                      gap={0.5}
                      mt={1}
                    >
                      {!trash && b.reading === "later" && (
                        <Chip
                          size="small"
                          color="primary"
                          variant="outlined"
                          disabled={locked}
                          label={l("标为已读", "Mark read")}
                          onClick={() =>
                            model &&
                            save(
                              codec.updateBookmark(model, b.id, {
                                reading: "read",
                              }),
                              l("已标为已读", "Marked as read"),
                              true,
                            )
                          }
                        />
                      )}
                      {b.folder && (
                        <Chip
                          size="small"
                          icon={<FolderOutlined />}
                          label={b.folder}
                          onClick={() => {
                            setFolder(b.folder);
                            setLimit(100);
                          }}
                        />
                      )}
                      {b.tags.map((s, i) => (
                        <Chip
                          size="small"
                          key={i}
                          sx={{
                            bgcolor: "background.default",
                            color: "text.secondary",
                          }}
                          label={s}
                          onClick={() => {
                            setTag(s);
                            setLimit(100);
                          }}
                        />
                      ))}
                    </Stack>
                  </Box>
                ))}
              </Box>
              {shown.length > limit && (
                <Button onClick={() => setLimit((x) => x + 100)}>
                  {l("显示更多", "Show more")}
                </Button>
              )}
            </>
          )}
        </Stack>
      </DialogContent>
      {draft && (
        <DialogActions
          disableSpacing
          sx={{
            gap: 1,
            flexWrap: "wrap",
            borderTop: 1,
            borderColor: "divider",
            px: 2,
          }}
        >
          <Button variant="contained" disabled={locked} onClick={submit}>
            {l("保存", "Save")}
          </Button>
          <Button disabled={busy} onClick={dismiss}>
            {l("取消", "Cancel")}
          </Button>
          {draft.id && model && (
            <Button
              disabled={locked}
              color="error"
              onClick={() =>
                save(codec.softDeleteBookmarks(model, [draft.id], Date.now()))
              }
            >
              {l("移至回收站", "Move to trash")}
            </Button>
          )}
        </DialogActions>
      )}
    </Dialog>
  );
}
