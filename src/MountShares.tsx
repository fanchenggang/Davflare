import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, ListItemText, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ContentCopy } from "@mui/icons-material";
import type { Entry, ExternalLink, Mount } from "../shared/mounts";
import { mountJson, mountRequest } from "./app/mountApi";

import { tr, linkUrl, message, useData, Load } from "./MountShared";
function LinkCopy({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="small"
      startIcon={<ContentCopy />}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(linkUrl(token));
          setCopied(true);
        } catch {
          window.prompt(tr("复制链接", "Copy link"), linkUrl(token));
        }
      }}
    >
      {copied ? tr("已复制", "Copied") : tr("复制链接", "Copy link")}
    </Button>
  );
}

export function ExternalShares({ mounts }: { mounts: Mount[] }) {
  const { data, error, refresh } = useData<ExternalLink[]>("shares");
  const [failed, setFailed] = useState("");
  if (!data) return <Load error={error} refresh={refresh} />;
  return (
    <>
      {failed && <Alert severity="error">{failed}</Alert>}
      {!data.length && (
        <Typography color="text.secondary">{tr("暂无外部分享", "No external links yet")}</Typography>
      )}
      {data.map((link) => {
        const mount = mounts.find((m) => m.id === link.mountId);
        const active =
          mount?.enabled &&
          mount.targetRevision === link.targetRevision &&
          (!link.expiresAt || Date.parse(link.expiresAt) > Date.now());
        return (
          <Stack
            key={link.token}
            direction={{ xs: "column", sm: "row" }}
            alignItems={{ sm: "center" }}
            py={1}
            gap={1}
          >
            <ListItemText
              sx={{ overflowWrap: "anywhere" }}
              primary={link.name}
              secondary={[
                mount?.name,
                link.path,
                link.hasExtractCode && tr("有提取码", "Protected"),
                !active
                  ? tr("已失效或停用", "Unavailable")
                  : link.expiresAt
                    ? new Date(link.expiresAt).toLocaleString()
                    : tr("长期有效", "No expiry"),
              ]
                .filter(Boolean)
                .join(" · ")}
            />
            <Stack direction="row">
              {active && <LinkCopy token={link.token} />}
              <Button
                color="error"
                onClick={async () => {
                  if (!confirm(tr("撤销此分享链接？", "Revoke this link?"))) return;
                  try {
                    await mountRequest("shares/" + link.token, { method: "DELETE" });
                    refresh();
                  } catch (e) {
                    setFailed(message(e));
                  }
                }}
              >
                {tr("撤销", "Revoke")}
              </Button>
            </Stack>
          </Stack>
        );
      })}
    </>
  );
}

export function ShareEntry({
  file,
  path,
  mount,
  close,
}: {
  file: Entry;
  path: string;
  mount: Mount;
  close: () => void;
}) {
  const [hours, setHours] = useState("0");
  const [code, setCode] = useState("");
  const [link, setLink] = useState<ExternalLink>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    setBusy(true);
    try {
      setLink(
        await mountJson<ExternalLink>(mount.id + "/shares", {
          path,
          isDir: file.isDir,
          targetRevision: mount.targetRevision,
          expiresInHours: Number(hours),
          extractCode: code,
        }),
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={() => !busy && close()} fullWidth maxWidth="xs">
      <DialogTitle sx={{ overflowWrap: "anywhere" }}>
        {tr("分享", "Share")} · {file.name}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} pt={1}>
          {link ? (
            <>
              <TextField
                value={linkUrl(link.token)}
                onFocus={(e) => e.target.select()}
                label={tr("分享链接", "Share URL")}
                slotProps={{ input: { readOnly: true } }}
              />
              {code && (
                <Typography>
                  {tr("提取码", "Access code")} · {code}
                </Typography>
              )}
              <LinkCopy token={link.token} />
            </>
          ) : (
            <>
              <Alert severity="info">
                {file.isDir
                  ? tr(
                      "此目录及其子目录中现有和新增的文件都将可见。",
                      "Existing and future files in this folder and its subfolders will be visible.",
                    )
                  : tr(
                      "同一路径下替换的新文件也会通过此链接分享。",
                      "Replacements at this path will be shared through the same link.",
                    )}
              </Alert>
              <TextField
                select
                label={tr("有效期", "Expiry")}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              >
                <MenuItem value="0">{tr("长期有效", "No expiry")}</MenuItem>
                <MenuItem value="24">{tr("1 天", "1 day")}</MenuItem>
                <MenuItem value="168">{tr("7 天", "7 days")}</MenuItem>
                <MenuItem value="720">{tr("30 天", "30 days")}</MenuItem>
              </TextField>
              <TextField
                label={tr("提取码（可选，4–32 位）", "Access code (optional, 4–32 characters)")}
                value={code}
                onChange={(e) => setCode(e.target.value.trim())}
              />
              {error && <Alert severity="error">{error}</Alert>}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={close}>
          {link ? tr("完成", "Done") : tr("取消", "Cancel")}
        </Button>
        {!link && (
          <Button
            variant="contained"
            disabled={busy || (!!code && (code.length < 4 || code.length > 32))}
            onClick={create}
          >
            {tr("创建链接", "Create link")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
