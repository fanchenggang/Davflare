import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import WorkspaceTools from "./WorkspaceTools";
import type { SmartFolder } from "../shared/workspace";
import { duplicates, scan, useLibrary } from "./app/library";
import { strings } from "./app/strings";
import { fileTypeCategory, formatListingSize, formatDateTime } from "./app/utils";
import { RecentEntry } from "./app/recent";

const groups: Record<string, string> = {
  trash: "trash",
  images: "imagesSection",
  internal: "systemData",
  sites: "sitesSection",
  image: "typeImage",
  video: "typeVideo",
  doc: "typeDoc",
  other: "typeOther",
  folder: "folderLabel",
};
export default function LibraryDialog({
  onClose,
  onOpen,
  onTrash,
}: {
  onClose: () => void;
  onOpen: (item: RecentEntry) => void;
  onTrash: (keys: string[]) => void;
}) {
  const { marks, save, catalog, update, samples, error, folders, replace } = useLibrary()!;
  const [folderName, setFolderName] = useState("");
  function openFolder(folder: SmartFolder) {
    setMode("allFiles");
    setType(folder.type);
    setQuery(folder.query);
    setFrom(folder.from);
    setUntil(folder.until);
    setMin(folder.min);
    setMax(folder.max);
    setCount(50);
    setFolderName(folder.name);
    if (!catalog) void refresh();
  }
  function saveFolder() {
    const name = folderName.trim();
    if (!name || (folders.some((f) => f.name === name) && !window.confirm(strings.workspaceOverwrite)))
      return;
    try {
      replace({
        marks,
        folders: [
          ...folders.filter((f) => f.name !== name),
          { name, query, type, min, max, from, until },
        ],
      });
      setFailure("");
      setFolderName("");
    } catch {
      setFailure(strings.storageUnavailable);
    }
  }
  const [mode, setMode] = useState("markedFiles");
  const [query, setQuery] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [type, setType] = useState("");
  const [count, setCount] = useState(50);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState("");
  const controller = useRef<AbortController>();
  useEffect(() => () => controller.current?.abort(), []);
  async function refresh() {
    const job = new AbortController();
    controller.current = job;
    setFailure("");
    setProgress(0);
    try {
      const result = await scan(job.signal, setProgress);
      if (!job.signal.aborted) {
        update(result);
        setMode("allFiles");
      }
    } catch {
      if (!job.signal.aborted) setFailure(strings.storageUnavailable);
    } finally {
      if (!job.signal.aborted) setProgress(null);
    }
  }
  const indexed = useMemo(() => new Map(marks.map((m) => [m.key, m])), [marks]);
  const source = useMemo(() => {
    const all = catalog?.items || [];
    if (mode === "markedFiles") return marks;
    if (mode === "similarFiles") return duplicates(all);
    if (mode === "largeFiles")
      return all.filter((f) => !f.isDir).sort((a, b) => b.size - a.size);
    return all;
  }, [catalog, marks, mode]);
  const rows = useMemo(
    () =>
      source.filter((f) => {
        const m = indexed.get(f.key);
        if (
          ![f.key, m?.tags || ""].some((x) =>
            x.toLowerCase().includes(query.trim().toLowerCase())
          )
        )
          return false;
        if (!("size" in f)) return true;
        const time = Date.parse(f.uploaded);
        return (
          (!type || fileTypeCategory(f) === type) &&
          (!min || f.size >= Number(min) * 1e6) &&
          (!max || f.size <= Number(max) * 1e6) &&
          (!from || time >= Date.parse(from)) &&
          (!until || time < Date.parse(until) + 86400000)
        );
      }),
    [source, indexed, query, min, max, from, until, type]
  );
  const total = samples.at(-1)?.bytes || 0;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{strings.library}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <WorkspaceTools />
          {!!folders.length && (
            <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
              <Typography variant="subtitle2">{strings.workspaceSmart}</Typography>
              {folders.map((folder) => (
                <Stack key={folder.name} direction="row">
                  <Button
                    disabled={progress !== null}
                    size="small"
                    sx={{ overflowWrap: "anywhere" }}
                    onClick={() => openFolder(folder)}
                  >
                    {folder.name}
                  </Button>
                  <Button
                    size="small"
                    aria-label={strings.delete + " " + folder.name}
                    sx={{ minWidth: 32 }}
                    onClick={() => {
                      if (window.confirm(strings.delete + " " + folder.name + "?"))
                        replace({ marks, folders: folders.filter((f) => f.name !== folder.name) });
                    }}
                  >
                    ×
                  </Button>
                </Stack>
              ))}
            </Stack>
          )}
          <Typography variant="body2">{strings.indexHint}</Typography>
          {progress === null ? (
            <Button variant="outlined" onClick={refresh}>
              {strings.buildIndex}
            </Button>
          ) : (
            <Box>
              <LinearProgress />
              <Button
                onClick={() => {
                  controller.current?.abort();
                  setProgress(null);
                }}
              >
                {strings.cancel} · {progress}
              </Button>
            </Box>
          )}
          {(failure || error) && <Alert severity="warning">{failure || strings.localFailure}</Alert>}
          {catalog && (
            <Box>
              <Typography variant="subtitle2">
                {formatDateTime(catalog.at)} · {formatListingSize(total)}
              </Typography>
              {Object.entries(catalog.totals)
                .filter(([, bytes]) => bytes > 0)
                .map(([group, bytes]) => (
                  <Box
                    key={group}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0, 1fr) 1fr auto",
                      alignItems: "center",
                      gap: 1,
                    }}
                  >
                    <Typography variant="caption">{strings[groups[group]]}</Typography>
                    <LinearProgress variant="determinate" value={(100 * bytes) / total} />
                    <Typography variant="caption">{formatListingSize(bytes)}</Typography>
                  </Box>
                ))}
              <Typography variant="caption">
                {strings.costEstimate} ${(Math.max(0, total / 1e9 - 10) * 0.015).toFixed(2)}
              </Typography>
              <details>
                <summary>{strings.storageTrend}</summary>
                {samples.map((s) => (
                  <div key={s.date}>
                    {s.date} · {formatListingSize(s.bytes)}
                  </div>
                ))}
              </details>
            </Box>
          )}
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {["markedFiles", "allFiles", "largeFiles", "similarFiles"].map((key) => (
              <Button
                size="small"
                key={key}
                disabled={!catalog && key !== "markedFiles"}
                variant={mode === key ? "contained" : "outlined"}
                onClick={() => {
                  setMode(key);
                  setCount(50);
                }}
              >
                {strings[key]}
              </Button>
            ))}
          </Stack>
          {mode === "similarFiles" && <Alert severity="info">{strings.duplicateHint}</Alert>}
          <TextField
            size="small"
            label={strings.tagSearch}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {mode !== "markedFiles" && (
            <Box
              sx={{
                display: "grid",
                gap: 1.5,
                gridTemplateColumns: "repeat(auto-fit,minmax(135px,1fr))",
              }}
            >
              <TextField
                size="small"
                select
                label={strings.detailsKind}
                value={type}
                onChange={(e) => setType(e.target.value)}
                SelectProps={{ displayEmpty: true }}
                InputLabelProps={{ shrink: true }}
              >
                <MenuItem value="">{strings.typeAll}</MenuItem>
                {["image", "video", "doc", "other", "folder"].map((k) => (
                  <MenuItem key={k} value={k}>
                    {strings[groups[k]]}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                size="small"
                type="number"
                label={strings.minMB}
                value={min}
                onChange={(e) => setMin(e.target.value)}
              />
              <TextField
                size="small"
                type="number"
                label={strings.maxMB}
                value={max}
                onChange={(e) => setMax(e.target.value)}
              />
              <TextField
                size="small"
                type="date"
                label={strings.fromDate}
                InputLabelProps={{ shrink: true }}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <TextField
                size="small"
                type="date"
                label={strings.untilDate}
                InputLabelProps={{ shrink: true }}
                value={until}
                onChange={(e) => setUntil(e.target.value)}
              />
            </Box>
          )}
          {mode === "allFiles" && (
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <TextField
                size="small"
                fullWidth
                label={strings.workspaceSmart}
                value={folderName}
                inputProps={{ maxLength: 60 }}
                onChange={(e) => setFolderName(e.target.value)}
              />
              <Button sx={{ flexShrink: 0 }} disabled={!folderName.trim()} onClick={saveFolder}>
                {strings.workspaceSaveFilter}
              </Button>
            </Stack>
          )}
          <Typography variant="caption">
            {rows.length} {strings.folderItems}
          </Typography>
          <List disablePadding>
            {rows.slice(0, count).map((f) => {
              const mark = indexed.get(f.key);
              return (
                <Stack key={f.key} direction="row" alignItems="center">
                  <ListItemButton
                    onClick={() => {
                      onClose();
                      onOpen({
                        key: f.key,
                        isDir: f.isDir,
                        name: f.key.split("/").pop()!,
                        at: Date.now(),
                      });
                    }}
                  >
                    <ListItemText
                      sx={{ overflowWrap: "anywhere" }}
                      primary={(mark?.star ? "★ " : "") + f.key}
                      secondary={[
                        mark?.tags,
                        "size" in f ? formatListingSize(f.size) : "",
                        mode === "similarFiles" && "etag" in f ? f.etag : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    />
                  </ListItemButton>
                  {mode === "markedFiles" && (
                    <Button onClick={() => save({ key: f.key, isDir: f.isDir })}>
                      {strings.removeMark}
                    </Button>
                  )}
                  {!f.isDir && mode !== "markedFiles" && (
                    <Button
                      color="error"
                      onClick={() => {
                        onClose();
                        onTrash([f.key]);
                      }}
                    >
                      {strings.delete}
                    </Button>
                  )}
                </Stack>
              );
            })}
          </List>
          {rows.length > count && (
            <Button onClick={() => setCount(count + 50)}>{strings.moreResults}</Button>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{strings.close}</Button>
      </DialogActions>
    </Dialog>
  );
}
