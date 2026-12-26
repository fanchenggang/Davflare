"use strict";

const { renderFilterSummary, renderAll, setCurrentAttr, navButton, liveBookmarks, deletedBookmarks, applyLibraryFilter, renderNav, renderEmptyState, resetFilters, sinceMs, faviconNode, iconButton } = (() => {
  /* ---------- bookmarks render ---------- */

  function renderFilterSummary() {
    var active = Studio.active() || state.query || state.filter.kind !== "all" || state.since !== "all";
    $("filterSummary").hidden = !active;
    var filter = state.filter.kind === "pinned" ? t.navPinned : state.filter.kind === "folder" ? folderLabel(state.filter.value) : state.filter.value;
    var since = $("sinceSelect").selectedOptions[0];
    $("filterSummaryText").textContent = [Studio.summary(), state.query, state.filter.kind !== "all" ? filter : "", state.since !== "all" && since ? since.textContent : ""].filter(Boolean).join(" · ");
  }

  function renderAll() {
    if ($("filterSummary")) renderFilterSummary();
    renderNav();
    renderFolderSelect();
    renderItems();
    renderSyncInfo();
    // Keep preset dropdown + ✕ in sync whenever filters re-render (#84).
    renderPresetSelect();
    renderActiveLibraryPanel();
  }

  /**
   * #132: the trash and duplicates panels are derived from state.model too.
   * Whenever the model re-renders (delete, undo, restore, remote refresh,
   * live storage update) the open panel must follow, or it shows stale
   * groups/rows until the user switches away and back.
   */
  function renderActiveLibraryPanel() {
    if (appState.view === "trash") loadTrash();
    else if (appState.view === "duplicates") loadDuplicates();
  }

  /** aria-current="true" mirrors the visual .active state for assistive tech. */
  function setCurrentAttr(el, active) {
    if (!el) return;
    if (active) el.setAttribute("aria-current", "true");
    else el.removeAttribute("aria-current");
  }

  function navButton(label, count, active, onClick) {
    var btn = document.createElement("button");
    btn.className = "navItem" + (active ? " active" : "");
    btn.type = "button";
    // Active state is currently only visual; expose it to AT as well.
    if (active) btn.setAttribute("aria-current", "true");
    var span = document.createElement("span");
    span.textContent = label;
    btn.appendChild(span);
    // Favorites pass null/undefined — omit badge so UI never shows the literal "null".
    if (count != null) {
      var badge = document.createElement("span");
      badge.className = "count";
      badge.textContent = String(count);
      btn.appendChild(badge);
    }
    btn.addEventListener("click", onClick);
    return btn;
  }

  /** Library rows minus the trash — every nav count and filter works on these. */
  function liveBookmarks() {
    var out = [];
    for (var i = 0; i < state.model.bookmarks.length; i++) {
      if (!state.model.bookmarks[i].deleted) out.push(state.model.bookmarks[i]);
    }
    return out;
  }

  function deletedBookmarks() {
    var out = [];
    for (var i = 0; i < state.model.bookmarks.length; i++) {
      if (state.model.bookmarks[i].deleted) out.push(state.model.bookmarks[i]);
    }
    return out;
  }

  /** Apply a sidebar filter; trash/duplicates views jump back to bookmarks. */
  function applyLibraryFilter(filter) {
    Studio.apply(filter);
    clearSelection();
    if (appState.view !== "bookmarks") switchView("bookmarks");
    renderAll();
  }

  function renderNav() {
    const counts = LibraryActions.summary(state.model, Bookmarks, BookmarksView);
    var all = counts.live;
    $("navAllCount").textContent = String(all);
    $("navAll").classList.toggle("active", state.filter.kind === "all");
    setCurrentAttr($("navAll"), state.filter.kind === "all");

    var pinnedCount = counts.pinned;
    $("navPinnedCount").textContent = String(pinnedCount);
    $("navPinned").classList.toggle("active", state.filter.kind === "pinned");
    setCurrentAttr($("navPinned"), state.filter.kind === "pinned");

    var trashCount = counts.trash;
    $("navTrashCount").textContent = String(trashCount);
    var dupCount = counts.duplicates;
    $("navDuplicatesCount").textContent = String(dupCount);
    ensurePinnedFavoriteStar();
    renderFavoritesNav();

    renderFolderTreeNav();

    var tagNav = $("tagNav");
    tagNav.textContent = "";
    var tags = counts.tags;
    if (!tags.length) {
      tagNav.classList.remove("tagCloud");
      tagNav.appendChild(emptyHint());
    } else {
      // HamHome 式标签云：频次排序 + 三档字号，点击行为与列表形态一致。
      tagNav.classList.add("tagCloud");
      var tiers = BookmarksView.tagTiers(tags);
      for (var j = 0; j < tags.length; j++) {
        (function (entry) {
          var active = Studio.tagged(entry.name);
          var wrap = document.createElement("span");
          wrap.className = "tagCloudItem" + (active ? " active" : "");
          var chip = document.createElement("button");
          chip.type = "button";
          chip.className = "tagChip tier" + tiers[entry.name];
          chip.textContent = entry.name;
          chip.title = entry.name + " · " + entry.count;
          chip.setAttribute("aria-pressed", String(active));
          chip.addEventListener("click", function () {
            applyLibraryFilter({ kind: "tag", value: entry.name });
          });
          wrap.appendChild(chip);
          wrap.appendChild(makeFavoriteStar("tag", entry.name));
          tagNav.appendChild(wrap);
        })(tags[j]);
      }
    }
  }

  /**
   * HamHome 式分类树：未分类置顶，子文件夹按 / 层级缩进展开。父节点点击
   * 用前缀筛选（含子文件夹），叶子精确；展开状态存 localStorage。
   * 每行带 hover ⋯ 菜单（重命名；删除 — 内容移入未分类，可撤销）。
   * 徽标：父节点用递归 total，叶子/未分类用 direct count；删除确认用
   * folderTreeCount 递归计数（#126），不信任徽标。未分类 ("") 无菜单。
   */
  function readExpandedFolders() {
    try {
      var parsed = JSON.parse(localStorage.getItem(FOLDER_TREE_KEY) || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch (err) {
      /* corrupt map falls back to defaults */
    }
    return {};
  }

  function writeExpandedFolders(map) {
    try {
      localStorage.setItem(FOLDER_TREE_KEY, JSON.stringify(map));
    } catch (err) {
      /* private mode: expansion just won't persist */
    }
  }

  function folderIsExpanded(node, depth, map) {
    if (!node.children.length) return false;
    if (Object.prototype.hasOwnProperty.call(map, node.path)) return !!map[node.path];
    return depth === 0; // top-level folders start expanded, deeper ones collapsed
  }

  function renderFolderTreeNav() {
    var folderNav = $("folderNav");
    folderNav.textContent = "";
    var tree = LibraryActions.summary(state.model, Bookmarks, BookmarksView).tree;
    Studio.sortTree(tree);
    var expanded = readExpandedFolders();
    // The tree root is the unfiled bucket (path "") — render it as the first row.
    folderNav.appendChild(
      folderTreeItem({ path: "", label: "", count: tree.count, total: tree.count, children: [] }, 0, expanded)
    );
    for (var i = 0; i < tree.children.length; i++) {
      (function (child) {
        appendFolderTreeLevel(folderNav, child, 0, expanded);
      })(tree.children[i]);
    }
    if (!tree.children.length && !tree.count) folderNav.appendChild(emptyHint());
  }

  function appendFolderTreeLevel(container, node, depth, expanded) {
    container.appendChild(folderTreeItem(node, depth, expanded));
    if (!folderIsExpanded(node, depth, expanded)) return;
    for (var i = 0; i < node.children.length; i++) {
      (function (child) {
        appendFolderTreeLevel(container, child, depth + 1, expanded);
      })(node.children[i]);
    }
  }

  /** One tree row: chevron (parents) + filter button + ★ + ⋯ menu, drag target. */
  function folderTreeItem(node, depth, expanded) {
    var wrap = document.createElement("div");
    wrap.className = "navItemWrap navTreeItem";
    wrap.dataset.depth = String(depth);
    wireFolderDropTarget(wrap, node.path);
    Studio.folder(wrap,node);
    if (depth > 0) wrap.style.marginLeft = depth * 14 + "px";

    var active = state.filter.kind === "folder" && state.filter.value === node.path;
    var btn = document.createElement("button");
    btn.className = "navItem" + (active ? " active" : "");
    btn.type = "button";
    if (active) btn.setAttribute("aria-current", "true");

    if (node.children.length) {
      var isOpen = folderIsExpanded(node, depth, expanded);
      var chev = document.createElement("span");
      chev.className = "navChevron" + (isOpen ? " open" : "");
      chev.setAttribute("aria-hidden", "true");
      chev.textContent = "▸";
      btn.appendChild(chev);
    }
    var label = document.createElement("span");
    label.className = "navLabel";
    var customIcon = Studio.folderIcon(node.path);
    if (!customIcon && !node.children.length) btn.appendChild(Studio.glyph("folder"));
    label.textContent = customIcon + folderLabel(node.path);
    label.title = folderLabel(node.path);
    btn.appendChild(label);
    var badge = document.createElement("span");
    badge.className = "count";
    // Parents show the recursive total (HamHome 式)，叶子/未分类与总数一致。
    badge.textContent = String(node.children.length ? node.total : node.count);
    btn.appendChild(badge);
    btn.addEventListener("click", function () {
      applyLibraryFilter({
        kind: "folder",
        value: node.path,
        prefix: node.children.length > 0,
      });
    });
    wrap.appendChild(btn);

    // Chevron toggles expansion without touching the filter (parents only).
    if (node.children.length) {
      chev.addEventListener("click", function (event) {
        event.stopPropagation();
        var map = readExpandedFolders();
        map[node.path] = !folderIsExpanded(node, depth, map);
        writeExpandedFolders(map);
        renderNav();
      });
    }

    wrap.classList.add("hasStar");
    wrap.appendChild(makeFavoriteStar("folder", node.path));
    if (node.path !== "") {
      var more = document.createElement("button");
      more.className = "navFolderMore menuToggle";
      more.type = "button";
      more.setAttribute("aria-haspopup", "true");
      more.setAttribute("aria-expanded", "false");
      more.setAttribute("aria-label", t.moreLabel);
      more.textContent = "⋯";
      var menu = document.createElement("div");
      menu.className = "popMenu";
      menu.appendChild(
        iconButton("menuItem", t.folderRename, function () {
          closePopMenus();
          openFolderDialog("rename", node.path);
        })
      );
      // Delete works for non-empty folders too: contained bookmarks (direct
      // and in subfolders) move to Unfiled via deleteFolderTree.
      menu.appendChild(
        iconButton("menuItem", t.folderDelete, function () {
          closePopMenus();
          confirmThen(folderDeleteMessage(state.model, node.path), function () {
            deleteFolderWithUndo(node.path);
          });
        })
      );
      wrap.appendChild(more);
      wrap.appendChild(menu);
    }
    return wrap;
  }

  /**
   * Issue #126: the delete confirm must describe what deleteFolderTree will
   * really do. entry.count (sidebar) is direct-only, so count recursively —
   * a folder whose bookmarks all live in subfolders is *not* empty.
   */
  function folderDeleteMessage(model, name) {
    var total = Bookmarks.folderTreeCount(model, name);
    if (total > 0) return fmt(t.folderDeleteConfirmWithCount, { p: name, n: total });
    if (Bookmarks.hasSubfolders(model, name)) return fmt(t.folderDeleteConfirmEmptyTree, { p: name });
    return fmt(t.folderDeleteConfirm, { p: name });
  }

  /**
   * Delete a folder tree with the same 6 s undo toast as bookmark deletes.
   * The toast reports the recursive moved count; Undo puts every moved
   * bookmark back into its original (sub)folder and re-declares the removed
   * folders (restoreFolderTree).
   */
  function deleteFolderWithUndo(name) {
    if (state.readOnly) return;
    cancelPendingUndo();
    var res = Bookmarks.deleteFolderTree(state.model, name);
    state.model = res.model;
    if (
      state.filter.kind === "folder" &&
      (state.filter.value === name || String(state.filter.value).indexOf(name + "/") === 0)
    ) {
      state.filter = { kind: "all", value: "" };
    }
    renderAll();
    showUndoToast({
      message: res.moved ? fmt(t.folderDeletedMoved, { n: res.moved }) : t.folderDeleted,
      restore: function () {
        state.model = Bookmarks.restoreFolderTree(state.model, res.undo).model;
        return t.folderRestored;
      },
    });
    return persist();
  }

  function emptyHint() {
    var p = document.createElement("p");
    p.className = "navEmpty";
    p.textContent = "—";
    return p;
  }

  /* ---------- structured empty states（书签库/工作区/Tab 分组共用） ---------- */

  // 静态插画常量（无用户输入），颜色走主题变量；round 4 起分场景绘制
  var EMPTY_ART_LIBRARY =
    '<svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<rect x="14" y="10" width="68" height="76" rx="10" fill="var(--orange-soft)"/>' +
    '<path d="M34 22h28v52l-14-10-14 10V22z" fill="var(--orange)" opacity="0.85"/>' +
    '<circle cx="64" cy="64" r="15" fill="var(--paper)" stroke="var(--orange)" stroke-width="3"/>' +
    '<path d="M64 57v14M57 64h14" stroke="var(--orange)" stroke-width="3" stroke-linecap="round"/>' +
    "</svg>";

  var EMPTY_ART_SEARCH =
    '<svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<rect x="14" y="10" width="68" height="76" rx="10" fill="var(--orange-soft)"/>' +
    '<path d="M26 30h44M26 42h30M26 54h20" stroke="var(--orange)" stroke-width="4" stroke-linecap="round" opacity="0.45"/>' +
    '<circle cx="58" cy="56" r="14" fill="var(--paper)" stroke="var(--orange)" stroke-width="4"/>' +
    '<path d="M68 66l10 10" stroke="var(--orange)" stroke-width="4" stroke-linecap="round"/>' +
    "</svg>";

  var EMPTY_ART_TRASH =
    '<svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<circle cx="48" cy="50" r="34" fill="var(--orange-soft)"/>' +
    '<path d="M30 34h36" stroke="var(--orange)" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M40 34v-4a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v4" stroke="var(--orange)" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M34 34h28l-3 34a6 6 0 0 1-6 6h-10a6 6 0 0 1-6-6l-3-34z" fill="var(--paper)" stroke="var(--orange)" stroke-width="4" stroke-linejoin="round"/>' +
    '<path d="M43 44v20M53 44v20" stroke="var(--orange)" stroke-width="4" stroke-linecap="round" opacity="0.7"/>' +
    "</svg>";

  var EMPTY_ART_DUPLICATES =
    '<svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<rect x="16" y="14" width="44" height="58" rx="8" fill="var(--orange-soft)" stroke="var(--orange)" stroke-width="3"/>' +
    '<rect x="36" y="26" width="44" height="58" rx="8" fill="var(--paper)" stroke="var(--orange)" stroke-width="3"/>' +
    '<path d="M46 44h24M46 56h24M46 68h14" stroke="var(--orange)" stroke-width="4" stroke-linecap="round" opacity="0.75"/>' +
    "</svg>";

  var EMPTY_ARTS = {
    library: EMPTY_ART_LIBRARY,
    search: EMPTY_ART_SEARCH,
    trash: EMPTY_ART_TRASH,
    duplicates: EMPTY_ART_DUPLICATES,
  };

  function emptyArt(kind) {
    return EMPTY_ARTS[kind] || EMPTY_ARTS.library;
  }

  function renderEmptyState(container, opts) {
    container.textContent = "";
    var art = document.createElement("div");
    art.innerHTML = emptyArt(opts.art);
    container.appendChild(art);
    var title = document.createElement("h3");
    title.textContent = opts.title;
    container.appendChild(title);
    if (opts.desc) {
      var p = document.createElement("p");
      p.textContent = opts.desc;
      container.appendChild(p);
    }
    if (opts.actions && opts.actions.length) {
      var row = document.createElement("div");
      row.className = "emptyActions";
      for (var i = 0; i < opts.actions.length; i++) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = opts.actions[i].kind;
        btn.textContent = opts.actions[i].label;
        btn.addEventListener("click", opts.actions[i].onClick);
        row.appendChild(btn);
      }
      container.appendChild(row);
    }
    container.classList.remove("hidden");
  }

  function resetFilters() {
    Studio.reset();
    state.query = "";
    $("search").value = "";
    state.since = "all";
    $("sinceSelect").value = "all";
    setFilterAll();
  }

  function renderFolderSelect() {
    var select = $("folderSelect");
    select.textContent = "";
    var allOption = document.createElement("option");
    allOption.value = "all";
    allOption.textContent = t.allFolders;
    select.appendChild(allOption);

    var folders = BookmarksView.folderList(state.model);
    for (var i = 0; i < folders.length; i++) {
      var option = document.createElement("option");
      option.value = folders[i].name;
      option.textContent = folderLabel(folders[i].name) + " (" + folders[i].count + ")";
      select.appendChild(option);
    }
    select.value = state.filter.kind === "folder" ? state.filter.value : "all";
  }

  function sinceMs(kind, now) {
    var d = new Date(now);
    switch (kind) {
      case "today":
        return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      case "week":
        return now - 7 * 86400000;
      case "month":
        return now - 30 * 86400000;
      case "year":
        return now - 365 * 86400000;
      default:
        return 0;
    }
  }

  function faviconNode(item) {
    var wrap = document.createElement("span");
    wrap.className = "favicon";
    wrap.setAttribute("aria-hidden", "true");
    wrap.style.setProperty("--site-hue", BookmarksView.siteHue(item.url));
    var letter = document.createElement("span");
    letter.className = "letter";
    letter.textContent = BookmarksView.fallbackLetter(item);
    wrap.appendChild(letter);
    // Never send the user's library to a third-party favicon service.
    if (globalThis.driveLibrary) return wrap;
    var img = document.createElement("img");
    img.alt = "";
    img.width = 20;
    img.height = 20;
    img.loading = "lazy";
    img.src =
      chrome.runtime.getURL("_favicon/?pageUrl=") + encodeURIComponent(item.url) + "&size=64";
    img.addEventListener("load", function () {
      wrap.classList.add("hasIcon");
    });
    img.addEventListener("error", function () {
      img.remove();
    });
    wrap.appendChild(img);
    return wrap;
  }

  function iconButton(label, text, onClick) {
    var btn = document.createElement("button");
    btn.className = label;
    if(label==="edit")text=t.cardEdit;
    if(label==="del")text=lang==="zh"?"删除":"Delete";
    btn.type = "button";
    btn.title = text;
    btn.setAttribute("aria-label", text);
    btn.textContent = text;
    btn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return btn;
  }
  return { renderFilterSummary, renderAll, setCurrentAttr, navButton, liveBookmarks, deletedBookmarks, applyLibraryFilter, renderNav, renderEmptyState, resetFilters, sinceMs, faviconNode, iconButton };
})();
