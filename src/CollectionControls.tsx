import { getLocale, strings } from "./app/strings";
import { useEffect, useState, useRef } from "react";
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
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
  alpha,
} from "@mui/material";
import {
  BookmarkBorder,
  DescriptionOutlined,
  ImageOutlined,
  LayersOutlined,
  LockOutlined,
  PushPin,
  ShareOutlined,
} from "@mui/icons-material";
import {
  sourceId,
  type Collection,
  type Source,
  type Member,
} from "../shared/collections";
import {
  mutate,
  useCollections,
  type Summary,
} from "./app/collections";
import type { Route } from "./app/route";
import { authFetch } from "./app/auth";
import { encodeKey } from "./app/utils";

export type Go = (r: Route) => void;
export const title = () => strings.collectionControlsCollections;
export const cancel = () => strings.cancel;
export const apply = () => strings.collectionControlsConfirm;
const more = () => strings.collectionControlsAddToCollection;
export const refreshing = () => strings.refresh;
export const panel = {
  bgcolor: "background.paper",
  border: "1px solid",
  borderColor: "divider",
  borderRadius: "16px",
  minWidth: 0,
};
export const row = {
  direction: "row" as const,
  alignItems: "center",
  gap: 1,
  flexWrap: "wrap" as const,
};

export function Tile({ item, go }: { item: Summary; go: Go }) {
  return (
    <ButtonBase
      onClick={() => go({ kind: "collections", id: item.id })}
      sx={{
        ...panel,
        display: "block",
        textAlign: "left",
        overflow: "hidden",
        p: 1.75,
        "&:hover,&:focus-visible": { borderColor: "primary.main" },
      }}
    >
      <Box
        sx={{
          height: 70,
          m: -1.75,
          mb: 1.6,
          position: "relative",
          overflow: "hidden",
          background: (theme) =>
            "linear-gradient(130deg," +
            alpha(theme.palette.primary.main, 0.23) +
            "," +
            alpha(theme.palette.primary.main, 0.05) +
            ")",
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 260 70"
          preserveAspectRatio="none"
          width="100%"
          height="100%"
        >
          <circle
            cx={55 + (parseInt(item.id.slice(0, 2), 16) % 140)}
            cy="24"
            r="13"
            fill="#fff5dc"
          />
          <path
            d="M0 36Q35 18 72 44T160 42T260 21V70H0Z"
            fill="currentColor"
            opacity=".10"
          />
          <path
            d="M0 60Q45 25 116 51T260 42V70H0Z"
            fill="currentColor"
            opacity=".18"
          />
        </svg>
      </Box>
      <Stack {...row} sx={{ color: "primary.main" }}>
        <LayersOutlined />
        <Typography variant="caption">
          {item.count} {strings.folderItems}
        </Typography>
        <Box flex={1} />
        {item.pinned && <PushPin fontSize="small" />}
        {item.shared ? (
          <ShareOutlined fontSize="small" />
        ) : (
          <LockOutlined fontSize="small" />
        )}
      </Stack>
      <Typography noWrap fontWeight={700} mt={1.5} title={item.title}>
        {item.title}
      </Typography>
      <Typography color="text.secondary" variant="caption">
        {item.shared
          ? strings.collectionControlsSelectionShared
          : strings.collectionControlsPrivate}{" "}
        · {new Date(item.updatedAt).toLocaleDateString(getLocale())}
      </Typography>
    </ButtonBase>
  );
}
export const grid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,210px),1fr))",
  gap: 1.5,
};
export function CollectionShelf({ go }: { go: Go }) {
  const { items, error } = useCollections();
  if (error) return null;
  const pins = items.filter((x) => x.pinned);
  return (
    <Box mb={2}>
      <Stack {...row} justifyContent="space-between" mb={1}>
        <Typography fontWeight={700}>{title()}</Typography>
        <Button size="small" onClick={() => go({ kind: "collections" })}>
          {items.length
            ? strings.collectionControlsViewAll
            : strings.collectionControlsCreateACollection}{" "}
          →
        </Button>
      </Stack>
      {pins.length > 0 && (
        <Box sx={grid}>
          {pins.slice(0, 4).map((i) => (
            <Tile key={i.id} item={i} go={go} />
          ))}
        </Box>
      )}
    </Box>
  );
}
export function Membership({ path }: { path: string }) {
  const { items } = useCollections();
  const [open, set] = useState(false);
  const files: Source[] = [{ kind: "file", key: path }];
  return (
    <Stack {...row} my={1}>
      {items
        .filter((x) => x.refs.includes(sourceId(files[0])))
        .map((x) => (
          <Chip key={x.id} label={x.title} size="small" />
        ))}
      <Button
        size="small"
        startIcon={<LayersOutlined />}
        onClick={() => set(true)}
      >
        {more()}
      </Button>
      {open && <AddMembers sources={files} close={() => set(false)} />}
    </Stack>
  );
}
export function AddMembers({
  sources,
  close,
}: {
  sources: Source[];
  close: () => void;
}) {
  const { items, busy, error, refresh } = useCollections();
  const [target, pick] = useState("");
  const [name, set] = useState("");
  const [pending, keep] = useState(sources);
  const [problem, fail] = useState("");
  const [saving, wait] = useState(false);
  const [done, finish] = useState(0);
  const [duplicates, skip] = useState(0);
  const dest = items.find((x) => x.id === target);
  async function submit() {
    wait(true);
    fail("");
    let remaining = [...pending];
    const failed: Source[] = [];
    try {
      let to: Pick<Collection, "id" | "etag"> | null = dest ?? null;
      while (remaining.length) {
        const add = remaining.slice(0, 100);
        const saved = await mutate(to, { add, ...(to ? {} : { title: name }) });
        pick(saved.id);
        to = saved;
        const missed =
          saved.failures ??
          add.flatMap((item, i) =>
            saved.items.some((x) => sourceId(x) === sourceId(item)) ? [] : [i],
          );
        failed.push(...missed.map((i) => add[i]));
        remaining = remaining.slice(add.length);
        skip((v) => v + (saved.duplicates || 0));
        finish((v) => v + add.length - missed.length);
      }
      if (failed.length)
        fail(
          strings.collectionControlsSomeItemsAreUnavailableVerifyBefore,
        );
    } catch (e) {
      fail((e as Error).message);
      refresh();
    } finally {
      keep([...failed, ...remaining]);
      wait(false);
    }
  }
  return (
    <Dialog open fullWidth maxWidth="xs" onClose={saving ? undefined : close}>
      <DialogTitle>{more()}</DialogTitle>
      <DialogContent>
        <Stack gap={2} pt={1}>
          {busy && <LinearProgress />}
          {(error || problem) && (
            <Alert
              severity="warning"
              action={<Button onClick={refresh}>{refreshing()}</Button>}
            >
              {error || problem}
            </Alert>
          )}
          {done > 0 && (
            <Alert severity="success">
              {strings.collectionControlsAdded} · {done - duplicates}　
              {strings.collectionControlsAlreadyPresent} · {duplicates}
            </Alert>
          )}
          {!!pending.length && (
            <>
              <TextField
                select
                label={strings.collectionControlsDestination}
                disabled={saving || done > 0}
                value={target}
                onChange={(e) => pick(e.target.value)}
              >
                <MenuItem value="">{strings.collectionControlsNewCollection}</MenuItem>
                {items.map((x) => (
                  <MenuItem key={x.id} value={x.id}>
                    {x.title}
                  </MenuItem>
                ))}
              </TextField>
              {!target && (
                <TextField
                  autoFocus
                  value={name}
                  label={strings.collectionControlsCollectionName}
                  onChange={(e) => set(e.target.value)}
                />
              )}
              <Typography variant="body2" color="text.secondary">
                {pending.length}{" "}
                {strings.collectionControlsItemsKeepOriginalsSkipDuplicates}
              </Typography>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={close}>
          {pending.length ? cancel() : strings.collectionControlsDone}
        </Button>
        {!!pending.length && (
          <Button
            variant="contained"
            disabled={
              saving || busy || !!error || (!dest && (!!target || !name.trim()))
            }
            onClick={submit}
          >
            {problem ? strings.collectionControlsRetryFailedOnly : apply()}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
export function Thumbnail({
  item,
  wide = false,
  full = false,
}: {
  item: Member;
  wide?: boolean;
  full?: boolean;
}) {
  const [failed, fail] = useState(false);
  const [url, set] = useState("");
  const node = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (visible || !node.current || !item.image) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) show(true);
      },
      { rootMargin: "160px" },
    );
    observer.observe(node.current);
    return () => observer.disconnect();
  }, [visible, item.image]);
  useEffect(() => {
    if (
      !visible ||
      !item.image ||
      item.kind !== "file" ||
      (!full && (item.size ?? 0) > 8 * 1024 * 1024)
    )
      return;
    const abort = new AbortController();
    let local = "";
    fail(false);
    set("");
    authFetch("/webdav/" + encodeKey(item.key), {
      signal: abort.signal,
      redirect: "error",
      headers: item.version ? { "If-Match": item.version } : undefined,
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (b && !abort.signal.aborted) {
          local = URL.createObjectURL(b);
          set(local);
        } else if (!abort.signal.aborted) fail(true);
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true);
      });
    return () => {
      abort.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [item, visible, full]);
  return (
    <Box
      ref={node}
      sx={{
        width: full || wide ? "100%" : 44,
        height: full ? "min(72dvh,820px)" : wide ? "auto" : 44,
        aspectRatio: wide ? "1.85" : "auto",
        "& > svg": { fontSize: wide ? 36 : 24 },
        flexShrink: 0,
        borderRadius: "11px",
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
        color: full
          ? "white"
          : item.kind === "bookmark"
            ? "#9075d8"
            : "primary.main",
        bgcolor: (theme) =>
          alpha(
            item.kind === "bookmark" ? "#9372e0" : theme.palette.primary.main,
            0.12,
          ),
      }}
    >
      {full && failed ? (
        strings.collectionControlsPhotoUnavailableRefreshTheCollection
      ) : url ? (
        <img
          src={url}
          style={{
            width: "100%",
            height: "100%",
            objectFit: full ? "contain" : "cover",
          }}
          onError={() => fail(true)}
          alt={full ? item.title : ""}
        />
      ) : item.kind === "bookmark" ? (
        <BookmarkBorder />
      ) : item.image ? (
        <ImageOutlined />
      ) : (
        <DescriptionOutlined />
      )}
    </Box>
  );
}

export function Action({
  label,
  click,
  icon,
  disabled = false,
}: {
  label: string;
  click: () => void;
  icon: JSX.Element;
  disabled?: boolean;
}) {
  return (
    <Tooltip title={label}>
      <span>
        <IconButton
          aria-label={label}
          size="small"
          disabled={disabled}
          onClick={click}
          sx={{ minWidth: 36, minHeight: 36 }}
        >
          {icon}
        </IconButton>
      </span>
    </Tooltip>
  );
}
