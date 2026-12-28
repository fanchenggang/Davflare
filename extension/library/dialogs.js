"use strict";

const { confirmThen, clearPendingConfirm, openWsNameDialog, submitWsName, fillSinceSelect, fillSortSelect, fillColorSelect, applyCopy, renderShortcuts, setView, setFilterAll } = (() => {
  /* ---------- dialogs ---------- */

  function confirmThen(message, fn, onCancel) {
    pendingConfirm = fn;
    pendingConfirmCancel = typeof onCancel === "function" ? onCancel : null;
    $("confirmText").textContent = message;
    $("confirmDialog").showModal();
  }

  function clearPendingConfirm() {
    var cancel = pendingConfirmCancel;
    pendingConfirm = null;
    pendingConfirmCancel = null;
    return cancel;
  }

  function openWsNameDialog(workspace, pendingPages) {
    editingWsId = workspace ? workspace.id : null;
    openWsNameDialog.pendingPages = pendingPages || null;
    $("wsNameError").textContent = "";
    $("wsNameInput").value = workspace
      ? workspace.name
      : new Date().toLocaleString(lang === "zh" ? "zh-CN" : lang === "en" ? "en-US" : lang, {
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        });
    $("wsNameDialog").showModal();
    $("wsNameInput").focus();
  }

  async function submitWsName(event) {
    event.preventDefault();
    var name = $("wsNameInput").value.trim();
    if (!name) {
      $("wsNameError").textContent = t.invalidName;
      return;
    }
    if (editingWsId) {
      appState.workspaces = Workspaces.rename(appState.workspaces, editingWsId, name);
    } else if (openWsNameDialog.pendingPages) {
      var ws = Workspaces.create(name, openWsNameDialog.pendingPages, Date.now());
      appState.workspaces = Workspaces.upsert(appState.workspaces, ws);
      openWsNameDialog.pendingPages = null;
    }
    $("wsNameDialog").close();
    if (await persistWorkspaces()) renderWorkspaces();
  }

  /* ---------- boot ---------- */

  function fillSinceSelect() {
    var select = $("sinceSelect");
    var options = [
      ["all", t.sinceAll],
      ["today", t.sinceToday],
      ["week", t.sinceWeek],
      ["month", t.sinceMonth],
      ["year", t.sinceYear],
    ];
    for (var i = 0; i < options.length; i++) {
      var option = document.createElement("option");
      option.value = options[i][0];
      option.textContent = options[i][1];
      select.appendChild(option);
    }
    select.value = "all";
  }

  function fillSortSelect() {
    var select = $("sortSelect");
    if (!select) return;
    var options = [
      ["default", t.sortDefault],
      ["latest", t.sortLatest],
      ["oldest", t.sortOldest],
      ["title", t.sortTitle],
      ["domain", t.sortDomain],
    ];
    for (var i = 0; i < options.length; i++) {
      var option = document.createElement("option");
      option.value = options[i][0];
      option.textContent = options[i][1];
      select.appendChild(option);
    }
    select.value = state.sort;
  }

  function fillColorSelect() {
    var select = $("ruleColor");
    var colors = TabRules.COLORS;
    for (var i = 0; i < colors.length; i++) {
      var option = document.createElement("option");
      option.value = colors[i];
      option.textContent = colors[i];
      select.appendChild(option);
    }
  }

  function applyCopy() {
    $("appearanceLabel").textContent = t.appearance;
    $("themePreference").innerHTML = "";
    ["system", "light", "dark"].forEach(function (mode) {
      var option = document.createElement("option"); option.value = mode; option.textContent = t["theme_" + mode]; $("themePreference").appendChild(option);
    });
    $("libraryMenu").textContent = t.moreLabel;
    $("navigationToggle").textContent = "☰ " + t.navigation;
    $("navigationClose").textContent = "✕";
    $("navigationClose").setAttribute("aria-label", t.cancel);
    $("navigationBackdrop").setAttribute("aria-label", t.cancel);
    $("filterReset").textContent = t.clearFilter;

    document.title = t.title;
    $("brandSub").textContent = t.brandSub;
    $("switchBookmarks").textContent = t.viewBookmarks;
    $("switchDrive").textContent = t.drive;
    $("driveRefresh").textContent = t.driveReload;
    $("driveExternal").textContent = t.driveOpenExternal;
    $("libRefresh").textContent = t.libReload;
    $("switchWorkspaces").textContent = t.viewWorkspaces;
    $("switchTabRules").textContent = t.viewTabRules;
    $("switchSettings").textContent = t.viewSettings;
    $("navAllText").textContent = t.navAll;
    $("navPinnedText").textContent = t.navPinned;
    $("navTrashText").textContent = t.navTrash;
    $("navDuplicatesText").textContent = t.navDuplicates;
    if ($("favoritesTitle")) $("favoritesTitle").textContent = t.favoritesTitle;
    $("folderTitle").textContent = t.folders;
    $("folderAddBtn").title = t.folderAdd;
    $("tagTitle").textContent = t.tags;
    if ($("sortSelect")) {
      $("sortSelect").title = t.sortLabel;
      $("sortSelect").setAttribute("aria-label", t.sortLabel);
    }
    $("search").placeholder = t.searchPlaceholder;
    $("selAllBtn").textContent = t.selAll;
    $("batchMove").textContent = t.batchMove;
    $("batchTags").textContent = t.batchTags;
    $("batchDelete").textContent = t.batchDelete;
    if ($("publishNavBtn")) $("publishNavBtn").textContent = t.navPublish;
    if ($("batchPublishNav")) $("batchPublishNav").textContent = t.navPublish;
    if ($("navDialogTitle")) $("navDialogTitle").textContent = t.navPublishTitle;
    if ($("navSlugLabel")) $("navSlugLabel").textContent = t.navSlug;
    if ($("navSlugHint")) $("navSlugHint").textContent = t.navSlugHint;
    if ($("navCopy")) $("navCopy").textContent = t.navCopy;
    if ($("navOpen")) $("navOpen").textContent = t.navOpen;
    if ($("navUrlLabel")) $("navUrlLabel").textContent = t.navUrl;
    if ($("navCancel")) $("navCancel").textContent = t.cancel;
    if ($("navSubmit")) $("navSubmit").textContent = t.navSubmit;
    $("batchMoveTitle").textContent = t.batchMoveTitle;
    $("batchMoveLabel").textContent = t.batchMoveLabel;
    $("batchMoveHint").textContent = t.batchMoveHint;
    $("batchMoveSave").textContent = t.batchMoveBtn;
    $("batchTagsTitle").textContent = t.batchTagsTitle;
    $("batchTagsAddLabel").textContent = t.batchTagsAdd;
    $("batchTagsRemoveLabel").textContent = t.batchTagsRemove;
    $("folderNameLabel").textContent = t.folderNameLabel;
    $("folderNameHint").textContent = t.folderNameHint;
    $("exportChromeLegend").textContent = t.exportChromeLegend;
    if ($("exportChromeConflictNote")) {
      $("exportChromeConflictNote").textContent = t.exportChromeConflictNote;
    }
    $("exportChromeFolderLabel").textContent = t.exportChromeFolderLabel;
    $("exportChromeSkipText").textContent = t.exportChromeSkip;
    $("exportChromeClearText").textContent = t.exportChromeClear;
    $("exportChromeBtn").textContent = t.exportChromeBtn;
    if ($("chromeConflictTitle")) {
      $("chromeConflictTitle").textContent = t.chromeConflictTitle;
      $("chromeConflictHint").textContent = t.chromeConflictHint;
      $("chromeConflictSkip").textContent = t.chromeConflictSkip;
      $("chromeConflictOverwrite").textContent = t.chromeConflictOverwrite;
      $("chromeConflictCancel").textContent = t.chromeConflictCancel;
    }
    $("exportHhLegend").textContent = t.exportHhLegend;
    $("exportHhHint").textContent = t.exportHhHint;
    $("exportHamHomeBtn").textContent = t.exportHhBtn;
    $("presetSave").title = t.presetSaveTitle;
    $("presetDelete").title = t.presetDeleteTitle;
    $("presetDialogTitle").textContent = t.presetDialogTitle;
    $("presetNameLabel").textContent = t.presetNameLabel;
    $("presetSaveBtn").textContent = t.save;
    $("addBtn").textContent = t.add;
    $("importBtn").textContent = t.import;
    $("exportBtn").textContent = t.export;
    $("importDialogTitle").textContent = t.importDialogTitle;
    $("importDesc").textContent = t.importDesc;
    $("importPick").textContent = t.importPick;
    $("importAltLegend").textContent = t.importAltLegend;
    $("importBrowserBtn").textContent = t.importBrowser;
    $("importHamHomeBtn").textContent = t.importHamHomeSync;
    $("importCancel").textContent = t.cancel;
    $("exportDialogTitle").textContent = t.exportDialogTitle;
    $("exportDesc").textContent = t.exportDesc;
    $("exportHtmlBtn").textContent = t.exportHtmlAction;
    $("exportJsonBtn").textContent = t.exportJsonAction;
    $("exportCancel").textContent = t.cancel;
    $("driveBtn").textContent = t.drive;
    $("settingsBtn").textContent = t.settings;
    $("moreText").textContent = t.moreLabel;
    $("addDialogTitle").textContent = t.addDialogTitle;
    $("addUrlLabel").textContent = t.urlLabel;
    $("addTitleLabel").textContent = t.titleLabel;
    $("addCancel").textContent = t.cancel;
    $("addSave").textContent = t.add;
    $("tagDialogTitle").textContent = t.tagDialogTitle;
    $("tagInputLabel").textContent = t.tagInputLabel;
    $("noteInputLabel").textContent = t.noteInputLabel;
    $("tagCancel").textContent = t.cancel;
    $("tagSave").textContent = t.save;
    $("wsNameTitle").textContent = t.wsNameTitle;
    $("wsNameCancel").textContent = t.cancel;
    $("wsNameSave").textContent = t.save;
    if ($("wsRefresh")) $("wsRefresh").textContent = t.wsReload;
    if ($("saveWindowBtn")) $("saveWindowBtn").textContent = t.saveWindow;
    $("ruleDialogTitle").textContent = t.ruleDialogTitle;
    $("ruleDomainLabel").textContent = t.ruleDomainLabel;
    $("ruleUrlLabel").textContent = t.ruleUrlLabel;
    $("ruleTitleLabel").textContent = t.ruleTitleLabel;
    $("ruleRegexLabel").textContent = t.ruleRegexLabel;
    $("ruleNameLabel").textContent = t.ruleNameLabel;
    $("ruleColorLabel").textContent = t.ruleColorLabel;
    $("ruleOrderLabel").textContent = t.ruleOrderLabel;
    $("ruleCollapsedText").textContent = t.ruleCollapsedText;
    $("ruleCancel").textContent = t.cancel;
    $("ruleSave").textContent = t.save;
    $("confirmCancel").textContent = t.cancel;
    $("confirmOk").textContent = t.deleteLabel;
    $("saveWindowBtn").textContent = t.saveWindow;
    $("applyGroupsBtn").textContent = t.groupCurrentWindow;
    $("ruleAddBtn").textContent = t.ruleAdd;
    $("fallbackText").textContent = t.fallbackText;
    $("snapLegend").textContent = t.snapLegend;
    $("snapView").textContent = t.snapView;
    $("snapDownload").textContent = t.snapDownload;
    $("snapDelete").textContent = t.snapDelete;
    $("urlLabel").textContent = t.settingsUrlLabel;
    $("urlHint").textContent = t.urlHint;
    $("pathLabel").textContent = t.pathLabel;
    $("pathHint").textContent = t.pathHint;
    $("modeLabel").textContent = t.modeLabel;
    $("modeDriveText").textContent = t.modeDrive;
    $("modeBookmarksText").textContent = t.modeBookmarks;
    $("modeHint").textContent = t.modeHint;
    $("davLabel").textContent = t.davLabel;
    $("userLabel").textContent = t.userLabel;
    $("passLabel").textContent = t.passLabel;
    $("davHint").textContent = t.davHint;
    $("settingsSave").textContent = t.save;
    $("testConn").textContent = t.testConn;
    if ($("storageLegend")) $("storageLegend").textContent = t.storageLegend;
    if ($("storageBookmarksLabel")) $("storageBookmarksLabel").textContent = t.storageBookmarks;
    if ($("storageWorkspacesLabel")) $("storageWorkspacesLabel").textContent = t.storageWorkspaces;
    if ($("storageTabRulesLabel")) $("storageTabRulesLabel").textContent = t.storageTabRules;
    if ($("storageSnapsLabel")) $("storageSnapsLabel").textContent = t.storageSnaps;
    if ($("storageTotalLabel")) $("storageTotalLabel").textContent = t.storageTotal;
    if ($("storageNote")) $("storageNote").textContent = t.storageNote;
    if ($("storageRefresh")) $("storageRefresh").textContent = t.storageRefresh;
    if ($("shortcutLegend")) $("shortcutLegend").textContent = t.shortcutLegend;
    if ($("shortcutsHint")) $("shortcutsHint").textContent = t.shortcutsHint;
    if ($("shortcutsOpen")) $("shortcutsOpen").textContent = t.shortcutsOpen;
    if ($("shortcutsUpgradeHint")) $("shortcutsUpgradeHint").textContent = t.shortcutsUpgradeHint;
  }

  /** Settings "Keyboard shortcuts" row (round 4): live values from Chrome so
   *  users can see (and learn) what is actually configured. */
  function renderShortcuts() {
    var list = $("shortcutList");
    if (!list || !chrome.commands || typeof chrome.commands.getAll !== "function") return;
    chrome.commands.getAll(function (commands) {
      var byName = {};
      for (var i = 0; i < (commands || []).length; i++) {
        if (commands[i] && commands[i].name) byName[commands[i].name] = commands[i];
      }
      var rows = [
        { name: "save-current-page", label: t.shortcutSavePage },
        { name: "toggle-edge-panel", label: t.shortcutEdgePanel },
        { name:"search-library",label:lang==="zh"?"快速搜索书签":(globalThis.DavflareI18n?.text ?? String)("Search bookmarks") },
      ];
      list.textContent = "";
      var missing = false;
      for (var j = 0; j < rows.length; j++) {
        var cmd = byName[rows[j].name];
        if (!cmd) continue;
        if (!cmd.shortcut) missing = true;
        var row = document.createElement("div");
        var dt = document.createElement("dt");
        var dd = document.createElement("dd");
        dt.textContent = rows[j].label;
        dd.textContent = cmd.shortcut || t.shortcutNone;
        if (!cmd.shortcut) dd.classList.add("shortcutMissing");
        row.appendChild(dt);
        row.appendChild(dd);
        list.appendChild(row);
      }
      // #137: an in-place upgrade leaves new commands unbound — say why.
      var upgrade = $("shortcutsUpgradeHint");
      if (upgrade) upgrade.classList.toggle("hidden", !missing);
    });
  }

  function setView(view) {
    state.view = view;
    writeLocalPref(VIEW_KEY, view);
    ["tiles", "grid", "list", "gallery"].forEach(function (mode) {
      var button = $("view" + mode[0].toUpperCase() + mode.slice(1));
      button.classList.toggle("active", view === mode);
      button.setAttribute("aria-pressed", String(view === mode));
    });
    renderItems();
  }

  function setFilterAll() {
    applyLibraryFilter({ kind: "all", value: "" });
  }
  return { confirmThen, clearPendingConfirm, openWsNameDialog, submitWsName, fillSinceSelect, fillSortSelect, fillColorSelect, applyCopy, renderShortcuts, setView, setFilterAll };
})();
