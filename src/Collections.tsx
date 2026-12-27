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
  label as t,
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
        t(
          "清理超过 24 小时且未被使用的独立副本？不会影响原件和当前分享。",
          "Remove unused copies older than 24 hours? Originals and active shares are kept.",
        ),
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
  const create = t("新建集合", "New collection");
  const rename = t("重命名", "Rename");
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
              ? t("集合详情", "Collection details")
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
                label={doc.pinned ? t("取消置顶", "Unpin") : t("置顶", "Pin")}
                icon={
                  doc.pinned ? <PushPin color="primary" /> : <PushPinOutlined />
                }
                click={() => save({ pinned: !doc.pinned })}
              />
              <Action
                disabled={working || !!pub}
                label={
                  pub
                    ? t("先撤回分享再删除", "Revoke before deleting")
                    : t("删除集合", "Delete collection")
                }
                icon={<DeleteOutline />}
                click={() =>
                  confirm(
                    t(
                      "删除集合？保留全部原件。",
                      "Delete collection? Originals will be kept.",
                    ),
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
                  ? t("更新分享", "Update share")
                  : t("分享精选", "Share selection")}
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
                label={t("搜索集合", "Find a collection")}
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
                    ? t("没有匹配的集合", "No matches")
                    : t(
                        "把文件和书签放在一起",
                        "Keep files and bookmarks together",
                      )}
                </Typography>
                {!items.length && (
                  <Typography color="text.secondary" maxWidth={530}>
                    {t(
                      "创建一个私人集合，然后从网盘或书签库加入资料。原件留在原来的位置。",
                      "Create a private collection, then add items from Files or Bookmarks. Originals stay where they are.",
                    )}
                  </Typography>
                )}
                <Button
                  variant={items.length ? "outlined" : "contained"}
                  startIcon={items.length ? undefined : <Add />}
                  onClick={() => (items.length ? search("") : edit(true))}
                >
                  {items.length ? t("清空搜索", "Clear search") : create}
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
                    {t("已清理副本", "Copies removed")} · {cleaned}
                  </Typography>
                )}
                <Button
                  color="inherit"
                  size="small"
                  disabled={working}
                  onClick={cleanup}
                >
                  {t("清理闲置副本", "Clean up unused copies")}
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
                  photos.length + " " + t("张图片", "images"),
                  doc.items.filter((x) => x.kind === "file" && !x.image)
                    .length +
                    " " +
                    t("份文档", "documents"),
                  bookmarks + " " + t("个书签", "bookmarks"),
                ].join("  ·  ")}
              />
            )}
            <Stack {...row} my={1.5}>
              <Typography fontWeight={650} sx={{ flex: "1 1 auto" }}>
                {gallery
                  ? t("集合内容", "Contents")
                  : t("私密集合", "Private collection") +
                    " · " +
                    doc.items.length}
              </Typography>
              <Button
                startIcon={<Add />}
                onClick={() => go({ kind: "folder", path: "" })}
              >
                {t("从网盘添加", "Add from Files")}
              </Button>
              {openBooks && (
                <Button onClick={openBooks}>
                  {t("从书签库添加", "Add from Bookmarks")}
                </Button>
              )}
            </Stack>
            {pub && (
              <Stack {...row} sx={{ ...panel, p: 1.5, mb: 2 }}>
                <Box sx={{ flex: "1 1 200px" }}>
                  <Typography variant="body2" fontWeight={600}>
                    {pub.mode === "live"
                      ? t("实时同步", "Live sync")
                      : t("独立发布", "Snapshot")}{" "}
                    · {pub.items.length} {t("项已选", "selected")}
                  </Typography>
                  <Typography
                    variant="caption"
                    color={hidden ? "warning.main" : "text.secondary"}
                  >
                    {hidden
                      ? hidden + t(" 项已隐藏", " hidden")
                      : new Date(pub.publishedAt).toLocaleString()}
                  </Typography>
                </Box>
                <Button
                  component="a"
                  href={linkOf(doc)}
                  target="_blank"
                  rel="noreferrer"
                  endIcon={<OpenInNew />}
                >
                  {t("访客页", "View page")}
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
                  {copied ? t("已复制", "Copied") : t("复制链接", "Copy link")}
                </Button>
                <Button
                  color="error"
                  disabled={working}
                  onClick={() =>
                    confirm(
                      t(
                        "撤回后原链接将失效，已下载的文件无法收回。",
                        "Disable this link? Downloaded copies cannot be recalled.",
                      ),
                    ) && save({}, true, true)
                  }
                >
                  {t("撤回分享", "Revoke")}
                </Button>
              </Stack>
            )}
            <Stack direction="row" gap={1} mb={2}>
              <TextField
                fullWidth
                size="small"
                type="search"
                label={t("在集合内查找", "Search this collection")}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <TextField
                select
                size="small"
                value={kind}
                onChange={(e) => filter(e.target.value)}
                sx={{ minWidth: 110 }}
                inputProps={{ "aria-label": t("类型", "Type") }}
              >
                <MenuItem value="all">{t("全部", "All")}</MenuItem>
                <MenuItem value="image">{t("图片", "Images")}</MenuItem>
                <MenuItem value="document">{t("文档", "Documents")}</MenuItem>
                <MenuItem value="file">{t("文件", "Files")}</MenuItem>
                <MenuItem value="bookmark">{t("书签", "Bookmarks")}</MenuItem>
              </TextField>
              <Action
                label={
                  gallery
                    ? t("切换列表", "List view")
                    : t("沉浸画廊", "Gallery view")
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
                    ? t("没有匹配资料", "No matching items")
                    : t(
                        "在网盘中多选文件，或在书签库选择「加入集合」。",
                        "Select files or bookmarks and choose Add to collection.",
                      )}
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
                        aria-label={t("打开 ", "Open ") + m.title}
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
                          ? t("无法核实原件", "Source unverified")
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
                            ? t("已隐藏", "Hidden")
                            : t("已分享", "Shared")
                        }
                      />
                    )}
                    {unavailable && (
                      <Button
                        disabled={working}
                        onClick={() =>
                          confirm(
                            t(
                              "重新关联当前位置的资料？对外分享需重新选择。",
                              "Reconnect the current source? Review before sharing again.",
                            ),
                          ) && save({ relink: m.id })
                        }
                      >
                        {t("重新关联", "Reconnect")}
                      </Button>
                    )}
                    <Box sx={{ display: "flex", ml: "auto" }}>
                      {!query && kind === "all" && (
                        <>
                          <Action
                            disabled={working || !index}
                            label={t("上移", "Move up")}
                            icon={<ArrowUpward fontSize="small" />}
                            click={() => move(-1)}
                          />
                          <Action
                            disabled={working || index === doc.items.length - 1}
                            label={t("下移", "Move down")}
                            icon={<ArrowDownward fontSize="small" />}
                            click={() => move(1)}
                          />
                        </>
                      )}
                      <Action
                        disabled={working}
                        label={t("移出集合", "Remove from collection")}
                        icon={<Close fontSize="small" />}
                        click={() =>
                          confirm(
                            shared && pub?.mode === "snapshot"
                              ? t(
                                  "移出后已发布的独立副本仍然可见。继续？",
                                  "Published copies remain visible. Continue?",
                                )
                              : t(
                                  "移出集合并保留原件？",
                                  "Remove and keep the original?",
                                ),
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
              label={t("集合名称", "Collection name")}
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
