import { useState } from "react";
import { Button, TextField, Typography, Alert, Stack } from "@mui/material";
import { useLibrary } from "./app/library";
import { authFetch } from "./app/auth";
import { strings } from "./app/strings";
import { formatDateTime, formatListingSize } from "./app/utils";
import { FileItem } from "./app/types";

type Version = { id: string; at: string; size: number };
export default function FileOrganization({
  file,
  onRestore,
}: {
  file: FileItem;
  onRestore?: () => void;
}) {
  const lib = useLibrary();
  const [versions, setVersions] = useState<Version[]>([]);
  const [cursor, setCursor] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!lib) return null;
  const mark = lib.marks.find((m) => m.key === file.key) ?? {
    key: file.key,
    isDir: file.isDir,
  };
  async function history(id?: string) {
    if (id && !window.confirm(strings.restoreConfirm)) return;
    setBusy(true);
    setMessage("");
    try {
      const url =
        "/api/history?" +
        new URLSearchParams({ key: file.key, ...(id ? { id } : { cursor }) });
      const r = await authFetch(url, { method: id ? "POST" : "GET" });
      if (!r.ok) throw new Error();
      if (id) {
        onRestore?.();
        return;
      }
      const page = (await r.json()) as {
        enabled: boolean;
        versions: Version[];
        cursor?: string;
      };
      if (!page.enabled) setMessage(strings.historyDisabled);
      else if (!page.versions.length && !cursor) setMessage(strings.historyEmpty);
      setVersions(cursor ? [...versions, ...page.versions] : page.versions);
      setCursor(page.cursor || "");
    } catch {
      setMessage(strings.historyError);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack gap={1.5}>
      <Button
        variant={mark.star ? "contained" : "outlined"}
        aria-pressed={!!mark.star}
        onClick={() => lib.save({ ...mark, star: !mark.star })}
      >
        {mark.star ? "★" : "☆"} {strings.favoriteFile}
      </Button>
      <TextField
        label={strings.fileTags}
        size="small"
        value={mark.tags || ""}
        inputProps={{ maxLength: 128 }}
        onChange={(e) => lib.save({ ...mark, tags: e.target.value })}
      />
      {file.isDir ? (
        <Stack direction="row" alignItems="center" gap={1}>
          <input
            type="color"
            aria-label={strings.folderColor}
            value={mark.color || "#f38020"}
            onChange={(e) => lib.save({ ...mark, color: e.target.value })}
          />
          <TextField
            size="small"
            label={strings.folderCover}
            value={mark.cover || ""}
            inputProps={{ maxLength: 4 }}
            onChange={(e) => lib.save({ ...mark, cover: e.target.value })}
          />
          <Button onClick={() => lib.save({ ...mark, color: "", cover: "" })}>
            {strings.resetMark}
          </Button>
        </Stack>
      ) : (
        <>
          <Button disabled={busy} onClick={() => history()}>
            {cursor ? strings.moreResults : strings.versions}
          </Button>
          {message && <Alert severity="info">{message}</Alert>}
          {versions.map((v) => (
            <Button
              variant="outlined"
              key={v.id}
              disabled={busy}
              onClick={() => history(v.id)}
            >
              {strings.restoreBtn} · {formatDateTime(v.at)} · {formatListingSize(v.size)}
            </Button>
          ))}
        </>
      )}
      <Typography variant="caption">{lib.sync==="local"?strings.markHint:strings["workspace_"+lib.sync]}</Typography>
      {lib.error && <Alert severity="warning">{strings.localFailure}</Alert>}
    </Stack>
  );
}
