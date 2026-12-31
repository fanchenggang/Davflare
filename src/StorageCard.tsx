import { useEffect, useState } from "react";
import { Alert, Box, Button, LinearProgress, Stack, TextField, Typography } from "@mui/material";
import { authFetch } from "./app/auth";
import { strings } from "./app/strings";

type FileIndex = { phase: "busy" | "building" | "clearing" | "ready" | "unavailable"; scanned: number };
export type StorageStatus = { fileIndex?: FileIndex; usedBytes: number; reservedBytes: number; limitBytes: number | null; pendingOperations: number; failedOperations: number; incompleteUploads: number };
const GB = 1_000_000_000;

export default function StorageCard() {
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [limit, setLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const load = async (patch?: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const response = await authFetch("/api/storage", patch ? { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) } : undefined);
      if (!response.ok) throw new Error(await response.text());
      const next: StorageStatus = await response.json();
      setStatus(next);
      if (patch?.action !== "rebuildIndex") setLimit(next.limitBytes === null ? "" : String(next.limitBytes / GB));
      setSaved(Boolean(patch && "limitBytes" in patch));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally { setBusy(false); }
  };

  useEffect(() => { void load(); }, []);
  const index = status?.fileIndex;
  const progressing = index && index.phase !== "ready" && index.phase !== "unavailable";
  // While settings is open, request one more bounded batch at a time.
  // Do not overwrite unsaved edits to the quota field on background refresh.
  useEffect(() => {
    if (!progressing || busy) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const response = await authFetch("/api/storage", { signal });
        if (!response.ok) throw new Error();
        const next: StorageStatus = await response.json();
        if (!signal.aborted) setStatus(next);
      } catch {
        if (!signal.aborted) setStatus(current => current && {
          ...current, fileIndex: { phase: "unavailable", scanned: 0 },
        });
      }
    }, index.phase === "busy" ? 3000 : 800);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [busy, progressing, index]);
  const bytes = limit.trim() === "" ? null : Math.round(Number(limit) * GB);
  const invalid = bytes !== null && (!Number.isSafeInteger(bytes) || bytes <= 0);
  const occupied = status ? status.usedBytes + status.reservedBytes : 0;
  const percent = status?.limitBytes ? occupied / status.limitBytes * 100 : 0;

  return <Box sx={{ p: 2.5, mb: 3, border: "1px solid", borderColor: "divider", borderRadius: 3 }}>
    <Typography variant="subtitle1">{strings.storageTitle}</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{strings.storageHint}</Typography>
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    {saved && <Alert severity="success" sx={{ mb: 2 }}>{strings.storageSaved}</Alert>}
    {status && <>
      <Typography>{strings.storageUsed}: {(status.usedBytes / GB).toFixed(3)} GB · {strings.storageReserved}: {(status.reservedBytes / GB).toFixed(3)} GB</Typography>
      {status.limitBytes !== null && <LinearProgress aria-label={strings.storageUsed} variant="determinate" value={Math.min(100, percent)} sx={{ my: 1 }} />}
      {percent >= 90 && <Alert severity="warning" sx={{ my: 1 }}>{strings.storageWarning}</Alert>}
      {(status.pendingOperations > 0 || status.incompleteUploads > 0) && <Typography variant="body2">{strings.storagePending}: {status.pendingOperations} · {strings.storageUploads}: {status.incompleteUploads}</Typography>}
    </>}
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 2 }}>
      <TextField label={strings.storageLimit} value={limit} onChange={(event) => setLimit(event.target.value)} size="small" type="number" error={invalid} helperText={strings.storageUnlimited} disabled={busy} slotProps={{ htmlInput: { min: 0, step: "any" } }} />
      <Button disabled={busy || !status || invalid} onClick={() => void load({ limitBytes: bytes })}>{strings.save}</Button>
      <Button disabled={busy} onClick={() => void load()}>{strings.refresh}</Button>
      <Button disabled={busy || !status || status.pendingOperations > 0} onClick={() => void load({ action: "recount" })}>{strings.storageRecount}</Button>
      {status && (status.failedOperations > 0 || status.incompleteUploads > 0) && <Button disabled={busy || status.pendingOperations > status.failedOperations} onClick={() => { if (window.confirm(strings.storageRecoverConfirm)) void load({ action: "recover" }); }}>{strings.storageRecover}</Button>}
    </Stack>
    {index && <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}
      sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: "divider" }}>
      <Box sx={{ flex: 1 }}>
        <Typography variant="subtitle2" role="status">
          {index.phase === "ready" ? strings.fileIndexReady :
            index.phase === "unavailable" ? strings.fileIndexUnavailable :
            index.phase === "busy" ? strings.fileIndexBusy :
            strings.fileIndexBuilding + " · " + index.scanned}
        </Typography>
        <Typography variant="body2" color="text.secondary">{strings.fileIndexHint}</Typography>
        {progressing && <LinearProgress aria-label={strings.fileIndexBuilding} sx={{ mt: 1 }} />}
      </Box>
      {!progressing && <Button disabled={busy}
        onClick={() => void load(index.phase === "ready" ? { action: "rebuildIndex" } : undefined)}>
        {index.phase === "ready" ? strings.fileIndexRebuild : strings.refresh}
      </Button>}
    </Stack>}
  </Box>;
}
