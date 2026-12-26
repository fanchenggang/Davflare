import { vi } from "vitest";
import { useFileOperations, type FileOperationsDeps } from "../useFileOperations";
import { collectFilesFromDataTransfer, copyPaste, fetchPath } from "../transfer";
import { moveToTrash, restoreTrash } from "../trash";
import { strings } from "../strings";

vi.mock("../transfer", () => ({
  copyPaste: vi.fn(), fetchPath: vi.fn(), collectFilesFromDataTransfer: vi.fn(),
}));
vi.mock("../trash", () => ({ moveToTrash: vi.fn(), restoreTrash: vi.fn() }));

const file = { key: "src/a.txt", name: "a.txt", isDir: false, size: 1, uploaded: "", contentType: "text/plain" };
const folder = { ...file, key: "dest", name: "dest", isDir: true };
const drag = (key: string) => ({ getData: () => key }) as unknown as DataTransfer;

function fixture(overrides: Partial<FileOperationsDeps> = {}) {
  const deps = {
    folderActive: true, cwd: "dest/", clipboard: null, renameTarget: null, confirmDelete: null, moveTarget: null,
    onNotify: vi.fn(), loadListing: vi.fn(), clearClipboard: vi.fn(), setSelectedKeys: vi.fn(),
    setFocusedKey: vi.fn(), setPreviewFile: vi.fn(), setMoveTarget: vi.fn(), setConfirmDelete: vi.fn(),
    setRenameTarget: vi.fn(), enqueueToDir: vi.fn(),
  };
  const ops = useFileOperations({ ...deps, ...overrides });
  const retry = async () => {
    const [message, severity, options] = deps.onNotify.mock.calls[0];
    expect([message, severity, options.action.label]).toEqual(["offline", "error", strings.retry]);
    await options.action.onClick();
  };
  return { ...deps, ...ops, retry };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchPath).mockResolvedValue([]);
});

test("no target or inactive folder never issues a write", async () => {
  const f = fixture({ folderActive: false, clipboard: { mode: "cut", keys: [file.key] } });
  await f.handleRenameSubmit("new.txt");
  await f.handleConfirmDelete();
  await f.handleMove("dest/");
  await f.handlePaste();
  expect(copyPaste).not.toHaveBeenCalled();
  expect(moveToTrash).not.toHaveBeenCalled();
  expect(f.loadListing).not.toHaveBeenCalled();
});

test("failed rename retains the original parent on retry", async () => {
  const f = fixture({ renameTarget: file });
  vi.mocked(copyPaste).mockRejectedValueOnce(new Error("offline"));
  await f.handleRenameSubmit("new.txt");
  expect(f.setRenameTarget).toHaveBeenCalledWith(null);
  await f.retry();
  expect(vi.mocked(copyPaste).mock.calls).toEqual(Array(2).fill([file.key, "src/new.txt", true]));
});

test.each(["cut", "copy"] as const)("failed %s retains clipboard until retry succeeds", async mode => {
  const f = fixture({ clipboard: { mode, keys: [file.key] } });
  vi.mocked(copyPaste).mockRejectedValueOnce(new Error("offline"));
  await f.handlePaste();
  expect(f.clearClipboard).not.toHaveBeenCalled();
  await f.retry();
  expect(copyPaste).toHaveBeenLastCalledWith(file.key, "dest/a.txt", mode === "cut");
  expect(f.clearClipboard).toHaveBeenCalledTimes(mode === "cut" ? 1 : 0);
});

test("move failure preserves selection and retry reloads the listing", async () => {
  const f = fixture({ moveTarget: [file.key] });
  vi.mocked(copyPaste).mockRejectedValueOnce(new Error("offline"));
  await f.handleMove("other/");
  expect(f.setSelectedKeys).not.toHaveBeenCalled();
  expect(f.setMoveTarget).toHaveBeenCalledWith(null);
  await f.retry();
  expect(copyPaste).toHaveBeenLastCalledWith(file.key, "other/a.txt", true);
  expect(f.loadListing).toHaveBeenCalledTimes(2);
});

test("a failed undo reports the restore error and refreshes the actual listing", async () => {
  const f = fixture({ confirmDelete: [file.key] });
  vi.mocked(moveToTrash).mockResolvedValue({ results: [{ id: "trash-id" }] } as Awaited<ReturnType<typeof moveToTrash>>);
  vi.mocked(restoreTrash).mockRejectedValue(new Error("restore failed"));
  await f.handleConfirmDelete();
  f.onNotify.mock.calls[0][2].action.onClick();
  await vi.waitFor(() => expect(f.loadListing).toHaveBeenCalledTimes(2));
  expect(restoreTrash).toHaveBeenCalledWith(["trash-id"]);
  expect(f.onNotify).toHaveBeenLastCalledWith("restore failed", "error");
});

test("drag retries the literal legacy key and excludes descendants of the target", async () => {
  const f = fixture();
  await f.handleDropOnFolder(folder, drag('["dest","dest/a.txt"]'));
  expect(copyPaste).not.toHaveBeenCalled();
  vi.mocked(copyPaste).mockRejectedValueOnce(new Error("offline"));
  await f.handleDropOnFolder(folder, drag("[literal"));
  await f.retry();
  expect(copyPaste).toHaveBeenLastCalledWith("[literal", "dest/[literal", true);
  expect(f.loadListing).toHaveBeenCalledOnce();
});

test("empty drops are ignored and a listing outage does not lose external files", async () => {
  const f = fixture();
  vi.mocked(collectFilesFromDataTransfer).mockResolvedValueOnce([]);
  await f.handleDropOnFolder(folder, drag(""));
  expect(fetchPath).not.toHaveBeenCalled();
  const incoming = [new File(["a"], "a.txt")];
  vi.mocked(collectFilesFromDataTransfer).mockResolvedValueOnce(incoming);
  vi.mocked(fetchPath).mockRejectedValueOnce(new Error("offline"));
  await f.handleDropOnFolder(folder, drag(""));
  expect(f.enqueueToDir).toHaveBeenCalledWith(incoming, "dest/", new Set());
});
