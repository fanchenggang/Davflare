import type { Entry, Mount } from "../../shared/mounts";
import { authFetch } from "./auth";
import { strings } from "./strings";

const messages: Record<string, string> = {
  DISABLED: "mountApiExternalStorageIsDisabled",
  INVALID_FIELD: "mountApiCheckRequiredFieldsAndFormats",
  INVALID_ENDPOINT: "mountApiUseAnExternalHTTPSAddressWithout",
  INVALID_PATH: "mountApiCheckTheDirectoryPath",
  INVALID_KEY: "mountApiInvalidDeploymentKey",
  INVALID_CONFIG: "mountApiInvalidMountRegistryCheckYourBackup",
  CREDENTIALS_LOCKED: "mountApiRestoreTheKeyOrReEnter",
  UPSTREAM_AUTH: "mountApiCheckTheStorageAccountAndPermissions",
  BINDING_MISSING: "mountApiWorkerBindingUnavailable",
  STALE_CONFIG: "mountApiSettingsHaveChangedRefreshAndTry",
  NOT_FOUND: "mountApiFileOrMountNoLongerExists",
  MOUNT_UNAVAILABLE: "mountApiMountChangedOrDisabledReopenIt",
  TARGET_CHANGED: "mountApiFileTypeChangedRefreshFirst",
  RATE_LIMIT: "mountApiStorageRateLimitedRetryLater",
  TOO_LARGE: "mountApiTooLargeChooseASmallerFolder",
  QUOTA: "mountApiNotEnoughR2CapacityToSave",
  BAD_RESPONSE: "mountApiInvalidStorageResponse",
  UPSTREAM_ERROR: "mountApiStorageUnavailableCheckTheAddressAnd",
};

export function mountMessage(code: string) {
  return strings[messages[code] || messages.UPSTREAM_ERROR];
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
