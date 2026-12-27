"use strict";

/* ---------- selection (#63) ---------- */

function filteredItemsOrdered() {
  var folderFilter =
    state.filter.kind === "folder" ? state.filter.value : null;
  var filter = {
    query: "",
    // Sidebar tree parents pass prefix: true — include descendant folders.
    folder: folderFilter != null && !state.filter.prefix ? folderFilter : null,
    folderPrefix: folderFilter != null && state.filter.prefix ? folderFilter : null,
    tag: state.filter.kind === "tag" ? state.filter.value : null,
    pinned: state.filter.kind === "pinned" ? true : null,
    since: sinceMs(state.since, Date.now()),
  };
  // sortItems keeps pinned-first semantics; "default" preserves the
  // historical insertion order.
  return BookmarksView.sortItems(
    Studio.filter(BookmarksView.filterBookmarks(state.model, filter, PINYIN)).filter(item=>{
      const target=state.collectionFilter;
      return !target||target.scope!==state.scope||target.refs.has(JSON.stringify([target.path,item.id]));
    }),
    state.sort,
    lang === "zh" ? "zh" : "en"
  );
}

function selectedExistingIds() {
  var ids = [];
  for (var i = 0; i < state.model.bookmarks.length; i++) {
    if (state.sel[state.model.bookmarks[i].id]) ids.push(state.model.bookmarks[i].id);
  }
  return ids;
}

function clearSelection() {
  state.sel = {};
  state.selAnchor = null;
}

/* ---------- drag to folder (HamHome 式) ---------- */

// In-flight drag payload (ids being dragged). dataTransfer is set for
// semantics, but same-document drop targets read this authoritative copy.
var dragMoveIds = null;

function wireBookmarkDrag(node, item) {
  node.draggable = true;
  node.addEventListener("dragstart", function (event) {
    var ordered = filteredItemsOrdered().map(function (it) {
      return it.id;
    });
    dragMoveIds = BookmarksView.dragSelectionIds(item, state.sel, ordered);
    try {
      event.dataTransfer.setData("text/plain", dragMoveIds.join("\n"));
      event.dataTransfer.effectAllowed = "move";
    } catch (err) {
      /* older engines */
    }
    node.classList.add("dragging");
  });
  node.addEventListener("dragend", function () {
    dragMoveIds = null;
    node.classList.remove("dragging");
  });
}

/** Wire a sidebar folder entry as a move-to-folder drop target. */
function wireFolderDropTarget(wrap, folder) {
  wrap.addEventListener("dragover", function (event) {
    if (!dragMoveIds || !dragMoveIds.length) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    wrap.classList.add("dragOver");
  });
  wrap.addEventListener("dragleave", function (event) {
    // Moving onto the row's own button/star fires dragleave on the wrap;
    // only clear the highlight when the pointer really leaves it.
    if (event.relatedTarget && wrap.contains(event.relatedTarget)) return;
    wrap.classList.remove("dragOver");
  });
  wrap.addEventListener("drop", function (event) {
    event.preventDefault();
    wrap.classList.remove("dragOver");
    var ids = dragMoveIds;
    dragMoveIds = null;
    if (!ids || !ids.length) return;
    moveBookmarksToFolder(ids, folder);
  });
}

async function moveBookmarksToFolder(ids, folder) {
  if (state.readOnly) return;
  // Dropping onto the folder the bookmarks already live in is a no-op:
  // skip the PUT (and the misleading "Moved" toast).
  var target = String(folder || "");
  var needsMove = state.model.bookmarks.some(function (it) {
    return ids.indexOf(it.id) !== -1 && String(it.folder || "") !== target;
  });
  if (!needsMove) return;
  state.model = Bookmarks.moveBookmarks(state.model, ids, folder);
  renderAll();
  if (await persist()) {
    flashStatus(fmt(t.moveDone, { n: ids.length }));
  }
}

/* ---------- undo delete（进回收站 + 6 秒内可一键撤销） ---------- */

var UNDO_MS = 6000;
var pendingUndo = null; // { restore, timer } while the toast is up

function hideUndoToast() {
  var toast = $("undoToast");
  if (toast) toast.classList.add("hidden");
}

function cancelPendingUndo() {
  if (!pendingUndo) return;
  clearTimeout(pendingUndo.timer);
  pendingUndo = null;
  hideUndoToast();
}

/**
 * Show the undo toast. `action` is either an array of soft-deleted bookmark
 * ids (restoreFromTrash) or {message, restore} where restore() mutates
 * state.model and returns the status text to flash (folder delete, #126).
 * `message` optionally overrides the generic "Deleted n" toast text (#132:
 * duplicate cleanup says what it did). undoDelete re-renders via renderAll,
 * which also refreshes an open trash / duplicates panel.
 */
function showUndoToast(action, message) {
  var toast = $("undoToast");
  if (!toast) return;
  var undo = Array.isArray(action)
    ? {
        message: message || fmt(t.undoMsg, { n: action.length }),
        restore: function () {
          state.model = Bookmarks.restoreFromTrash(state.model, action);
          return fmt(t.trashRestored, { n: action.length });
        },
      }
    : action;
  $("undoToastMsg").textContent = undo.message;
  $("undoBtn").textContent = t.undo;
  toast.classList.remove("hidden");
  if (pendingUndo) clearTimeout(pendingUndo.timer);
  pendingUndo = {
    restore: undo.restore,
    timer: setTimeout(cancelPendingUndo, UNDO_MS),
  };
  return pendingUndo;
}

async function undoDelete() {
  if (state.readOnly) return;
  var undo = pendingUndo;
  cancelPendingUndo();
  if (!undo) return;
  var done = undo.restore();
  renderAll();
  if (await persist()) flashStatus(done);
}

/**
 * Delete bookmarks by ids with an undo toast. All delete entry points
 * (card menu / card action bar / list row / batch bar) funnel through here.
 * Deletion is soft (trash): rows keep living in the JSON sidecar with a
 * deletedAt stamp until explicitly purged, and the undo window becomes irrelevant to
 * data safety — undo just restores instantly.
 */
async function deleteBookmarksWithUndo(ids, doneMessage) {
  if (state.readOnly) return;
  if (!ids || !ids.length) return;
  cancelPendingUndo();
  state.model = Bookmarks.softDeleteBookmarks(state.model, ids, Date.now());
  clearSelection();
  renderAll();
  var token = showUndoToast(ids, doneMessage);
  var ok = await persist();
  // Don't flash "moved to trash" after the user already hit Undo (#132).
  if (ok && doneMessage && token && pendingUndo === token) flashStatus(doneMessage);
}
