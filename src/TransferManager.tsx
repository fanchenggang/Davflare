import { useEffect, useRef, useState } from "react";
import {
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Stack,
  Typography,
  Tabs,
  Tab,
  Box,
} from "@mui/material";
import {
  Cancel as CancelIcon,
  CheckCircleOutline as CheckCircleOutlineIcon,
  ErrorOutline as ErrorOutlineIcon,
  Pause as PauseIcon,
  PauseCircle as PauseAllIcon,
  PlayArrow as PlayArrowIcon,
  PlayCircle as ResumeAllIcon,
  Refresh as RefreshIcon,
} from "@mui/icons-material";

import { useTransferQueue, useTransferQueueActions, useTransferQueueGlobalPaused } from "./app/transferQueue";
import { TransferTask } from "./app/types";
import { strings, translate } from "./app/strings";
import { formatEta, humanReadableSize, humanReadableSpeed } from "./app/utils";

function statusLabel(task: TransferTask) {
  const resumable = Boolean(task.uploadId);
  switch (task.status) {
    case "pending":
      return translate("statusPending");
    case "in-progress":
      if (task.type === "download") return translate("statusDownloading");
      return resumable
        ? translate("statusMultipartUploading")
        : translate("statusUploading");
    case "paused":
      return resumable ? translate("statusPausedResumable") : translate("statusPaused");
    case "failed":
      return resumable ? translate("statusFailedResumable") : translate("statusFailed");
    case "completed":
      return translate("statusCompleted");
    case "canceled":
      return translate("statusCanceled");
    default:
      return task.status;
  }
}

export type TransferFilter = "all" | "active" | "failed" | "completed";
export function filterTransfers(tasks: TransferTask[], filter: TransferFilter) {
  if (filter === "all") return tasks;
  return tasks.filter(task => filter === "active"
    ? ["pending", "in-progress", "paused"].includes(task.status)
    : task.status === filter);
}

interface SpeedSample {
  loaded: number;
  time: number;
  speed: number;
}

function TransferManager({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const transferQueue = useTransferQueue();
  const globalPaused = useTransferQueueGlobalPaused();
  const actions = useTransferQueueActions();
  const tasks = transferQueue;
  const [filter, setFilter] = useState<TransferFilter>("all");
  const retried = useRef(new WeakSet<TransferTask>());
  const retryTask = (task: TransferTask) => {
    if (task.status !== "failed" || retried.current.has(task)) return;
    retried.current.add(task);
    actions.retry(task.id);
  };
  const visibleTasks = filterTransfers(tasks, filter);
  const filterLabels: Array<[TransferFilter, string]> = [["all", strings.transferAll], ["active", strings.transferActive], ["failed", strings.transferFailed], ["completed", strings.transferCompleted]];
  const [, setTick] = useState(0);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const speedRef = useRef<Map<string, SpeedSample>>(new Map());

  // zip 归档为流式打包（无 Content-Length），按任务是否有总量分开汇总：
  // 总进度只统计有总量的任务，未知总量的在任务行内以已下载字节数呈现。
  const sizedTasks = tasks.filter((task) => task.total > 0);
  const total = sizedTasks.reduce((sum, task) => sum + task.total, 0);
  const loaded = sizedTasks.reduce((sum, task) => sum + task.loaded, 0);

  // 每 700ms 采样一次进度差估算速度（EMA 平滑），供单任务与整体 ETA 展示
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      const seen = new Set<string>();
      for (const task of tasksRef.current) {
        if (task.status !== "in-progress") continue;
        seen.add(task.id);
        const prev = speedRef.current.get(task.id);
        if (!prev) {
          speedRef.current.set(task.id, {
            loaded: task.loaded,
            time: now,
            speed: 0,
          });
          continue;
        }
        const dt = (now - prev.time) / 1000;
        if (dt <= 0) continue;
        const instant = Math.max(0, task.loaded - prev.loaded) / dt;
        const smoothed = prev.speed > 0 ? prev.speed * 0.6 + instant * 0.4 : instant;
        speedRef.current.set(task.id, {
          loaded: task.loaded,
          time: now,
          speed: smoothed,
        });
        changed = true;
      }
      for (const id of Array.from(speedRef.current.keys())) {
        if (!seen.has(id)) {
          speedRef.current.delete(id);
          changed = true;
        }
      }
      if (changed) setTick((n) => n + 1);
    }, 700);
    return () => window.clearInterval(timer);
  }, [open]);

  const speedOf = (task: TransferTask) =>
    speedRef.current.get(task.id)?.speed ?? 0;

  const overallSpeed = tasks
    .filter((task) => task.status === "in-progress")
    .reduce((sum, task) => sum + speedOf(task), 0);
  const overallEta =
    overallSpeed > 0 ? formatEta((total - loaded) / overallSpeed) : "";

  const taskEtaText = (task: TransferTask) => {
    const speed = speedOf(task);
    if (task.status !== "in-progress" || speed <= 0) return "";
    const eta = formatEta((task.total - task.loaded) / speed);
    return eta ? ` · ${translate("etaRemaining", { time: eta })}` : "";
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{strings.transfers}</DialogTitle>
      <Tabs value={filter} onChange={(_, value: TransferFilter) => setFilter(value)} variant="scrollable" scrollButtons="auto" aria-label={strings.transfers} sx={{ px: 2, borderBottom: "1px solid", borderColor: "divider" }}>
        {filterLabels.map(([value, label]) => <Tab key={value} value={value} label={`${label} (${filterTransfers(tasks, value).length})`} />)}
      </Tabs>
      <DialogContent sx={{ padding: 0 }}>
        {tasks.length === 0 ? (
          <Typography
            textAlign="center"
            color="text.secondary"
            sx={{ padding: 3 }}
          >
            {strings.noTransferTasks}
          </Typography>
        ) : (
          <Stack spacing={2} sx={{ padding: 2 }}>
            <LinearProgress
              variant={total > 0 ? "determinate" : "indeterminate"}
              value={total > 0 ? (loaded / total) * 100 : undefined}
            />
            <Typography variant="body2" color="text.secondary">
              {total > 0
                ? `${translate("overallProgress")}：${humanReadableSize(loaded)} / ${humanReadableSize(total)}`
                : translate("transferInProgress")}
              {overallSpeed > 0 && taskStatusText(overallSpeed, overallEta)}
            </Typography>
            <Stack spacing={2}>
              {!visibleTasks.length && <Box sx={{ py: 4, textAlign: "center", color: "text.secondary" }}>{strings.noMatchingTransfers}</Box>}
              {visibleTasks.map((task) => {
                const speed = humanReadableSpeed(speedOf(task));
                const unknownSize =
                  task.total === 0 && task.status === "in-progress";
                return (
                  <Stack
                    key={task.id}
                    spacing={0.75}
                    sx={{
                      padding: 1.5,
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: 1,
                    }}
                  >
                    <Stack direction="row" spacing={1} alignItems="center">
                      {task.status === "failed" && (
                        <ErrorOutlineIcon color="error" fontSize="small" />
                      )}
                      {task.status === "completed" && (
                        <CheckCircleOutlineIcon color="success" fontSize="small" />
                      )}
                      {task.status === "in-progress" && <CircularProgress size={16} />}
                      <Typography sx={{ flexGrow: 1 }} noWrap title={task.name}>
                        {task.name}
                      </Typography>
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {task.total > 0
                        ? `${humanReadableSize(task.loaded)} / ${humanReadableSize(task.total)}`
                        : translate("downloadedSoFar", {
                            size: humanReadableSize(task.loaded),
                          })}
                      {speed ? ` · ${speed}` : ""}
                      {taskEtaText(task)}
                      {" · "}
                      {statusLabel(task)}
                    </Typography>
                    <LinearProgress
                      variant={unknownSize ? "indeterminate" : "determinate"}
                      value={
                        task.total > 0
                          ? Math.min(100, (task.loaded / task.total) * 100)
                          : task.status === "completed"
                            ? 100
                            : 0
                      }
                    />
                    {task.error && (
                      <Typography
                        variant="caption"
                        color="error"
                        sx={{ overflowWrap: "anywhere", display: "block", mt: 0.5 }}
                      >
                        {task.error}
                      </Typography>
                    )}
                    <Stack direction="row" spacing={1} flexWrap="wrap">
                      {task.status === "failed" && (
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<RefreshIcon />}
                          onClick={() => retryTask(task)}
                        >
                          {strings.retry}
                        </Button>
                      )}
                      {task.type === "upload" &&
                        (task.status === "pending" || task.status === "in-progress") && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<PauseIcon />}
                            onClick={() => actions.pause(task.id)}
                          >
                            {strings.pause}
                          </Button>
                        )}
                      {task.type === "upload" && task.status === "paused" && (
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<PlayArrowIcon />}
                          onClick={() => actions.resume(task.id)}
                        >
                          {strings.resume}
                        </Button>
                      )}
                      {task.status !== "completed" && task.status !== "canceled" && (
                        <Button
                          size="small"
                          color="error"
                          startIcon={<CancelIcon />}
                          onClick={() => actions.cancel(task.id)}
                        >
                          {strings.cancelTransfer}
                        </Button>
                      )}
                    </Stack>
                  </Stack>
                );
              })}
            </Stack>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button startIcon={<RefreshIcon />} disabled={!tasks.some(task => task.status === "failed")} onClick={() => tasks.filter(task => task.status === "failed").forEach(retryTask)}>{strings.retryAllFailed}</Button>
        {tasks.some((task) => task.type === "upload") && (
          <Button
            startIcon={globalPaused ? <ResumeAllIcon /> : <PauseAllIcon />}
            onClick={globalPaused ? actions.resumeAll : actions.pauseAll}
            disabled={
              !globalPaused &&
              !tasks.some(
                (task) =>
                  task.type === "upload" &&
                  (task.status === "pending" ||
                    task.status === "in-progress" ||
                    task.status === "paused")
              )
            }
          >
            {globalPaused ? strings.resumedAll : strings.pausedAll}
          </Button>
        )}
        <Button onClick={actions.clearFailed}>{strings.clearFailed}</Button>
        <Button onClick={actions.clearCompleted}>{strings.clearCompleted}</Button>
        <Button onClick={onClose}>{strings.close}</Button>
      </DialogActions>
    </Dialog>
  );
}

function taskStatusText(overallSpeed: number, overallEta: string) {
  const speed = humanReadableSpeed(overallSpeed);
  const parts = [speed, overallEta ? translate("etaRemaining", { time: overallEta }) : ""].filter(Boolean);
  return parts.length ? ` · ${parts.join(" · ")}` : "";
}

export default TransferManager;
