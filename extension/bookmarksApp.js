"use strict";

// Library bootstrap. Feature scripts are loaded in dependency order by bookmarks.html.
const VirtualRows = createVirtualRows({
  $, rowNode, finish: Studio.finishItems,
  canScroll: () => !dragMoveIds && appState.view === "bookmarks",
});
// The asynchronous preference read can finish between state.js and this
// entry script, before the live listener has been registered.
if (globalThis.DavflareI18n) {
  lang = DavflareI18n.language();
  t = DavflareI18n.copy("library", COPY);
}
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
if (!globalThis.driveLibrary) renderShortcuts();
initTheme();
Studio.init();
wireEvents();

function relabelLibrary() {
  const i18n = globalThis.DavflareI18n;
  const id = i18n.language();
  const old = t;
  lang = id;
  t = i18n.copy("library", COPY);
  document.documentElement.lang = i18n.locales[id].tag;
  // Rebuild labels only. Initializing the library again would flush queued
  // changes and load the saved settings over an in-progress form.
  const theme = $("themePreference").value;
  const since = $("sinceSelect").value;
  const confirm = $("confirmOk").textContent;
  applyCopy();
  if ($("confirmDialog").open) $("confirmOk").textContent = confirm;
  $("themePreference").value = theme;
  $("sinceSelect").replaceChildren();
  $("sortSelect").replaceChildren();
  fillSinceSelect();
  $("sinceSelect").value = since;
  fillSortSelect();
  Studio.init(true);
  if (globalThis.driveLibrary) {
    $("dataNotice").textContent = i18n.text("Current drive account · ") + driveLibrary.config.username;
    $("switchDrive").lastChild.textContent = i18n.text("Back to drive");
    $("driveBtn").textContent = $("switchDrive").textContent;
  } else {
    applyStorageMode(true);
    renderShortcuts();
  }
  if (state.storageUrl !== undefined) driveControls(state.storageUrl);
  if (state.storagePath) $("storagePathHint").textContent = fmt(t.storagePath, {p:state.storagePath});
  for (const target of ["bannerSettings", "banner", "settingsStatus", "probeStatus", "storageStatus"]) {
    const el = $(target);
    if (!el || el.childElementCount) continue;
    const key = Object.keys(old).find(key => old[key] === el.textContent);
    if (key) el.textContent = t[key];
  }
  renderAll();
}
if (globalThis.DavflareI18n) {
  const i18n = globalThis.DavflareI18n;
  document.documentElement.lang = i18n.locales[lang].tag;
  $("languageCard").hidden = !!globalThis.driveLibrary;
  i18n.menu($("libraryLanguage"), $("languageLabel"));
  i18n.subscribe(relabelLibrary);
}
window.addEventListener("resize", onMasonryResize);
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
