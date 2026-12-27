import { vi } from "vitest";
import { createRequire } from "node:module";
const actions = createRequire(import.meta.url)("../../../extension/libraryActions.js");
import actionsScript from "../../../extension/libraryActions.js?raw";
import html from "../../../extension/bookmarks.html?raw";

function fixture(lang = "en") {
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
    tr: (zh: string, en: string) => lang === "zh" ? zh : en };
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
    renderAll,
    commit,
    showBanner,
    submitSilent: () => actions.saveLibraryDialog({ $, t, commit }, dialog.id, next),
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
  f.error.textContent = "stale error";
  const focus = vi.spyOn(f.doc.activeElement as HTMLElement, "focus");
  const first = f.submit();
  expect(f.dialog.getAttribute("aria-busy")).toBe("true");
  expect(f.error.textContent).toBe("");
  expect(
    f.dialog.dispatchEvent(new Event("cancel", { cancelable: true })),
  ).toBe(false);
  expect(await f.submit()).toBe(false);
  await first;
  expect(f.dialog.dispatchEvent(new Event("cancel", { cancelable: true }))).toBe(true);
  expect(f.persist).toHaveBeenCalledTimes(1);
  expect(f.dialog.close).not.toHaveBeenCalled();
  expect(f.dialog.hasAttribute("aria-busy")).toBe(false);
  expect(f.error.textContent).toBe("503");
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(f.state.model).toBe(f.prev);
  expect(f.clearSelection).not.toHaveBeenCalled();
  await f.submit();
  expect(f.dialog.close).toHaveBeenCalledTimes(1);
  expect(f.clearSelection).toHaveBeenCalledTimes(1);
  expect(f.state.model).toBe(f.next);
  f.showUndoToast.mock.calls[0][0].restore();
  expect(f.state.model).toBe(f.prev);
});

test("default commit refreshes the selection, but silent edits can preserve it", async () => {
  const f = fixture();
  f.persist.mockResolvedValue(true);
  expect(await f.commit(f.next)).toBe("saved");
  expect(f.clearSelection).toHaveBeenCalledOnce();
  expect(f.renderAll).toHaveBeenCalledOnce();
  expect(await f.commit(f.prev, undefined, { clear: false })).toBe("saved");
  expect(f.clearSelection).toHaveBeenCalledOnce();
  expect(f.renderAll).toHaveBeenCalledOnce();
  expect(f.showUndoToast).not.toHaveBeenCalled();
  f.persist.mockImplementationOnce((partial) => { partial(); return false; });
  expect(await f.commit(f.next, undefined, { clear: false })).toBe("partial");
  expect(f.renderAll).toHaveBeenCalledTimes(2);
  expect(f.clearSelection).toHaveBeenCalledOnce();
  expect(f.showUndoToast).not.toHaveBeenCalled();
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
  expect(await f.submit()).toBe(false);
  expect(f.state.model).toBe(f.next);
  expect(f.dialog.close).toHaveBeenCalledOnce();
  expect(f.showUndoToast).not.toHaveBeenCalled();
});

test.each([["zh", "未覆盖后续修改"], ["en", "skipped"]])("a rejected write leaves the form usable and honours later edits on undo (%s)", async (lang, warning) => {
  const f = fixture(lang);
  f.persist.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(true);
  expect(await f.submit()).toBe(false);
  expect(f.showBanner).toHaveBeenCalledWith("Network error");
  expect(f.dialog.hasAttribute("aria-busy")).toBe(false);
  expect(await f.submit()).toBe(true);
  f.state.model = { title: "later edit" };
  expect(f.showUndoToast.mock.calls[0][0].restore()).toContain(warning);
  expect(f.state.model.title).toBe("later edit");
});

test("navigation is derived once per model and drops stale counts on edits", () => {
  const view = { tagList:vi.fn(() => []), folderTree:vi.fn(() => ({})) };
  const codec = { duplicateGroups:vi.fn(() => []) };
  const model = {bookmarks:[{pinned:true,reading:"later"},{deleted:true},{reading:"later"}]};
  expect(actions.summary(model,codec,view)).toMatchObject({live:2,pinned:1,later:2,trash:1});
  expect(actions.summary({bookmarks:[{reading:"done"}]},codec,view).later).toBe(0);
  actions.summary(model,codec,view);
  expect(view.folderTree).toHaveBeenCalledTimes(2);
  expect(actions.summary({bookmarks:[]},codec,view).live).toBe(0);
});

test("a silent edit with no banner uses a fallback error and preserves selection on retry", async () => {
  const f = fixture();
  vi.spyOn(f.doc, "activeElement", "get").mockReturnValue(null);
  f.doc.getElementById("banner")!.replaceChildren();
  f.persist.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect(await f.submitSilent()).toBe(false);
  expect(f.error.textContent).toBe("Network error");
  expect(f.error.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  expect(await f.submitSilent()).toBe(true);
  expect(f.clearSelection).not.toHaveBeenCalled();
  expect(f.renderAll).not.toHaveBeenCalled();
});

test("new-tab fallback never replaces an explicit route or the standard default", () => {
  const newtab = { chrome_url_overrides: { newtab: "bookmarks.html" } };
  // A browser classic script has no CommonJS module.
  const classic = new Function("module", actionsScript + "\nreturn LibraryActions;")(undefined);
  expect(classic.requestedView(null, newtab)).toBe("bookmarks");
  expect(actions.requestedView(null, {})).toBeNull();
  expect(actions.requestedView(new URLSearchParams(), newtab)).toBe("bookmarks");
  expect(actions.requestedView(new URLSearchParams(), { chrome_url_overrides: { newtab: "other.html" } })).toBeNull();
  for (const manifest of [{}, newtab]) {
    expect(actions.requestedView(new URLSearchParams("view=drive"), manifest)).toBe("drive");
  }
});
