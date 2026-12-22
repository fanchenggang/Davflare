import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Add,
  ArrowBack,
  CloudOutlined,
  ContentCopy,
  DownloadOutlined,
  FolderOutlined,
  InsertDriveFileOutlined,
  Refresh,
  SettingsOutlined,
  ShareOutlined,
} from "@mui/icons-material";
import type { Entry, ExternalLink, Listing, Mount, MountConfig } from "../shared/mounts";
import { downloadFile, mountJson, mountMessage, mountRequest, previewBlob, resource } from "./app/mountApi";
import { readResponseTextCapped } from "./app/preview";
import { getLang, strings } from "./app/strings";
import type { Route } from "./app/route";

type Navigate = (route: Route) => void;
type RemoteRoute = Extract<Route, { kind: "mounts" }>;
const tr = (zh: string, en: string) => (getLang() === "zh" ? zh : en);
const join = (path: string, name: string) => (path ? path + "/" + name : name);
const linkUrl = (token: string) => location.origin + "/share/" + token;
const message = (e: unknown) => (e instanceof Error ? e.message : mountMessage("UPSTREAM_ERROR"));

function useData<T>(path: string) {
  const [reload, setReload] = useState(0);
  const [state, set] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    const abort = new AbortController();
    set({});
    mountJson<T>(path, undefined, abort.signal).then(
      (data) => {
        if (!abort.signal.aborted) set({ data });
      },
      (e) => {
        if (!abort.signal.aborted) set({ error: message(e) });
      },
    );
    return () => abort.abort();
  }, [path, reload]);
  return {
    ...state,
    refresh: () => {
      set({});
      setReload((value) => value + 1);
    },
  };
}

function Load({ error, refresh }: { error?: string; refresh: () => void }) {
  return error ? (
    <Alert severity="error" action={<Button onClick={refresh}>{tr("重试", "Retry")}</Button>}>
      {error}
    </Alert>
  ) : (
    <CircularProgress size={24} />
  );
}

function MountEditor({
  mount,
  config,
  close,
}: {
  mount?: Mount;
  config: MountConfig;
  close: (updated: boolean) => void;
}) {
  const [draft, setDraft] = useState({
    name: mount?.name || "",
    root: mount?.root || "/",
    kind: mount?.kind || "webdav",
    enabled: mount?.enabled ?? true,
    endpoint: mount?.kind === "webdav" ? mount.endpoint : "",
    username: "",
    password: "",
    profile: mount?.kind === "worker" ? mount.profile : "",
    binding: mount?.kind === "worker" ? mount.binding : config.bindings[0] || "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tested, setTested] = useState(false);
  const input = (key: keyof typeof draft) => ({
    fullWidth: true,
    value: draft[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setDraft({ ...draft, [key]: event.target.value });
      setTested(false);
      setError("");
    },
  });
  const submit = async (op: "test" | "save" | "remove") => {
    if (
      busy ||
      (op === "remove" &&
        !window.confirm(
          tr(
            "仅解除挂载，原文件不会删除。相关分享将失效。",
            "Disconnect this mount? Its shares stop working. Source files are kept.",
          ),
        ))
    )
      return;
    setError("");
    setTested(false);
    setBusy(true);
    try {
      const changes = { ...draft, id: mount?.id, revision: config.revision };
      await mountJson("manage/" + op, changes);
      if (op === "test") setTested(true);
      else close(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => !busy && close(false)} fullWidth maxWidth="sm">
      <DialogTitle>{mount ? tr("编辑挂载", "Edit mount") : tr("添加存储", "Add storage")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField select label={tr("存储类型", "Storage type")} {...input("kind")} disabled={!!mount}>
            <MenuItem value="webdav">WebDAV</MenuItem>
            <MenuItem value="worker" disabled={!config.bindings.length}>
              Cloudflare Worker
            </MenuItem>
          </TextField>
          <TextField label={tr("显示名称", "Display name")} {...input("name")} />
          {draft.kind === "webdav" ? (
            <>
              <TextField
                label={tr("服务地址", "Service URL")}
                placeholder="https://dav.example.org/webdav"
                {...input("endpoint")}
              />
              <TextField autoComplete="off" label={tr("用户名", "Username")} {...input("username")} />
              <TextField
                type="password"
                autoComplete="new-password"
                label={tr("密码", "Password")}
                {...input("password")}
                helperText={
                  mount &&
                  tr(
                    "账号和密码都留空则保留原凭据。更换地址需重新填写。",
                    "Leave both blank to retain credentials. Re-enter them for a new URL.",
                  )
                }
              />
            </>
          ) : (
            <>
              <TextField select label={tr("服务绑定", "Service binding")} {...input("binding")}>
                {config.bindings.map((name) => (
                  <MenuItem value={name} key={name}>
                    {name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField label={tr("配置档 ID", "Profile ID")} {...input("profile")} />
            </>
          )}
          <TextField label={tr("根目录", "Root directory")} {...input("root")} />
          {mount && (
            <Alert severity="info">
              {tr(
                "更换连接、凭据或根目录将使原有分享失效。",
                "Changing the connection, credentials or root invalidates previous links.",
              )}
            </Alert>
          )}
          <FormControlLabel
            label={tr("启用", "Enabled")}
            control={
              <Switch checked={draft.enabled} onChange={(_, enabled) => setDraft({ ...draft, enabled })} />
            }
          />
          {error && <Alert severity="error">{error}</Alert>}
          {tested && (
            <Alert severity="success">
              {tr("已连接，根目录可读", "Connected. Root directory is readable.")}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap" }}>
        {mount && (
          <Button disabled={busy} color="error" onClick={() => submit("remove")}>
            {tr("移除", "Remove")}
          </Button>
        )}
        <Button disabled={busy} onClick={() => submit("test")}>
          {tr("测试连接", "Test connection")}
        </Button>
        <Button disabled={busy} onClick={() => close(false)}>
          {tr("取消", "Cancel")}
        </Button>
        <Button disabled={busy} variant="contained" onClick={() => submit("save")}>
          {tr("保存", "Save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function LinkCopy({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="small"
      startIcon={<ContentCopy />}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(linkUrl(token));
          setCopied(true);
        } catch {
          window.prompt(tr("复制链接", "Copy link"), linkUrl(token));
        }
      }}
    >
      {copied ? tr("已复制", "Copied") : tr("复制链接", "Copy link")}
    </Button>
  );
}

function ExternalShares({ mounts }: { mounts: Mount[] }) {
  const { data, error, refresh } = useData<ExternalLink[]>("shares");
  const [failed, setFailed] = useState("");
  if (!data) return <Load error={error} refresh={refresh} />;
  return (
    <>
      {failed && <Alert severity="error">{failed}</Alert>}
      {!data.length && (
        <Typography color="text.secondary">{tr("暂无外部分享", "No external links yet")}</Typography>
      )}
      {data.map((link) => {
        const mount = mounts.find((m) => m.id === link.mountId);
        const active =
          mount?.enabled &&
          mount.targetRevision === link.targetRevision &&
          (!link.expiresAt || Date.parse(link.expiresAt) > Date.now());
        return (
          <Stack
            key={link.token}
            direction={{ xs: "column", sm: "row" }}
            alignItems={{ sm: "center" }}
            py={1}
            gap={1}
          >
            <ListItemText
              sx={{ overflowWrap: "anywhere" }}
              primary={link.name}
              secondary={[
                mount?.name,
                link.path,
                link.hasExtractCode && tr("有提取码", "Protected"),
                !active
                  ? tr("已失效或停用", "Unavailable")
                  : link.expiresAt
                    ? new Date(link.expiresAt).toLocaleString()
                    : tr("长期有效", "No expiry"),
              ]
                .filter(Boolean)
                .join(" · ")}
            />
            <Stack direction="row">
              {active && <LinkCopy token={link.token} />}
              <Button
                color="error"
                onClick={async () => {
                  if (!confirm(tr("撤销此分享链接？", "Revoke this link?"))) return;
                  try {
                    await mountRequest("shares/" + link.token, { method: "DELETE" });
                    refresh();
                  } catch (e) {
                    setFailed(message(e));
                  }
                }}
              >
                {tr("撤销", "Revoke")}
              </Button>
            </Stack>
          </Stack>
        );
      })}
    </>
  );
}

function ShareEntry({
  file,
  path,
  mount,
  close,
}: {
  file: Entry;
  path: string;
  mount: Mount;
  close: () => void;
}) {
  const [hours, setHours] = useState("0");
  const [code, setCode] = useState("");
  const [link, setLink] = useState<ExternalLink>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    setBusy(true);
    try {
      setLink(
        await mountJson<ExternalLink>(mount.id + "/shares", {
          path,
          isDir: file.isDir,
          targetRevision: mount.targetRevision,
          expiresInHours: Number(hours),
          extractCode: code,
        }),
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={() => !busy && close()} fullWidth maxWidth="xs">
      <DialogTitle sx={{ overflowWrap: "anywhere" }}>
        {tr("分享", "Share")} · {file.name}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} pt={1}>
          {link ? (
            <>
              <TextField
                value={linkUrl(link.token)}
                onFocus={(e) => e.target.select()}
                label={tr("分享链接", "Share URL")}
                slotProps={{ input: { readOnly: true } }}
              />
              {code && (
                <Typography>
                  {tr("提取码", "Access code")} · {code}
                </Typography>
              )}
              <LinkCopy token={link.token} />
            </>
          ) : (
            <>
              <Alert severity="info">
                {file.isDir
                  ? tr(
                      "此目录及其子目录中现有和新增的文件都将可见。",
                      "Existing and future files in this folder and its subfolders will be visible.",
                    )
                  : tr(
                      "同一路径下替换的新文件也会通过此链接分享。",
                      "Replacements at this path will be shared through the same link.",
                    )}
              </Alert>
              <TextField
                select
                label={tr("有效期", "Expiry")}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              >
                <MenuItem value="0">{tr("长期有效", "No expiry")}</MenuItem>
                <MenuItem value="24">{tr("1 天", "1 day")}</MenuItem>
                <MenuItem value="168">{tr("7 天", "7 days")}</MenuItem>
                <MenuItem value="720">{tr("30 天", "30 days")}</MenuItem>
              </TextField>
              <TextField
                label={tr("提取码（可选，4–32 位）", "Access code (optional, 4–32 characters)")}
                value={code}
                onChange={(e) => setCode(e.target.value.trim())}
              />
              {error && <Alert severity="error">{error}</Alert>}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={close}>
          {link ? tr("完成", "Done") : tr("取消", "Cancel")}
        </Button>
        {!link && (
          <Button
            variant="contained"
            disabled={busy || (!!code && (code.length < 4 || code.length > 32))}
            onClick={create}
          >
            {tr("创建链接", "Create link")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

function Preview({
  file,
  mount,
  path,
  close,
}: {
  file: Entry;
  mount: Mount;
  path: string;
  close: () => void;
}) {
  const [view, setView] = useState<{ url?: string; text?: string; error?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    async function load() {
      const max = 64 * 1024 * 1024;
      if (file.size !== null && file.size > max) throw new Error(mountMessage("TOO_LARGE"));
      const response = await mountRequest(resource(mount, "content", path), { signal: controller.signal });
      const type = response.headers.get("content-type") || "";
      if (type !== file.contentType) throw new Error(mountMessage("TARGET_CHANGED"));
      if (type === "text/plain") {
        const result = await readResponseTextCapped(response);
        if (!result.ok) throw new Error(mountMessage("TOO_LARGE"));
        setView({ text: result.text });
      } else {
        const blob = await previewBlob(response, max);
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setView({ url });
      }
    }
    load().catch((e) => {
      if (!controller.signal.aborted) setView({ error: message(e) });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [mount, file, path]);
  return (
    <Dialog open onClose={close} fullWidth maxWidth="md">
      <DialogTitle sx={{ overflowWrap: "anywhere" }}>{file.name}</DialogTitle>
      <DialogContent>
        {view.error ? (
          <Alert severity="info">{view.error}</Alert>
        ) : view.text !== undefined ? (
          <pre style={{ whiteSpace: "pre-wrap" }}>{view.text}</pre>
        ) : !view.url ? (
          <CircularProgress />
        ) : file.contentType.startsWith("image/") ? (
          <img alt={file.name} src={view.url} style={{ maxWidth: "100%", maxHeight: "65vh" }} />
        ) : file.contentType.startsWith("audio/") ? (
          <audio controls style={{ width: "100%" }} src={view.url} />
        ) : file.contentType.startsWith("video/") ? (
          <video controls style={{ width: "100%", maxHeight: "65vh" }} src={view.url} />
        ) : (
          <iframe title={file.name} style={{ width: "100%", height: "65vh", border: 0 }} src={view.url} />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{tr("关闭", "Close")}</Button>
      </DialogActions>
    </Dialog>
  );
}

function Directory({ mount, path, navigate }: { mount: Mount; path: string; navigate: Navigate }) {
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];
  const { data, error, refresh } = useData<Listing>(resource(mount, "list", path, { cursor }));
  const [sharing, setSharing] = useState<Entry>();
  const [preview, setPreview] = useState<Entry>();
  const [problem, setProblem] = useState("");
  const [downloading, setDownloading] = useState<AbortController>();
  useEffect(() => () => downloading?.abort(), [downloading]);
  const go = (next: string) => navigate({ kind: "mounts", id: mount.id, path: next });
  const parts = path ? path.split("/") : [];
  async function download(file: Entry) {
    if (downloading) return;
    const controller = new AbortController();
    setDownloading(controller);
    setProblem("");
    try {
      await downloadFile(mount, join(path, file.name), file, controller.signal);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setProblem(message(e));
    } finally {
      setDownloading(undefined);
    }
  }
  return (
    <>
      <Stack direction="row" alignItems="center" spacing={1} my={1}>
        <IconButton
          aria-label={tr("返回", "Back")}
          onClick={() => (path ? go(parts.slice(0, -1).join("/")) : navigate({ kind: "mounts" }))}
        >
          <ArrowBack />
        </IconButton>
        <Breadcrumbs sx={{ flex: 1, overflowWrap: "anywhere" }}>
          <Button onClick={() => go("")}>{mount.name}</Button>
          {parts.map((part, i) => (
            <Button key={i} onClick={() => go(parts.slice(0, i + 1).join("/"))}>
              {part}
            </Button>
          ))}
        </Breadcrumbs>
        <IconButton aria-label={tr("刷新", "Refresh")} onClick={refresh}>
          <Refresh />
        </IconButton>
      </Stack>
      {problem && <Alert severity="error">{problem}</Alert>}
      {downloading && (
        <Button onClick={() => downloading.abort()}>{tr("取消下载", "Cancel download")}</Button>
      )}
      {!data ? (
        <Load error={error} refresh={refresh} />
      ) : (
        <>
          {!data.items.length && (
            <Typography textAlign="center" py={5} color="text.secondary">
              {tr("空文件夹", "Empty folder")}
            </Typography>
          )}
          <List disablePadding>
            {data.items.map((file) => {
              const canPreview =
                /^(image\/(jpeg|png|webp|gif|avif)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf|text\/plain)$/.test(
                  file.contentType,
                );
              return (
                <ListItem disablePadding key={file.name} divider>
                  <ListItemButton
                    sx={{ minWidth: 0 }}
                    onClick={() =>
                      file.isDir
                        ? go(join(path, file.name))
                        : canPreview
                          ? setPreview(file)
                          : download(file)
                    }
                  >
                    <ListItemIcon sx={{ minWidth: 38 }}>
                      {file.isDir ? <FolderOutlined color="primary" /> : <InsertDriveFileOutlined />}
                    </ListItemIcon>
                    <ListItemText
                      primary={file.name}
                      sx={{ overflowWrap: "anywhere" }}
                      secondary={
                        !file.isDir && file.size !== null ? file.size.toLocaleString() + " B" : null
                      }
                    />
                  </ListItemButton>
                  {!file.isDir && (
                    <Tooltip title={tr("下载", "Download")}>
                      <span>
                        <IconButton
                          disabled={!!downloading}
                          aria-label={tr("下载", "Download") + " " + file.name}
                          onClick={() => download(file)}
                        >
                          <DownloadOutlined />
                        </IconButton>
                      </span>
                    </Tooltip>
                  )}
                  <Tooltip title={tr("分享", "Share")}>
                    <IconButton
                      aria-label={tr("分享", "Share") + " " + file.name}
                      onClick={() => setSharing(file)}
                    >
                      <ShareOutlined />
                    </IconButton>
                  </Tooltip>
                </ListItem>
              );
            })}
          </List>
          <Stack direction="row" justifyContent="center" spacing={2} my={2}>
            {cursors.length > 1 && (
              <Button onClick={() => setCursors(cursors.slice(0, -1))}>{tr("上一页", "Previous")}</Button>
            )}
            {data.nextCursor && (
              <Button onClick={() => setCursors([...cursors, data.nextCursor!])}>
                {tr("下一页", "Next")}
              </Button>
            )}
          </Stack>
        </>
      )}
      {sharing && (
        <ShareEntry
          mount={mount}
          file={sharing}
          path={join(path, sharing.name)}
          close={() => setSharing(undefined)}
        />
      )}
      {preview && (
        <Preview
          file={preview}
          mount={mount}
          path={join(path, preview.name)}
          close={() => setPreview(undefined)}
        />
      )}
    </>
  );
}

export default function MountPanel({
  mode,
  route,
  navigate,
}: {
  mode: "settings" | "browse" | "links";
  route?: RemoteRoute;
  navigate: Navigate;
}) {
  const { data, error, refresh } = useData<MountConfig>("manage");
  const [editor, setEditor] = useState<{ mount?: Mount }>();
  const settings = mode === "settings";
  const current = data?.mounts.find((m) => m.id === route?.id && m.enabled);
  return (
    <Box
      sx={{
        mx: mode === "links" ? 0 : "auto",
        maxWidth: mode === "settings" ? 960 : undefined,
        px: { xs: 2, sm: 3 },
        py: 2,
      }}
    >
      <Stack direction="row" spacing={1} alignItems="center" mb={1}>
        <Typography variant="h6" sx={{ flex: 1 }}>
          {mode === "links" ? tr("外部分享", "External shares") : strings.externalStorage}
        </Typography>
        {settings && data && (
          <Button startIcon={<Add />} onClick={() => setEditor({})}>
            {tr("添加存储", "Add storage")}
          </Button>
        )}
        {mode === "browse" && (
          <>
            <Chip size="small" label={tr("只读", "Read only")} />
            <IconButton aria-label={strings.settingsTitle} onClick={() => navigate({ kind: "settings" })}>
              <SettingsOutlined />
            </IconButton>
          </>
        )}
      </Stack>
      <Divider />
      {!data ? (
        <Load error={error} refresh={refresh} />
      ) : mode === "links" ? (
        <ExternalShares mounts={data.mounts} />
      ) : route?.id ? (
        current ? (
          <Directory
            key={JSON.stringify([current.id, current.targetRevision, route.path])}
            mount={current}
            path={route.path || ""}
            navigate={navigate}
          />
        ) : (
          <Alert
            severity="warning"
            action={<Button onClick={() => navigate({ kind: "mounts" })}>{tr("返回", "Back")}</Button>}
          >
            {mountMessage("MOUNT_UNAVAILABLE")}
          </Alert>
        )
      ) : (
        <>
          <List>
            {data.mounts.map((m) => (
              <ListItemButton
                key={m.id}
                disabled={!settings && !m.enabled}
                onClick={() =>
                  settings ? setEditor({ mount: m }) : navigate({ kind: "mounts", id: m.id })
                }
              >
                <ListItemIcon>
                  <CloudOutlined color="primary" />
                </ListItemIcon>
                <ListItemText
                  sx={{ overflowWrap: "anywhere" }}
                  primary={m.name}
                  secondary={(m.kind === "worker" ? m.binding : "WebDAV") + " · /" + m.root}
                />
                {!m.enabled && <Chip size="small" label={tr("已停用", "Disabled")} />}
                {settings && <SettingsOutlined />}
              </ListItemButton>
            ))}
          </List>
          {!data.mounts.length && (
            <Typography color="text.secondary">{tr("还没有挂载网盘", "No storage connected")}</Typography>
          )}
          {!settings && !data.mounts.length && (
            <Button onClick={() => navigate({ kind: "settings" })}>
              {tr("前往设置", "Open settings")}
            </Button>
          )}
          {editor && (
            <MountEditor
              mount={editor.mount}
              config={data}
              close={(updated) => {
                setEditor(undefined);
                if (updated) refresh();
              }}
            />
          )}
        </>
      )}
    </Box>
  );
}
