import { vi } from "vitest";
import { createRequire } from "node:module";
const actions = createRequire(import.meta.url)("../../../extension/libraryActions.js");
import html from "../../../extension/bookmarks.html?raw";

function fixture() {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const $ = (id: string) => doc.getElementById(id)!;
  const dialog = $("batchMoveDialog") as HTMLDialogElement;
  const error = $("batchMoveError");
  error.scrollIntoView = vi.fn();
  dialog.close = vi.fn();
  $("banner").textContent = "503";
  const prev = { title: "original" };
  const next = { title: "edited" };
  const state = { model: prev };
  const persist = vi.fn();
  const clearSelection = vi.fn();
  const showUndoToast = vi.fn();
  const renderAll = vi.fn();
  const t = { undo: "Undo", errNetwork: "Network error" };
  const showBanner = vi.fn();
  const deps = { state, persist, clearSelection, renderAll, showUndoToast, showBanner, t,
    tr: (_zh: string, en: string) => en };
  const commit = (...args: unknown[]) => actions.commit(deps, ...args);
  return {
    doc,
    state,
    dialog,
    error,
    prev,
    next,
    persist,
    clearSelection,
    showUndoToast,
    showBanner,
    submit: () => actions.saveLibraryDialog({ $, t, commit }, dialog.id, next, "Moved"),
  };
}

test("all library dialogs have a title and keep actions outside the scrolling body", () => {
  const { doc } = fixture();
  const dialogs = doc.querySelectorAll("dialog");
  expect(dialogs.length).toBeGreaterThanOrEqual(15);
  for (const dialog of Array.from(dialogs)) {
    expect(
      dialog.querySelector("#" + dialog.getAttribute("aria-labelledby")),
    ).toBeTruthy();
    expect(dialog.querySelector(".dialogBody menu")).toBeNull();
  }
});

test("failed save retains the draft and selection, retry closes once and can undo", async () => {
  const f = fixture();
  f.persist.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const first = f.submit();
  expect(
    f.dialog.dispatchEvent(new Event("cancel", { cancelable: true })),
  ).toBe(false);
  const duplicate = f.submit();
  await Promise.all([first, duplicate]);
  expect(f.persist).toHaveBeenCalledTimes(1);
  expect(f.dialog.close).not.toHaveBeenCalled();
  expect(f.error.textContent).toBe("503");
  expect(f.state.model).toBe(f.prev);
  expect(f.clearSelection).not.toHaveBeenCalled();
  await f.submit();
  expect(f.dialog.close).toHaveBeenCalledTimes(1);
  expect(f.clearSelection).toHaveBeenCalledTimes(1);
  expect(f.state.model).toBe(f.next);
  f.showUndoToast.mock.calls[0][0].restore();
  expect(f.state.model).toBe(f.prev);
});

test("conflict refresh wins over rollback", async () => {
  const f = fixture();
  const remote = { title: "new remote" };
  f.persist.mockImplementation(() => {
    f.state.model = remote;
    return false;
  });
  await f.submit();
  expect(f.state.model).toBe(remote);
  expect(f.dialog.close).not.toHaveBeenCalled();
});

test("a partial HTML write keeps metadata for retry and never offers undo", async () => {
  const f = fixture();
  f.persist.mockImplementation((partial) => {
    partial();
    return false;
  });
  await f.submit();
  expect(f.state.model).toBe(f.next);
  expect(f.dialog.close).toHaveBeenCalledOnce();
  expect(f.showUndoToast).not.toHaveBeenCalled();
});

test("a rejected write leaves the form usable and honours later edits on undo", async () => {
  const f = fixture();
  f.persist.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(true);
  expect(await f.submit()).toBe(false);
  expect(f.showBanner).toHaveBeenCalledWith("Network error");
  expect(f.dialog.hasAttribute("aria-busy")).toBe(false);
  expect(await f.submit()).toBe(true);
  f.state.model = { title: "later edit" };
  expect(f.showUndoToast.mock.calls[0][0].restore()).toContain("skipped");
  expect(f.state.model.title).toBe("later edit");
});

test("navigation is derived once per model and drops stale counts on edits", () => {
  const view = { tagList:vi.fn(() => []), folderTree:vi.fn(() => ({})) };
  const codec = { duplicateGroups:vi.fn(() => []) };
  const model = {bookmarks:[{pinned:true,reading:"later"},{deleted:true},{}]};
  expect(actions.summary(model,codec,view)).toMatchObject({live:2,pinned:1,later:1,trash:1});
  actions.summary(model,codec,view);
  expect(view.folderTree).toHaveBeenCalledTimes(1);
  expect(actions.summary({bookmarks:[]},codec,view).live).toBe(0);
});
