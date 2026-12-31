import { vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { authFetch } from "../auth";
import FileOrganization from "../../FileOrganization";
import LibraryDialog from "../../LibraryDialog";
import ImageReview from "../../ImageReview";
import ImageTools from "../../ImageTools";
import ShareOptions from "../../ShareOptions";
import { LibraryProvider, duplicates, scan } from "../library";
import { photoLinks, processPhoto, inspectPhoto, original } from "../imageTools";
import { windowRange } from "../useFileWindow";
import { strings } from "../strings";
vi.mock("../auth", () => ({
  authFetch: vi.fn(),
  useAuth: () => ({ username: "alice" }),
  getApiBase: () => "https://drive.example",
}));
vi.mock("exifr", () => ({ parse: async () => ({ Make: "test", ISO: 100 }) }));
vi.mock("@jsquash/avif/encode.js", () => ({ default: async () => new ArrayBuffer(10) }));
const api = vi.mocked(authFetch);
const file = {
  key: "file.png",
  name: "file.png",
  etag: "etag",
  size: 123,
  uploaded: "2026-01-10",
  contentType: "image/png",
  isDir: false,
};
const image = { ...file, id: "123", url: "https://i.example/i/123", markdown: "![](url)" };
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (label: string | RegExp) => fireEvent.click(screen.getByText(label));
beforeEach(() => {
  localStorage.clear();
  api.mockReset();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("persists marks per account, handles history and resets folder styles", async () => {
  const restore = vi.fn();
  const view = render(
    <LibraryProvider>
      <FileOrganization file={file} onRestore={restore} />
    </LibraryProvider>
  );
  click(/☆/);
  change(strings.fileTags, "work");
  const key = localStorage.key(0)!;
  expect(key).toContain("alice");
  expect(JSON.parse(localStorage.getItem(key)!).marks[0]).toMatchObject({
    star: true,
    tags: "work",
  });
  api
    .mockResolvedValueOnce(Response.json({ enabled: false, versions: [] }))
    .mockResolvedValueOnce(Response.json({ enabled: true, versions: [] }))
    .mockResolvedValueOnce(
      Response.json({ enabled: true, versions: [{ id: "v1", at: file.uploaded, size: 1 }] })
    )
    .mockResolvedValueOnce(new Response());
  for (const text of [strings.historyDisabled, strings.historyEmpty]) {
    click(strings.versions);
    await screen.findByText(text);
  }
  click(strings.versions);
  fireEvent.click(await screen.findByText(new RegExp(strings.restoreBtn)));
  await waitFor(() => expect(restore).toHaveBeenCalled());
  expect(api.mock.calls.at(-1)?.[0]).toContain("id=v1");
  view.rerender(
    <LibraryProvider>
      <FileOrganization file={{ ...file, key: "folder", isDir: true }} />
    </LibraryProvider>
  );
  change(strings.folderColor, "#123456");
  change(strings.folderCover, "📚");
  click(strings.resetMark);
  expect(screen.getByLabelText(strings.folderCover)).toHaveValue("");
});
it("scans pages, filters size, date and name and routes selection to confirmation", async () => {
  const trash = vi.fn(),
    open = vi.fn();
  const other = { ...file, key: "sites/copy.png" };
  api
    .mockResolvedValueOnce(Response.json({ items: [file], totals: { trash: 1 }, cursor: "2" }))
    .mockResolvedValueOnce(
      Response.json({ items: [other], totals: { trash: 2 }, cursor: null })
    );
  render(
    <LibraryProvider>
      <LibraryDialog onOpen={open} onClose={vi.fn()} onTrash={trash} />
    </LibraryProvider>
  );
  click(strings.buildIndex);
  await screen.findByText(other.key);
  expect(api.mock.calls[1][0]).toContain("cursor=2");
  click(strings.largeFiles);
  click(strings.similarFiles);
  change(strings.minMB, "2");
  expect(screen.queryByText(file.key)).toBeNull();
  change(strings.minMB, "0");
  change(strings.maxMB, "1");
  change(strings.fromDate, "2026-01-01");
  change(strings.untilDate, "2026-01-10");
  change(strings.tagSearch, "FILE");
  click(file.key);
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ key: file.key }));
  click(strings.delete);
  expect(trash).toHaveBeenCalledWith([file.key]);
  expect(duplicates([file, { ...file, isDir: true }])).toEqual([]);
  api.mockResolvedValueOnce(new Response(null, { status: 500 }));
  await expect(scan(new AbortController().signal, vi.fn())).rejects.toThrow();
});
it("patches theme, enforces tracking for quotas and reports save failures", async () => {
  const onSaved = vi.fn(),
    onError = vi.fn();
  render(
    <ShareOptions
      share={{ token: "abc", name: "name", url: "url", key: "path", expiresAt: null }}
      onClose={vi.fn()}
      onSaved={onSaved}
      onError={onError}
    />
  );
  change(strings.brandTitle, "Test");
  change(strings.brandIcon, "A");
  change(strings.accentColor, "#112233");
  fireEvent.click(screen.getByRole("checkbox", {name: strings.trackVisits}));
  change(strings.limitDownloads, "10");
  expect(screen.getByRole("checkbox", {name: strings.trackVisits})).toBeDisabled();
  api
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(new Response());
  click(strings.save);
  await waitFor(() => expect(onError).toHaveBeenCalled());
  click(strings.save);
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(JSON.parse(String(api.mock.calls[1][1]?.body))).toMatchObject({
    brand: "Test",
    limit: 10,
  });
});
it("only archives candidates after a complete scan and permits recovery", async () => {
  const reload = vi.fn(async () => {});
  render(<ImageReview images={[image, { ...image, id: "used" }]} reload={reload} />);
  click(strings.photoReview);
  for (const restore of [false, true]) {
    api
      .mockResolvedValueOnce(
        Response.json({
          refs: ["used"],
          hidden: [{ id: "hidden", name: "previous" }],
          skipped: 1,
          cursor: "",
        })
      )
      .mockResolvedValueOnce(new Response());
    click(strings.reviewStart);
    fireEvent.click(
      await screen.findByText(restore ? /previous/ : new RegExp(strings.archiveImages))
    );
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(restore ? 2 : 1));
    expect(api.mock.calls.at(-1)?.[0]).toContain(
      restore ? "id=hidden&restore=1" : "id=123&restore=0"
    );
  }
  api.mockResolvedValueOnce(new Response(null, { status: 500 }));
  click(strings.reviewStart);
  await screen.findByText(strings.reviewFailed);
});
it("encodes raster images with a watermark and reads metadata locally", async () => {
  const input = new File(["test"], "test.png", { type: "image/png" });
  const close = vi.fn(),
    fillText = vi.fn();
  vi.stubGlobal("createImageBitmap", async () => ({ width: 800, height: 400, close }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    fillText,
    getImageData: vi.fn(),
  } as any);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback, type) =>
    callback(new Blob(["test"], { type }))
  );
  expect(await processPhoto(input, original)).toBe(input);
  const options = { ...original, format: "webp", watermark: "test", edge: 400 };
  expect((await processPhoto(input, options)).name).toBe("test.webp");
  expect((await processPhoto(input, { ...options, format: "avif" })).type).toBe("image/avif");
  expect(fillText).toHaveBeenCalledTimes(2);
  expect(await inspectPhoto(input)).toContain("ISO 100");
  expect(close).toHaveBeenCalledTimes(3);
  await expect(processPhoto(new File([], "bad"), options)).rejects.toThrow();
});
it("exports selected links and escapes HTML attributes", async () => {
  const writeText = vi.fn(),
    notify = vi.fn(),
    update = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(
    <ImageTools
      images={[image]}
      options={{ ...original, format: "webp" }}
      change={update}
      notify={notify}
    />
  );
  change(strings.photoEdge, "123");
  change(strings.photoStamp, "test");
  fireEvent.change(screen.getByRole("slider"), { target: { value: "43" } });
  expect(update).toHaveBeenCalledTimes(3);
  click(strings.photoGallery);
  const [all, one] = screen.getAllByRole("checkbox");
  fireEvent.click(one);
  fireEvent.click(one);
  fireEvent.click(all);
  click(/Markdown/);
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(image.markdown));
  expect(photoLinks([{ ...image, name: '" test' }], "HTML")).toContain("&quot;");
  expect(photoLinks([image], "URL")).toBe(image.url);
});
it("keeps window bounds aligned with each responsive grid", () => {
  for (const width of [375, 700, 1000, 1300])
    for (const density of ["compact", "standard"] as const) {
      const range = windowRange(10000, width, 3200, 600, "grid", density);
      expect(range.start % range.cols).toBe(0);
      expect(
        range.before + range.after + ((range.end - range.start) / range.cols) * range.pitch
      ).toBe(Math.ceil(10000 / range.cols) * range.pitch);
    }
});

it("removes stale local marks without touching storage on the server", async () => {
  localStorage.setItem(
    'davflare.library.["https://drive.example","alice"]',
    JSON.stringify({ marks: [{ key: "old", star: true, isDir: false }], samples: [] })
  );
  render(
    <LibraryProvider>
      <LibraryDialog onOpen={vi.fn()} onClose={vi.fn()} onTrash={vi.fn()} />
    </LibraryProvider>
  );
  click(strings.removeMark);
  expect(screen.queryByText(/★ old/)).toBeNull();
  expect(api).not.toHaveBeenCalled();
});

it("sync is opt-in, preserves an offline edit, and requires a decision on a same-file conflict", async () => {
  const scope = 'davflare.library.["https://drive.example","alice"]';
  const mark = { key: file.key, isDir: false, star: true, tags: "old" };
  localStorage.setItem(scope, JSON.stringify({ marks: [mark], samples: [] }));
  const remote = (tags: string) =>
    Response.json({ version: "v1", marks: [{ ...mark, tags }], folders: [] });
  api
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(remote("new"))
    .mockResolvedValueOnce(remote("new"));
  render(
    <LibraryProvider>
      <LibraryDialog onOpen={vi.fn()} onClose={vi.fn()} onTrash={vi.fn()} />
    </LibraryProvider>
  );
  expect(api).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("switch", { name: strings.workspaceCloud }));
  await screen.findByText(strings.workspace_offline);
  expect(screen.getByText("old")).toBeInTheDocument();
  click(strings.refresh);
  await screen.findByText(strings.workspace_conflict);
  expect(api).toHaveBeenCalledTimes(2);
  click(strings.workspacePull);
  await screen.findByText(strings.workspace_synced);
  expect(screen.getByText("new")).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem(scope)!).marks[0].tags).toBe("new");
});

it("saves a named filter, reopens it and removes it without deleting files", async () => {
  api.mockResolvedValueOnce(
    Response.json({ items: [file, { ...file, key: "notes.md" }], totals: {}, cursor: null })
  );
  const trash = vi.fn();
  render(
    <LibraryProvider>
      <LibraryDialog onOpen={vi.fn()} onClose={vi.fn()} onTrash={trash} />
    </LibraryProvider>
  );
  click(strings.buildIndex);
  await screen.findByText("notes.md");
  change(strings.tagSearch, "notes");
  change(strings.workspaceSmart, "Notes");
  click(strings.workspaceSaveFilter);
  change(strings.tagSearch, "");
  expect(screen.getByText(file.key)).toBeInTheDocument();
  click("Notes");
  expect(screen.queryByText(file.key)).toBeNull();
  fireEvent.click(screen.getByLabelText(strings.delete + " Notes"));
  expect(screen.queryByText("Notes")).toBeNull();
  expect(trash).not.toHaveBeenCalled();
});

it("round-trips a local backup, rejects an invalid format and never includes private session data", async () => {
  const scope = 'davflare.library.["https://drive.example","alice"]';
  const mark = { key: file.key, isDir: false, star: true, tags: "travel" };
  localStorage.setItem(scope, JSON.stringify({ marks: [mark], samples: [], base: { private: true } }));
  const url = vi.fn(() => "blob:backup");
  vi.stubGlobal("URL", class extends URL {
    static override createObjectURL = url;
    static override revokeObjectURL = vi.fn();
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(
    <LibraryProvider>
      <LibraryDialog onOpen={vi.fn()} onClose={vi.fn()} onTrash={vi.fn()} />
    </LibraryProvider>
  );
  // Finish the deferred blob cleanup before afterEach restores the browser URL API.
  vi.useFakeTimers();
  try {
    click(strings.workspaceBackup);
    expect(download).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:backup");
  } finally {
    vi.useRealTimers();
  }
  const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
  const text = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
  const data = JSON.parse(text);
  expect(Object.keys(data).sort()).toEqual(["folders", "format", "marks"]);
  expect(data).toMatchObject({ format: "davflare-workspace-v1", marks: [mark] });
  click(strings.removeMark);
  const input = screen.getByLabelText(strings.workspaceRestore);
  const restore = (contents: string) =>
    fireEvent.change(input, { target: { files: [{ size: contents.length, text: async () => contents }] } });
  restore('{"format":"unknown"}');
  await screen.findByText(strings.storageUnavailable);
  expect(screen.queryByText("travel")).toBeNull();
  restore(text);
  await screen.findByText("travel");
  expect(screen.queryByText(strings.storageUnavailable)).toBeNull();
  expect(api).not.toHaveBeenCalled();
});

it("loads activity on demand and distinguishes disabled, failed, empty and populated logs", async () => {
  api.mockResolvedValueOnce(Response.json({ enabled: false, events: [] }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ enabled: true, events: [] }))
    .mockResolvedValueOnce(Response.json({ enabled: true, events: [
      { at: file.uploaded, method: "PUT", action: "put", count: 1 },
      { at: file.uploaded, method: "DELETE", action: "delete", count: 3 },
    ] }));
  render(
    <LibraryProvider>
      <LibraryDialog onOpen={vi.fn()} onClose={vi.fn()} onTrash={vi.fn()} />
    </LibraryProvider>
  );
  expect(api).not.toHaveBeenCalled();
  click(strings.workspaceActivity);
  await screen.findByText(strings.workspaceAuditHint);
  click(strings.workspaceActivity);
  click(strings.workspaceActivity);
  await screen.findByText(strings.storageUnavailable);
  click(strings.workspaceActivity);
  await screen.findByText(strings.historyEmpty);
  click(strings.workspaceActivity);
  click(strings.workspaceActivity);
  await screen.findByText(/PUT .*× 1/);
  expect(screen.getByText(/DELETE .*× 3/)).toBeInTheDocument();
  expect(api.mock.calls.every(([path]) => path === "/api/workspace?activity=1")).toBe(true);
});

it("submits independent local edits with the remote version and keeps them if the version races", async () => {
  const scope = 'davflare.library.["https://drive.example","alice"]';
  const mark = { key: file.key, isDir: false, star: true, tags: "travel" };
  localStorage.setItem(scope, JSON.stringify({ marks: [mark], samples: [], cloud: true }));
  const remote = () => Response.json({ version: "current", marks: [], folders: [] });
  api.mockResolvedValueOnce(remote()).mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(remote()).mockResolvedValueOnce(Response.json({ version: "next" }));
  render(
    <LibraryProvider>
      <LibraryDialog onOpen={vi.fn()} onClose={vi.fn()} onTrash={vi.fn()} />
    </LibraryProvider>
  );
  await screen.findByText(strings.workspace_conflict);
  expect(screen.getByText("travel")).toBeInTheDocument();
  expect(api.mock.calls[1][1]?.method).toBe("PUT");
  expect(JSON.parse(String(api.mock.calls[1][1]?.body))).toMatchObject({ version: "current", marks: [mark] });
  fireEvent(window, new Event("online"));
  await screen.findByText(strings.workspace_synced);
  expect(JSON.parse(localStorage.getItem(scope)!).base.marks).toMatchObject([mark]);
});
