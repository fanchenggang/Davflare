"use strict";

// Library bootstrap. Feature scripts are loaded in dependency order by bookmarks.html.
const VirtualRows = createVirtualRows({
  $, rowNode, finish: Studio.finishItems,
  canScroll: () => !dragMoveIds && appState.view === "bookmarks",
});
applyCopy();
fillSinceSelect();
fillSortSelect();
fillColorSelect();
// Restore the persisted grid/list choice into the toggle buttons.
setView(state.view);
loadPresets();
loadFavorites().then(function () {
  renderFavoritesNav();
});
warmBookmarksPermissionCache();
loadSnapshots();
if (!globalThis.driveLibrary) renderShortcuts();
initTheme();
Studio.init();
wireEvents();
window.addEventListener("resize", onMasonryResize);
renderFromCache();
// 主页初始视图：显式 ?view= 优先；否则跟随「插件主页默认视图」设置
// （resolveToolbarTarget 在未配置实例时指向 settings，保持先配置后使用）。
void (async function () {
  if (globalThis.driveLibrary) {
    setupDriveLibrary();
    return;
  }
  var params = null;
  try {
    params = new URLSearchParams(location.search);
  } catch (err) {
    params = null;
  }
  var requested = LibraryActions.requestedView(params, chrome.runtime.getManifest?.() || {});
  var query = params ? params.get("q") : null;
  if (requested && VALID_VIEWS.indexOf(requested) !== -1) {
    switchView(requested);
  } else {
    var stored = await librarySettings();
    switchView(resolveToolbarTarget(stored).action);
  }
  // Omnibox deep-link: ?q= forces the library view with the search box filled.
  if (query && String(query).trim()) {
    switchView("bookmarks");
    state.query = String(query).trim();
    var search = $("search");
    if (search) search.value = state.query;
    renderAll();
  }
  var cfg = await loadConfig();
  driveControls(cfg.instanceUrl);
  if (appState.view === "drive" && storageMode(cfg.instanceUrl) !== "davflare") switchView("bookmarks");
  if (cfg.instanceUrl || appState.view === "settings") return;
  // Don't steal focus from an omnibox search deep-link.
  if (query && String(query).trim()) return;
  switchView("settings");
  showIn("bannerSettings", t.setupHint);
})();
refresh();
