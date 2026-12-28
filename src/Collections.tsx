import { getLocale, strings } from "./app/strings";
import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  Add,
  ArrowBack,
  ArrowDownward,
  ArrowUpward,
  Check,
  Close,
  ContentCopy,
  DeleteOutline,
  EditOutlined,
  GridViewOutlined,
  ViewListOutlined,
  OpenInNew,
  PushPin,
  PushPinOutlined,
  Refresh,
  ShareOutlined,
} from "@mui/icons-material";
import { type Collection } from "../shared/collections";
import {
  linkOf,
  mutate,
  readCollection,
  request,
  useCollections,
} from "./app/collections";
import { formatListingSize } from "./app/utils";
import {
  type Go,
  title,
  cancel,
  apply,
  refreshing,
  panel,
  row,
  grid,
  Tile,
  Thumbnail,
  Action,
} from "./CollectionControls";
import { river } from "../shared/collectionArt.mjs";
import { Cover, Viewer, galleryGrid } from "./CollectionGallery";
import ShareSelection from "./CollectionPublish";
export default function Collections({
  id,
  go,
  openFile,
  openBooks,
}: {
  id?: string;
  go: Go;
  openFile: (key: string) => void;
  openBooks?: () => void;
}) {
  const { items, error, busy, refresh } = useCollections(!id);
  const [doc, setDoc] = useState<Collection>();
  const [query, search] = useState("");
  const [name, setName] = useState("");
  const [editing, edit] = useState(false);
  const [sharing, share] = useState(false);
  const [reloadKey, update] = useState(0);
  const [problem, fail] = useState("");
  const [working, wait] = useState(false);
  const [copied, copy] = useState(false);
  const [gallery, layout] = useState(true);
  const [viewing, view] = useState("");
  const [kind, filter] = useState("all");
  const [cleaned, report] = useState<number>();
  async function cleanup() {
    if (
      !confirm(
        strings.collectionsRemoveUnusedCopiesOlderThan24,
      )
    )
      return;
    wait(true);
    fail("");
    report(undefined);
    try {
      let cursor: string | null = "",
        total = 0;
      do {
        const page: { removed: number; cursor: string | null } = await request(
          "/api/collection-shares?cursor=" + encodeURIComponent(cursor),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "cleanup" }),
          },
        );
        total += page.removed;
        cursor = page.cursor;
      } while (cursor !== null);
      report(total);
    } catch (err) {
      fail((err as Error).message);
    } finally {
      wait(false);
    }
  }
  function reload() {
    fail("");
    refresh();
    update((v) => v + 1);
  }
  useEffect(() => {
    if (!id) return;
    let active = true;
    window.addEventListener("davflare-library-change", reload);
    readCollection(id)
      .then((result) => {
        if (active) setDoc(result);
      })
      .catch((err) => {
        if (active) fail(err.message);
      });
    return () => {
      active = false;
      window.removeEventListener("davflare-library-change", reload);
    };
  }, [id, reloadKey]);
  async function save(body: object, remove = false, unpublish = false) {
    if (working) return;
    wait(true);
    fail("");
    try {
      const saved = await mutate(
        doc ?? null,
        body,
        remove ? "DELETE" : doc ? "PATCH" : "POST",
        unpublish,
      );
      edit(false);
      if (!id || saved.deleted)
        go({ kind: "collections", id: saved.deleted ? undefined : saved.id });
      else {
        setDoc(saved);
        reload();
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const matches = (v: string) =>
    v.toLowerCase().includes(query.trim().toLowerCase());
  const found = items.filter((i) => matches(i.title));
  const visible =
    doc?.items.filter(
      (m) =>
        matches(m.title + " " + (m.url ?? "")) &&
        (kind === "all" ||
          m.kind === kind ||
          (kind === "image" && m.image) ||
          (kind === "document" && m.kind === "file" && !m.image)),
    ) ?? [];
  const pub = doc?.publication;
  const photos =
    doc?.items.filter((m) => m.image && !doc.unavailable?.includes(m.id)) ?? [];
  const bookmarks = doc?.items.filter((m) => m.kind === "bookmark").length ?? 0;
  const hidden =
    pub?.mode === "live"
      ? pub.items.filter((x) => doc?.unavailable?.includes(x.id)).length
      : 0;
  const create = strings.collectionControlsNewCollection;
  const rename = strings.renameTitle;
  return (
    <Box id="main-content" sx={{ flex: 1, overflowY: "auto", pb: 12 }}>
      <Box sx={{ maxWidth: 1120, mx: "auto", p: { xs: 2, md: 4 } }}>
        <Stack {...row} mb={2}>
          {id && (
            <Action
              label={title()}
              click={() => go({ kind: "collections" })}
              icon={<ArrowBack />}
            />
          )}
          <Typography
            variant="h5"
            fontWeight={750}
            sx={{ flex: 1, minWidth: 100, overflowWrap: "anywhere" }}
          >
            {id && gallery
              ? strings.collectionsCollectionDetails
              : (doc?.title ?? title())}
          </Typography>
          <Action label={refreshing()} click={reload} icon={<Refresh />} />
          {!id && !!items.length && (
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => edit(true)}
            >
              {create}
            </Button>
          )}
          {doc && (
            <>
              <Action
                label={rename}
                icon={<EditOutlined />}
                click={() => {
                  setName(doc.title);
                  edit(true);
                }}
              />
              <Action
                disabled={working}
                label={doc.pinned ? strings.collectionsUnpin : strings.collectionsPin}
                icon={
                  doc.pinned ? <PushPin color="primary" /> : <PushPinOutlined />
                }
                click={() => save({ pinned: !doc.pinned })}
              />
              <Action
                disabled={working || !!pub}
                label={
                  pub
                    ? strings.collectionsRevokeBeforeDeleting
                    : strings.collectionsDeleteCollection
                }
                icon={<DeleteOutline />}
                click={() =>
                  confirm(
                    strings.collectionsDeleteCollectionOriginalsWillBeKept,
                  ) && save({}, true)
                }
              />
              <Button
                variant="contained"
                startIcon={<ShareOutlined />}
                sx={{ ml: "auto" }}
                disabled={working || !doc.items.length}
                onClick={() => share(true)}
              >
                {pub
                  ? strings.collectionsUpdateShare
                  : strings.collectionsShareSelection}
              </Button>
            </>
          )}
        </Stack>
        {(busy || working || (!!id && !doc && !problem)) && <LinearProgress />}
        {(error || problem) && (
          <Alert
            severity="error"
            action={<Button onClick={reload}>{refreshing()}</Button>}
          >
            {error || problem}
          </Alert>
        )}
        {!id && (
          <>
            {!!items.length && (
              <TextField
                type="search"
                fullWidth
                size="small"
                label={strings.collectionsFindACollection}
                value={query}
                onChange={(e) => search(e.target.value)}
                sx={{ my: 2 }}
              />
            )}
            <Box sx={grid}>
              {found.map((x) => (
                <Tile item={x} key={x.id} go={go} />
              ))}
            </Box>
            {!busy && !error && !found.length && (
              <Stack
                sx={{
                  ...panel,
                  overflow: "hidden",
                  p: { xs: 2.5, md: 4 },
                  alignItems: "center",
                  textAlign: "center",
                }}
                gap={2}
              >
                {!items.length && (
                  <Box
                    aria-hidden
                    sx={{
                      width: "100%",
                      height: { xs: 128, md: 186 },
                      borderRadius: 3,
                      mb: 1,
                      background:
                        'url("data:image/svg+xml,' +
                        encodeURIComponent(river) +
                        '") center 50%/cover',
                    }}
                  />
                )}
                <Typography variant="h6" fontWeight={700}>
                  {items.length
                    ? strings.collectionsNoMatches
                    : strings.collectionsKeepFilesAndBookmarksTogether}
                </Typography>
                {!items.length && (
                  <Typography color="text.secondary" maxWidth={530}>
                    {strings.collectionsCreateAPrivateCollectionThenAdd}
                  </Typography>
                )}
                <Button
                  variant={items.length ? "outlined" : "contained"}
                  startIcon={items.length ? undefined : <Add />}
                  onClick={() => (items.length ? search("") : edit(true))}
                >
                  {items.length ? strings.clearSearch : create}
                </Button>
              </Stack>
            )}
            {!busy && !error && (
              <Stack
                {...row}
                justifyContent="flex-end"
                mt={1.5}
                color="text.secondary"
              >
                {cleaned !== undefined && (
                  <Typography role="status" variant="caption">
                    {strings.collectionsCopiesRemoved} · {cleaned}
                  </Typography>
                )}
                <Button
                  color="inherit"
                  size="small"
                  disabled={working}
                  onClick={cleanup}
                >
                  {strings.collectionsCleanUpUnusedCopies}
                </Button>
              </Stack>
            )}
          </>
        )}
        {doc && (
          <>
            {gallery && (
              <Cover
                name={doc.title}
                count={doc.items.length}
                detail={[
                  photos.length + " " + strings.collectionsImages,
                  doc.items.filter((x) => x.kind === "file" && !x.image)
                    .length +
                    " " +
                    strings.collectionsDocuments,
                  bookmarks + " " + strings.collectionsBookmarks,
                ].join("  ·  ")}
              />
            )}
            <Stack {...row} my={1.5}>
              <Typography fontWeight={650} sx={{ flex: "1 1 auto" }}>
                {gallery
                  ? strings.collectionsContents
                  : strings.collectionGalleryPrivateCollection +
                    " · " +
                    doc.items.length}
              </Typography>
              <Button
                startIcon={<Add />}
                onClick={() => go({ kind: "folder", path: "" })}
              >
                {strings.collectionsAddFromFiles}
              </Button>
              {openBooks && (
                <Button onClick={openBooks}>
                  {strings.collectionsAddFromBookmarks}
                </Button>
              )}
            </Stack>
            {pub && (
              <Stack {...row} sx={{ ...panel, p: 1.5, mb: 2 }}>
                <Box sx={{ flex: "1 1 200px" }}>
                  <Typography variant="body2" fontWeight={600}>
                    {pub.mode === "live"
                      ? strings.collectionPublishLiveSync
                      : strings.collectionsSnapshot}{" "}
                    · {pub.items.length} {strings.collectionsSelected}
                  </Typography>
                  <Typography
                    variant="caption"
                    color={hidden ? "warning.main" : "text.secondary"}
                  >
                    {hidden
                      ? hidden + strings.collectionsHidden
                      : new Date(pub.publishedAt).toLocaleString(getLocale())}
                  </Typography>
                </Box>
                <Button
                  component="a"
                  href={linkOf(doc)}
                  target="_blank"
                  rel="noreferrer"
                  endIcon={<OpenInNew />}
                >
                  {strings.collectionsViewPage}
                </Button>
                <Button
                  startIcon={copied ? <Check /> : <ContentCopy />}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(linkOf(doc));
                      copy(true);
                    } catch {
                      fail(linkOf(doc));
                    }
                  }}
                >
                  {copied ? strings.collectionsCopied : strings.collectionsCopyLink}
                </Button>
                <Button
                  color="error"
                  disabled={working}
                  onClick={() =>
                    confirm(
                      strings.collectionsDisableThisLinkDownloadedCopiesCannot,
                    ) && save({}, true, true)
                  }
                >
                  {strings.collectionsRevoke}
                </Button>
              </Stack>
            )}
            <Stack direction="row" gap={1} mb={2}>
              <TextField
                fullWidth
                size="small"
                type="search"
                label={strings.collectionsSearchThisCollection}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <TextField
                select
                size="small"
                value={kind}
                onChange={(e) => filter(e.target.value)}
                sx={{ minWidth: 110 }}
                inputProps={{ "aria-label": strings.collectionsType }}
              >
                <MenuItem value="all">{strings.typeAll}</MenuItem>
                <MenuItem value="image">{strings.typeImage}</MenuItem>
                <MenuItem value="document">{strings.collectionsDocuments2}</MenuItem>
                <MenuItem value="file">{strings.commandFiles}</MenuItem>
                <MenuItem value="bookmark">{strings.collectionsBookmarks2}</MenuItem>
              </TextField>
              <Action
                label={
                  gallery
                    ? strings.collectionsListView
                    : strings.collectionsGalleryView
                }
                icon={gallery ? <ViewListOutlined /> : <GridViewOutlined />}
                click={() => layout(!gallery)}
              />
            </Stack>
            {viewing && (
              <Viewer
                current={viewing}
                images={photos.filter((x) => visible.includes(x))}
                select={view}
              />
            )}
            <Box sx={gallery ? galleryGrid : { ...panel, overflow: "hidden" }}>
              {!visible.length && (
                <Typography
                  p={4}
                  color="text.secondary"
                  sx={{ gridColumn: "1/-1" }}
                >
                  {doc.items.length
                    ? strings.collectionsNoMatchingItems
                    : strings.collectionsSelectFilesOrBookmarksAndChoose}
                </Typography>
              )}
              {visible.map((m) => {
                const index = doc.items.indexOf(m),
                  unavailable = doc.unavailable?.includes(m.id);
                const shared = pub?.items.some((i) => i.id === m.id);
                const move = (offset: number) => {
                  const order = doc.items.map((x) => x.id);
                  order.splice(index, 1);
                  order.splice(index + offset, 0, m.id);
                  void save({ order });
                };
                const open = () =>
                  m.kind === "bookmark"
                    ? window.open(m.url, "_blank", "noopener,noreferrer")
                    : m.image
                      ? view(m.id)
                      : openFile(m.key);
                return (
                  <Stack
                    key={m.id}
                    {...row}
                    sx={
                      gallery
                        ? {
                            minWidth: 0,
                            alignContent: "flex-start",
                            gap: 0.5,
                            position: "relative",
                            "&:hover .photo,&:focus-within .photo": {
                              transform: "translateY(-2px)",
                              boxShadow: "0 5px 18px #301e281f",
                            },
                          }
                        : {
                            p: 1.5,
                            "&+&": {
                              borderTop: "1px solid",
                              borderColor: "divider",
                            },
                          }
                    }
                  >
                    {gallery && (
                      <ButtonBase
                        className="photo"
                        disabled={unavailable}
                        aria-label={strings.collectionsOpen + m.title}
                        onClick={open}
                        sx={{
                          width: "100%",
                          borderRadius: "11px",
                          mb: 0.5,
                          "@media (prefers-reduced-motion:no-preference)": {
                            transition: "transform .18s,box-shadow .18s",
                          },
                        }}
                      >
                        {unavailable ? (
                          <Box
                            sx={{
                              ...panel,
                              aspectRatio: 1.85,
                              width: "100%",
                              display: "grid",
                              placeItems: "center",
                            }}
                          >
                            <Refresh />
                          </Box>
                        ) : (
                          <Thumbnail item={m} wide />
                        )}
                      </ButtonBase>
                    )}
                    {!gallery && !unavailable && <Thumbnail item={m} />}
                    <Box
                      flex={gallery ? "1 1 100%" : 1}
                      minWidth={gallery ? 0 : 76}
                      sx={{ overflowWrap: "anywhere", maxWidth: "100%" }}
                    >
                      <ButtonBase
                        disabled={unavailable}
                        sx={{
                          textAlign: "left",
                          fontWeight: 600,
                          display: "block",
                          maxWidth: "100%",
                          ...(gallery && {
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }),
                        }}
                        title={m.title}
                        onClick={open}
                      >
                        {m.title}
                      </ButtonBase>
                      <Typography
                        variant="caption"
                        noWrap={gallery}
                        display="block"
                        title={m.url}
                        color={unavailable ? "error.main" : "text.secondary"}
                      >
                        {unavailable
                          ? strings.collectionsSourceUnverified
                          : m.kind === "file"
                            ? [
                                m.key.slice(0, -m.title.length),
                                formatListingSize(m.size || 0),
                              ]
                                .filter(Boolean)
                                .join(" · ")
                            : m.url}
                      </Typography>
                    </Box>
                    {shared && (
                      <Chip
                        sx={{
                          "& .MuiChip-label": { px: 0.75 },
                          ...(gallery && {
                            position: "absolute",
                            top: 8,
                            left: 8,
                            bgcolor: "background.paper",
                            pointerEvents: "none",
                          }),
                        }}
                        size="small"
                        label={
                          unavailable && pub?.mode === "live"
                            ? strings.collectionsHidden2
                            : strings.collectionsShared
                        }
                      />
                    )}
                    {unavailable && (
                      <Button
                        disabled={working}
                        onClick={() =>
                          confirm(
                            strings.collectionsReconnectTheCurrentSourceReviewBefore,
                          ) && save({ relink: m.id })
                        }
                      >
                        {strings.collectionsReconnect}
                      </Button>
                    )}
                    <Box sx={{ display: "flex", ml: "auto" }}>
                      {!query && kind === "all" && (
                        <>
                          <Action
                            disabled={working || !index}
                            label={strings.collectionsMoveUp}
                            icon={<ArrowUpward fontSize="small" />}
                            click={() => move(-1)}
                          />
                          <Action
                            disabled={working || index === doc.items.length - 1}
                            label={strings.collectionsMoveDown}
                            icon={<ArrowDownward fontSize="small" />}
                            click={() => move(1)}
                          />
                        </>
                      )}
                      <Action
                        disabled={working}
                        label={strings.collectionsRemoveFromCollection}
                        icon={<Close fontSize="small" />}
                        click={() =>
                          confirm(
                            shared && pub?.mode === "snapshot"
                              ? strings.collectionsPublishedCopiesRemainVisibleContinue
                              : strings.collectionsRemoveAndKeepTheOriginal,
                          ) && save({ remove: m.id })
                        }
                      />
                    </Box>
                  </Stack>
                );
              })}
            </Box>
            {sharing && (
              <ShareSelection
                doc={doc}
                close={() => share(false)}
                reload={reload}
              />
            )}
          </>
        )}
        <Dialog
          open={editing}
          onClose={() => edit(false)}
          fullWidth
          maxWidth="xs"
        >
          <DialogTitle>{doc ? rename : create}</DialogTitle>
          <DialogContent>
            <TextField
              sx={{ mt: 1 }}
              autoFocus
              fullWidth
              inputProps={{ maxLength: 120 }}
              label={strings.collectionControlsCollectionName}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.nativeEvent.isComposing &&
                  name.trim()
                )
                  void save({ title: name });
              }}
            />
            {problem && <Alert severity="error">{problem}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => edit(false)}>{cancel()}</Button>
            <Button
              variant="contained"
              disabled={!name.trim() || working}
              onClick={() => save({ title: name })}
            >
              {apply()}
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    </Box>
  );
}
