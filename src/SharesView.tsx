/* eslint-disable react-hooks/exhaustive-deps */
import { useEffect, useState } from "react";
import { strings, translate } from "./app/strings";
import {
  Box,
  Button,
  Chip,
  Checkbox,
  List,
  ListItem,
  ListItemText,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import LinkOffIcon from "@mui/icons-material/LinkOff";

import CollectLinksSection from "./CollectLinksSection";
import EmptyState from "./EmptyState";
import ShareOptions, { updateShare } from "./ShareOptions";
import ShareQrButton from "./ShareQrButton";
import { formatShareClipboard, listShares, revokeShare, shareExpiryView } from "./app/share";
import { NotifyFn } from "./app/notify";
import { ShareInfo } from "./app/types";
import { errorMessage, formatDateTime, formatRelativeDateTime } from "./app/utils";

function SharesView({ onNotify, onGoFiles }: { onNotify: NotifyFn; onGoFiles?: () => void }) {
  const [shares, setShares] = useState<ShareInfo[]>([]);
  const [editing, setEditing] = useState<ShareInfo | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [renewing, setRenewing] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      setShares(await listShares());
    } catch (error) {
      onNotify(errorMessage(error), "error");
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
  }, []);

  const copy = async (share: ShareInfo) => {
    try {
      await navigator.clipboard.writeText(formatShareClipboard(share));
      onNotify(translate("linkCopied"), "success");
    } catch {
      onNotify(translate("copyFailed2"), "error");
    }
  };

  if (loading) {
    return (
      <Box sx={{ px: 2, py: 2 }}>
        {Array.from({ length: 4 }).map((_, index) => (
          <Box key={index} sx={{ py: 1.25 }}>
            <Skeleton variant="text" width="40%" height={28} />
            <Skeleton variant="text" width="80%" />
          </Box>
        ))}
      </Box>
    );
  }

  return (
    <>
      <Box sx={{ padding: 2 }}>
        <Typography variant="h6">{strings.shares}</Typography>
        {selected.length > 0 && (
          <Button
            loading={renewing}
            onClick={async () => {
              if (!window.confirm(strings.renewHint)) return;
              setRenewing(true);
              try {
                for (const token of selected) await updateShare(token, { extendDays: 7 });
              } catch {
                onNotify(strings.shareUpdateFailed, "error");
              } finally {
                setRenewing(false);
                setSelected([]);
                await load();
              }
            }}
          >
            {strings.renewLinks} ({selected.length})
          </Button>
        )}
        {editing && (
          <ShareOptions
            share={editing}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              void load();
            }}
            onError={() => onNotify(strings.shareUpdateFailed, "error")}
          />
        )}
      </Box>
      {shares.length === 0 ? (
        <EmptyState
          variant="shares"
          icon={<LinkOffIcon />}
          title={strings.emptyShares}
          description={strings.emptySharesHint}
          actions={
            onGoFiles ? (
              <Button variant="contained" onClick={onGoFiles}>
                {strings.goToFiles}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <List>
          {shares.map((share) => {
            const expiry = shareExpiryView(share.expiresAt);
            return (
              <ListItem
                key={share.token}
                sx={{
                  alignItems: "flex-start",
                  flexDirection: "column",
                  width: "auto",
                  "&.MuiListItem-root": { pr: 2 },
                  "& .MuiListItemSecondaryAction-root": {
                    position: "static",
                    transform: "none",
                  },
                  "& .MuiListItemText-root": { maxWidth: "100%", overflowWrap: "anywhere" },
                  mx: { xs: 1.5, sm: 2 },
                  mb: 1,
                  py: 1.5,
                  borderRadius: "14px",
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundColor: "background.paper",
                }}
                secondaryAction={
                  <Stack direction="row" spacing={0.5}>
                    <ShareQrButton url={share.url} />
                    <Button
                      size="small"
                      startIcon={<ContentCopyIcon />}
                      onClick={() => copy(share)}
                    >
                      {strings.copy}
                    </Button>
                    <Button
                      size="small"
                      color="error"
                      startIcon={<DeleteIcon />}
                      onClick={async () => {
                        const token = share.token;
                        setSelected((old) => old.filter((t) => t !== token));
                        setShares((prev) => prev.filter((item) => item.token !== token));
                        try {
                          await revokeShare(token);
                          onNotify(translate("shareLinkRevoked"), "success");
                        } catch (error) {
                          onNotify(errorMessage(error), "error");
                          await load();
                        }
                      }}
                    >
                      {strings.revoke}
                    </Button>
                  </Stack>
                }
              >
                <ListItemText
                  primary={share.name}
                  primaryTypographyProps={{ fontWeight: 600 }}
                  secondaryTypographyProps={{ component: "div" }}
                  secondary={
                    <>
                      <Stack direction="row" alignItems="center" flexWrap="wrap">
                        {share.expiresAt && (
                          <Checkbox
                            disabled={renewing}
                            inputProps={{
                              "aria-label": strings.renewLinks + " " + share.name,
                            }}
                            checked={selected.includes(share.token)}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked
                                  ? [...selected, share.token]
                                  : selected.filter((t) => t !== share.token)
                              )
                            }
                          />
                        )}
                        <Button size="small" onClick={() => setEditing(share)}>
                          {strings.linkOptions}
                        </Button>
                        {share.track && (
                          <Typography variant="caption">
                            {strings.visitCount} {share.views} · {strings.download}{" "}
                            {share.downloads}
                            {share.limit ? "/" + share.limit : ""}
                          </Typography>
                        )}
                      </Stack>
                      {share.track && share.trend && (
                        <details>
                          <summary>{strings.workspaceTrend}</summary>
                          {share.trend.map((day) => (
                            <Typography key={day.date} component="div" variant="caption">
                              {day.date} · {strings.visitCount} {day.views} · {strings.download}{" "}
                              {day.downloads}
                            </Typography>
                          ))}
                        </details>
                      )}
                      <Typography
                        component="span"
                        variant="body2"
                        sx={{ display: "block", wordBreak: "break-all" }}
                      >
                        {share.url}
                      </Typography>
                      <Stack
                        direction="row"
                        spacing={0.5}
                        sx={{ mt: 0.75, flexWrap: "wrap", rowGap: 0.5 }}
                      >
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
                        <Chip
                          size="small"
                          color={expiry?.urgent ? "warning" : "default"}
                          label={expiry ? expiry.label : strings.shareNeverExpires}
                        />
                        {share.extractCode && (
                          <Chip
                            size="small"
                            variant="outlined"
                            label={translate("extractCodeLabel", { code: share.extractCode })}
                          />
                        )}
                      </Stack>
                    </>
                  }
                />
              </ListItem>
            );
          })}
        </List>
      )}
      <CollectLinksSection onNotify={onNotify} />
    </>
  );
}

export default SharesView;
