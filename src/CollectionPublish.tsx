import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { type Collection } from "../shared/collections";
import { label as t, previewShare, mutate } from "./app/collections";
import { formatListingSize } from "./app/utils";
import { cancel, Thumbnail } from "./CollectionControls";
import { Cover, galleryGrid } from "./CollectionGallery";
export default function ShareSelection({
  doc,
  close,
  reload,
}: {
  doc: Collection;
  close: () => void;
  reload: () => void;
}) {
  const [name, set] = useState(doc.publication?.title ?? doc.title);
  const [mode, change] = useState(doc.publication?.mode ?? "snapshot");
  const [attribution, brand] = useState(doc.publication?.attribution ?? true);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [approved, approve] = useState(false);
  const [preview, show] = useState("");
  const [selected, pick] = useState<string[]>(
    doc.publication?.items
      .filter(
        (i) =>
          doc.items.some((m) => m.id === i.id && m.identity === i.identity) &&
          !doc.unavailable?.includes(i.id),
      )
      .map((i) => i.id) ?? [],
  );
  const visible = doc.items.filter((x) => selected.includes(x.id));
  const gallery = visible.some((x) => x.image);
  const needsReview = visible.some((m) => m.url && /[?#]/.test(m.url));
  async function check() {
    approve(false);
    wait(true);
    fail("");
    try {
      const result = await previewShare(doc, {
        mode,
        selection: selected,
        title: name,
        attribution,
      });
      if (
        result.items.length !== visible.length ||
        result.items.some(
          (m, i) =>
            m.id !== visible[i].id ||
            m.title !== visible[i].title ||
            m.url !== visible[i].url ||
            m.version !== visible[i].version,
        )
      ) {
        throw Error(
          t(
            "原件已更新，请刷新集合后核对。",
            "Sources changed. Refresh this collection.",
          ),
        );
      }
      show(result.review);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function publish() {
    wait(true);
    try {
      await mutate(
        doc,
        {
          action: "publish",
          review: preview,
          mode,
          selection: selected,
          title: name,
          attribution,
        },
        "POST",
        true,
      );
      reload();
      close();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog
      open
      fullWidth
      maxWidth={preview ? "md" : "sm"}
      onClose={busy ? undefined : close}
    >
      <DialogTitle>
        {preview
          ? t("访客预览", "Visitor preview")
          : t("选择分享内容", "Choose what to share")}
      </DialogTitle>
      <DialogContent>
        <Stack gap={1.5} pt={1}>
          {error && <Alert severity="error">{error}</Alert>}
          {preview ? (
            <>
              {gallery ? (
                <Cover name={name} count={visible.length} />
              ) : (
                <Typography variant="h5" sx={{ overflowWrap: "anywhere" }}>
                  {name}
                </Typography>
              )}
              <Box
                sx={
                  gallery
                    ? {
                        ...galleryGrid,
                        gridTemplateColumns: {
                          xs: "repeat(2,minmax(0,1fr))",
                          sm: "repeat(3,minmax(0,1fr))",
                        },
                      }
                    : { display: "grid", gap: 1.5 }
                }
              >
                {visible.map((x) => (
                  <Stack
                    key={x.id}
                    gap={gallery ? 0.5 : 1.5}
                    direction={gallery ? "column" : "row"}
                    sx={{ minWidth: 0, overflowWrap: "anywhere" }}
                  >
                    <Thumbnail item={x} wide={gallery} />
                    <Box minWidth={0}>
                      <Typography variant="body2" fontWeight={600}>
                        {x.title}
                      </Typography>
                      {x.url && (
                        <Typography variant="caption" color="text.secondary">
                          {x.url}
                        </Typography>
                      )}
                    </Box>
                  </Stack>
                ))}
              </Box>
              {mode === "snapshot" && (
                <Typography variant="body2">
                  {t("独立副本预计占用", "Estimated storage")} ·{" "}
                  {formatListingSize(
                    visible.reduce((s, m) => s + (m.size || 0), 0),
                  )}
                </Typography>
              )}
              {attribution && (
                <Typography variant="caption">
                  {t("由 Davflare 构建", "Made with Davflare")} ↗
                </Typography>
              )}
              <Alert severity="info">
                {t(
                  "确认后，任何持链接的人均可访问这",
                  "Anyone with the link will be able to access",
                )}{" "}
                {visible.length}{" "}
                {t(
                  "项。请检查链接中的私人参数。",
                  "items. Check for private URL parameters.",
                )}
              </Alert>
              {needsReview && (
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={approved}
                      onChange={(e) => approve(e.target.checked)}
                    />
                  }
                  label={t(
                    "已核对网址中的参数和片段，可以公开",
                    "I reviewed the URL parameters and fragments for public sharing",
                  )}
                />
              )}
            </>
          ) : (
            <>
              <TextField
                label={t("公开标题", "Public title")}
                disabled={busy}
                value={name}
                onChange={(e) => set(e.target.value)}
                inputProps={{ maxLength: 120 }}
              />
              <TextField
                label={t("更新方式", "Updates")}
                select
                disabled={busy}
                value={mode}
                onChange={(e) => change(e.target.value as typeof mode)}
              >
                <MenuItem value="snapshot">
                  {t("独立发布", "Independent snapshot")}
                </MenuItem>
                <MenuItem value="live">{t("实时同步", "Live sync")}</MenuItem>
              </TextField>
              <Typography variant="body2" color="text.secondary">
                {mode === "live"
                  ? t(
                      "仅同步选中原件的更新。身份无法确认时隐藏该项。",
                      "Only selected originals stay in sync. Unverified replacements are hidden.",
                    )
                  : t(
                      "保存独立副本，占用存储空间。删除原件不会撤回分享。",
                      "Copies use storage and remain available after deleting originals.",
                    )}
              </Typography>
              <Box>
                {doc.items.map((x) => (
                  <Box
                    key={x.id}
                    sx={{
                      display: "flex",
                      gap: 1,
                      alignItems: "center",
                      py: 0.5,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {!doc.unavailable?.includes(x.id) && <Thumbnail item={x} />}
                    <FormControlLabel
                      disabled={busy || doc.unavailable?.includes(x.id)}
                      control={
                        <Checkbox
                          checked={selected.includes(x.id)}
                          onChange={(e) =>
                            pick(
                              e.target.checked
                                ? [...selected, x.id]
                                : selected.filter((id) => id !== x.id),
                            )
                          }
                        />
                      }
                      label={x.title}
                    />
                  </Box>
                ))}
              </Box>
              <FormControlLabel
                control={
                  <Checkbox
                    disabled={busy}
                    checked={attribution}
                    onChange={(e) => brand(e.target.checked)}
                  />
                }
                label={t(
                  "显示 Davflare 项目链接",
                  "Show Davflare project link",
                )}
              />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => (preview ? show("") : close())}>
          {preview ? t("返回选择", "Back") : cancel()}
        </Button>
        <Button
          variant="contained"
          disabled={
            busy ||
            !selected.length ||
            !name.trim() ||
            Boolean(preview && needsReview && !approved)
          }
          onClick={() => (preview ? publish() : check())}
        >
          {preview ? t("确认发布", "Publish") : t("访客预览", "Preview")} ·{" "}
          {visible.length}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
