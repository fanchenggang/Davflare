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
  if (!made.cfg.instanceUrl || storageMode(made.cfg.instanceUrl) !== "davflare") {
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

function storageMode(url) {
  return url?.startsWith("webdav+") ? "webdav" : "davflare";
}
function applyStorageMode() {
  const mode = $("storageMode").value;
  const zh = lang === "zh";
  $("dataNotice").textContent = zh
    ? "书签和保存的网页内容会同步到你指定的服务器，登录凭据加密保存在本机。远程地址须使用 HTTPS。"
    : "Bookmarks and saved page content sync to your server. Credentials are encrypted on this device. Remote servers require HTTPS.";
  $("privacyPolicy").textContent = zh ? "隐私政策" : "Privacy policy";
  $("storageModeLabel").textContent = zh ? "书签存储方式" : "Library storage";
  $("davHint").hidden = mode !== "davflare";
  $("modeDrive").closest("fieldset").hidden = mode !== "davflare";
  $("urlLabel").textContent = mode === "webdav" ? "WebDAV URL" : (zh ? "实例地址" : "Instance URL");
  $("urlHint").hidden = mode === "webdav";
  $("pathHint").hidden = mode !== "davflare";
  $("storageModeHint").textContent = mode === "webdav" ? (zh ? "填写完整 WebDAV 根地址。需要 Basic 认证和条件写入支持。" : "Full WebDAV root URL. Requires Basic auth and conditional writes.")
    : (zh ? "使用自建网盘与多设备同步。" : "Sync with your own drive.");
}
function storageUrl() {
  const mode = $("storageMode").value;
  const url = normalizeInstanceUrl($("instanceUrl").value);
  if (!url) return "";
  const parsed = new URL(url);
  if (parsed.username || parsed.password || parsed.search) return "";
  return mode === "webdav" ? "webdav+" + url : url;
}
function driveControls(url) {
  const standalone = storageMode(url) !== "davflare";
  for (const id of ["switchDrive", "driveBtn", "publishNavBtn", "batchPublishNav"]) $(id).hidden = standalone;
}
async function loadSettings() {
  var sync = await chrome.storage.sync.get(["instanceUrl", "toolbarMode", "bookmarkPath"]);
  var merged = mergeSettings(sync);
  $("storageMode").value = storageMode(merged.instanceUrl);
  $("storageMode").onchange = () => {
    $("instanceUrl").value = $("davUser").value = $("davPass").value = "";
    applyStorageMode();
  };
  applyStorageMode();
  $("instanceUrl").value = merged.instanceUrl.replace(/^webdav\+/, "");
  $("bookmarkPath").value = merged.bookmarkPath;
  (merged.toolbarMode === "bookmarks" ? $("modeBookmarks") : $("modeDrive")).checked = true;
  var local = await libraryCredentials(merged.instanceUrl);
  $("davUser").value = typeof local.davUsername === "string" ? local.davUsername : "";
  $("davPass").value = typeof local.davPassword === "string" ? local.davPassword : "";
}

async function ensureOriginPermission(instanceUrl) {
  if (!instanceUrl) return { granted: true, skipped: true };
  var origin;
  try {
    origin = new URL(instanceUrl.replace(/^webdav\+/, "")).origin + "/*";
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
  var normalized = storageUrl();
  if ((raw.trim() || $("storageMode").value === "webdav") && !normalized) {
    setSettingsStatus(t.invalidEndpoint, "err");
    $("instanceUrl").focus();
    return;
  }
  var bookmarkPath = sanitizeBookmarkPath($("bookmarkPath").value);
  var toolbarMode = storageMode(normalized) !== "davflare" || $("modeBookmarks").checked ? "bookmarks" : "drive";
  const account = { davUsername: $("davUser").value.trim(), davPassword: $("davPass").value };
  setSettingsStatus("");
  const perm = await ensureOriginPermission(normalized);
  if (!perm.granted) {
    setSettingsStatus(t.savedNoGrant, "err");
    return;
  }
  try {
    await DavflareCredentials.save(normalized, account);
  } catch {
    setSettingsStatus(lang === "zh" ? "凭据保存失败，请检查浏览器存储权限。" : "Could not save credentials. Check browser storage.", "err");
    return;
  }
  await chrome.storage.sync.set({
    instanceUrl: normalized,
    toolbarMode: toolbarMode,
    bookmarkPath: bookmarkPath,
  });
  driveControls(normalized);
  $("bookmarkPath").value = bookmarkPath;
  if (!normalized) {
    setSettingsStatus(t.settingsCleared, "ok");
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
  var url = storageUrl();
  if (!url) {
    setSettingsStatus(t.invalidEndpoint, "err");
    $("instanceUrl").focus();
    return;
  }
  if (!(await ensureOriginPermission(url)).granted) {
    setProbeStatus(t.savedNoGrant, "err");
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
