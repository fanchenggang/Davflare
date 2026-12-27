"use strict";

const { wireEvents } = (() => {
  function wireEvents() {
    // Native focus restoration cannot target hidden menu items or replaced cards.
    for (const dialog of document.querySelectorAll("dialog")) {
      dialog.addEventListener("beforetoggle", event => {
        if (event.newState === "open") {
          const body = dialog.querySelector(".dialogBody");
          if (body) body.scrollTop = 0;
        }
      });
      dialog.addEventListener("close", () => {
        if (dialog.open || document.activeElement !== document.body || document.querySelector("dialog[open]")) return;
        const fallback = document.body.classList.contains("navigationOpen") ? "navigationClose" :
          window.innerWidth < 1024 ? "navigationToggle" : "search";
        $(fallback).focus({ preventScroll: true });
      });
    }
    $("switchBookmarks").addEventListener("click", function () {
      switchView("bookmarks");
    });
    $("switchDrive").addEventListener("click", function () {
      switchView("drive");
    });
    $("driveRefresh").addEventListener("click", function () {
      if (window.DavflareDrive && driveMountedUrl) window.DavflareDrive.reload();
      else loadDriveView();
    });
    // 显式刷新入口（#77）：条件 GET，未变更时 304 秒回；外部写入漏报
    // （如缓存写入失败）时用它兜底。
    $("libRefresh").addEventListener("click", function () {
      refresh(true);
    });
    $("driveExternal").addEventListener("click", async function () {
      var cfg = await loadConfig();
      if (cfg.instanceUrl && storageMode(cfg.instanceUrl) === "davflare") chrome.tabs.create({ url: cfg.instanceUrl });
      else openSettings();
    });
    $("switchWorkspaces").addEventListener("click", function () {
      switchView("workspaces");
    });
    $("switchTabRules").addEventListener("click", function () {
      switchView("tabRules");
    });
    $("switchSettings").addEventListener("click", function () {
      switchView("settings");
    });
    $("settingsForm").addEventListener("submit", saveSettings);
    $("testConn").addEventListener("click", testConnection);
    if ($("storageRefresh")) {
      $("storageRefresh").addEventListener("click", function () {
        refreshStoragePanel();
      });
    }
    if ($("shortcutsOpen")) {
      // chrome:// pages cannot be linked with <a href>; tabs.create can open them.
      $("shortcutsOpen").addEventListener("click", function () {
        chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
      });
    }
    wirePopMenus();
    $("undoBtn").addEventListener("click", function () {
      undoDelete();
    });
    $("moveCancel").addEventListener("click", function () {
      $("moveDialog").close();
    });
    // 侧栏「更多」菜单项执行后收起菜单
    var footMenuItems = document.querySelectorAll("#moreMenu button");
    for (var mi = 0; mi < footMenuItems.length; mi++) {
      footMenuItems[mi].addEventListener("click", closePopMenus);
    }
    $("navAll").addEventListener("click", resetFilters);
    $("navPinned").addEventListener("click", function () {
      applyLibraryFilter({ kind: "pinned", value: "" });
    });
    $("navTrash").addEventListener("click", function () {
      switchView("trash");
    });
    $("navDuplicates").addEventListener("click", function () {
      switchView("duplicates");
    });
    $("trashRestoreSel").addEventListener("click", restoreSelectedTrash);
    $("trashEmpty").addEventListener("click", emptyTrash);
    $("dupKeepOldestAll").addEventListener("click", keepOldestAllDuplicates);
    $("folderAddBtn").addEventListener("click", function () {
      openFolderDialog("new", "");
    });
    $("folderCancel").addEventListener("click", function () {
      $("folderDialog").close();
    });
    $("folderForm").addEventListener("submit", submitFolderDialog);
    $("selAllBtn").addEventListener("click", toggleSelAll);
    $("batchCancel").addEventListener("click", function () {
      clearSelection();
      renderItems();
    });
    $("batchMove").addEventListener("click", openBatchMoveDialog);
    $("batchMoveCancel").addEventListener("click", function () {
      $("batchMoveDialog").close();
    });
    $("batchMoveForm").addEventListener("submit", submitBatchMove);
    $("batchTags").addEventListener("click", openBatchTagsDialog);
    $("batchTagsCancel").addEventListener("click", function () {
      $("batchTagsDialog").close();
    });
    $("batchTagsForm").addEventListener("submit", submitBatchTags);
    $("batchPin").addEventListener("click", function () {
      submitBatchPin();
    });
    $("batchDelete").addEventListener("click", submitBatchDelete);
    $("publishNavBtn").addEventListener("click", openNavDialog);
    $("batchPublishNav").addEventListener("click", openNavDialog);
    $("navCancel").addEventListener("click", function () {
      $("navDialog").close();
    });
    $("navForm").addEventListener("submit", function (event) {
      submitNavPublish(event);
    });
    $("navCopy").addEventListener("click", function () {
      copyNavUrl();
    });
    // Search debounce (large libraries rebuild the whole list per keystroke);
    // deep-links / programmatic resets call renderItems directly, so only the
    // typing path defers.
    var searchTimer = null;
    $("search").addEventListener("input", function (event) {
      state.query = event.target.value;
      clearSelection();updateBatchBar();
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        searchTimer = null;
        renderItems();
      }, 32);
    });
    $("search").addEventListener("keydown", function (event) {
      if (event.isComposing || event.keyCode === 229 || event.repeat ||
          event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          !["Enter", "ArrowDown", "ArrowUp"].includes(event.key)) return;
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = null;
        renderItems();
      }
      const last = event.key === "ArrowUp";
      const rows = state.view === "list";
      const host = $(rows ? "rows" : "cards");
      const count = rows ? VirtualRows.size() || host.children.length :
        host.querySelectorAll(".card:not(.skel)").length;
      if (!count) return;
      const index = last ? count - 1 : 0;
      if (rows) VirtualRows.reveal(index);
      const link = host.querySelector('[data-idx="' + index + '"] a[href]');
      if (!link) return;
      event.preventDefault();
      if (event.key === "Enter") link.click();
      else link.focus();
    });
    $("folderSelect").addEventListener("change", function (event) {
      var value = event.target.value;
      clearSelection();
      Studio.keepFilters();
      state.filter = value === "all" ? { kind: "all", value: "" } : { kind: "folder", value: value };
      renderAll();
    });
    $("sinceSelect").addEventListener("change", function (event) {
      clearSelection();
      state.since = event.target.value;
      renderItems();
      // since alone can make/break an active preset match (#84 / #82).
      renderPresetSelect();
    });
    $("sortSelect").addEventListener("change", function (event) {
      state.sort = BookmarksView.SORT_KEYS.indexOf(event.target.value) !== -1
        ? event.target.value
        : "default";
      writeLocalPref(SORT_KEY, state.sort);
      renderItems();
    });
    $("presetSelect").addEventListener("change", function (event) {
      applyPreset(event.target.value);
    });
    $("presetSave").addEventListener("click", openPresetDialog);
    $("presetDelete").addEventListener("click", deleteActivePreset);
    $("presetCancel").addEventListener("click", function () {
      $("presetDialog").close();
    });
    $("presetForm").addEventListener("submit", submitPreset);
    $("viewGrid").addEventListener("click", function () {
      setView("grid");
    });
    $("viewList").addEventListener("click", function () {
      setView("list");
    });
    $("themeToggle").addEventListener("click", toggleTheme);
    $("themePreference").addEventListener("change", function (event) { DavflareTheme.setPreference(event.target.value); });
    function closeNavigation() {
      document.body.classList.remove("navigationOpen");
      $("navigationToggle").setAttribute("aria-expanded", "false");
      document.querySelector(".main").inert = false;
      $("navigationToggle").inert = false;
      $("librarySidebar").removeAttribute("role");
      $("librarySidebar").removeAttribute("aria-modal");
    }
    $("navigationToggle").addEventListener("click", function () { document.body.classList.add("navigationOpen"); $("navigationToggle").setAttribute("aria-expanded", "true"); document.querySelector(".main").inert = true; $("navigationToggle").inert = true; $("librarySidebar").setAttribute("role", "dialog"); $("librarySidebar").setAttribute("aria-modal", "true"); $("librarySidebar").setAttribute("aria-label", t.navigation); $("navigationClose").focus(); });
    $("navigationClose").addEventListener("click", function () { closeNavigation(); $("navigationToggle").focus(); });
    $("navigationBackdrop").addEventListener("click", function () { closeNavigation(); $("navigationToggle").focus(); });
    document.querySelector(".sidebar").addEventListener("click", function (event) { if (event.target.closest(".navItem")) closeNavigation(); });
    function navigationKeydown(event) {
      if (document.querySelector("dialog[open]")) return;
      if (!document.body.classList.contains("navigationOpen")) return;
      if (event.key === "Escape") { closeNavigation(); $("navigationToggle").focus(); }
      if (event.key === "Tab") {
        var nodes = Array.from($("librarySidebar").querySelectorAll("button, a, input, select, [tabindex='0']")).filter(function (node) { return !node.disabled && node.getClientRects().length; });
        var first = nodes[0], last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    window.addEventListener("resize", function () { if (window.innerWidth >= 1024) closeNavigation(); });
    document.addEventListener("keydown", navigationKeydown);
    $("filterReset").addEventListener("click", resetFilters);
    $("libraryMenu").addEventListener("click", function () {
      var menu = $("libraryActions"); var opening = menu.hidden; menu.hidden = !opening; $("libraryMenu").setAttribute("aria-expanded", String(opening));
    });
    $("libraryActions").addEventListener("click", function () { $("libraryActions").hidden = true; $("libraryMenu").setAttribute("aria-expanded", "false"); });
    document.addEventListener("click", function (event) { if (!event.target.closest(".libraryMore")) { $("libraryActions").hidden = true; $("libraryMenu").setAttribute("aria-expanded", "false"); } });
    function libraryActionsKeydown(event) { if (event.key === "Escape" && !$("libraryActions").hidden) { $("libraryActions").hidden = true; $("libraryMenu").setAttribute("aria-expanded", "false"); $("libraryMenu").focus(); } }
    document.addEventListener("keydown", libraryActionsKeydown);
    $("addBtn").addEventListener("click", openAddDialog);
    $("addCancel").addEventListener("click", function () {
      $("addDialog").close();
    });
    $("addForm").addEventListener("submit", submitAdd);
    $("tagCancel").addEventListener("click", function () {
      $("tagDialog").close();
    });
    $("tagForm").addEventListener("submit", submitTagForm);
    $("snapCapture").addEventListener("click", function () {
      captureSnapshotFor(tagDialogBookmark);
    });
    $("snapView").addEventListener("click", function () {
      var entry =
        tagDialogBookmark &&
        Snapshots.findByBookmarkId(appState.snapshots, tagDialogBookmark.id);
      if (entry) viewSnapshot(entry);
    });
    $("snapDownload").addEventListener("click", function () {
      var entry =
        tagDialogBookmark &&
        Snapshots.findByBookmarkId(appState.snapshots, tagDialogBookmark.id);
      if (entry) downloadSnapshot(entry);
    });
    $("snapDelete").addEventListener("click", function () {
      var entry =
        tagDialogBookmark &&
        Snapshots.findByBookmarkId(appState.snapshots, tagDialogBookmark.id);
      if (!entry) return;
      confirmThen(t.snapConfirmDelete, function () {
        deleteSnapshot(entry);
      });
    });
    $("wsNameCancel").addEventListener("click", function () {
      openWsNameDialog.pendingPages = null;
      $("wsNameDialog").close();
    });
    $("wsNameForm").addEventListener("submit", submitWsName);
    $("ruleAddBtn").addEventListener("click", function () {
      openRuleDialog(null);
    });
    $("ruleCancel").addEventListener("click", function () {
      $("ruleDialog").close();
    });
    $("ruleForm").addEventListener("submit", submitRule);
    $("applyGroupsBtn").addEventListener("click", applyGroupsToCurrentWindow);
    $("fallbackDomain").addEventListener("change", async function (event) {
      appState.tabRules = TabRules.normalize({
        fallbackDomain: event.target.checked,
        rules: appState.tabRules.rules,
      });
      if (await persistTabRules()) renderTabRules();
    });
    $("confirmCancel").addEventListener("click", function () {
      var cancel = clearPendingConfirm();
      $("confirmDialog").close();
      if (cancel) cancel();
    });
    $("confirmDialog").addEventListener("cancel", function () {
      // Escape closes the dialog; treat as cancel so awaiters do not hang.
      var cancel = clearPendingConfirm();
      if (cancel) cancel();
    });
    $("confirmOk").addEventListener("click", function () {
      var fn = pendingConfirm;
      pendingConfirmCancel = null;
      pendingConfirm = null;
      $("confirmDialog").close();
      if (fn) fn();
    });
    $("importBtn").addEventListener("click", openImportDialog);
    $("exportBtn").addEventListener("click", openExportDialog);
    $("importPick").addEventListener("click", function () {
      $("importFile").click();
    });
    $("importFile").addEventListener("change", onImportFilePicked);
    $("importBrowserBtn").addEventListener("click", function () {
      $("importDialog").close();
      importChromeBookmarks().catch(() => showBanner(t.errOther));
    });
    $("importHamHomeBtn").addEventListener("click", function () {
      $("importDialog").close();
      importHamHome().catch(() => showBanner(t.errOther));
    });
    $("importCancel").addEventListener("click", function () {
      $("importDialog").close();
    });
    $("exportHtmlBtn").addEventListener("click", function () {
      $("exportDialog").close();
      exportHtml();
    });
    $("exportJsonBtn").addEventListener("click", function () {
      $("exportDialog").close();
      exportJson();
    });
    $("exportChromeBtn").addEventListener("click", exportChromeWrite);
    if ($("chromeConflictCancel")) {
      $("chromeConflictCancel").addEventListener("click", function () {
        closeChromeConflictDialog("cancel");
      });
      $("chromeConflictSkip").addEventListener("click", function () {
        closeChromeConflictDialog("skip");
      });
      $("chromeConflictOverwrite").addEventListener("click", function () {
        closeChromeConflictDialog("overwrite");
      });
      $("chromeConflictDialog").addEventListener("cancel", function () {
        closeChromeConflictDialog("cancel");
      });
    }
    $("exportHamHomeBtn").addEventListener("click", exportHamHomeWrite);
    $("exportCancel").addEventListener("click", function () {
      $("exportDialog").close();
    });
    $("settingsBtn").addEventListener("click", openSettings);
    $("saveWindowBtn").addEventListener("click", saveCurrentWindow);
    if ($("wsRefresh")) {
      $("wsRefresh").addEventListener("click", function () {
        loadWorkspaces();
      });
    }
    $("driveBtn").addEventListener("click", function () {
      switchView("drive");
    });
    document.addEventListener("keydown", function (event) {
      var target = event.target;
      var typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          (target instanceof HTMLElement && target.tagName === "SELECT"));
      var dialogOpen = Boolean(document.querySelector("dialog[open]"));
      if (event.key === "/" && appState.view === "bookmarks" && !typing && !dialogOpen) {
        event.preventDefault();
        $("search").focus();
        return;
      }
      // Esc closes a card/folder ⋯ menu and hands focus back to its toggle
      // (native <dialog> handles its own Esc).
      if (event.key === "Escape" && !dialogOpen) {
        var openMenu = document.querySelector(".popMenu.open");
        if (openMenu) {
          event.preventDefault();
          var toggle = openMenu.parentElement.querySelector(".menuToggle");
          closePopMenus();
          if (toggle) toggle.focus();
        }
        return;
      }
      if (typing || dialogOpen) return;
      // Delete / Backspace removes the current selection (same confirm as the
      // batch-bar button). Library views without a bookmark selection
      // (trash/duplicates manage their own picks) are left alone.
      if (event.key === "Delete" || event.key === "Backspace") {
        var sel = appState.view === "bookmarks" ? selectedExistingIds() : [];
        if (sel.length) {
          event.preventDefault();
          submitBatchDelete();
        }
        return;
      }
      // Arrow keys walk the keyboard focus between cards / list rows;
      // Home/End jump to the first/last one. Inside an open ⋯ menu they
      // cycle the menu items instead (menus live inside cards, so check
      // that first).
      var active = document.activeElement;
      // Any open ⋯ menu owns ArrowUp/Down — also when it was opened with the
      // mouse and focus is still on its toggle (or on <body>): the first
      // press moves focus to the first/last item instead of walking cards.
      var openPop = document.querySelector(".popMenu.open");
      if (openPop && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        cyclePopMenuFocus(openPop, event.key === "ArrowDown" ? 1 : -1);
        return;
      }
      var isHome = event.key === "Home";
      var isEnd = event.key === "End";
      var dir =
        event.key === "ArrowDown" || event.key === "ArrowRight"
          ? 1
          : event.key === "ArrowUp" || event.key === "ArrowLeft"
            ? -1
            : 0;
      if (!dir && !isHome && !isEnd) return;
      if (active && active.closest && active.closest(".card, .row")) {
        event.preventDefault();
        focusAdjacentItem(active, dir, isHome, isEnd);
      }
    });
  }

  /** Cycle keyboard focus across the buttons of an open ⋯ menu (wraps). */
  function cyclePopMenuFocus(menu, dir) {
    var items = menu.querySelectorAll("button");
    if (!items.length) return;
    var idx = Array.prototype.indexOf.call(items, document.activeElement);
    var next = idx + dir;
    if (idx === -1) next = dir > 0 ? 0 : items.length - 1;
    else if (next < 0) next = items.length - 1;
    else if (next >= items.length) next = 0;
    items[next].focus();
  }

  /**
   * Move focus to the adjacent card/row's main link (roving within the
   * current grid/list). Home/End jump to the first/last item. The walk order
   * is dataset.idx (filteredItemsOrdered 顺序)——瀑布流把卡片分进各列后 DOM
   * 顺序是列优先，键盘仍按行优先语义行走。
   */
  function focusAdjacentItem(from, dir, home, end) {
    var node = from.closest(".card, .row");
    if (!node) return;
    if(VirtualRows.move(node,dir,home,end))return;
    var container = node.closest("#cards, #rows");
    if (!container) return;
    var nodes = container.querySelectorAll(".card:not(.skel), .row:not(.skel)");
    var list = Array.prototype.slice.call(nodes);
    list.sort(function (a, b) {
      return Number(a.dataset.idx || 0) - Number(b.dataset.idx || 0);
    });
    if (!list.length) return;
    var target = null;
    if (home) target = list[0];
    else if (end) target = list[list.length - 1];
    else {
      var idx = list.indexOf(node);
      target = list[idx + dir];
    }
    if (!target || target === node) return;
    var link = target.querySelector("a");
    if (link) link.focus();
  }
  return { wireEvents };
})();
