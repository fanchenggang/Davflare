import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Switch, TextField } from "@mui/material";
import type { Mount, MountConfig } from "../shared/mounts";
import { mountJson } from "./app/mountApi";

import { tr, message } from "./MountShared";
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
              <TextField label={tr("配置档 ID", "Profile ID")} {...input("profile")}
                helperText={tr("官方适配器可填 s3、github、onedrive 或 google。需先配置对应的 Worker 凭据。","Bundled profiles include s3, github, onedrive and google. Configure the Worker first.")} />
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
