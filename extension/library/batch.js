"use strict";

const { updateBatchBar, toggleSelAll, openBatchMoveDialog, submitBatchMove, openBatchTagsDialog, submitBatchTags, submitBatchPin, submitBatchDelete, renderSyncInfo, flashStatus } = (() => {
  function updateBatchBar() {
    var ids = selectedExistingIds();
    var bar = $("batchBar");
    bar.classList.toggle("hidden", ids.length === 0);
    $("batchCount").textContent = fmt(t.batchSelected, { n: ids.length });
    $("selAllBtn").textContent = t.selAll;
    var unpin = allSelectedPinned(ids);
    $("batchPin").textContent = unpin ? t.batchUnpin : t.batchPin;
    $("batchPin").classList.toggle("batchPinPrimary", !unpin && ids.length > 0);
  }

  function toggleSelAll() {
    var items = filteredItemsOrdered();
    if (!items.length) return;
    var all = true;
    for (var i = 0; i < items.length; i++) {
      if (!state.sel[items[i].id]) {
        all = false;
        break;
      }
    }
    for (var j = 0; j < items.length; j++) {
      if (all) delete state.sel[items[j].id];
      else state.sel[items[j].id] = true;
    }
    state.selAnchor = null;
    renderItems();
  }

  function openBatchMoveDialog() {
    $("batchMoveError").textContent = "";
    $("batchMoveInput").value = "";
    var datalist = $("batchMoveOptions");
    datalist.textContent = "";
    var paths = Bookmarks.folderPaths(state.model);
    for (var i = 0; i < paths.length; i++) {
      var opt = document.createElement("option");
      opt.value = paths[i];
      datalist.appendChild(opt);
    }
    $("batchMoveDialog").showModal();
    $("batchMoveInput").focus();
  }

  async function submitBatchMove(event) {
    event.preventDefault();
    var ids = selectedExistingIds();
    if (!ids.length) {
      $("batchMoveDialog").close();
      return;
    }
    var folder = $("batchMoveInput").value.trim().replace(/^\/+|\/+$/g, "");
    await saveLibraryDialog("batchMoveDialog", Bookmarks.moveBookmarks(state.model, ids, folder), t.batchMoveTitle);
  }

  function openBatchTagsDialog() {
    $("batchTagsError").textContent = "";
    $("batchTagsAdd").value = "";
    $("batchTagsRemove").value = "";
    $("batchTagsDialog").showModal();
    $("batchTagsAdd").focus();
  }

  async function submitBatchTags(event) {
    event.preventDefault();
    var ids = selectedExistingIds();
    if (!ids.length) {
      $("batchTagsDialog").close();
      return;
    }
    var add = $("batchTagsAdd").value.split(",");
    var remove = $("batchTagsRemove").value.split(",");
    await saveLibraryDialog("batchTagsDialog", Bookmarks.adjustTags(state.model, ids, add, remove), t.batchTagsTitle);
  }

  async function submitBatchPin() {
    var ids = selectedExistingIds();
    if (!ids.length) return;
    var allPinned = allSelectedPinned(ids);
    var count = ids.length;
    if (allPinned && count >= 5) {
      var confirmed = await new Promise(function (resolve) {
        confirmThen(
          fmt(t.batchUnpinConfirm, { n: count }),
          function () {
            resolve(true);
          },
          function () {
            resolve(false);
          }
        );
      });
      if (!confirmed) return;
    }
    await Studio.commit(Bookmarks.setPinned(state.model, ids, !allPinned),fmt(allPinned ? t.batchUnpinDone : t.batchPinDone,{ n:count }));
  }

  function submitBatchDelete() {
    var ids = selectedExistingIds();
    if (!ids.length) return;
    confirmThen(fmt(t.batchDeleteConfirm, { n: ids.length }), async function () {
      await deleteBookmarksWithUndo(ids);
    });
  }

  function renderSyncInfo() {
    var info = $("syncInfo");
    if (state.scope === LibraryTools.scope(DavflareLocal.config)) {
      info.textContent = lang === "zh" ? "仅此浏览器" : "This browser only";
    } else if (state.syncedAt) {
      info.textContent =
        BookmarksView.formatRelative(state.syncedAt, Date.now(), lang) +
        " · " +
        BookmarksView.formatBytes(state.bytes);
    } else {
      info.textContent = t.neverSynced;
    }
  }

  function flashStatus(message) {
    var el = $("syncInfo");
    var before = el.textContent;
    el.textContent = message;
    el.classList.add("flash");
    setTimeout(function () {
      el.textContent = before;
      el.classList.remove("flash");
    }, 2000);
  }
  return { updateBatchBar, toggleSelAll, openBatchMoveDialog, submitBatchMove, openBatchTagsDialog, submitBatchTags, submitBatchPin, submitBatchDelete, renderSyncInfo, flashStatus };
})();
