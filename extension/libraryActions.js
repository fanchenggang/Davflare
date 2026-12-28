"use strict";

// Keep the write transaction independent of Chrome and the library's global UI state.
var LibraryActions = (() => {
  // Models are immutable across edits. UI-only operations reuse the derived navigation.
  const summaries = new WeakMap();
  function summary(model, codec, view) {
    if (summaries.has(model)) return summaries.get(model);
    const result = { live: 0, pinned: 0, trash: 0, later: 0,
      tags: view.tagList(model), tree: view.folderTree(model),
      duplicates: codec.duplicateGroups(model).length };
    for (const item of model.bookmarks) {
      if (item.deleted) { result.trash++; continue; }
      result.live++;
      if (item.pinned) result.pinned++;
      if (item.reading === "later") result.later++;
    }
    summaries.set(model, result);
    return result;
  }

  function requestedView(params, manifest) {
    return params?.get("view") || (manifest.chrome_url_overrides?.newtab === "bookmarks.html" ? "bookmarks" : null);
  }

  async function commit({ state, persist, showBanner, clearSelection, renderAll, showUndoToast, tr, t }, next, message, { clear = true } = {}) {
    const prev = state.model;
    state.model = next;
    // A partial write already changed HTML. Keep that model for metadata
    // retry. A conflict refresh may instead have installed a newer model.
    let partialWrite = false;
    let saved = false;
    try {
      saved = await persist(() => {
        partialWrite = true;
      });
    } catch {
      showBanner(t.errNetwork);
    }
    if (!saved && !partialWrite) {
      if (state.model === next) state.model = prev;
      return "failed";
    }
    if (clear) clearSelection();
    if (clear || partialWrite) renderAll();
    if (partialWrite) return "partial";
    if (!message) return "saved";
    showUndoToast({
      message,
      restore() {
        if (state.model !== next)
          return tr(
            "数据已变化，未覆盖后续修改",
            "Library changed. Undo skipped.",
          );
        state.model = prev;
        return t.undo;
      },
    });
    return "saved";
  }

  // Keep the draft and selection until the write succeeds. On partial success
  // the library banner owns the retry, since resubmitting could duplicate an add.
  async function saveLibraryDialog({ $, t, commit }, dialogId, next, undoMessage) {
    const dialog = $(dialogId);
    const form = dialog.querySelector("form");
    if (form.inert) return false;
    const error = form.querySelector(".status.err");
    const trigger = dialog.ownerDocument.activeElement;
    const blockCancel = event => event.preventDefault();
    dialog.addEventListener("cancel", blockCancel);
    form.inert = true;
    dialog.setAttribute("aria-busy", "true");
    error.textContent = "";
    let result;
    try {
      result = await commit(next, undoMessage, { clear: !!undoMessage });
    } finally {
      form.inert = false;
      dialog.removeAttribute("aria-busy");
      dialog.removeEventListener("cancel", blockCancel);
    }
    if (result === "failed") {
      error.textContent = $("banner").firstChild?.textContent || t.errNetwork;
      error.classList.remove("hidden");
      trigger?.focus({ preventScroll: true });
      error.scrollIntoView({ block: "nearest" });
      return false;
    }
    dialog.close();
    return result === "saved";
  }

  return { commit, saveLibraryDialog, requestedView, summary };
})();
if (typeof module !== "undefined") module.exports = LibraryActions;
