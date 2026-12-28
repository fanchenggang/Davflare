"use strict";

var CACHE_KEY = "bookmarksCache";
var VIEW_KEY = "davflare-bookmarks-view";
var SORT_KEY = "davflare-bookmarks-sort";
var FOLDER_TREE_KEY = "davflare-folder-tree-expanded";
var WS_FILE = "workspaces.json";
var RULES_FILE = "tabGroups.json";

function readLocalPref(key, allowed, fallback) {
  try {
    var v = localStorage.getItem(key);
    return allowed.indexOf(v) !== -1 ? v : fallback;
  } catch (err) {
    return fallback;
  }
}

function writeLocalPref(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    /* private mode: prefs just won't persist */
  }
}

var state = {
  model: Bookmarks.emptyModel(),
  unavailable: false,
  readOnly: true,
  pendingVolatile: false,
  pending: null,
  etag: null,
  filter: { kind: "all", value: "" },
  query: "",
  since: "all",
  view: readLocalPref(VIEW_KEY, ["grid", "tiles", "list", "gallery"],
    globalThis.driveLibrary && readLocalPref("davflare.library.compact", ["1"], "") ? "list" : "grid"),
  sort: readLocalPref(SORT_KEY, BookmarksView.SORT_KEYS, "default"),
  syncedAt: 0,
  bytes: 0,
  // Issue #63 multi-select: bookmark ids -> true; anchor for shift-range picks.
  sel: {},
  selAnchor: null,
};

// refresh()/persist() 进行中时暂缓应用外部缓存（#77）：外部写入先落
// chrome.storage，本页 PUT 用的是内存 etag/model，中途替换会导致条件失败
// 或吞掉本地变更；等 PUT/GET 收敛后由其自身 saveCache 触发下一次 onChanged。
var inflightSync = 0;
var writingLibrary = false;

var appState = {
  view: "bookmarks",
  presets: [],
  favorites: [],
  workspaces: { version: 1, workspaces: [] },
  workspacesEtag: null,
  tabRules: { version: 1, fallbackDomain: true, rules: [] },
  rulesEtag: null,
  wsSelected: {},
  snapshots: { version: 1, snapshots: [] },
  snapshotsEtag: null,
  // 回收站勾选（trash id -> true）与重复项每组的保留选择（key -> id）。
  trashSel: {},
  dupKeep: {},
};

var editingBookmarkId = null;
var editingRuleId = null;
var editingWsId = null;
var tagDialogBookmark = null;
var pendingConfirm = null;
var pendingConfirmCancel = null;

var lang = globalThis.DavflareI18n?.language() || globalThis.driveLibrary?.lang || (
  (navigator.language || "en").toLowerCase().indexOf("zh") === 0 ? "zh" : "en");
var t = globalThis.DavflareI18n?.copy("library", COPY) || COPY[lang];

var PINYIN =
  typeof PinyinIndex !== "undefined" && PinyinIndex && PinyinIndex.defaultTools
    ? PinyinIndex.defaultTools
    : null;

function $(id) {
  return document.getElementById(id);
}

function fmt(template, values) {
  return String(template).replace(/\{(\w+)\}/g, function (_, key) {
    return values && values[key] !== undefined ? values[key] : "";
  });
}

function folderLabel(name) {
  return name === "" ? t.unfiled : name;
}

function errorText(kind) {
  if (kind === "localStorage") return localStorageError(lang);
  var key = ERROR_KEY[kind];
  if (key) return t[key];
  if (kind && String(kind).indexOf("http") === 0) {
    var code = String(kind).slice(4);
    return lang === "zh"
      ? "实例返回了未预期的响应（HTTP " + code + "）。"
      : fmt((globalThis.DavflareI18n?.text ?? String)("Unexpected response from the instance (HTTP {code})."), {code});
  }
  return t.errOther;
}

/* ---------- theme ---------- */

function initTheme() {
  if (typeof DavflareTheme === "undefined" || !DavflareTheme.subscribe) return;
  DavflareTheme.subscribe(function (preference, effective) {
    $("themeToggle").textContent = preference === "system" ? "◐" : effective === "dark" ? "☀" : "☾";
    $("themeToggle").title = t.appearance + ": " + t["theme_" + preference];
    if ($("themePreference")) $("themePreference").value = preference;
  });
}
function toggleTheme() {
  var modes = ["system", "light", "dark"];
  DavflareTheme.setPreference(modes[(modes.indexOf(DavflareTheme.getPreference()) + 1) % modes.length]);
}
