import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  IconButton,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  List,
  ListItem,
  ListItemText,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  ContentCopy as ContentCopyIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Image as ImageIcon,
  Refresh as RefreshIcon,
} from "@mui/icons-material";

import ImageReview from "./ImageReview";
import ImageTools from "./ImageTools";
import { processPhoto, original } from "./app/imageTools";
import ConfirmDialog from "./ConfirmDialog";
import EmptyState from "./EmptyState";
import { useFeatures } from "./app/features";
import { authFetch } from "./app/auth";
import { HostedImage, deleteImage, listImages, renameImage, uploadImage } from "./app/images";
import { isTypingTarget } from "./app/interaction";
import { NotifyFn } from "./app/notify";
import { usePersistedState } from "./app/prefs";
import {
  collectClipboardFiles,
  isPasteImageFile,
  namePastedFile,
  uploadPastedImagesToHost,
} from "./app/pasteImageHost";
import { getLocale, strings, translate } from "./app/strings";
import { errorMessage, humanReadableSize } from "./app/utils";

type PublishedSubscription = { token: string; name: string; description: string; imageIds: string[]; url: string };
const SUBSCRIPTIONS_KEY = "davflare.imageHost.publishedSubscriptions.v1";

function ImagesView({
  onNotify,
  onGoFiles,
}: {
  onNotify: NotifyFn;
  onGoFiles?: () => void;
}) {
  const { sitesHost, flags } = useFeatures();
  const [options, setOptions] = useState(original);
  const [images, setImages] = useState<HostedImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [dropActive, setDropActive] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<HostedImage | null>(null);
  const [pendingRename, setPendingRename] = useState<HostedImage | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [subscriptions, setSubscriptions] = usePersistedState<PublishedSubscription[]>(SUBSCRIPTIONS_KEY, []);
  const [subscriptionName, setSubscriptionName] = useState("");
  const [subscriptionDescription, setSubscriptionDescription] = useState("");
  const [selectedImageIds, setSelectedImageIds] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [subscriptionDialogOpen, setSubscriptionDialogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await listImages();
      setImages(data.images);
    } catch (error) {
      onNotify(errorMessage(error), "error");
    }
  }, [onNotify]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const pasted = collectClipboardFiles(event.clipboardData?.items);
      if (!pasted.length) return;
      event.preventDefault();
      const images = pasted.map(namePastedFile).filter(isPasteImageFile);
      if (!images.length) {
        onNotify(strings.notAnImage, "error");
        return;
      }
      if (options.format !== "original") {
        void uploadFiles(images);
        return;
      }
      void uploadPastedImagesToHost({
        files: images,
        onNotify,
        onUploaded: (created) => {
          setImages((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
        },
      });
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [onNotify, options]);

  const uploadFiles = async (files: File[]) => {
    const imagesOnly = files.filter(isPasteImageFile);
    if (imagesOnly.length === 0) {
      onNotify(strings.notAnImage, "error");
      return;
    }
    if (imagesOnly.length < files.length) {
      onNotify(strings.notAnImage, "error");
    }
    for (const file of imagesOnly) {
      try {
        const created = await uploadImage(await processPhoto(file, options));
        setImages((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
        onNotify(translate("uploadedToast", { name: created.name }), "success");
      } catch (error) {
        onNotify(errorMessage(error), "error");
      }
    }
  };

  const copy = async (text: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(ok, "success");
    } catch {
      onNotify(strings.copyFailed2, "error");
    }
  };

  const publishSubscription = async () => {
    const name = subscriptionName.trim();
    if (!name || selectedImageIds.length === 0) return;
    setPublishing(true);
    try {
      const existing = subscriptions[0];
      const token = existing?.token || crypto.randomUUID().replace(/-/g, "");
      const response = await authFetch("/api/image-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, name, description: subscriptionDescription.trim(), imageIds: selectedImageIds }),
      });
      if (!response.ok) throw new Error((await response.text()) || strings.imageSubscriptionFailed);
      const result = await response.json() as { token: string; url: string };
      const record = { token: result.token || token, name, description: subscriptionDescription.trim(), imageIds: selectedImageIds, url: result.url };
      setSubscriptions([record]);
      await copy(result.url, strings.imageSubscriptionCopied);
      onNotify(strings.imageSubscriptionPublished, "success");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : strings.imageSubscriptionFailed, "error");
    } finally {
      setPublishing(false);
    }
  };

  const disableSubscription = async () => {
    try {
      const response = await authFetch("/api/image-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disable" }),
      });
      if (!response.ok) throw new Error((await response.text()) || strings.imageSubscriptionFailed);
      setSubscriptions([]);
      onNotify(strings.imageSubscriptionRemoved, "success");
    } catch (error) {
      onNotify(errorMessage(error), "error");
    }
  };

  const handleRename = async () => {
    if (!pendingRename) return;
    try {
      const updated = await renameImage(pendingRename.id, renameValue);
      setImages((current) => current.map((image) => image.id === updated.id ? { ...image, ...updated } : image));
      setPendingRename(null);
      onNotify(strings.imageRenamed, "success");
    } catch (error) {
      onNotify(errorMessage(error), "error");
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    try {
      await deleteImage(target.id);
      setImages((prev) => prev.filter((item) => item.id !== target.id));
      onNotify(strings.imageDeleted, "success");
    } catch (error) {
      onNotify(errorMessage(error), "error");
    } finally {
      setPendingDelete(null);
    }
  };

  const duplicateIds = new Set<string>();
  const seen = new Map<string, string>();
  for (const image of images) {
    if (!image.etag) continue;
    const previous = seen.get(image.etag);
    if (previous) {
      duplicateIds.add(previous);
      duplicateIds.add(image.id);
    }
    seen.set(image.etag, image.id);
  }
  if (!flags.imageHost) return null;

  if (loading) {
    return (
      <Box sx={{ px: 2, py: 2 }}>
        {Array.from({ length: 3 }).map((_, index) => (
          <Box key={index} sx={{ py: 1.25 }}>
            <Skeleton variant="text" width="30%" height={28} />
            <Skeleton variant="text" width="70%" />
          </Box>
        ))}
      </Box>
    );
  }

  return (
    <Box
      onDragEnter={(event) => {
        if (
          event.dataTransfer?.types &&
          Array.from(event.dataTransfer.types).includes("Files")
        ) {
          event.preventDefault();
          setDropActive(true);
        }
      }}
      onDragOver={(event) => {
        if (
          event.dataTransfer?.types &&
          Array.from(event.dataTransfer.types).includes("Files")
        ) {
          event.preventDefault();
          setDropActive(true);
        }
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDropActive(false);
        const files = Array.from(event.dataTransfer?.files || []);
        if (files.length) void uploadFiles(files);
      }}
      sx={{ position: "relative", minHeight: 280 }}
    >
      <Box sx={{ px: 2, py: 2 }}>
        <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
          <Typography variant="h6">{strings.imagesTitle}</Typography>
          <IconButton size="small" onClick={() => load()} aria-label={strings.refresh}>
            <RefreshIcon fontSize="small" />
          </IconButton>
          <Button
            size="small"
            variant="contained"
            onClick={() => fileInputRef.current?.click()}
          >
            {strings.uploadImages}
          </Button>
          <Button size="small" variant="outlined" onClick={() => setSubscriptionDialogOpen(true)}>
            {strings.imageSubscriptionTitle}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files || []);
              event.target.value = "";
              if (files.length) void uploadFiles(files);
            }}
          />
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {strings.imagesHint}
        </Typography>
        <ImageTools images={images} options={options} change={setOptions} notify={onNotify} />
        <ImageReview images={images} reload={load} />
      </Box>
      {!sitesHost && (
        <Alert severity="warning" sx={{ mx: 2, mb: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {strings.imagesHostMissing}
          </Typography>
          <Typography variant="body2">{strings.imagesHostMissingHint}</Typography>
        </Alert>
      )}
      {images.length === 0 ? (
        <EmptyState
          variant="folder"
          icon={<ImageIcon />}
          title={strings.emptyImages}
          description={strings.emptyImagesHint}
          actions={
            onGoFiles ? (
              <Button variant="contained" onClick={onGoFiles}>
                {strings.goToFiles}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <List sx={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(min(100%,295px),1fr))",gap:1.5,px:2}}>
          {images.map((image) => (
            <ListItem
              key={image.id}
              sx={{
                minWidth:0,
                flexDirection:"column",
                alignItems:"stretch",
                "&.MuiListItem-root":{pr:2},
                "& .MuiListItemSecondaryAction-root":{position:"static",transform:"none",alignSelf:"flex-end"},
                "& .MuiListItemText-root":{minWidth:0,overflowWrap:"anywhere"},
                py: 1.5,
                borderRadius: "14px",
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: "background.paper",
              }}
              secondaryAction={
                <Stack direction="row" spacing={0.5}>
                  <Tooltip title={strings.copyImageUrl}>
                    <span>
                      <IconButton
                        size="small"
                        disabled={!image.url}
                        aria-label={strings.copyImageUrl}
                        onClick={() => image.url && copy(image.url, strings.imageUrlCopied)}
                      >
                        <ContentCopyIcon fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title={strings.copyImageMarkdown}>
                    <span>
                      <IconButton
                        size="small"
                        disabled={!image.markdown}
                        aria-label={strings.copyImageMarkdown}
                        onClick={() =>
                          image.markdown && copy(image.markdown, strings.imageMarkdownCopied)
                        }
                      >
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          MD
                        </Typography>
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title={strings.renameImage}>
                    <IconButton size="small" aria-label={strings.renameImage} onClick={() => { setPendingRename(image); setRenameValue(image.name); }}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={strings.deleteImage}>
                    <IconButton
                      size="small"
                      aria-label={strings.deleteImage}
                      onClick={() => setPendingDelete(image)}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Stack>
              }
            >
              {image.url && (
                <Box component="a" href={image.url} target="_blank" rel="noopener noreferrer" aria-label={image.name}
                  sx={{display:"block",height:180,bgcolor:"action.hover",borderRadius:"10px",overflow:"hidden",
                    "&:focus-visible":{outline:"2px solid",outlineColor:"primary.main",outlineOffset:2}}}>
                  <img src={image.url} loading="lazy" decoding="async" alt="" referrerPolicy="no-referrer"
                    style={{width:"100%",height:"100%",objectFit:"contain"}}/>
                </Box>
              )}
              <ListItemText
                primary={image.name}
                secondary={[
                  image.url || strings.imagesHostMissing,
                  image.contentType,
                  image.etag && duplicateIds.has(image.id) ? strings.similarFiles : "",
                  humanReadableSize(image.size),
                  new Date(image.uploaded).toLocaleString(getLocale()),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                primaryTypographyProps={{ noWrap: true, title: image.name }}
                secondaryTypographyProps={{ sx: { wordBreak: "break-all" } }}
              />
            </ListItem>
          ))}
        </List>
      )}
      {dropActive && (
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "action.selected",
            border: "2px dashed",
            borderColor: "primary.main",
            zIndex: 2,
            pointerEvents: "none",
          }}
        >
          <Typography variant="h6" color="primary.main">
            {strings.dropToUploadImage}
          </Typography>
        </Box>
      )}
      <Dialog open={subscriptionDialogOpen} onClose={() => setSubscriptionDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{strings.imageSubscriptionTitle}</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{strings.imageSubscriptionHint}</Typography>
          <Card variant="outlined">
            <CardContent>
              <Stack spacing={1.5}>
                <TextField size="small" label={strings.imageSubscriptionName} value={subscriptionName} onChange={(event) => setSubscriptionName(event.target.value)} />
                <TextField size="small" label={strings.imageSubscriptionDescription} value={subscriptionDescription} onChange={(event) => setSubscriptionDescription(event.target.value)} multiline minRows={2} />
                <Stack direction="row" alignItems="center" justifyContent="space-between">
                  <Typography variant="body2">{strings.imageSubscriptionSelectImages} ({selectedImageIds.length})</Typography>
                  <Button size="small" onClick={() => setSelectedImageIds(
                    images.length > 0 && images.every((image) => selectedImageIds.includes(image.id))
                      ? []
                      : images.map((image) => image.id)
                  )}>
                    {images.length > 0 && images.every((image) => selectedImageIds.includes(image.id))
                      ? strings.imageSubscriptionDeselectAll
                      : strings.imageSubscriptionSelectAll}
                  </Button>
                </Stack>
                {images.map((image) => (
                  <Box key={image.id} sx={{ display: "flex", alignItems: "center", gap: 1, p: 0.75, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                    <Checkbox size="small" checked={selectedImageIds.includes(image.id)} aria-label={`${strings.imageSubscriptionSelectImages}: ${image.name}`}
                      onChange={(event) => setSelectedImageIds((current) => event.target.checked ? [...new Set([...current, image.id])] : current.filter((id) => id !== image.id))} />
                    {image.url && <Box component="img" src={image.url} alt="" loading="lazy" sx={{ width: 40, height: 40, objectFit: "cover", borderRadius: 1 }} />}
                    <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>{image.name}</Typography>
                  </Box>
                ))}
                <Button variant="contained" disabled={publishing || !subscriptionName.trim() || selectedImageIds.length === 0} onClick={() => void publishSubscription()}>
                  {publishing ? strings.imageSubscriptionPublishing : strings.imageSubscriptionPublish}
                </Button>
              </Stack>
            </CardContent>
          </Card>
          {subscriptions.length > 0 && <Stack spacing={1} sx={{ mt: 2 }}>
            {subscriptions.map((subscription) => <Box key={subscription.token} sx={{ p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
              <Typography variant="subtitle2">{subscription.name}</Typography>
              <Typography variant="body2" color="text.secondary">{subscription.description}</Typography>
              <Stack direction="row" alignItems="center" spacing={0.5}>
                <Typography variant="caption" sx={{ flex: 1, overflowWrap: "anywhere" }}>{subscription.url}</Typography>
                <IconButton size="small" aria-label={strings.copyImageUrl} onClick={() => void copy(subscription.url, strings.imageUrlCopied)}><ContentCopyIcon fontSize="small" /></IconButton>
                <IconButton size="small" aria-label={strings.imageSubscriptionRemove} onClick={() => void disableSubscription()}><DeleteIcon fontSize="small" /></IconButton>
              </Stack>
            </Box>)}
          </Stack>}
        </DialogContent>
        <DialogActions><Button onClick={() => setSubscriptionDialogOpen(false)}>{strings.close}</Button></DialogActions>
      </Dialog>
      <Dialog open={Boolean(pendingRename)} onClose={() => setPendingRename(null)} fullWidth maxWidth="xs">
        <DialogTitle>{strings.renameImage}</DialogTitle>
        <DialogContent>
          <TextField autoFocus fullWidth margin="dense" label={strings.imageName} value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingRename(null)}>{strings.cancel}</Button>
          <Button variant="contained" disabled={!renameValue.trim()} onClick={() => void handleRename()}>{strings.save}</Button>
        </DialogActions>
      </Dialog>
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={strings.deleteImage}
        message={strings.deleteImageConfirm}
        confirmText={strings.deleteImage}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleDelete}
      />
    </Box>
  );
}

export default ImagesView;
