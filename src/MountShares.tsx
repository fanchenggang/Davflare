import { getLocale, strings } from "./app/strings";
import { useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, ListItemText, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ContentCopy } from "@mui/icons-material";
import type { Entry, ExternalLink, Mount } from "../shared/mounts";
import { mountJson, mountRequest } from "./app/mountApi";

import { linkUrl, message, useData, Load } from "./MountShared";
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
          window.prompt(strings.collectionsCopyLink, linkUrl(token));
        }
      }}
    >
      {copied ? strings.collectionsCopied : strings.collectionsCopyLink}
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
        <Typography color="text.secondary">{strings.mountSharesNoExternalLinksYet}</Typography>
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
                link.hasExtractCode && strings.mountSharesProtected,
                !active
                  ? strings.mountSharesUnavailable
                  : link.expiresAt
                    ? new Date(link.expiresAt).toLocaleString(getLocale())
                    : strings.mountSharesNoExpiry,
              ]
                .filter(Boolean)
                .join(" · ")}
            />
            <Stack direction="row">
              {active && <LinkCopy token={link.token} />}
              <Button
                color="error"
                onClick={async () => {
                  if (!confirm(strings.mountSharesRevokeThisLink)) return;
                  try {
                    await mountRequest("shares/" + link.token, { method: "DELETE" });
                    refresh();
                  } catch (e) {
                    setFailed(message(e));
                  }
                }}
              >
                {strings.revoke}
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
        {strings.share} · {file.name}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} pt={1}>
          {link ? (
            <>
              <TextField
                value={linkUrl(link.token)}
                onFocus={(e) => e.target.select()}
                label={strings.mountSharesShareURL}
                slotProps={{ input: { readOnly: true } }}
              />
              {code && (
                <Typography>
                  {strings.mountSharesAccessCode} · {code}
                </Typography>
              )}
              <LinkCopy token={link.token} />
            </>
          ) : (
            <>
              <Alert severity="info">
                {file.isDir
                  ? strings.mountSharesExistingAndFutureFilesInThis
                  : strings.mountSharesReplacementsAtThisPathWillBe}
              </Alert>
              <TextField
                select
                label={strings.mountSharesExpiry}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              >
                <MenuItem value="0">{strings.mountSharesNoExpiry}</MenuItem>
                <MenuItem value="24">{strings.collectExpiry1d}</MenuItem>
                <MenuItem value="168">{strings.collectExpiry7d}</MenuItem>
                <MenuItem value="720">{strings.apiExpiry30d}</MenuItem>
              </TextField>
              <TextField
                label={strings.mountSharesAccessCodeOptional432Characters}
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
          {link ? strings.collectionControlsDone : strings.cancel}
        </Button>
        {!link && (
          <Button
            variant="contained"
            disabled={busy || (!!code && (code.length < 4 || code.length > 32))}
            onClick={create}
          >
            {strings.mountSharesCreateLink}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
