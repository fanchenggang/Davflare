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

  async function reviewConflicts() {
    const scope = state.scope;
    const row = await DavflareReplica.read(scope);
    if (!row?.conflict || scope !== state.scope || row.revision !== state.etag) return refresh();
    const zh = lang === "zh";
    const dialog = document.createElement("dialog");
    dialog.className = "importReview";
    const add = (parent, tag, text = "") => {
      const child = document.createElement(tag);
      child.textContent = text;
      parent.append(child);
      return child;
    };
    add(dialog, "h2", zh ? "选择要保留的版本" : (globalThis.DavflareI18n?.text ?? String)("Choose which version to keep")).id = "conflictTitle";
    dialog.setAttribute("aria-labelledby", "conflictTitle");
    add(dialog, "p", zh ? "取消后保留两个版本，暂停同步。其他书签将自动合并。" :
      (globalThis.DavflareI18n?.text ?? String)("Cancel to keep both versions and pause sync. Other bookmarks merge automatically."));
    const list = add(dialog, "ol");
    const choices = new Map();
    const footer = add(dialog, "footer");
    const cancel = add(footer, "button", t.cancel);
    cancel.className = "ghost";
    const apply = add(footer, "button", zh ? "确认合并" : (globalThis.DavflareI18n?.text ?? String)("Merge"));
    apply.className = "primary";
    apply.disabled = true;
    const versions = [row.model, row.conflict.incoming].map(m => new Map(m.bookmarks.map(b => [b.id, b])));
    for (const [i, id] of row.conflict.ids.entries()) {
      const item = add(list, "li");
      const local = versions[0].get(id), remote = versions[1].get(id);
      for (const [side, b, label] of [["local", local, zh ? "本机" : (globalThis.DavflareI18n?.text ?? String)("Local")], ["remote", remote, zh ? "远端" : (globalThis.DavflareI18n?.text ?? String)("Remote")]]) {
        const line = add(item, "label");
        const radio = add(line, "input");
        radio.type = "radio";
        radio.name = "version-" + i;
        radio.onchange = () => {
          choices.set(id, side);
          apply.disabled = choices.size !== row.conflict.ids.length;
        };
        const detail = b ? [b.deleted && (zh ? "回收站" : (globalThis.DavflareI18n?.text ?? String)("Trashed")), b.title, b.url, b.folder,
          ...b.tags, b.note, b.reading, b.pinned && (zh ? "置顶" : (globalThis.DavflareI18n?.text ?? String)("Pinned")),
          new Date(b.added).toLocaleString()].filter(Boolean).join(" · ") : (zh ? "已删除" : (globalThis.DavflareI18n?.text ?? String)("Deleted"));
        line.append(" " + label + " · " + detail);
        if (b?.cover) {
          const image = add(line, "img");
          image.src = b.cover;
          image.width = 80;
          image.alt = zh ? "封面" : (globalThis.DavflareI18n?.text ?? String)("Cover");
        }
        add(item, "br");
      }
    }
    cancel.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    apply.onclick = async () => {
      apply.disabled = true;
      if (state.scope !== scope || LibraryTools.scope(await loadConfig()) !== scope) return dialog.close();
      const ok = await DavflareReplica.resolveConflict(scope, row.conflict.token, row.revision, choices).catch(() => false);
      dialog.close();
      if (!ok) showBanner(zh ? "未合并，请重新核对当前版本。" : (globalThis.DavflareI18n?.text ?? String)("Merge failed. Review the current versions again."));
    };
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  }

  function renderSyncInfo() {
    var info = $("syncInfo");
    const replica = state.replica;
    const zh = lang === "zh";
    if ($("replicaStatus")) $("replicaStatus").classList.add("hidden");
    if (replica?.conflicts) {
      info.textContent = zh ? "同步暂停" : (globalThis.DavflareI18n?.text ?? String)("Sync paused");
      showIn("replicaStatus", zh ? `有 ${replica.conflicts} 条书签在两端都有改动，已保留两个版本。` :
        fmt((globalThis.DavflareI18n?.text ?? String)("Both versions retained: {n}"), {n:replica.conflicts}),
        zh ? "核对冲突" : (globalThis.DavflareI18n?.text ?? String)("Review conflicts"), reviewConflicts);
      return;
    }
    if (replica?.error) {
      info.textContent = zh ? "同步失败" : (globalThis.DavflareI18n?.text ?? String)("Sync failed");
      const message = replica.dirty ? (zh ? "本机修改已保存，后台将重试同步。" : (globalThis.DavflareI18n?.text ?? String)("Changes saved locally. Sync will retry.")) :
        (zh ? "未能检查远端，当前显示本机书签。" : (globalThis.DavflareI18n?.text ?? String)("Could not check the server. Showing local bookmarks."));
      showIn("replicaStatus", message + " (" + replica.error + ")", t.retry, () => refresh(true));
      return;
    }
    if (replica?.dirty) {
      info.textContent = zh ? "已存本机，待同步" : (globalThis.DavflareI18n?.text ?? String)("Pending sync");
      return;
    }
    if (state.scope === LibraryTools.scope(DavflareLocal.config)) {
      info.textContent = lang === "zh" ? "仅此浏览器" : (globalThis.DavflareI18n?.text ?? String)("This browser only");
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
      if (state.replica) renderSyncInfo();
      else el.textContent = before;
      el.classList.remove("flash");
    }, 2000);
  }
  return { updateBatchBar, toggleSelAll, openBatchMoveDialog, submitBatchMove, openBatchTagsDialog, submitBatchTags, submitBatchPin, submitBatchDelete, renderSyncInfo, flashStatus };
})();
