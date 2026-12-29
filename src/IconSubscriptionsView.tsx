import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  AddPhotoAlternate,
  ContentCopy,
  DeleteOutline,
  Download,
  Edit,
  ImportExport,
  LibraryAdd,
  LibraryAddCheck,
  Link as LinkIcon,
  Publish,
  Save,
  UploadFile,
} from "@mui/icons-material";
import { HostedImage, listImages, renameImage } from "./app/images";
import { authFetch } from "./app/auth";
import { strings, translate } from "./app/strings";
import { NotifyFn } from "./app/notify";
import { errorMessage } from "./app/utils";

import { parseIconDraft, type IconDraft, type IconLibrary } from "../shared/iconLibrary";

const empty: IconDraft = { name: "", description: "", icons: [] };
function withoutExtension(name: string) {
  return name.replace(/\.[^/.]+$/, "").trim() || name;
}
function draftOf({ name, description, icons }: IconDraft): IconDraft {
  return { name, description, icons };
}

function downloadJson(value: IconDraft) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = (value.name || "icon-library") + ".json";
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function IconSubscriptionsView({ onNotify }: { onNotify: NotifyFn }) {
  const [libraries, setLibraries] = useState<IconLibrary[]>([]);
  const [selected, setSelected] = useState("");
  const [images, setImages] = useState<HostedImage[]>([]);
  const [editor, setEditor] = useState<IconDraft>(empty);
  const [renameTarget, setRenameTarget] = useState<HostedImage | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importValue, setImportValue] = useState("");
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [linksOpen, setLinksOpen] = useState(false);
  const [linkToDelete, setLinkToDelete] = useState<IconLibrary | null>(null);
  const [deleteLibraryOpen, setDeleteLibraryOpen] = useState(false);
  const selectedLibrary = libraries.find((x) => x.id === selected);
  const links = libraries.filter((x): x is IconLibrary & { url: string } => Boolean(x.url));
  const dirty = !selectedLibrary || JSON.stringify(editor) !== JSON.stringify(draftOf(selectedLibrary));

  function selectLibrary(item?: IconLibrary) {
    setSelected(item?.id ?? "");
    setEditor(item ? draftOf(item) : empty);
    setSelectedImages([]);
    setConflict(false);
  }

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    authFetch("/api/icon-libraries")
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = (await response.json()) as { libraries: IconLibrary[] };
        if (ignore) return;
        setLibraries(result.libraries);
        selectLibrary(result.libraries.find((x) => x.id === selected) ?? result.libraries[0]);
        setLoadFailed(false);
      })
      .catch(() => {
        if (!ignore) setLoadFailed(true);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [refresh]);
  useEffect(() => {
    listImages()
      .then((data) => setImages(data.images))
      .catch((error) => onNotify(errorMessage(error), "error"));
  }, [onNotify]);

  async function mutate(
    path: string,
    method: "POST" | "DELETE",
    target: IconLibrary | undefined,
    draft: IconDraft | undefined,
    failure: string,
    success: string,
  ) {
    if (busy) return false;
    setBusy(true);
    try {
      const response = await authFetch("/api/" + path + (target ? "?id=" + target.id : ""), {
        method,
        headers: {
          ...(target ? { "If-Match": '"' + target.etag + '"' } : {}),
          ...(draft ? { "Content-Type": "application/json" } : {}),
        },
        body: draft ? JSON.stringify(draft) : undefined,
      });
      if (response.status === 412) {
        setConflict(true);
        setLinksOpen(false);
        return false;
      }
      if (!response.ok) {
        onNotify(response.status === 409 ? strings.iconSubscriptionsNameConflict : failure, "error");
        return false;
      }
      if (method === "DELETE" && path === "icon-libraries") {
        const remaining = libraries.filter((x) => x.id !== target?.id);
        setLibraries(remaining);
        selectLibrary(remaining[0]);
      } else {
        const { library } = (await response.json()) as { library: IconLibrary };
        setLibraries(
          target ? libraries.map((x) => (x.id === library.id ? library : x)) : [...libraries, library],
        );
        // Revoking another link must not replace the active draft.
        if (path === "icon-libraries") selectLibrary(library);
      }
      onNotify(success, "success");
      return true;
    } catch {
      onNotify(failure, "error");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!editor.name.trim()) return onNotify(strings.iconSubscriptionsEnterName, "error");
    void mutate(
      "icon-libraries",
      "POST",
      selectedLibrary,
      { ...editor, name: editor.name.trim() },
      strings.iconSubscriptionsSaveFailed,
      strings.iconSubscriptionsSaved,
    );
  }
  function addLibrary() {
    const base = strings.iconSubscriptionsDefaultName;
    const names = new Set(libraries.map((x) => x.name));
    let name = base;
    for (let n = 2; names.has(name); n++) name = base + " " + n;
    void mutate(
      "icon-libraries",
      "POST",
      undefined,
      { name, description: strings.iconSubscriptionsDefaultDescription, icons: [] },
      strings.iconSubscriptionsSaveFailed,
      strings.iconSubscriptionsSaved,
    );
  }
  function deleteLibrary() {
    if (selectedLibrary)
      void mutate(
        "icon-libraries",
        "DELETE",
        selectedLibrary,
        undefined,
        strings.iconSubscriptionsDeleteFailed,
        strings.iconSubscriptionsDeleted,
      );
  }
  function createLink() {
    if (selectedLibrary && !dirty)
      void mutate(
        "icon-subscriptions",
        "POST",
        selectedLibrary,
        undefined,
        strings.iconSubscriptionsUpdateFailed,
        strings.iconSubscriptionsUpdated,
      );
  }
  function deleteLink(link: IconLibrary) {
    void mutate(
      "icon-subscriptions",
      "DELETE",
      link,
      undefined,
      strings.iconSubscriptionsDeleteFailed,
      strings.iconSubscriptionsLinkDeleted,
    );
  }
  async function importLibrary() {
    let parsed: IconDraft | null;
    try {
      parsed = parseIconDraft(JSON.parse(importValue));
    } catch {
      parsed = null;
    }
    if (!parsed) return onNotify(strings.iconSubscriptionsInvalidJSON, "error");
    const draft = {
      ...parsed,
      icons: parsed.icons.map((icon) => ({ ...icon, name: withoutExtension(icon.name) })),
    };
    if (
      await mutate(
        "icon-libraries",
        "POST",
        undefined,
        draft,
        strings.iconSubscriptionsSaveFailed,
        strings.iconSubscriptionsImported,
      )
    ) {
      setImportOpen(false);
      setImportValue("");
    }
  }

  const included = (image: HostedImage) =>
    Boolean(image.url && editor.icons.some((icon) => icon.url === image.url));
  const available = images.filter((image) => image.url && !included(image));
  const addImages = (items: HostedImage[]) => {
    const additions = items.map((image) => ({ name: withoutExtension(image.name), url: image.url! }));
    setEditor((current) => ({ ...current, icons: [...current.icons, ...additions] }));
    setSelectedImages([]);
  };
  const toggleImage = (id: string) =>
    setSelectedImages((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  const rename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    try {
      const updated = await renameImage(renameTarget.id, withoutExtension(renameValue));
      setImages((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setRenameTarget(null);
      onNotify(strings.iconSubscriptionsRenamed, "success");
    } catch (error) {
      onNotify(errorMessage(error), "error");
    }
  };
  const copyText = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onNotify(message, "success");
    } catch {
      onNotify(strings.iconSubscriptionsCopyFailed, "error");
    }
  };
  const json = JSON.stringify(editor, null, 2);
  if (loading) return <Typography sx={{ p: 2 }}>{strings.loading}</Typography>;
  const retry = <Button onClick={() => setRefresh((x) => x + 1)}>{strings.refresh}</Button>;
  if (loadFailed)
    return (
      <Alert severity="error" action={retry}>
        {strings.iconSubscriptionsLoadFailed}
      </Alert>
    );
  return (
    <Box sx={{ p: 2, overflowY: "auto", flexGrow: 1 }}>
      {conflict && (
        <Alert severity="warning" action={retry}>
          {strings.iconSubscriptionsConflict}
        </Alert>
      )}
      <Box component="fieldset" disabled={busy} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
        >
          <Typography variant="h6">{strings.iconSubscriptionsTitle}</Typography>
          <Button variant="outlined" startIcon={<LibraryAdd />} onClick={addLibrary}>
            {strings.iconSubscriptionsNew}
          </Button>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
          {strings.iconSubscriptionsIntro}
        </Typography>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          alignItems={{ xs: "stretch", sm: "center" }}
          sx={{ mb: 2 }}
        >
          <Select
            size="small"
            value={selected}
            onChange={(event) => selectLibrary(libraries.find((item) => item.id === event.target.value))}
            disabled={busy}
            displayEmpty
            sx={{ width: { xs: "100%", sm: 320 } }}
          >
            {libraries.length === 0 && (
              <MenuItem value="">{strings.iconSubscriptionsEmptyLibraries}</MenuItem>
            )}
            {libraries.map((library) => (
              <MenuItem key={library.id} value={library.id}>
                {library.name}
              </MenuItem>
            ))}
          </Select>
          <Button variant="contained" startIcon={<Save />} disabled={conflict} onClick={save}>
            {strings.iconSubscriptionsSave}
          </Button>
          {selectedLibrary && (
            <Button
              variant="outlined"
              color="error"
              startIcon={<DeleteOutline />}
              disabled={conflict}
              onClick={() => setDeleteLibraryOpen(true)}
            >
              {strings.iconSubscriptionsDeleteLibrary}
            </Button>
          )}
        </Stack>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
          <Button
            variant="contained"
            startIcon={<Publish />}
            disabled={dirty || busy || conflict}
            onClick={() => void createLink()}
          >
            {selectedLibrary?.url ? strings.iconSubscriptionsUpdate : strings.iconSubscriptionsPublish}
          </Button>
          <Button variant="outlined" startIcon={<LinkIcon />} onClick={() => setLinksOpen(true)}>
            {strings.iconSubscriptionsManage}
          </Button>
          <Button variant="outlined" startIcon={<ImportExport />} onClick={() => setImportOpen(true)}>
            {strings.iconSubscriptionsImport}
          </Button>
          <Button variant="outlined" startIcon={<Download />} onClick={() => downloadJson(editor)}>
            {strings.iconSubscriptionsExport}
          </Button>
        </Stack>
        {selectedLibrary && dirty && (
          <Typography variant="body2" sx={{ mb: 1 }}>
            {strings.iconSubscriptionsSaveBeforePublish}
          </Typography>
        )}
        <Stack spacing={1.5} sx={{ maxWidth: 680, mb: 3 }}>
          <TextField
            label={strings.iconSubscriptionsName}
            value={editor.name}
            onChange={(event) => {
              setEditor({ ...editor, name: event.target.value });
            }}
          />
          <TextField
            label={strings.iconSubscriptionsDescription}
            value={editor.description}
            onChange={(event) => {
              setEditor({ ...editor, description: event.target.value });
            }}
            multiline
            minRows={2}
          />
        </Stack>
        <Divider sx={{ mb: 1 }} />
        <Stack
          direction={{ xs: "column", sm: "row" }}
          alignItems={{ xs: "stretch", sm: "center" }}
          justifyContent="space-between"
          spacing={0.5}
          flexWrap="wrap"
        >
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {strings.iconSubscriptionsImages}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <FormControlLabel
              control={
                <Checkbox
                  checked={
                    available.length > 0 && available.every((image) => selectedImages.includes(image.id))
                  }
                  indeterminate={
                    selectedImages.length > 0 &&
                    !available.every((image) => selectedImages.includes(image.id))
                  }
                  onChange={(event) =>
                    setSelectedImages(event.target.checked ? available.map((image) => image.id) : [])
                  }
                />
              }
              label={strings.iconSubscriptionsSelectAll}
            />
            <Button
              size="small"
              variant="contained"
              startIcon={<LibraryAddCheck />}
              disabled={selectedImages.length === 0}
              onClick={() => addImages(available.filter((x) => selectedImages.includes(x.id)))}
            >
              {strings.iconSubscriptionsAddSelected}
            </Button>
          </Stack>
        </Stack>
        {images.length === 0 && <Alert severity="info">{strings.iconSubscriptionsNoImages}</Alert>}
        <List
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 295px), 1fr))",
            gap: 1.5,
          }}
        >
          {images.map((image) => {
            const inLibrary = included(image);
            return (
              <ListItem
                key={image.id}
                divider
                sx={{
                  minWidth: 0,
                  flexDirection: "column",
                  alignItems: "stretch",
                  "&.MuiListItem-root": { pr: 2 },
                  "& .MuiListItemSecondaryAction-root": {
                    position: "static",
                    transform: "none",
                    alignSelf: "flex-end",
                  },
                  "& .MuiListItemText-root": { minWidth: 0, overflowWrap: "anywhere" },
                  py: 1.5,
                  borderRadius: "14px",
                  border: "1px solid",
                  borderColor: "divider",
                  bgcolor: "background.paper",
                }}
                secondaryAction={
                  <Stack direction="row" spacing={1}>
                    <Button
                      size="small"
                      color={inLibrary ? "error" : "primary"}
                      startIcon={inLibrary ? <DeleteOutline /> : <AddPhotoAlternate />}
                      disabled={!image.url}
                      onClick={() => {
                        if (inLibrary) {
                          setEditor((current) => ({
                            ...current,
                            icons: current.icons.filter((item) => item.url !== image.url),
                          }));
                        } else addImages([image]);
                      }}
                    >
                      {inLibrary ? strings.iconSubscriptionsRemove : strings.iconSubscriptionsAdd}
                    </Button>
                    <Button
                      size="small"
                      startIcon={<Edit />}
                      onClick={() => {
                        setRenameTarget(image);
                        setRenameValue(withoutExtension(image.name));
                      }}
                    >
                      {strings.rename}
                    </Button>
                  </Stack>
                }
              >
                {image.url && (
                  <Box
                    component="a"
                    href={image.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={image.name}
                    sx={{
                      display: "block",
                      height: 150,
                      bgcolor: "action.hover",
                      borderRadius: "10px",
                      overflow: "hidden",
                      "&:focus-visible": {
                        outline: "2px solid",
                        outlineColor: "primary.main",
                        outlineOffset: 2,
                      },
                    }}
                  >
                    <img
                      src={image.url}
                      loading="lazy"
                      decoding="async"
                      alt=""
                      referrerPolicy="no-referrer"
                      style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    />
                  </Box>
                )}
                <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0, mt: 0.75 }}>
                  <Checkbox
                    checked={selectedImages.includes(image.id)}
                    disabled={inLibrary || !image.url}
                    onChange={() => toggleImage(image.id)}
                    aria-label={`${strings.iconSubscriptionsSelectImage}: ${image.name}`}
                  />
                  <ListItemText
                    primary={image.name}
                    secondary={image.url || strings.iconSubscriptionsNoPublicUrl}
                    primaryTypographyProps={{ noWrap: true, title: image.name }}
                    secondaryTypographyProps={{ sx: { wordBreak: "break-all" } }}
                  />
                </Stack>
              </ListItem>
            );
          })}
        </List>

        <Typography variant="subtitle1" sx={{ fontWeight: 700, mt: 2 }}>
          {strings.iconSubscriptionsPreview}
        </Typography>
        <Box component="pre" sx={{ p: 1.5, overflow: "auto", bgcolor: "action.hover", borderRadius: 1 }}>
          {json}
        </Box>
      </Box>
      <Dialog open={deleteLibraryOpen} onClose={() => setDeleteLibraryOpen(false)}>
        <DialogTitle>{strings.iconSubscriptionsDeleteTitle}</DialogTitle>
        <DialogContent>
          <Typography>
            {translate("iconSubscriptionsDeleteConfirm", { name: selectedLibrary?.name ?? "" })}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteLibraryOpen(false)}>{strings.cancel}</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              setDeleteLibraryOpen(false);
              void deleteLibrary();
            }}
          >
            {strings.iconSubscriptionsDeleteLibrary}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={linksOpen} onClose={() => setLinksOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{strings.iconSubscriptionsManage}</DialogTitle>
        <DialogContent dividers>
          {links.length > 0 ? (
            <List>
              {links.map((link) => (
                <ListItem
                  key={link.id}
                  divider
                  sx={{
                    display: "flex",
                    flexDirection: { xs: "column", sm: "row" },
                    alignItems: { xs: "stretch", sm: "center" },
                    gap: 1,
                    minWidth: 0,
                  }}
                >
                  <ListItemText
                    sx={{ minWidth: 0, overflowWrap: "anywhere" }}
                    primary={link.name}
                    secondary={link.url}
                    secondaryTypographyProps={{ sx: { overflowWrap: "anywhere" } }}
                  />
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignSelf: { xs: "flex-end", sm: "center" }, flexShrink: 0 }}
                  >
                    <Button
                      size="small"
                      startIcon={<ContentCopy />}
                      onClick={() => void copyText(link.url, strings.iconSubscriptionsCopied)}
                    >
                      {strings.copy}
                    </Button>
                    <Button
                      size="small"
                      color="error"
                      startIcon={<DeleteOutline />}
                      disabled={busy}
                      onClick={() => setLinkToDelete(link)}
                    >
                      {strings.delete}
                    </Button>
                  </Stack>
                </ListItem>
              ))}
            </List>
          ) : (
            <Typography color="text.secondary">{strings.iconSubscriptionsNoLinks}</Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLinksOpen(false)}>{strings.close}</Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={Boolean(linkToDelete)}
        onClose={() => setLinkToDelete(null)}
        aria-labelledby="delete-subscription-link-title"
        aria-describedby="delete-subscription-link-description"
      >
        <DialogTitle id="delete-subscription-link-title">
          {strings.iconSubscriptionsDeleteLinkTitle}
        </DialogTitle>
        <DialogContent>
          <Typography id="delete-subscription-link-description">
            {translate("iconSubscriptionsDeleteLinkBody", { name: linkToDelete?.name ?? "" })}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLinkToDelete(null)} autoFocus>
            {strings.cancel}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              if (!linkToDelete) return;
              void deleteLink(linkToDelete);
              setLinkToDelete(null);
            }}
          >
            {strings.iconSubscriptionsDeleteLink}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={Boolean(renameTarget)} onClose={() => setRenameTarget(null)}>
        <DialogTitle>{strings.iconSubscriptionsRenameTitle}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            label={strings.iconSubscriptionsImageName}
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRenameTarget(null)}>{strings.cancel}</Button>
          <Button variant="contained" onClick={() => void rename()}>
            {strings.save}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={importOpen} onClose={() => !busy && setImportOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{strings.iconSubscriptionsImportTitle}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={10}
            value={importValue}
            onChange={(event) => setImportValue(event.target.value)}
            placeholder={JSON.stringify(
              {
                name: strings.iconSubscriptionsDefaultName,
                description: strings.iconSubscriptionsDefaultDescription,
                icons: [],
              },
              null,
              2,
            )}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setImportOpen(false)}>
            {strings.cancel}
          </Button>
          <Button variant="contained" disabled={busy} onClick={importLibrary} startIcon={<UploadFile />}>
            {strings.iconSubscriptionsImportAction}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
