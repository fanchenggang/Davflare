"use strict";

/* ---------- banners ---------- */

function showIn(bannerId, message, actionText, actionFn) {
  var banner = $(bannerId);
  banner.textContent = message || "";
  if (actionText && actionFn) {
    var btn = document.createElement("button");
    btn.className = "ghost";
    btn.type = "button";
    btn.textContent = actionText;
    btn.addEventListener("click", actionFn);
    banner.appendChild(document.createTextNode(" "));
    banner.appendChild(btn);
  }
  banner.classList.remove("hidden");
}

function showBanner(message, actionText, actionFn) {
  showIn("banner", message, actionText, actionFn);
}

function showWsBanner(message, actionText, actionFn) {
  showIn("bannerWs", message, actionText, actionFn);
}

function showRulesBanner(message, actionText, actionFn) {
  showIn("bannerRules", message, actionText, actionFn);
}

function hideBanner() {
  $("banner").classList.add("hidden");
}

function openSettings() {
  switchView("settings");
}

/* ---------- view switching ---------- */

var VALID_VIEWS = ["bookmarks", "trash", "duplicates", "drive", "workspaces", "tabRules", "settings"];
// Views that share the bookmarks sidebar (filters / tree / tags stay visible).
var LIBRARY_VIEWS = ["bookmarks", "trash", "duplicates"];

function switchView(view) {
  if (VALID_VIEWS.indexOf(view) === -1) view = "bookmarks";
  appState.view = view;
  var library = LIBRARY_VIEWS.indexOf(view) !== -1;
  $("viewBookmarks").classList.toggle("hidden", view !== "bookmarks");
  $("viewTrash").classList.toggle("hidden", view !== "trash");
  $("viewDuplicates").classList.toggle("hidden", view !== "duplicates");
  $("viewDrive").classList.toggle("hidden", view !== "drive");
  $("viewWorkspaces").classList.toggle("hidden", view !== "workspaces");
  $("viewTabRules").classList.toggle("hidden", view !== "tabRules");
  $("viewSettings").classList.toggle("hidden", view !== "settings");
  $("switchBookmarks").classList.toggle("active", library);
  $("switchDrive").classList.toggle("active", view === "drive");
  $("switchWorkspaces").classList.toggle("active", view === "workspaces");
  $("switchTabRules").classList.toggle("active", view === "tabRules");
  $("switchSettings").classList.toggle("active", view === "settings");
  $("bookmarksNav").classList.toggle("hidden", !library);
  document.body.dataset.workspace = view;
  if (view !== "bookmarks") {
    $("navAll").classList.remove("active");
    $("navPinned").classList.remove("active");
    $("navLater").classList.remove("active");
  }
  $("navTrash").classList.toggle("active", view === "trash");
  $("navDuplicates").classList.toggle("active", view === "duplicates");
  setCurrentAttr($("navTrash"), view === "trash");
  setCurrentAttr($("navDuplicates"), view === "duplicates");
  if (view === "trash") loadTrash();
  if (view === "duplicates") loadDuplicates();
  if (view === "bookmarks") renderItems(); // masonry 列数需按可见宽度重排
  if (view === "drive") loadDriveView();
  if (view === "workspaces") loadWorkspaces();
  if (view === "tabRules") loadTabRules();
  if (view === "settings") {
    loadSettings();
    refreshStoragePanel();
  }
}

/* ---------- drive view (embedded React app) ---------- */

var driveMountedUrl = null;

async function loadDriveView() {
  var made = await makeClient();
  if (!made.cfg.instanceUrl) {
    $("driveUrl").textContent = "";
    driveMountedUrl = null;
    showIn("bannerDrive", t.needConfig, t.openSettings, openSettings);
    return;
  }
  $("driveUrl").textContent = made.cfg.instanceUrl;
  if (!window.DavflareDrive) {
    // drive/drive.js 未构建(load unpacked 直接指向源码目录时)
    showIn("bannerDrive", t.driveNeedsBuild);
    return;
  }
  $("bannerDrive").classList.add("hidden");
  if (driveMountedUrl !== made.cfg.instanceUrl) {
    driveMountedUrl = made.cfg.instanceUrl;
    window.DavflareDrive.mount($("driveRoot"), made.cfg.instanceUrl);
  }
}

/* ---------- settings view (in-shell options) ---------- */

var PROBE_KEY = {
  disabled: "errDisabled",
  notConfigured: "errNotConfigured",
  unauthorized: "errUnauthorized",
  network: "errNetwork",
};

function setSettingsStatus(message, kind) {
  var el = $("settingsStatus");
  el.textContent = message || "";
  el.className = "status" + (kind ? " " + kind : "");
}

function setProbeStatus(message, kind) {
  var el = $("probeStatus");
  el.textContent = message || "";
  el.className = "status" + (kind ? " " + kind : "");
}

async function loadSettings() {
  var sync = await chrome.storage.sync.get(["instanceUrl", "toolbarMode", "bookmarkPath"]);
  var merged = mergeSettings(sync);
  $("instanceUrl").value = merged.instanceUrl;
  $("bookmarkPath").value = merged.bookmarkPath;
  (merged.toolbarMode === "bookmarks" ? $("modeBookmarks") : $("modeDrive")).checked = true;
  var local = await chrome.storage.local.get(["davUsername", "davPassword"]);
  $("davUser").value = typeof local.davUsername === "string" ? local.davUsername : "";
  $("davPass").value = typeof local.davPassword === "string" ? local.davPassword : "";
}

async function ensureOriginPermission(instanceUrl) {
  if (!instanceUrl) return { granted: true, skipped: true };
  var origin;
  try {
    origin = new URL(instanceUrl).origin + "/*";
  } catch (err) {
    return { granted: true, skipped: true };
  }
  try {
    if (await chrome.permissions.contains({ origins: [origin] })) {
      return { granted: true };
    }
    var granted = await chrome.permissions.request({ origins: [origin] });
    return { granted: Boolean(granted) };
  } catch (err) {
    return { granted: false };
  }
}

async function saveSettings(event) {
  event.preventDefault();
  var raw = $("instanceUrl").value;
  var normalized = normalizeInstanceUrl(raw);
  if (raw.trim() && !normalized) {
    setSettingsStatus(t.invalidUrl, "err");
    $("instanceUrl").focus();
    return;
  }
  var bookmarkPath = sanitizeBookmarkPath($("bookmarkPath").value);
  var toolbarMode = $("modeBookmarks").checked ? "bookmarks" : "drive";
  await chrome.storage.sync.set({
    instanceUrl: normalized,
    toolbarMode: toolbarMode,
    bookmarkPath: bookmarkPath,
  });
  await chrome.storage.local.set({
    davUsername: $("davUser").value.trim(),
    davPassword: $("davPass").value,
  });
  $("instanceUrl").value = normalized;
  $("bookmarkPath").value = bookmarkPath;
  var perm = await ensureOriginPermission(normalized);
  if (!normalized) {
    setSettingsStatus(t.settingsCleared, "ok");
    return;
  }
  if (!perm.granted) {
    setSettingsStatus(t.savedNoGrant, "err");
    return;
  }
  setSettingsStatus(t.settingsSaved, "ok");
  $("bannerSettings").classList.add("hidden");
  $("setupHint").textContent = "";
  // 配置完成（HamHome 式：先配置后使用），进入插件主页默认视图
  switchView(toolbarMode === "bookmarks" ? "bookmarks" : "drive");
  refresh();
}

async function testConnection() {
  var url = normalizeInstanceUrl($("instanceUrl").value);
  if (!url) {
    setSettingsStatus(t.invalidUrl, "err");
    $("instanceUrl").focus();
    return;
  }
  setProbeStatus(t.testing);
  var client = DavflareDav.createDavClient({
    instanceUrl: url,
    username: $("davUser").value.trim(),
    password: $("davPass").value,
  });
  var res = await client.probe();
  if (res.ok) {
    setProbeStatus(t.probeOk, "ok");
    return;
  }
  var key = PROBE_KEY[res.kind];
  setProbeStatus(key ? t[key] : t.probeOther, "err");
}
