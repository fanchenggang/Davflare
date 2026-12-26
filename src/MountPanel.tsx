import { useState } from "react";
import { Alert, Box, Button, Chip, Divider, IconButton, List, ListItemButton, ListItemIcon, ListItemText, Stack, Typography } from "@mui/material";
import { Add, CloudOutlined, SettingsOutlined } from "@mui/icons-material";
import type { Mount, MountConfig } from "../shared/mounts";
import { mountMessage } from "./app/mountApi";
import { strings } from "./app/strings";
import type { Route } from "./app/route";

import { Navigate, tr, useData, Load } from "./MountShared";
import Directory from "./MountDirectory";
import MountEditor from "./MountEditor";
import {ExternalShares} from "./MountShares";
type RemoteRoute = Extract<Route, { kind: "mounts" }>;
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
