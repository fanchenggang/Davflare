import { strings } from "./app/strings";
import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Switch, TextField } from "@mui/material";
import type { Mount, MountConfig } from "../shared/mounts";
import { mountJson } from "./app/mountApi";

import { message } from "./MountShared";
export default function MountEditor({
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
          strings.mountEditorDisconnectThisMountItsSharesStop,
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
      <DialogTitle>{mount ? strings.mountEditorEditMount : strings.mountEditorAddStorage}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField select label={strings.mountEditorStorageType} {...input("kind")} disabled={!!mount}>
            <MenuItem value="webdav">WebDAV</MenuItem>
            <MenuItem value="worker" disabled={!config.bindings.length}>
              Cloudflare Worker
            </MenuItem>
          </TextField>
          <TextField label={strings.mountEditorDisplayName} {...input("name")} />
          {draft.kind === "webdav" ? (
            <>
              <TextField
                label={strings.mountEditorServiceURL}
                placeholder="https://dav.example.org/webdav"
                {...input("endpoint")}
              />
              <TextField autoComplete="off" label={strings.username} {...input("username")} />
              <TextField
                type="password"
                autoComplete="new-password"
                label={strings.password}
                {...input("password")}
                helperText={
                  mount &&
                  strings.mountEditorLeaveBothBlankToRetainCredentials
                }
              />
            </>
          ) : (
            <>
              <TextField select label={strings.mountEditorServiceBinding} {...input("binding")}>
                {config.bindings.map((name) => (
                  <MenuItem value={name} key={name}>
                    {name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField label={strings.mountEditorProfileID} {...input("profile")}
                helperText={strings.mountEditorBundledProfilesIncludeS3GithubOnedrive} />
            </>
          )}
          <TextField label={strings.mountEditorRootDirectory} {...input("root")} />
          {mount && (
            <Alert severity="info">
              {strings.mountEditorChangingTheConnectionCredentialsOrRoot}
            </Alert>
          )}
          <FormControlLabel
            label={strings.mountEditorEnabled}
            control={
              <Switch checked={draft.enabled} onChange={(_, enabled) => setDraft({ ...draft, enabled })} />
            }
          />
          {error && <Alert severity="error">{error}</Alert>}
          {tested && (
            <Alert severity="success">
              {strings.mountEditorConnectedRootDirectoryIsReadable}
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap" }}>
        {mount && (
          <Button disabled={busy} color="error" onClick={() => submit("remove")}>
            {strings.mountEditorRemove}
          </Button>
        )}
        <Button disabled={busy} onClick={() => submit("test")}>
          {strings.mountEditorTestConnection}
        </Button>
        <Button disabled={busy} onClick={() => close(false)}>
          {strings.cancel}
        </Button>
        <Button disabled={busy} variant="contained" onClick={() => submit("save")}>
          {strings.save}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
