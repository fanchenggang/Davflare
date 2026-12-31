import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { ChevronRight, ExpandMore, FolderOutlined, Refresh } from "@mui/icons-material";
import { permissions, validPath, type KeyPolicy, type Permission } from "../shared/keyPolicy";
import { authFetch } from "./app/auth";
import { getLang } from "./app/strings";

const tr = (zh: string, en: string) => (getLang().startsWith("zh") ? zh : en);
const label = (p: Permission) =>
  tr(
    { read: "读取", upload: "上传", modify: "修改", delete: "删除", share: "分享", publish: "发布" }[p],
    p,
  );
export const defaults = (): KeyPolicy => ({ directories: "all", permissions: ["read"], confirm: true });
export function describe(policy?: KeyPolicy) {
  if (!policy) return tr("原有通用密钥 · 沿用原权限", "Legacy key · original access");
  return [
    policy.directories === "all"
      ? tr("全部目录", "All folders")
      : policy.directories.length
        ? policy.directories.join(" · ")
        : tr("请选择目录", "Select a folder"),
    policy.permissions.map(label).join(" / ") || tr("请选择操作权限", "Select permissions"),
    policy.confirm ? tr("智能确认", "Review required") : tr("直接执行", "Direct execution"),
  ].join(" · ");
}
function Folders({
  folder,
  selected,
  change,
}: {
  folder: string;
  selected: string[];
  change: (paths: string[]) => void;
}) {
  const [rows, setRows] = useState<string[]>(),
    [expanded, setExpanded] = useState<string[]>([]);
  const [error, setError] = useState(false),
    [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    call<string>({ action: "folders", folder }, controller.signal)
      .then(({ items }) => {
        if (!controller.signal.aborted) setRows(items.filter(validPath));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [folder, attempt]);
  if (error)
    return (
      <Alert
        severity="warning"
        action={<Button onClick={() => retry(attempt + 1)}>{tr("重试", "Retry")}</Button>}
      >
        {tr(
          "无法读取目录，请检查服务端版本和连接。",
          "Could not load folders. Check server version and connection.",
        )}
      </Alert>
    );
  if (!rows?.length)
    return (
      <Typography variant="body2" color="text.secondary">
        {rows ? tr("没有子目录", "No subfolders") : tr("正在加载…", "Loading…")}
      </Typography>
    );
  return (
    <Box>
      {rows.map((key) => {
        const checked = selected.includes(key);
        const inherited = selected.some((x) => key.startsWith(x + "/"));
        const open = expanded.includes(key);
        const rest = selected.filter((x) => x !== key && !x.startsWith(key + "/"));
        return (
          <Box key={key}>
            <Stack direction="row" alignItems="center">
              <Checkbox
                checked={checked || inherited}
                disabled={inherited}
                indeterminate={!checked && !inherited && selected.some((x) => x.startsWith(key + "/"))}
                slotProps={{ input: { "aria-label": key } }}
                onChange={() => change(checked ? rest : [...rest, key])}
              />
              <Button
                aria-expanded={open}
                color="inherit"
                onClick={() => setExpanded(open ? expanded.filter((x) => x !== key) : [...expanded, key])}
                startIcon={open ? <ExpandMore /> : <ChevronRight />}
                sx={{ textTransform: "none", textAlign: "left", overflowWrap: "anywhere", minWidth: 0 }}
              >
                <FolderOutlined color="primary" sx={{ mr: 1 }} />
                {key.split("/").pop()}
              </Button>
            </Stack>
            {open && (
              <Box sx={{ pl: 2, borderLeft: 1, borderColor: "divider" }}>
                <Folders folder={key} selected={selected} change={change} />
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
export function KeyAccess({ policy, change }: { policy: KeyPolicy; change: (p: KeyPolicy) => void }) {
  const all = policy.directories === "all";
  return (
    <Stack spacing={1.25} sx={{ border: 1, borderColor: "divider", p: 2, borderRadius: 3 }}>
      <Typography variant="subtitle2">{tr("目录范围", "Folder scope")}</Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={all ? "all" : "selected"}
        color="primary"
        onChange={(_, v) => v && change({ ...policy, directories: v === "all" ? "all" : [] })}
      >
        <ToggleButton value="all">{tr("全部目录", "All folders")}</ToggleButton>
        <ToggleButton value="selected">{tr("指定目录", "Selected folders")}</ToggleButton>
      </ToggleButtonGroup>
      {policy.directories !== "all" && (
        <>
          <Typography variant="caption" color="text.secondary">
            {tr(
              "勾选后包含当前和未来的子目录。点击目录名称展开。",
              "Includes current and future subfolders. Select a name to expand.",
            )}
          </Typography>
          <Box sx={{ maxHeight: 220, overflow: "auto" }}>
            <Folders
              folder=""
              selected={policy.directories}
              change={(directories) => change({ ...policy, directories })}
            />
          </Box>
        </>
      )}
      <Typography variant="subtitle2">{tr("操作权限", "Permissions")}</Typography>
      <Box display="grid" sx={{ gridTemplateColumns: "repeat(auto-fit,minmax(110px,1fr))" }}>
        {permissions.map((p) => (
          <FormControlLabel
            key={p}
            label={label(p)}
            control={
              <Checkbox
                checked={policy.permissions.includes(p)}
                onChange={(_, v) =>
                  change({
                    ...policy,
                    permissions: v ? [...policy.permissions, p] : policy.permissions.filter((x) => x !== p),
                  })
                }
              />
            }
          />
        ))}
      </Box>
      <FormControlLabel
        label={tr("智能确认", "Review actions")}
        control={
          <Switch checked={policy.confirm} onChange={(_, confirm) => change({ ...policy, confirm })} />
        }
      />
      <Typography variant="body2" color="text.secondary">
        {policy.confirm
          ? tr(
              "可直接查找。读取正文、写入、删除和对外分享需在「待确认任务」审核。",
              "Search directly. Review content access, changes, deletion and sharing in Pending requests.",
            )
          : tr(
              "授权内的操作直接执行，适合自动化脚本。",
              "Allowed operations run immediately, including unattended scripts.",
            )}
      </Typography>
      <Typography variant="body2" sx={{ color: "primary.main", overflowWrap: "anywhere" }}>
        {describe(policy)}
      </Typography>
    </Stack>
  );
}

const names: Record<string, string> = {
  file_upload: "上传文件",
  file_delete: "移入回收站",
  file_move: "移动或重命名",
  file_read: "读取文件内容",
  folder_create: "创建目录",
  history_diff: "查看版本差异",
  history_restore: "恢复历史版本",
  trash_recover: "还原回收站项目",
  bookmark_check: "检查书签链接",
  bookmark_edit: "整理书签",
  bookmark_add: "添加书签",
  bookmark_dedupe: "合并重复书签",
  bookmark_read: "读取书签详情",
  collection_create: "创建集合",
  collection_add: "向集合添加资料",
  collection_publish: "公开精选内容",
  collection_revoke: "撤销精选分享",
  share_new: "创建分享链接",
  share_stop: "撤销分享",
  share_limit: "更改下载限制",
  share_renew: "分享续期 7 天",
  collect_new: "创建收件链接",
  collect_disable: "停用收件链接",
  image_publish: "发布图片",
  image_rename: "重命名图片",
  image_remove: "删除图片",
  site_deploy: "发布站点",
  site_remove: "下线站点",
  schedule_create: "创建定时检查",
  schedule_control: "调整定时检查",
  schedule_cancel: "取消定时检查",
};
const fields: Record<string, string> = {
  path: "路径",
  from: "原路径",
  to: "目标路径",
  purpose: "用途",
  size: "字节数",
  offset: "起始字节",
  title: "标题",
  count: "数量",
  library: "书签库",
  folder: "目录",
  tags: "标签",
  interval: "间隔（分钟）",
  event: "事件",
  notify: "推送通知",
  target: "通知目标",
  expiresInHours: "有效小时数",
  expiresAt: "到期时间",
  limit: "下载限制",
  protected: "设有提取码",
  mode: "分享方式",
  first: "首次执行",
  items: "项目",
  add: "新增资料",
  files: "文件",
  source: "来源",
  name: "名称",
  paused: "已暂停",
  warning: "注意",
};
function ReviewItem({ action, summary }: { action: string; summary: Record<string, unknown> }) {
  return (
    <Box component="span" sx={{ display: "block", overflowWrap: "anywhere", minWidth: 0 }}>
      <strong>{tr(names[action] || action, action.replaceAll("_", " "))}</strong>
      {Object.entries(summary).map(([key, value]) => (
        <Typography component="span" variant="body2" key={key} display="block" color="text.secondary">
          {tr(fields[key] || key, key)} ·{" "}
          {typeof value === "boolean"
            ? value
              ? tr("是", "Yes")
              : tr("否", "No")
            : typeof value === "object"
              ? JSON.stringify(value)
              : String(value)}
        </Typography>
      ))}
    </Box>
  );
}
type Job = {
  id: string;
  kind: string;
  keyName: string;
  keyId?: string;
  expires: number;
  items: { action: string; summary: Record<string, unknown> }[];
};
async function call<T = Job>(input: unknown, signal?: AbortSignal) {
  const res = await authFetch("/api/actions", {
    signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    items: T[];
    results?: { ok: boolean; error: string }[];
    state: string;
    error?: string;
  };
  if (!res.ok) throw Error(data.error || String(res.status));
  return data;
}
export function PendingRequests() {
  const [jobs, show] = useState<Job[]>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [result, setResult] = useState("");
  const [selected, select] = useState<Record<string, number[]>>({});
  async function refresh(input?: unknown) {
    wait(true);
    fail("");
    setResult("");
    try {
      if (input) {
        const data = await call(input);
        const failed = data.results?.filter((x: { ok: boolean }) => x.ok === false) ?? [];
        if (failed.length)
          fail(
            tr("部分操作失败，请核对结果", "Some actions failed") +
              " · " +
              failed.map((x: { error: string }) => x.error).join(", "),
          );
        else
          setResult(
            data.state === "denied"
              ? tr("已拒绝", "Denied")
              : data.state === "approved"
                ? tr("已授权本次读取", "One-time read approved")
                : tr("已完成", "Completed"),
          );
      }
      show((await call({ action: "pending" })).items);
      select({});
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Box>
      <Button startIcon={<Refresh />} loading={busy} onClick={() => refresh()}>
        {tr("待确认任务", "Pending requests")}
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
      {result && <Alert severity="success">{result}</Alert>}
      {jobs?.length === 0 && (
        <Typography variant="body2">{tr("暂无待确认任务", "No pending requests")}</Typography>
      )}
      {jobs?.map((job) => {
        const picked = selected[job.id] ?? [];
        return (
          <Stack
            key={job.id}
            spacing={1}
            sx={{
              p: 1.5,
              border: 1,
              borderColor: "divider",
              borderRadius: 3,
              mb: 1,
              overflowWrap: "anywhere",
            }}
          >
            <Typography fontWeight={600}>
              {job.keyName} {job.keyId && "#" + job.keyId.slice(-8)} ·{" "}
              {new Date(job.expires).toLocaleString()} {tr("到期", "expiry")}
            </Typography>
            <Typography variant="caption">{job.id}</Typography>
            {job.kind === "content" && (
              <Alert severity="info">
                {tr(
                  "接收方为持有此密钥的外部客户端。批准后仅可领取一次，无法验证客户端后续使用的模型。",
                  "Only the client holding this key can retrieve the data once. Its downstream model cannot be verified.",
                )}
              </Alert>
            )}
            {["delete", "share", "publish"].includes(job.kind) && (
              <Alert severity="warning">
                {tr("请核对所选项目及对外可见范围。", "Check the selection and public visibility.")}
              </Alert>
            )}
            {job.items.length > 1 && (
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Typography variant="body2">
                  {picked.length} / {job.items.length}{" "}
                  {tr("项已选，其他将跳过", "selected. Others will be skipped.")}
                </Typography>
                <Button
                  size="small"
                  disabled={busy}
                  onClick={() =>
                    select({
                      ...selected,
                      [job.id]: picked.length === job.items.length ? [] : job.items.map((_, i) => i),
                    })
                  }
                >
                  {picked.length === job.items.length
                    ? tr("清空选择", "Clear selection")
                    : tr("全选", "Select all")}
                </Button>
              </Stack>
            )}
            {job.items.map((item, i) => (
              <FormControlLabel
                key={i}
                sx={{ alignItems: "start" }}
                control={
                  <Checkbox
                    checked={picked.includes(i)}
                    onChange={(_, v) =>
                      select({ ...selected, [job.id]: v ? [...picked, i] : picked.filter((n) => n !== i) })
                    }
                  />
                }
                label={<ReviewItem {...item} />}
              />
            ))}
            <Stack direction="row" spacing={1}>
              <Button
                disabled={busy || !picked.length}
                variant="contained"
                onClick={() => refresh({ action: "approve", id: job.id, selected: picked })}
              >
                {tr("确认所选", "Approve selected")} ({picked.length})
              </Button>
              <Button disabled={busy} color="error" onClick={() => refresh({ action: "deny", id: job.id })}>
                {tr("拒绝", "Deny")}
              </Button>
            </Stack>
          </Stack>
        );
      })}
    </Box>
  );
}
