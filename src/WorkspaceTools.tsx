import { useState } from "react";
import { Alert, Button, Stack, Typography, Switch, FormControlLabel } from "@mui/material";
import { useLibrary } from "./app/library";
import { authFetch } from "./app/auth";
import { strings } from "./app/strings";
import { formatDateTime } from "./app/utils";
import { workspace, workspaceLimit, type Activity } from "../shared/workspace";

export default function WorkspaceTools() {
  const lib = useLibrary()!;
  const [error, setError] = useState(false);
  const [events, setEvents] = useState<Activity[]>();
  const [disabled, setDisabled] = useState(false);
  const cloud = lib.sync !== "local";
  function backup() {
    try {
      const data = { format: "davflare-workspace-v1", ...workspace(lib) };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "davflare-workspace-" + new Date().toISOString().slice(0, 10) + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError(false);
    } catch {
      setError(true);
    }
  }
  async function restore(file: File) {
    try {
      if (file.size > workspaceLimit + 512) throw Error();
      const input = JSON.parse(await file.text());
      if (input.format !== "davflare-workspace-v1") throw Error();
      const next = workspace(input);
      if (window.confirm(strings.workspaceRestoreConfirm)) lib.replace(next);
      setError(false);
    } catch {
      setError(true);
    }
  }
  async function showActivity() {
    try {
      const response = await authFetch("/api/workspace?activity=1");
      if (!response.ok) throw Error();
      const result = (await response.json()) as { enabled: boolean; events: Activity[] };
      setEvents(result.events);
      setDisabled(!result.enabled);
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <Stack spacing={1}>
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
        <FormControlLabel
          label={strings.workspaceCloud}
          control={<Switch checked={cloud} onChange={(_, value) => lib.enable(value)} />}
        />
        {cloud && (
          <Typography role="status" variant="caption">
            {strings["workspace_" + lib.sync]}
          </Typography>
        )}
        {cloud && (
          <Button size="small" onClick={() => lib.refresh()}>
            {strings.refresh}
          </Button>
        )}
        <Button size="small" onClick={backup}>
          {strings.workspaceBackup}
        </Button>
        <Button component="label" size="small">
          {strings.workspaceRestore}
          <input
            type="file"
            hidden
            accept=".json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void restore(file);
            }}
          />
        </Button>
        <Button size="small" onClick={() => (events ? setEvents(undefined) : void showActivity())}>
          {strings.workspaceActivity}
        </Button>
      </Stack>
      {lib.sync === "conflict" && (
        <Alert
          severity="warning"
          action={
            <Button
              color="inherit"
              onClick={() => {
                if (window.confirm(strings.workspaceRestoreConfirm)) lib.refresh(true);
              }}
            >
              {strings.workspacePull}
            </Button>
          }
        >
          {strings.workspaceConflictHint}
        </Alert>
      )}
      {error && <Alert severity="warning">{strings.storageUnavailable}</Alert>}
      {events && (
        <Stack spacing={0.5} sx={{ maxHeight: 180, overflow: "auto" }}>
          {disabled ? (
            <Typography variant="caption">{strings.workspaceAuditHint}</Typography>
          ) : !events.length ? (
            <Typography variant="caption">{strings.historyEmpty}</Typography>
          ) : (
            events.map((entry, i) => (
              <Typography variant="caption" key={i}>
                {formatDateTime(entry.at)} · {entry.method} ·{" "}
                {entry.action === "put" ? strings.upload : strings.delete} × {entry.count}
              </Typography>
            ))
          )}
        </Stack>
      )}
    </Stack>
  );
}
