import { useEffect, useState } from "react";
import { Box, IconButton, LinearProgress, Link, Typography } from "@mui/material";
import { CloudOutlined, Refresh } from "@mui/icons-material";
import { authFetch } from "./app/auth";
import { strings } from "./app/strings";
import type { StorageStatus } from "./StorageCard";

// Match the decimal units of the quota editor, including small quotas.
function size(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let unit = 0;
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${Number(bytes.toFixed(2))} ${units[unit]}`;
}

export default function StorageSummary({
  uploads,
  onSettings,
}: {
  uploads: number;
  onSettings: () => void;
}) {
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Coalesce upload batches. Never poll the bucket on progress events.
    const timer = window.setTimeout(async () => {
      try {
        const response = await authFetch("/api/storage", { signal });
        if (!response.ok) throw new Error();
        const next: StorageStatus = await response.json();
        if (!signal.aborted) setStatus(next);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    }, 300);
    setFailed(false);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [uploads, revision]);

  const percent = status?.limitBytes
    ? ((status.usedBytes + status.reservedBytes) / status.limitBytes) * 100
    : null;
  return (
    <Box sx={{ p: 1.5, mt: 1, borderRadius: "12px", bgcolor: "background.default" }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <CloudOutlined fontSize="small" color="action" />
        <Link
          component="button"
          onClick={onSettings}
          color="text.primary"
          underline="hover"
          sx={{ fontWeight: 600, fontSize: 13 }}
        >
          {strings.storageTitle}
        </Link>
        <IconButton
          size="small"
          aria-label={strings.refresh}
          onClick={() => setRevision((v) => v + 1)}
          sx={{ ml: "auto" }}
        >
          <Refresh sx={{ fontSize: 18 }} />
        </IconButton>
      </Box>
      {failed ? (
        <Typography variant="caption">{strings.storageUnavailable}</Typography>
      ) : !status ? (
        <LinearProgress aria-label={strings.loading} sx={{ my: 1 }} />
      ) : (
        <>
          {percent !== null && (
            <LinearProgress
              variant="determinate"
              aria-label={strings.storageOccupied}
              value={Math.min(100, percent)}
              color={percent >= 90 ? "error" : percent >= 80 ? "warning" : "primary"}
              sx={{ my: 1, height: 6, borderRadius: 4 }}
            />
          )}
          <Typography variant="caption" display="block">
            {strings.storageUsed} {size(status.usedBytes)}
            {status.limitBytes !== null && ` / ${size(status.limitBytes)}`}
          </Typography>
          {percent !== null && (
            <Typography
              variant="caption"
              color={
                percent >= 90
                  ? "error.main"
                  : percent >= 80
                    ? "warning.main"
                    : "text.secondary"
              }
              display="block"
            >
              {strings.storageOccupied} {Math.floor(percent)}%
            </Typography>
          )}
          {status.reservedBytes > 0 && (
            <Typography variant="caption" display="block">
              {strings.storageReserved} {size(status.reservedBytes)}
            </Typography>
          )}
        </>
      )}
    </Box>
  );
}
