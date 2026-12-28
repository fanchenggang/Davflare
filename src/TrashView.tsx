/* eslint-disable react-hooks/exhaustive-deps */
import { usePendingAction } from "./app/usePendingAction";
import { useEffect, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import {
  DeleteForever as DeleteForeverIcon,
  DeleteOutline as DeleteOutlineIcon,
  Restore as RestoreIcon,
} from "@mui/icons-material";

import ConfirmDialog from "./ConfirmDialog";
import EmptyState from "./EmptyState";
import {
  listTrash,
  permanentDeleteTrash,
  restoreTrash,
} from "./app/trash";
import { NotifyFn } from "./app/notify";
import { getLocale, strings, translate } from "./app/strings";
import { TrashItem } from "./app/types";
import { errorMessage, humanReadableSize } from "./app/utils";

function TrashView({
  onNotify,
  onGoFiles,
}: {
  onNotify: NotifyFn;
  onGoFiles?: () => void;
}) {
  const { pending, run } = usePendingAction();
  const [items, setItems] = useState<TrashItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<
    { kind: "delete" | "empty" } | null
  >(null);

  const [cursor, setCursor] = useState<string>();
  const load = async (after?: string) => {
    if (!after) setLoading(true);
    try {
      const page = await listTrash({ cursor: after, next: setCursor });
      setItems(previous => after ? [...previous, ...page] : page);
      if (!after) setSelected([]);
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

  const toggle = (key: string) => {
    setSelected((prev) =>
      prev.includes(key)
        ? prev.filter((item) => item !== key)
        : [...prev, key]
    );
  };

  const handleRestore = async () => {
    try {
      const results = await restoreTrash(selected);
      const failed = results.filter((result) => result.status !== "restored");
      if (failed.length) {
        onNotify(
          failed
            .map((result) => result.message || translate("restoreFailedPartial"))
            .join("\n"),
          "error"
        );
      } else {
        onNotify(translate("restoreDone"), "success");
      }
    } catch (error) {
      onNotify(errorMessage(error), "error");
    } finally {
      await load();
    }
  };

  const handlePermanentDelete = async () => {
    try {
      await permanentDeleteTrash(selected);
      onNotify(translate("permanentDeletedToast"), "success");
    } catch (error) {
      onNotify(errorMessage(error), "error");
    } finally {
      setConfirm(null);
      await load();
    }
  };

  const handleEmpty = async () => {
    try {
      await permanentDeleteTrash([], true);
      onNotify(translate("trashClearedToast"), "success");
    } catch (error) {
      onNotify(errorMessage(error), "error");
    } finally {
      setConfirm(null);
      await load();
    }
  };

  if (loading) {
    return (
      <Box sx={{ px: 2, py: 2 }}>
        {Array.from({ length: 6 }).map((_, index) => (
          <Box key={index} sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 1 }}>
            <Skeleton variant="rounded" width={20} height={20} />
            <Box sx={{ flex: 1 }}>
              <Skeleton variant="text" width="45%" height={24} />
              <Skeleton variant="text" width="70%" />
            </Box>
          </Box>
        ))}
      </Box>
    );
  }

  return (
    <>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: 2,
          gap: 1,
        }}
      >
        <Typography variant="h6">{strings.trash}</Typography>
        <Button
          color="error"
          disabled={pending || items.length === 0}
          onClick={() => setConfirm({ kind: "empty" })}
        >
          {strings.clearTrash}
        </Button>
      </Box>
      {items.length === 0 ? (
        <EmptyState
          variant="trash"
          icon={<DeleteOutlineIcon />}
          title={strings.emptyTrash}
          description={strings.emptyTrashHint}
          actions={
            onGoFiles ? (
              <Button variant="contained" onClick={onGoFiles}>
                {strings.goToFiles}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <List>
            {items.map((item) => (
              <ListItemButton
                key={item.trashKey}
                disabled={pending}
                onClick={() => toggle(item.trashKey)}
                sx={{
                  mx: { xs: 1.5, sm: 2 },
                  mb: 1,
                  py: 1.5,
                  borderRadius: "14px",
                  border: "1px solid",
                  borderColor: selected.includes(item.trashKey)
                    ? "primary.main"
                    : "divider",
                  backgroundColor: selected.includes(item.trashKey)
                    ? "action.selected"
                    : "background.paper",
                }}
              >
                <ListItemIcon>
                  <Checkbox
                    size="small"
                    disabled={pending}
                    checked={selected.includes(item.trashKey)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggle(item.trashKey)}
                  />
                </ListItemIcon>
                <ListItemText
                  primary={item.name}
                  primaryTypographyProps={{ fontWeight: 600 }}
                  secondary={translate("itemLine", {
                    path: item.originalKey,
                    time: new Date(item.deletedAt).toLocaleString(getLocale()),
                    size: humanReadableSize(item.size),
                  })}
                />
              </ListItemButton>
            ))}
          </List>
          {cursor && <Button disabled={pending} onClick={() => run(() => load(cursor))}>
            {strings.trashMore}
          </Button>}
          <Stack
            direction="row"
            spacing={1}
            sx={{
              position: "sticky",
              bottom: 0,
              padding: 1.5,
              backgroundColor: "background.paper",
              borderTop: "1px solid",
              borderColor: "divider",
            }}
          >
            <Button
              startIcon={<RestoreIcon />}
              disabled={pending || selected.length === 0}
              loading={pending}
              onClick={() => run(handleRestore)}
              sx={{ "&.Mui-disabled": { pointerEvents: "auto" } }}
            >
              {strings.restoreBtn}
            </Button>
            <Button
              color="error"
              startIcon={<DeleteForeverIcon />}
              disabled={pending || selected.length === 0}
              onClick={() => setConfirm({ kind: "delete" })}
              sx={{ "&.Mui-disabled": { pointerEvents: "auto" } }}
            >
              {strings.permanentDelete}
            </Button>
          </Stack>
        </>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === "empty" ? strings.clearTrash : strings.permanentDelete}
        message={
          confirm?.kind === "empty"
            ? strings.clearTrashConfirm
            : translate("permanentDeleteCountConfirm", { count: selected.length })
        }
        confirmText={strings.deleteAction}
        onClose={() => setConfirm(null)}
        onConfirm={
          confirm?.kind === "empty" ? handleEmpty : handlePermanentDelete
        }
      />
    </>
  );
}

export default TrashView;
