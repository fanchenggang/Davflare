import type { Entry, Mount } from "../../shared/mounts";
import { authFetch } from "./auth";
import { getLang } from "./strings";

const messages: Record<string, [string, string]> = {
  DISABLED: ["未启用外部存储", "External storage is disabled"],
  INVALID_FIELD: ["请检查必填项与格式", "Check required fields and formats"],
  INVALID_ENDPOINT: [
    "请使用外部 HTTPS 地址，不含账号或查询参数",
    "Use an external HTTPS address without credentials or query parameters",
  ],
  INVALID_PATH: ["请检查目录路径", "Check the directory path"],
  INVALID_KEY: ["部署密钥格式不正确", "Invalid deployment key"],
  INVALID_CONFIG: ["挂载配置损坏，请检查备份", "Invalid mount registry. Check your backup."],
  CREDENTIALS_LOCKED: [
    "凭据解密失败，请恢复密钥或重新输入账号和密码",
    "Restore the key or re-enter credentials",
  ],
  UPSTREAM_AUTH: ["网盘授权失败，请检查账号和权限", "Check the storage account and permissions"],
  BINDING_MISSING: ["未找到插件绑定", "Worker binding unavailable"],
  STALE_CONFIG: ["配置已变更，请刷新后重试", "Settings have changed. Refresh and try again."],
  NOT_FOUND: ["文件或挂载已不存在", "File or mount no longer exists"],
  MOUNT_UNAVAILABLE: ["挂载已更改或停用，请重新打开", "Mount changed or disabled. Reopen it."],
  TARGET_CHANGED: ["文件类型已变化，请刷新", "File type changed. Refresh first."],
  RATE_LIMIT: ["网盘请求过于频繁，请稍后重试", "Storage rate limited. Retry later."],
  TOO_LARGE: [
    "内容过大，请选择较小的目录或下载文件",
    "Too large. Choose a smaller folder or download the file.",
  ],
  QUOTA: ["R2 剩余容量不足，无法保存", "Not enough R2 capacity to save changes"],
  BAD_RESPONSE: ["无法解析网盘响应", "Invalid storage response"],
  UPSTREAM_ERROR: [
    "网盘暂不可用，请检查地址和连接",
    "Storage unavailable. Check the address and connection.",
  ],
};

export function mountMessage(code: string) {
  return (messages[code] || messages.UPSTREAM_ERROR)[getLang() === "zh" ? 0 : 1];
}

export async function mountRequest(path: string, init: RequestInit = {}) {
  const response = await authFetch("/api/mounts/" + path, init);
  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as { code: string };
    throw new Error(mountMessage(response.status === 507 ? "QUOTA" : error.code));
  }
  return response;
}

export async function mountJson<T>(path: string, value?: unknown, signal?: AbortSignal): Promise<T> {
  const init =
    value === undefined
      ? { signal }
      : {
          signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(value),
        };
  return (await (await mountRequest(path, init)).json()) as T;
}

export function resource(mount: Mount, action: string, path: string, options: Record<string, string> = {}) {
  return (
    mount.id +
    "/" +
    action +
    "?" +
    new URLSearchParams({
      path,
      targetRevision: String(mount.targetRevision),
      ...options,
    })
  );
}

// Metadata may be missing or stale if the upstream file was replaced.
export async function previewBlob(response: Response, limit: number) {
  let remaining = limit;
  if (!response.body) return response.blob();
  const limited = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        remaining -= chunk.byteLength;
        if (remaining < 0) throw new Error(mountMessage("TOO_LARGE"));
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(limited, { headers: response.headers }).blob();
}

// Stream large downloads to disk on browsers that support a save picker.
type SaveWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName: string;
  }) => Promise<{ createWritable: () => Promise<WritableStream<Uint8Array>> }>;
};
export async function downloadFile(mount: Mount, path: string, file: Entry, signal: AbortSignal) {
  const handle = await (window as SaveWindow).showSaveFilePicker?.({ suggestedName: file.name });
  const response = await mountRequest(resource(mount, "content", path, { mode: "download" }), { signal });
  if (handle && response.body) {
    await response.body.pipeTo(await handle.createWritable(), { signal });
    return;
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
