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
  if (globalThis.driveLibrary && view === "drive") return leaveDriveLibrary(driveLibrary.close);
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
var driveLoading;
var driveRequest = 0;

function loadDriveModule() {
  if (window.DavflareDrive) return Promise.resolve();
  if (!driveLoading) {
    driveLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.type = "module";
      script.src = chrome.runtime.getURL("drive/drive.js");
      script.onload = () => window.DavflareDrive ? resolve() : reject(new Error("Missing drive bridge"));
      script.onerror = reject;
      document.head.appendChild(script);
    }).finally(() => { driveLoading = null; });
  }
  return driveLoading;
}

async function loadDriveView() {
  const request = ++driveRequest;
  var made = await makeClient();
  if (request !== driveRequest || appState.view !== "drive") return;
  if (!made.cfg.instanceUrl || storageMode(made.cfg.instanceUrl) !== "davflare") {
    $("driveUrl").textContent = "";
    driveMountedUrl = null;
    showIn("bannerDrive", t.needConfig, t.openSettings, openSettings);
    return;
  }
  $("driveUrl").textContent = made.cfg.instanceUrl;
  try {
    await loadDriveModule();
  } catch {
    if (request === driveRequest) showIn("bannerDrive", t.driveNeedsBuild);
    return;
  }
  if (request !== driveRequest || appState.view !== "drive") return;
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

var savingStorageMode = false;
function storageMode(url) {
  if (url === DavflareLocal.url) return "local";
  return url?.startsWith("webdav+") ? "webdav" : "davflare";
}
function applyStorageMode(preserveStatus = false) {
  const mode = $("storageMode").value;
  const zh = lang === "zh";
  const trial = mode === "local";
  $("storageMode").options[0].text = zh ? "Davflare（推荐）" : (globalThis.DavflareI18n?.text ?? String)("Davflare (recommended)");
  $("storageMode").options[1].text = zh ? "独立 WebDAV" : (globalThis.DavflareI18n?.text ?? String)("Standalone WebDAV");
  $("storageMode").options[2].text = zh ? "本地体验（仅此浏览器）" : (globalThis.DavflareI18n?.text ?? String)("Local trial (this browser only)");
  $("remoteSettings").hidden = $("testConn").hidden = trial;
  $("settingsSave").textContent = trial ? (zh ? "进入本地体验" : (globalThis.DavflareI18n?.text ?? String)("Start local trial")) : t.save;
  $("dataNotice").textContent = trial
    ? (zh ? "卸载扩展或清除扩展数据会删除本地书签，请定期导出 JSON 备份。" : (globalThis.DavflareI18n?.text ?? String)("Removing the extension or clearing its data deletes local bookmarks. Export a JSON backup regularly."))
    : (zh ? "书签和保存的网页内容会同步到你指定的服务器，登录凭据加密保存在本机。远程地址须使用 HTTPS。"
          : (globalThis.DavflareI18n?.text ?? String)("Bookmarks and saved page content sync to your server. Credentials are encrypted on this device. Remote servers require HTTPS."));
  $("privacyPolicy").textContent = zh ? "隐私政策" : (globalThis.DavflareI18n?.text ?? String)("Privacy policy");
  $("storageModeLabel").textContent = zh ? "书签存储方式" : (globalThis.DavflareI18n?.text ?? String)("Library storage");
  if (preserveStatus !== true) {
    setSettingsStatus("");
    setProbeStatus("");
  }
  if (trial) {
    $("storageModeHint").textContent = zh
      ? "无需服务器，仅保存在当前浏览器，不跨设备同步。连接服务器后，可在「导入」中复制本地书签。"
      : (globalThis.DavflareI18n?.text ?? String)("No server needed. Bookmarks stay in this browser. After connecting a server, use Import to copy local bookmarks.");
    return;
  }
  $("davHint").hidden = mode !== "davflare";
  $("modeDrive").closest("fieldset").hidden = mode !== "davflare";
  $("urlLabel").textContent = mode === "webdav" ? "WebDAV URL" : (zh ? "实例地址" : (globalThis.DavflareI18n?.text ?? String)("Instance URL"));
  $("urlHint").hidden = mode === "webdav";
  $("pathHint").hidden = mode !== "davflare";
  $("storageModeHint").textContent = mode === "webdav" ? (zh ? "填写完整 WebDAV 根地址。需要 Basic 认证和条件写入支持。" : (globalThis.DavflareI18n?.text ?? String)("Full WebDAV root URL. Requires Basic auth and conditional writes."))
    : (zh ? "使用自建网盘与多设备同步。" : (globalThis.DavflareI18n?.text ?? String)("Sync with your own drive."));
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
  state.storageUrl = url;
  const trial = url === DavflareLocal.url;
  $("syncLabel").textContent = trial ? (lang === "zh" ? "本地体验" : (globalThis.DavflareI18n?.text ?? String)("Local trial"))
    : storageMode(url) === "webdav" ? "WebDAV" : "Davflare";
  $("storageBookmarksLabel").textContent = trial ? (lang === "zh" ? "书签（JSON）" : (globalThis.DavflareI18n?.text ?? String)("Bookmarks (JSON)")) : t.storageBookmarks;
  $("importHamHomeBtn").hidden = $("exportHamHomeBtn").closest("fieldset").hidden = trial;
  $("storageNote").textContent = trial
    ? (lang === "zh" ? "当前浏览器中的本地数据估算值，含网页快照。" : (globalThis.DavflareI18n?.text ?? String)("Estimated local data in this browser, including snapshots."))
    : t.storageNote;
  const standalone = storageMode(url) !== "davflare";
  for (const id of ["switchDrive", "driveBtn", "publishNavBtn", "batchPublishNav"]) $(id).hidden = standalone;
}
async function loadSettings() {
  if (globalThis.driveLibrary) {
    $("bookmarkPath").value = driveLibrary.settings.bookmarkPath;
    setSettingsStatus("");
    return;
  }
  const active = await librarySettings();
  const remote = active.instanceUrl === DavflareLocal.url
    ? mergeSettings(await chrome.storage.sync.get(["instanceUrl", "toolbarMode", "bookmarkPath"]))
    : active;
  const mode = $("storageMode");
  mode.value = mode.dataset.active = storageMode(active.instanceUrl);
  async function selectMode() {
    applyStorageMode();
    $("storageSection").hidden = !active.instanceUrl || mode.value !== storageMode(active.instanceUrl);
    const endpoint = mode.value === storageMode(remote.instanceUrl) ? remote.instanceUrl : "";
    $("instanceUrl").value = endpoint.replace(/^webdav\+/, "");
    $("davUser").value = $("davPass").value = "";
    $("bookmarkPath").value = remote.bookmarkPath;
    (remote.toolbarMode === "bookmarks" ? $("modeBookmarks") : $("modeDrive")).checked = true;
    if (!endpoint) return;
    const account = await libraryCredentials(endpoint);
    if (storageUrl() !== endpoint || mode.value !== storageMode(endpoint)) return;
    if (!$("davUser").value && !$("davPass").value) {
      $("davUser").value = account.davUsername || "";
      $("davPass").value = account.davPassword || "";
    }
  }
  mode.onchange = selectMode;
  await selectMode();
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
  if (savingStorageMode) return;
  savingStorageMode = true;
  $("settingsSave").disabled = true;
  try {
    if (globalThis.driveLibrary) {
      const path = $("bookmarkPath").value.trim().replace(/^\/+|\/+$/g, "");
      if (path.split("/").some(part => !part || part === "." || part === ".." || part.includes("\\"))) {
        setSettingsStatus(lang === "zh" ? "目录无效" : (globalThis.DavflareI18n?.text ?? String)("Invalid path"), "err");
        return;
      }
      if (path === driveLibrary.settings.bookmarkPath) return switchView("bookmarks");
      return leaveDriveLibrary(() => driveLibrary.changePath(path));
    }
    if ($("storageMode").value === "local") {
      const check = await DavflareLocal.createClient().getBookmarks();
      if (!check.ok) return setSettingsStatus(errorText(check.kind), "err");
      await chrome.storage.local.set({ localTrial: true });
      location.replace("bookmarks.html?view=bookmarks");
      return;
    }
    await saveRemoteSettings();
  } catch {
    setSettingsStatus(localStorageError(lang), "err");
  } finally {
    savingStorageMode = false;
    $("settingsSave").disabled = false;
  }
}

async function saveRemoteSettings() {
  var raw = $("instanceUrl").value;
  var normalized = storageUrl();
  const trial = $("storageMode").dataset.active === "local";
  if ((trial || raw.trim() || $("storageMode").value === "webdav") && !normalized) {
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
    setSettingsStatus(lang === "zh" ? "凭据保存失败，请检查浏览器存储权限。" : (globalThis.DavflareI18n?.text ?? String)("Could not save credentials. Check browser storage."), "err");
    return;
  }
  await chrome.storage.sync.set({
    instanceUrl: normalized,
    toolbarMode: toolbarMode,
    bookmarkPath: bookmarkPath,
  });
  if (trial) {
    await chrome.storage.local.remove("localTrial");
    location.replace("bookmarks.html?view=" + toolbarMode);
    return;
  }
  driveControls(normalized);
  $("storageSection").hidden = !normalized;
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

// The drive already owns authentication, navigation and appearance. Keep the
// same settings form and only offer operations supported by this browser tab.
function setupDriveLibrary() {
  document.documentElement.dataset.host = "drive";
  driveControls(driveLibrary.settings.instanceUrl);
  for (const id of ["switchWorkspaces", "switchTabRules", "groupLinks", "snapCapture",
    "importBrowserBtn", "shortcutSection", "testConn", "storageMode", "storageModeLabel",
    "storageModeHint", "urlLabel", "instanceUrl", "urlHint"]) $(id).hidden = true;
  $("exportChromeLegend").closest("fieldset").hidden = true;
  $("modeLabel").closest("fieldset").hidden = true;
  $("davUser").closest("fieldset").hidden = true;
  $("privacyPolicy").hidden = true;
  $("dataNotice").textContent = (lang === "zh" ? "使用当前网盘账号 · " : (globalThis.DavflareI18n?.text ?? String)("Current drive account · ")) +
    driveLibrary.config.username;
  $("settingsSave").textContent = t.save;
  $("switchDrive").lastChild.textContent = lang === "zh" ? "返回网盘" : (globalThis.DavflareI18n?.text ?? String)("Back to drive");
  $("driveBtn").textContent = $("switchDrive").textContent;
  $("snapSection").hidden = true;
  driveLibrary.requestClose = () => leaveDriveLibrary(driveLibrary.close);
  switchView("bookmarks");
  // Run before the inner dismissal handlers, so one Escape closes one layer.
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || event.defaultPrevented ||
        document.querySelector("dialog[open], .popMenu.open, .navigationOpen, #libraryActions:not([hidden])") ||
        event.target.matches?.("input, select, textarea, [contenteditable]")) return;
    event.preventDefault();
    leaveDriveLibrary(driveLibrary.close);
  }, true);
}

function leaveDriveLibrary(action) {
  if (writingLibrary) return flashStatus(lang === "zh" ? "正在同步，请稍候" : (globalThis.DavflareI18n?.text ?? String)("Sync in progress. Please wait."));
  if (state.pending && state.pendingVolatile && !confirm(lang === "zh"
    ? "待同步的更改未能保存在本机，离开后无法重试。仍要离开吗？"
    : (globalThis.DavflareI18n?.text ?? String)("This pending copy could not be stored. Leave and lose the retry option?"))) return;
  action();
}

// A saved HTML page is untrusted, even when it came from the user's drive.
// Never open it as a same-origin blob in a web tab.
function previewDriveSnapshot(html, title) {
  const dialog = document.createElement("dialog");
  dialog.className = "driveSnapshot";
  const close = document.createElement("button");
  close.className = "ghost";
  close.textContent = lang === "zh" ? "关闭预览" : (globalThis.DavflareI18n?.text ?? String)("Close preview");
  close.onclick = () => dialog.close();
  const frame = document.createElement("iframe");
  frame.title = title || t.snapLegend;
  frame.setAttribute("sandbox", "");
  frame.srcdoc = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' + html;
  dialog.setAttribute("aria-label", frame.title);
  dialog.append(close, frame);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
