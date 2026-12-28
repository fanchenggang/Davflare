import { getLocale, strings } from "./app/strings";
import { useEffect, useState } from "react";
import { Alert, Breadcrumbs, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, List, ListItem, ListItemButton, ListItemIcon, ListItemText, Stack, Tooltip, Typography } from "@mui/material";
import { ArrowBack, DownloadOutlined, FolderOutlined, InsertDriveFileOutlined, Refresh, ShareOutlined } from "@mui/icons-material";
import type { Entry, Listing, Mount } from "../shared/mounts";
import { downloadFile, mountMessage, mountRequest, previewBlob, resource } from "./app/mountApi";
import { readResponseTextCapped } from "./app/preview";

import { Navigate, join, message, useData, Load } from "./MountShared";
import {ShareEntry} from "./MountShares";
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
        <Button onClick={close}>{strings.siteAlbumClose}</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function Directory({ mount, path, navigate }: { mount: Mount; path: string; navigate: Navigate }) {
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
          aria-label={strings.mountDirectoryBack}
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
        <IconButton aria-label={strings.refresh} onClick={refresh}>
          <Refresh />
        </IconButton>
      </Stack>
      {problem && <Alert severity="error">{problem}</Alert>}
      {downloading && (
        <Button onClick={() => downloading.abort()}>{strings.mountDirectoryCancelDownload}</Button>
      )}
      {!data ? (
        <Load error={error} refresh={refresh} />
      ) : (
        <>
          {!data.items.length && (
            <Typography textAlign="center" py={5} color="text.secondary">
              {strings.mountDirectoryEmptyFolder}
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
                        !file.isDir && file.size !== null ? file.size.toLocaleString(getLocale()) + " B" : null
                      }
                    />
                  </ListItemButton>
                  {!file.isDir && (
                    <Tooltip title={strings.siteDirDownload}>
                      <span>
                        <IconButton
                          disabled={!!downloading}
                          aria-label={strings.siteDirDownload + " " + file.name}
                          onClick={() => download(file)}
                        >
                          <DownloadOutlined />
                        </IconButton>
                      </span>
                    </Tooltip>
                  )}
                  <Tooltip title={strings.share}>
                    <IconButton
                      aria-label={strings.share + " " + file.name}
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
              <Button onClick={() => setCursors(cursors.slice(0, -1))}>{strings.mountDirectoryPrevious}</Button>
            )}
            {data.nextCursor && (
              <Button onClick={() => setCursors([...cursors, data.nextCursor!])}>
                {strings.mountDirectoryNext}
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
