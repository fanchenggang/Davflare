/* eslint-disable react-hooks/exhaustive-deps */
import { useEffect, useRef, useState } from "react";
import { fetchPath } from "./app/transfer";
import { getLang, strings, translate } from "./app/strings";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";

import AuthThumbnail, { LazyThumbnail } from "./AuthThumbnail";
import { canLazyThumbnail } from "./app/lazyThumbnail";
import ShareQrButton from "./ShareQrButton";
import {
  createShare,
  formatShareClipboard,
  listShares,
  revokeShare,
  shareExpiryView,
} from "./app/share";
import { NotifyFn } from "./app/notify";
import { FileItem, ShareInfo } from "./app/types";
import { errorMessage, formatDateTime, formatRelativeDateTime } from "./app/utils";

function ShareDialog({
  open,
  file,
  onClose,
  onNotify,
}: {
  open: boolean;
  file: FileItem | null;
  onClose: () => void;
  onNotify: NotifyFn;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const zh = getLang() === "zh";
  const [preview, toggle] = useState(false);
  const [limit, setLimit] = useState("");
  const [expiry, setExpiry] = useState<string>("never");
  const [extractCode, setExtractCode] = useState("");
  const [shares, setShares] = useState<ShareInfo[]>([]);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = async () => {
    if (!file) return;
    try {
      const all = await listShares();
      setShares(all.filter((share) => share.key === file.key));
    } catch (error) {
      onNotify(errorMessage(error), "error");
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open && file) {
      setExtractCode("");
      setLimit("");
      toggle(false);
      refresh();
    }
  }, [open, file]);

  const handleCreate = async () => {
    if (!file) return;
    setLoading(true);
    try {
      const expiresInHours = expiry === "never" ? undefined : Number(expiry);
      const created = await createShare(
        file.key,
        expiresInHours,
        extractCode.trim() || undefined,
        ...(Number(limit) ? [Number(limit)] : []),
      );
      await refresh();
      onNotify(translate("shareLinkCreated"), "success");
      try {
        await navigator.clipboard.writeText(formatShareClipboard(created));
      } catch {
        // ignore; user can still copy from the list
      }
    } catch (error) {
      onNotify(errorMessage(error), "error");
    } finally {
      setLoading(false);
    }
  };

  const copy = async (share: ShareInfo) => {
    try {
      await navigator.clipboard.writeText(formatShareClipboard(share));
      onNotify(translate("linkCopied"), "success");
    } catch {
      onNotify(translate("copyFailed2"), "error");
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{translate("shareOf", { name: file?.name ?? "" })}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <FormControl fullWidth>
            <InputLabel>{strings.expiry}</InputLabel>
            <Select
              value={expiry}
              label={strings.expiry}
              onChange={(event) => setExpiry(event.target.value)}
            >
              <MenuItem value="never">{strings.apiNever}</MenuItem>
              <MenuItem value="24">{strings.apiExpiry1d}</MenuItem>
              <MenuItem value="168">{strings.apiExpiry7d}</MenuItem>
              <MenuItem value="720">{strings.apiExpiry30d}</MenuItem>
            </Select>
          </FormControl>
          <TextField
            fullWidth
            label={strings.extractCodeOptional}
            placeholder={strings.extractCodeHint}
            value={extractCode}
            onChange={(event) => setExtractCode(event.target.value.slice(0, 32))}
            inputProps={{ maxLength: 32 }}
          />
          <TextField
            label={strings.limitDownloads}
            value={limit}
            placeholder={zh ? "不限" : "Unlimited"}
            inputProps={{ inputMode: "numeric" }}
            onChange={(e) => {
              if (/^\d{0,7}$/.test(e.target.value) && Number(e.target.value) <= 1000000)
                setLimit(e.target.value);
            }}
          />
          <Button aria-expanded={preview} onClick={() => toggle(!preview)}>
            {preview
              ? zh
                ? "收起预览"
                : "Hide preview"
              : zh
                ? "预览收件人视图"
                : "Preview as recipient"}
          </Button>
          {preview && file && (
            <RecipientPreview
              key={file.key}
              file={file}
              locked={!!extractCode.trim()}
              hours={expiry}
              limit={Number(limit)}
            />
          )}
          <Button
            variant="contained"
            loading={loading}
            disabled={!file || revoking !== null}
            onClick={handleCreate}
          >
            {strings.createShareLink}
          </Button>

          {shares.length > 0 && (
            <Box>
              <Typography variant="subtitle2">{strings.existingShare}</Typography>
              <List>
                {shares.map((share) => {
                  const expiry = shareExpiryView(share.expiresAt);
                  return (
                    <ListItem
                      key={share.token}
                      alignItems="flex-start"
                      sx={{
                        display: "block",
                        px: 0,
                        py: 1.25,
                        borderBottom: "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      <ListItemText
                        primary={
                          <Stack
                            direction="row"
                            spacing={0.5}
                            sx={{
                              flexWrap: "wrap",
                              rowGap: 0.5,
                              alignItems: "center",
                            }}
                          >
                            <Chip
                              size="small"
                              color={expiry?.urgent ? "warning" : "default"}
                              label={expiry ? expiry.label : strings.shareNeverExpires}
                            />
                            {share.createdAt && (
                              <Tooltip title={formatDateTime(share.createdAt)} enterDelay={400}>
                                <Chip
                                  size="small"
                                  label={translate("shareCreatedAt", {
                                    time: formatRelativeDateTime(share.createdAt),
                                  })}
                                />
                              </Tooltip>
                            )}
                            {share.extractCode && (
                              <Chip
                                size="small"
                                variant="outlined"
                                label={`${strings.extractCode} ${share.extractCode}`}
                              />
                            )}
                          </Stack>
                        }
                        secondary={share.url}
                        secondaryTypographyProps={{
                          sx: { wordBreak: "break-all", pr: 0 },
                        }}
                      />
                      <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                        <ShareQrButton url={share.url} />
                        <Button
                          type="button"
                          size="small"
                          startIcon={<ContentCopyIcon />}
                          onClick={(event) => {
                            event.stopPropagation();
                            copy(share);
                          }}
                        >
                          {strings.copy}
                        </Button>
                        <Button
                          type="button"
                          size="small"
                          color="error"
                          loading={revoking === share.token}
                          disabled={loading || revoking !== null}
                          onClick={async (event) => {
                            event.stopPropagation();
                            event.preventDefault();
                            setRevoking(share.token);
                            try {
                              await revokeShare(share.token);
                              // The focused revoke button is about to disappear. Keep Escape in the dialog.
                              closeButton.current?.focus({ preventScroll: true });
                              setShares((prev) =>
                                prev.filter((item) => item.token !== share.token),
                              );
                              onNotify(translate("shareLinkRevoked"), "success");
                            } catch (error) {
                              onNotify(errorMessage(error), "error");
                              await refresh();
                            } finally {
                              setRevoking(null);
                            }
                          }}
                        >
                          {strings.revoke}
                        </Button>
                      </Stack>
                    </ListItem>
                  );
                })}
              </List>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button ref={closeButton} onClick={onClose}>{strings.close}</Button>
      </DialogActions>
    </Dialog>
  );
}

export default ShareDialog;

// This owner-side preview must never request a public token or its download URL.
function RecipientPreview({
  file,
  locked,
  hours,
  limit,
}: {
  file: FileItem;
  locked: boolean;
  hours: string;
  limit: number;
}) {
  const zh = getLang() === "zh";
  const [rows, setRows] = useState<FileItem[] | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (locked || !file.isDir) return;
    const controller = new AbortController();
    setRows(undefined);
    fetchPath(file.key.replace(/\/?$/, "/"), controller.signal).then(
      (items) => {
        if (!controller.signal.aborted)
          setRows(
            items
              .filter((f) => !["_$flaredrive$", ".", ".."].includes(f.name))
              .sort(
                (a, b) =>
                  Number(b.isDir) - Number(a.isDir) ||
                  a.name.localeCompare(b.name),
              ),
          );
      },
      () => {
        if (!controller.signal.aborted) setRows(null);
      },
    );
    return () => controller.abort();
  }, [file.key, file.isDir, locked, attempt]);
  return (
    <Box
      sx={{
        borderRadius: 3,
        bgcolor: "background.default",
        p: 2,
        overflowWrap: "anywhere",
      }}
      role="region"
      aria-label={zh ? "收件人视图" : "Recipient view"}
    >
      <Typography variant="caption" color="text.secondary">
        {zh ? "模拟预览 · 未生成链接" : "Simulation · No link created"}
      </Typography>
      <Typography variant="h6">
        {locked ? (zh ? "需要提取码" : "Access code required") : file.name}
      </Typography>
      {!locked &&
        file.isDir &&
        (rows === null ? (
          <Button onClick={() => retry((n) => n + 1)}>
            {zh ? "重新读取目录" : "Retry folder"}
          </Button>
        ) : !rows ? (
          "…"
        ) : (
          <Box sx={{ maxHeight: 180, overflow: "auto" }}>
            {rows.length
              ? rows.map((f) => (
                  <Typography key={f.key} variant="body2">
                    {f.name}
                    {f.isDir ? "/" : ""}
                  </Typography>
                ))
              : zh
                ? "空文件夹"
                : "Empty folder"}
          </Box>
        ))}
      {!locked &&
        !limit &&
        !file.isDir &&
        file.contentType.startsWith("image/") &&
        (file.thumbnail ? (
          <AuthThumbnail
            digest={file.thumbnail}
            name={file.name}
            contentType={file.contentType}
            size={120}
          />
        ) : canLazyThumbnail(file) ? (
          <LazyThumbnail file={file} size={120} />
        ) : null)}
      {!locked && !file.isDir && (
        <Typography variant="body2">
          {limit ? (zh ? "仅供下载" : "Download only") : file.contentType}
        </Typography>
      )}
      <Typography variant="caption">
        {hours === "never"
          ? strings.shareNeverExpires
          : hours + (zh ? " 小时" : " h")}
        {limit ? " · " + strings.limitDownloads + " " + limit : ""}
      </Typography>
    </Box>
  );
}
