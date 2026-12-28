import { useState, useEffect, useRef } from "react";
import { Alert, Box, Button, Typography } from "@mui/material";
import { authFetch } from "./app/auth";
import { HostedImage } from "./app/images";
import { strings } from "./app/strings";

type Hidden = { id: string; name?: string };
export default function ImageReview({
  images,
  reload,
}: {
  images: HostedImage[];
  reload: () => Promise<void>;
}) {
  const [report, setReport] = useState<{
    refs: Set<string>;
    hidden: Hidden[];
    skipped: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = useRef<AbortController>();
  useEffect(() => () => current.current?.abort(), []);
  async function inspect() {
    const job = new AbortController();
    current.current = job;
    setBusy(true);
    setFailed(false);
    setReport(null);
    const refs = new Set<string>(),
      hidden: Hidden[] = [];
    let cursor = "",
      skipped = 0;
    try {
      do {
        const r = await authFetch("/api/image-review?cursor=" + encodeURIComponent(cursor), {
          signal: job.signal,
        });
        if (!r.ok) throw new Error();
        const data = (await r.json()) as {
          refs: string[];
          hidden: Hidden[];
          cursor: string;
          skipped: number;
        };
        for (const id of data.refs) refs.add(id);
        hidden.push(...data.hidden);
        skipped += data.skipped;
        cursor = data.cursor;
      } while (cursor && !job.signal.aborted);
      if (!job.signal.aborted) setReport({ refs, hidden, skipped });
    } catch {
      if (!job.signal.aborted) setFailed(true);
    } finally {
      if (!job.signal.aborted) setBusy(false);
    }
  }
  async function change(ids: string[], restore = false) {
    if (!restore && !window.confirm(strings.archiveConfirm + " (" + ids.length + ")")) return;
    setBusy(true);
    setFailed(false);
    try {
      for (const id of ids) {
        const r = await authFetch(
          "/api/image-review?id=" + encodeURIComponent(id) + "&restore=" + Number(restore),
          { method: "POST" }
        );
        if (!r.ok) throw new Error();
      }
    } catch {
      setFailed(true);
    } finally {
      setReport(null);
      await reload();
      setBusy(false);
    }
  }
  const candidates = report ? images.filter((image) => !report.refs.has(image.id)) : [];
  return (
    <details>
      <summary>{strings.photoReview}</summary>
      <Typography variant="body2">{strings.reviewHint}</Typography>
      <Button disabled={busy} onClick={inspect}>
        {strings.reviewStart}
      </Button>
      {busy && current.current && !report && (
        <Button
          onClick={() => {
            current.current?.abort();
            setBusy(false);
          }}
        >
          {strings.cancel}
        </Button>
      )}
      {failed && <Alert severity="warning">{strings.reviewFailed}</Alert>}
      {report && (
        <Box>
          <Typography>
            {strings.reviewSkipped} {report.skipped}
          </Typography>
          <Button
            disabled={busy || !candidates.length}
            onClick={() => change(candidates.map((i) => i.id))}
          >
            {strings.archiveImages} ({candidates.length})
          </Button>
          {candidates.map((image) => (
            <Typography variant="caption" key={image.id} display="block">
              {image.name} · {image.id}
            </Typography>
          ))}
          {report.hidden.map((item) => (
            <Button key={item.id} disabled={busy} onClick={() => change([item.id], true)}>
              {strings.restoreBtn} · {item.name || item.id}
            </Button>
          ))}
        </Box>
      )}
    </details>
  );
}
