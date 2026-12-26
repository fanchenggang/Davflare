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
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { Close, EditOutlined, Add, Refresh } from "@mui/icons-material";
import { authFetch } from "./app/auth";
import { useLang } from "./app/strings";
import "../extension/bookmarks.js";
import "../extension/dav.js";

type Entry = {
  id: string;
  title: string;
  url: string;
  folder: string;
  tags: string[];
  note: string;
  deleted: boolean;
  pinned: boolean;
};
type Model = { bookmarks: Entry[]; folders: string[] };
type Result = {
  ok: boolean;
  kind?: string;
  etag?: string;
  missing?: boolean;
  jsonSaved?: boolean;
};
interface Codec {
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
    DavflareDav: {
      createDavClient(cfg: {
        instanceUrl: string;
        basePath: string;
        fetchImpl: typeof fetch;
      }): {
        getBookmarks(): Promise<Result>;
        putBookmarks(body: {
          html: string;
          json: string;
          etag?: string;
        }): Promise<Result>;
      };
    };
  }
}
const empty = { title: "", url: "", folder: "", tags: "", note: "", id: "" };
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
  const [draftPath, setDraftPath] = useState(path);
  const [model, setModel] = useState<Model>();
  const [etag, setEtag] = useState<string>();
  const [query, setQuery] = useState("");
  const [trash, setTrash] = useState(false);
  const [draft, setDraft] = useState<typeof empty>();
  const [busy, setBusy] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const editorField = useRef<HTMLInputElement>(null);
  const returnTo = useRef<{ id: string; scroll: number }>();
  const draftId = draft?.id;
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
        panel.querySelectorAll<HTMLElement>("[data-editor]"),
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
    setDraft(value);
  }
  function dismiss() {
    if (busy) return;
    if (!draft) return close();
    setDraft(undefined);
    setError("");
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
        basePath: path.split("/").map(encodeURIComponent).join("/"),
        fetchImpl: (url, init) =>
          authFetch(url, { ...init, redirect: "error" }),
      }),
    [path],
  );
  const [revision, reload] = useState(0);
  useEffect(() => {
    let ignore = false;
    setBusy(true);
    setError("");
    setNotice("");
    setModel(undefined);
    setDraft(undefined);
    client
      .getBookmarks()
      .then((r) => {
        if (ignore) return;
        if (!r.ok || (!r.etag && !r.missing)) throw Error();
        setModel(codec.parseRemoteLibrary(r));
        setEtag(r.etag);
      })
      .catch(() => {
        if (!ignore)
          setError(
            zh
              ? "读取失败，请检查 WebDAV 目录和登录状态"
              : "Check WebDAV folder and sign-in.",
          );
      })
      .finally(() => {
        if (!ignore) setBusy(false);
      });
    return () => {
      ignore = true;
    };
  }, [client, revision, codec, zh]);
  async function save(next: Model, message = "") {
    setNotice("");
    setBusy(true);
    setError("");
    try {
      const r = await client.putBookmarks({
        html: codec.serializeHtml(next),
        json: codec.modelToJsonText(next),
        etag,
      });
      if (!r.ok) {
        setError(
          r.kind === "conflict"
            ? l(
                "远端已变化。请复制要保留的内容，取消编辑后刷新书签库。",
                "Remote changed. Copy your changes, cancel editing, then reload.",
              )
            : l("写入失败，请重试", "Save failed. Retry."),
        );
        return;
      }
      setEtag(r.etag);
      if (!r.jsonSaved) {
        setError(
          l(
            "HTML 已保存，备注与标签写入失败，请重试。",
            "HTML saved. Retry to sync metadata.",
          ),
        );
        return;
      }
      setModel(next);
      setNotice(message);
      setDraft(undefined);
    } finally {
      setBusy(false);
    }
  }
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/);
    return (
      model?.bookmarks
        .filter(
          (b) =>
            !!b.deleted === trash &&
            words.every((w) =>
              [b.title, b.url, b.folder, b.note, ...b.tags]
                .join(" ")
                .toLowerCase()
                .includes(w),
            ),
        )
        .sort((a, b) => Number(b.pinned) - Number(a.pinned)) || []
    );
  }, [model, trash, query]);
  function submit() {
    if (!draft || !model || busy) return;
    const patch = {
      title: draft.title.trim() || draft.url.trim(),
      folder: draft.folder.trim(),
      note: draft.note.trim(),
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
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography
          component="span"
          id="webBookmarksTitle"
          variant="h6"
          sx={{ flex: 1 }}
        >
          {l("书签库", "Bookmarks")}
        </Typography>
        <IconButton
          disabled={busy || !!draft}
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
        sx={{ bgcolor: "background.default", pt: "20px !important" }}
      >
        <Stack spacing={2} sx={{ maxWidth: 1150, mx: "auto" }}>
          <details>
            <summary style={{ overflowWrap: "anywhere" }}>
              WebDAV · {path}
            </summary>
            <Stack direction="row" gap={1} mt={2}>
              <TextField
                size="small"
                label={l("书签目录", "Folder path")}
                value={draftPath}
                onChange={(e) => setDraftPath(e.target.value)}
              />
              <Button
                disabled={busy || !!draft}
                onClick={() => {
                  const value = draftPath.trim().replace(/^\/+|\/+$/g, "");
                  if (
                    !value ||
                    value.split("/").some((x) => !x || x === "." || x === "..")
                  )
                    return setError(l("目录无效", "Invalid path"));
                  localStorage.setItem(key, value);
                  setPath(value);
                }}
              >
                {l("切换", "Switch")}
              </Button>
            </Stack>
          </details>
          {error && <Alert severity="error">{error}</Alert>}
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
                  disabled={busy || (k === "url" && !!draft.id)}
                  label={label}
                  value={draft[k]}
                  multiline={k === "note"}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                />
              ))}
            </Stack>
          ) : (
            <>
              <Stack direction={{ xs: "column", sm: "row" }} gap={1}>
                <TextField
                  fullWidth
                  size="small"
                  type="search"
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
                <Stack direction="row" gap={1} flexShrink={0}>
                  <Button onClick={() => setTrash(!trash)}>
                    {trash
                      ? l("返回书签", "All bookmarks")
                      : l("回收站", "Trash")}
                  </Button>
                  {!trash && (
                    <Button
                      disabled={!model || busy}
                      variant="contained"
                      startIcon={<Add />}
                      data-editor=""
                      onClick={() => openEditor(empty)}
                    >
                      {l("添加书签", "Add bookmark")}
                    </Button>
                  )}
                </Stack>
              </Stack>
              {notice && (
                <Alert severity="success" onClose={() => setNotice("")}>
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
                    disabled={busy}
                    onClick={mergeDuplicates}
                  >
                    {l("合并全库重复项", "Merge duplicates")}
                  </Button>
                </Alert>
              )}
              <Typography color="text.secondary">
                {busy
                  ? l("同步中…", "Syncing…")
                  : shown.length +
                    " " +
                    l("条书签", shown.length === 1 ? "bookmark" : "bookmarks")}
              </Typography>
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
                    <Stack direction="row" alignItems="start">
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
                      {trash ? (
                        <Button
                          disabled={busy}
                          onClick={() =>
                            model && save(codec.restoreFromTrash(model, [b.id]))
                          }
                        >
                          {l("恢复", "Restore")}
                        </Button>
                      ) : (
                        <IconButton
                          size="small"
                          data-editor={b.id}
                          aria-label={l("编辑", "Edit") + " " + b.title}
                          onClick={() =>
                            openEditor({ ...b, tags: b.tags.join(", ") })
                          }
                        >
                          <EditOutlined fontSize="small" />
                        </IconButton>
                      )}
                    </Stack>
                    <Typography noWrap variant="body2" color="text.secondary">
                      {b.url}
                    </Typography>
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
                      {[b.folder, ...b.tags].filter(Boolean).map((s, i) => (
                        <Chip
                          size="small"
                          key={i}
                          label={s}
                          onClick={() => setQuery(s)}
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
          <Button variant="contained" disabled={busy} onClick={submit}>
            {l("保存", "Save")}
          </Button>
          <Button disabled={busy} onClick={dismiss}>
            {l("取消", "Cancel")}
          </Button>
          {draft.id && model && (
            <Button
              disabled={busy}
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
