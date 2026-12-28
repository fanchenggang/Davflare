"use strict";

const { loadTrash, restoreSelectedTrash, emptyTrash, loadDuplicates, keepOldestAllDuplicates } = (() => {
  /* ---------- trash view（回收站：恢复 / 彻底删除 / 清空） ---------- */

  function trashRows() {
    var rows = deletedBookmarks();
    rows.sort(function (a, b) {
      return (b.deletedAt || 0) - (a.deletedAt || 0); // newest deletion first
    });
    return rows;
  }

  function loadTrash() {
    var rows = trashRows();
    var empty = $("trashEmptyState");
    var list = $("trashList");
    list.textContent = "";
    $("trashHint").textContent = t.trashHint;
    $("trashEmpty").textContent = t.trashEmptyBtn;
    $("trashEmpty").disabled = !rows.length;
    $("trashRestoreSel").hidden = true;

    if (!rows.length) {
      list.classList.add("hidden");
      renderEmptyState(empty, {
        art: "trash",
        title: t.trashEmptyTitle,
        desc: t.trashEmptyDesc,
      });
      return;
    }
    empty.classList.add("hidden");
    list.classList.remove("hidden");
    for (var i = 0; i < rows.length; i++) {
      list.appendChild(trashRow(rows[i]));
    }
    updateTrashActions();
  }

  function trashRow(item) {
    var row = document.createElement("div");
    row.className = "row trashRow";
    var box = document.createElement("input");
    box.type = "checkbox";
    box.className = "pick";
    box.checked = Boolean(appState.trashSel[item.id]);
    box.setAttribute("aria-label", item.title || item.url);
    box.addEventListener("change", function () {
      if (box.checked) appState.trashSel[item.id] = true;
      else delete appState.trashSel[item.id];
      updateTrashActions();
    });
    row.appendChild(box);

    var link = document.createElement("a");
    link.className = "rowLink";
    if (Bookmarks.isWebUrl(item.url)) link.href = item.url;
    link.target = "_blank";
    link.rel = "noreferrer noopener";
    link.appendChild(faviconNode(item));
    var main = document.createElement("span");
    main.className = "rowMain";
    var title = document.createElement("span");
    title.className = "rowTitle";
    title.textContent = item.title || BookmarksView.domainOf(item.url) || item.url;
    var sub = document.createElement("span");
    sub.className = "rowDomain";
    var folder = item.folder ? folderLabel(item.folder) : "";
    sub.textContent =
      BookmarksView.domainOf(item.url) + (folder ? " · " + folder : "");
    main.appendChild(title);
    main.appendChild(sub);
    link.appendChild(main);
    row.appendChild(link);

    var when = document.createElement("time");
    when.className = "trashWhen";
    var ago = BookmarksView.formatWhen(item.deletedAt, Date.now(), lang);
    when.textContent = fmt(t.trashDeletedAgo, { w: ago });
    when.title = BookmarksView.formatDate(item.deletedAt, lang);
    row.appendChild(when);

    row.appendChild(
      iconButton("edit", t.trashRestore, function () {
        restoreFromTrashIds([item.id]);
      })
    );
    row.appendChild(
      iconButton("del", t.trashDeleteForever, function () {
        confirmThen(t.trashDeleteForeverConfirm, function () {
          hardDeleteIds([item.id]);
        });
      })
    );
    return row;
  }

  function updateTrashActions() {
    var picked = Object.keys(appState.trashSel).filter(function (id) {
      return appState.trashSel[id];
    });
    var btn = $("trashRestoreSel");
    btn.hidden = !picked.length;
    btn.textContent = fmt(t.trashRestoreSel) + " (" + picked.length + ")";
  }

  async function restoreFromTrashIds(ids) {
    if (state.readOnly) return;
    state.model = Bookmarks.restoreFromTrash(state.model, ids);
    for (var i = 0; i < ids.length; i++) delete appState.trashSel[ids[i]];
    renderAll(); // also refreshes the open trash panel (#132)
    if (await persist()) flashStatus(fmt(t.trashRestored, { n: ids.length }));
  }

  /** Hard-remove (skip the trash) — the only irreversible path in the UI. */
  async function hardDeleteIds(ids) {
    if (state.readOnly) return;
    state.model = Bookmarks.removeBookmarks(state.model, ids);
    for (var i = 0; i < ids.length; i++) delete appState.trashSel[ids[i]];
    renderAll(); // also refreshes the open trash panel (#132)
    return persist();
  }

  async function restoreSelectedTrash() {
    var ids = Object.keys(appState.trashSel).filter(function (id) {
      return appState.trashSel[id];
    });
    if (!ids.length) return;
    await restoreFromTrashIds(ids);
  }

  function emptyTrash() {
    var ids = deletedBookmarks().map(function (item) {
      return item.id;
    });
    if (!ids.length) return;
    confirmThen(fmt(t.trashEmptyConfirm, { n: ids.length }), function () {
      hardDeleteIds(ids).then(function (saved) {
        if (saved) flashStatus(t.trashEmptied);
      });
    });
  }

  /* ---------- duplicates view（重复项：按 URL 分组清理） ---------- */

  function loadDuplicates() {
    var groups = Bookmarks.duplicateGroups(state.model);
    var list = $("dupList");
    var empty = $("dupEmptyState");
    list.textContent = "";
    $("dupHint").textContent = fmt(t.dupHint, { g: groups.length });
    $("dupKeepOldestAll").disabled = !groups.length;

    if (!groups.length) {
      list.classList.add("hidden");
      renderEmptyState(empty, {
        art: "duplicates",
        title: t.dupEmptyTitle,
        desc: t.dupEmptyDesc,
      });
      return;
    }
    empty.classList.add("hidden");
    list.classList.remove("hidden");
    for (var i = 0; i < groups.length; i++) {
      list.appendChild(duplicateGroupCard(groups[i]));
    }
  }

  /**
   * One group card: a radio row per copy (default keeper = oldest), plus a
   * "keep selected, trash the rest" action. The selection lives in
   * appState.dupKeep[key]; rows deleted here go to the trash (recoverable).
   */
  function duplicateGroupCard(group) {
    var card = document.createElement("article");
    card.className = "dupGroup";

    var head = document.createElement("header");
    head.className = "dupGroupHead";
    var title = document.createElement("h3");
    title.textContent = fmt(t.dupGroupTitle, { n: group.items.length });
    var host = document.createElement("span");
    host.className = "dupGroupHost";
    host.textContent = BookmarksView.domainOf(group.items[0].url) || group.key;
    head.appendChild(title);
    head.appendChild(host);
    card.appendChild(head);

    if (appState.dupKeep[group.key] == null) {
      appState.dupKeep[group.key] = group.items[0].id;
    }
    var current = appState.dupKeep[group.key];
    var stillThere = group.items.some(function (it) {
      return it.id === current;
    });
    if (!stillThere) {
      current = group.items[0].id;
      appState.dupKeep[group.key] = current;
    }

    var rows = document.createElement("div");
    rows.className = "dupRows";
    for (var i = 0; i < group.items.length; i++) {
      (function (item) {
        var row = document.createElement("label");
        row.className = "row dupRow";
        var radio = document.createElement("input");
        radio.type = "radio";
        radio.name = "dup-" + group.key;
        radio.className = "pick";
        radio.checked = item.id === current;
        radio.addEventListener("change", function () {
          appState.dupKeep[group.key] = item.id;
        });
        row.appendChild(radio);
        var link = document.createElement("a");
        link.className = "rowLink";
        if (Bookmarks.isWebUrl(item.url)) link.href = item.url;
        link.target = "_blank";
        link.rel = "noreferrer noopener";
        link.appendChild(faviconNode(item));
        var main = document.createElement("span");
        main.className = "rowMain";
        var rTitle = document.createElement("span");
        rTitle.className = "rowTitle";
        rTitle.textContent = item.title || item.url;
        var rSub = document.createElement("span");
        rSub.className = "rowDomain";
        var folder = item.folder ? folderLabel(item.folder) : "";
        rSub.textContent =
          BookmarksView.domainOf(item.url) + (folder ? " · " + folder : "");
        main.appendChild(rTitle);
        main.appendChild(rSub);
        if (item.tags?.length || item.note) {
          const info = document.createElement("span");
          info.className = "dupDetails";
          info.textContent = [item.tags?.map(tag=>"#"+tag).join(" "),item.note].filter(Boolean).join(" · ");
          main.appendChild(info);
        }
        link.appendChild(main);
        row.appendChild(link);
        var added = document.createElement("time");
        added.textContent = BookmarksView.formatWhen(item.added, Date.now(), lang);
        added.title = BookmarksView.formatDate(item.added, lang);
        row.appendChild(added);
        rows.appendChild(row);
      })(group.items[i]);
    }
    card.appendChild(rows);

    var actions = document.createElement("div");
    actions.className = "dupActions";
    var keepBtn = document.createElement("button");
    keepBtn.type = "button";
    keepBtn.className = "primary";
    keepBtn.textContent = t.dupKeep;
    keepBtn.addEventListener("click", function () {
      var keepId = appState.dupKeep[group.key];
      var others = group.items
        .filter(function (it) {
          return it.id !== keepId;
        })
        .map(function (it) {
          return it.id;
        });
      if (!others.length) return;
      // The panel re-renders inside deleteBookmarksWithUndo (renderAll) and
      // again on Undo, so the group disappears / comes back immediately.
      delete appState.dupKeep[group.key];
      deleteBookmarksWithUndo(others, fmt(t.dupKeepDone, { n: others.length }));
    });
    actions.appendChild(keepBtn);
    Studio.mergeButton(actions,group);
    card.appendChild(actions);
    return card;
  }

  /** One-click cleanup: keep the oldest copy in every group, trash the rest. */
  async function keepOldestAllDuplicates() {
    if (state.readOnly) return;
    const result = Bookmarks.deduplicate(state.model);
    if (result.removed.length) {
      appState.dupKeep = {};
      const before = state.model;
      state.model = result.model;
      clearSelection();
      renderAll();
      const message = fmt(t.dupKeepAllDone, { g: result.merged, n: result.removed.length });
      const token = showUndoToast({
        message,
        restore() {
          if (state.model !== result.model) return t.errConflict;
          state.model = before;
          return fmt(t.trashRestored, { n: result.removed.length });
        },
      });
      if (await persist() && pendingUndo === token) flashStatus(message);
    }
    if (result.failed.length) showBanner(t.mergeOverflow);
  }
  return { loadTrash, restoreSelectedTrash, emptyTrash, loadDuplicates, keepOldestAllDuplicates };
})();
