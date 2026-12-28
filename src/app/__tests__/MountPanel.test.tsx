import { fireEvent, render, screen, waitFor, within, act, renderHook } from "@testing-library/react";
import MountPanel from "../../MountPanel";
import { setLang } from "../strings";
import { useHashRoute } from "../route";
import { parseAppConfig } from "../features";
import { downloadFile, mountMessage, mountRequest, previewBlob } from "../mountApi";
import type { Mount } from "../../../shared/mounts";
import { vi } from "vitest";

const mount: Mount = {
  id: "m1",
  name: "Music NAS",
  kind: "webdav",
  root: "audio",
  endpoint: "https://nas.example.org",
  enabled: true,
  targetRevision: 1,
};
const worker: Mount = {
  id: "m2",
  name: "Demo",
  kind: "worker",
  binding: "MOUNT_WORKER_DEMO",
  profile: "demo",
  root: "",
  enabled: false,
  targetRevision: 1,
};
const folder = { name: "Live", isDir: true, size: null, contentType: "application/x-directory" };
const text = { name: "test.txt", isDir: false, size: 4, contentType: "text/plain" };
const app = { ...text, name: "app.apk", contentType: "application/octet-stream" };
const config = { mounts: [mount, worker], revision: "r", bindings: [worker.binding] };
const response = (value: unknown, status = 200) => Response.json(value, { status });
const fetcher = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  if (url === "/api/mounts/manage") return response(config);
  if (url.includes("/list?"))
    return response({
      items: [folder, text, app],
      nextCursor: url.includes("cursor=next") ? undefined : "next",
    });
  if (url.includes("/content?")) return new Response("note", { headers: { "Content-Type": "text/plain" } });
  if (url.includes("m1/shares")) return response({ token: "ext_id" });
  if (url.endsWith("/shares"))
    return response([
      {
        token: "ext_id",
        mountId: "m1",
        targetRevision: 1,
        name: "Live",
        path: "Live",
        hasExtractCode: true,
      },
    ]);
  if (url.endsWith("/test")) return response({ readable: true });
  return response({ ok: !!init });
});
const navigate = vi.fn();
const browse = (path = "") => (
  <MountPanel mode="browse" route={{ kind: "mounts", id: "m1", path }} navigate={navigate} />
);
beforeEach(() => {
  setLang("en");
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("confirm", () => true);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn(async () => undefined) },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.location.hash = "";
});

test("R2-only config remains opt-in and legacy folder links stay separate", async () => {
  expect(parseAppConfig({})).not.toHaveProperty("mountsEnabled");
  expect(parseAppConfig({ mountsEnabled: true }).mountsEnabled).toBe(true);
  window.history.replaceState(null, "", "#/mounts/photos/");
  const { result } = renderHook(() => useHashRoute());
  expect(result.current[0]).toEqual({ kind: "folder", path: "mounts/photos/" });
  await act(async () => {
    result.current[1]({ kind: "mounts", id: "m1", path: "a #/曲" });
    await new Promise((r) => setTimeout(r, 5));
  });
  expect(result.current[0]).toEqual({ kind: "mounts", id: "m1", path: "a #/曲" });
  expect(fetcher).not.toHaveBeenCalled();
});

test("browse selects a mount, handles disabled, removed and empty configurations", async () => {
  const view = render(<MountPanel mode="browse" navigate={navigate} />);
  fireEvent.click(await screen.findByText("Music NAS"));
  expect(navigate).toHaveBeenCalledWith({ kind: "mounts", id: "m1" });
  fireEvent.click(screen.getByLabelText("Feature switches"));
  expect(navigate).toHaveBeenCalledWith({ kind: "settings" });
  view.rerender(<MountPanel mode="browse" route={{ kind: "mounts", id: "m2" }} navigate={navigate} />);
  fireEvent.click(await screen.findByText("Back"));
  expect(navigate).toHaveBeenCalledWith({ kind: "mounts" });
  view.unmount();
  fetcher.mockResolvedValueOnce(response({ ...config, mounts: [] }));
  render(<MountPanel mode="browse" navigate={navigate} />);
  fireEvent.click(await screen.findByText("Open settings"));
});

test("editor probes before saving, handles validation failures and removes without deleting files", async () => {
  render(<MountPanel mode="settings" navigate={navigate} />);
  fireEvent.click(await screen.findByText("Add storage"));
  const box = within(screen.getByRole("dialog"));
  fireEvent.change(box.getByLabelText("Display name"), { target: { value: "Test NAS" } });
  fireEvent.change(box.getByLabelText("Service URL"), { target: { value: mount.endpoint } });
  fireEvent.change(box.getByLabelText("Username"), { target: { value: "test" } });
  fireEvent.change(box.getByLabelText("Password"), { target: { value: "secret" } });
  fetcher.mockResolvedValueOnce(response({ code: "UPSTREAM_AUTH" }, 502));
  fireEvent.click(box.getByText("Test connection"));
  expect(await box.findByText(/Check the storage/)).toBeVisible();
  fireEvent.click(box.getByText("Test connection"));
  expect(await box.findByText(/Root directory is readable/)).toBeVisible();
  fireEvent.click(box.getByText("Save"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fetcher.mock.calls.find(([url]) => url.endsWith("/save"))?.[1]?.body).toContain("Test NAS");
  fireEvent.click(await screen.findByText("Music NAS"));
  expect(screen.getByLabelText("Password")).toHaveValue("");
  fireEvent.click(screen.getByLabelText("Enabled"));
  fireEvent.click(screen.getByText("Remove"));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.endsWith("/remove"))).toBe(true));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(await screen.findByText("Demo"));
  expect(await screen.findByLabelText("Profile ID")).toHaveValue("demo");
  fireEvent.click(screen.getByText("Cancel"));
});

test("folder navigation, paging, preview, share conflict and protected link copy", async () => {
  render(browse("parent/child"));
  fireEvent.click(await screen.findByText("Live"));
  expect(navigate).toHaveBeenCalledWith({ kind: "mounts", id: "m1", path: "parent/child/Live" });
  fireEvent.click(screen.getByText("parent"));
  fireEvent.click(screen.getByText("Music NAS"));
  fireEvent.click(screen.getByLabelText("Back"));
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(await screen.findByText("Previous"));
  fireEvent.click(await screen.findByText("test.txt"));
  expect(await screen.findByText("note")).toBeVisible();
  fireEvent.click(screen.getByText("Close"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByLabelText("Share Live"));
  expect(screen.getByText(/future files/)).toBeVisible();
  fireEvent.change(screen.getByLabelText(/Access code/), { target: { value: "1234" } });
  fetcher.mockResolvedValueOnce(response({ code: "TARGET_CHANGED" }, 409));
  fireEvent.click(screen.getByText("Create link"));
  expect(await screen.findByText(/File type changed/)).toBeVisible();
  fireEvent.click(screen.getByText("Create link"));
  fireEvent.click(await screen.findByText("Copy link"));
  expect(await screen.findByText("Copied")).toBeVisible();
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(location.origin + "/share/ext_id");
  fireEvent.click(screen.getByText("Done"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByLabelText("Share test.txt"));
  expect(screen.getByText(/Replacements/)).toBeVisible();
  fireEvent.click(screen.getByText("Cancel"));
});

test("external links are revocable separately from R2", async () => {
  render(<MountPanel mode="links" navigate={navigate} />);
  const revoke = await screen.findByText("Revoke");
  await act(async () => {
    fireEvent.click(revoke);
  });
  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(([url, init]) => url.endsWith("/shares/ext_id") && init?.method === "DELETE"),
    ).toBe(true),
  );
  await screen.findByText("Revoke");
});

test("retry load, show disabled actions, handle download cancellation and failures", async () => {
  fetcher.mockResolvedValueOnce(response({ code: "BINDING_MISSING" }, 503));
  render(browse());
  fireEvent.click(await screen.findByText("Retry"));
  expect(await screen.findByText("Live")).toBeVisible();
  vi.stubGlobal(
    "showSaveFilePicker",
    vi
      .fn()
      .mockRejectedValueOnce(new DOMException("cancel", "AbortError"))
      .mockRejectedValue(new Error("Disk full")),
  );
  fireEvent.click(screen.getByText("app.apk"));
  await waitFor(() => expect(screen.queryByText("Cancel download")).toBeNull());
  fireEvent.click(screen.getByLabelText("Download app.apk"));
  expect(await screen.findByText("Disk full")).toBeVisible();
  fireEvent.click(screen.getByLabelText("Refresh"));
  await screen.findByText("Live");
});

test("caps streamed media even when a replacement is larger than advertised", async () => {
  expect(
    (await previewBlob(new Response("1234", { headers: { "content-type": "image/png" } }), 4)).type,
  ).toBe("image/png");
  await expect(previewBlob(new Response("12345"), 4)).rejects.toThrow(/Too large/);
});

test("safe request errors and browser save fallback", async () => {
  const old = URL.createObjectURL;
  const create = vi.fn(() => "blob:download");
  URL.createObjectURL = create;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    await downloadFile(mount, "app.apk", app, new AbortController().signal);
    expect(create).toHaveBeenCalledOnce();
    fetcher.mockResolvedValueOnce(new Response("", { status: 507 }));
    await expect(mountRequest("x")).rejects.toThrow(/capacity/);
    setLang("zh");
    expect(mountMessage("invalid")).toContain("网盘");
  } finally {
    URL.createObjectURL = old;
  }
});
