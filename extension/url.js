"use strict";

/**
 * Pure helpers for the Davflare Chrome extension.
 * No default instance host — users paste their own URL.
 */

var DEFAULT_SETTINGS = {
  instanceUrl: "",
  toolbarMode: "drive",
  bookmarkPath: "bookmarks",
};

var TOOLBAR_MODES = ["drive", "bookmarks"];

var DEFAULT_BOOKMARK_PATH = "bookmarks";

/**
 * Relative WebDAV directory for all bookmark data (issue #54). Accepts
 * nested segments like "qa/bookmarks"; empty/./.. segments or anything
 * suspicious falls back to the default.
 */
function sanitizeBookmarkPath(raw) {
  if (typeof raw !== "string") return DEFAULT_BOOKMARK_PATH;
  var trimmed = raw.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return DEFAULT_BOOKMARK_PATH;
  var segs = [];
  var parts = trimmed.split("/");
  for (var i = 0; i < parts.length; i++) {
    var seg = parts[i];
    if (seg === "." || seg === "..") return DEFAULT_BOOKMARK_PATH;
    if (seg) segs.push(seg);
  }
  return segs.length ? segs.join("/") : DEFAULT_BOOKMARK_PATH;
}

function mergeSettings(stored) {
  var src = stored && typeof stored === "object" ? stored : {};
  return {
    instanceUrl: normalizeEndpoint(src.instanceUrl),
    toolbarMode: src.toolbarMode === "bookmarks" ? "bookmarks" : "drive",
    bookmarkPath: sanitizeBookmarkPath(src.bookmarkPath),
  };
}

function libraryCredentials(instanceUrl) {
  return DavflareCredentials.read(normalizeEndpoint(instanceUrl));
}

function normalizeEndpoint(raw) {
  const standalone = typeof raw === "string" && raw.startsWith("webdav+");
  const url = normalizeInstanceUrl(standalone ? raw.slice(7) : raw);
  return standalone && url ? "webdav+" + url : url;
}

function normalizeInstanceUrl(raw) {
  if (typeof raw !== "string") return "";
  var trimmed = raw.trim();
  if (!trimmed) return "";

  var candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = "https://" + candidate;
  }

  var parsed;
  try {
    parsed = new URL(candidate);
  } catch (err) {
    return "";
  }

  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !(loopback && parsed.protocol === "http:")) return "";
  if (!parsed.hostname || parsed.username || parsed.password || parsed.search) return "";

  parsed.hash = "";
  var href = parsed.toString();
  if (parsed.pathname === "/" && !parsed.search) {
    return parsed.origin;
  }
  if (href.charAt(href.length - 1) === "/") {
    href = href.slice(0, -1);
  }
  return href;
}

/**
 * Where the extension home page (bookmarks.html) lands when opened without an
 * explicit ?view=: the configured default view. An empty or invalid instance
 * URL routes to the in-shell settings view instead of guessing a host. The
 * toolbar click itself opens the save popup (popup.html).
 */
function resolveToolbarTarget(settings) {
  var merged = mergeSettings(settings);
  if (merged.toolbarMode === "bookmarks") return { action: "bookmarks" };
  if (normalizeInstanceUrl(merged.instanceUrl)) return { action: "drive" };
  return { action: "settings" };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    DEFAULT_BOOKMARK_PATH: DEFAULT_BOOKMARK_PATH,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    TOOLBAR_MODES: TOOLBAR_MODES,
    mergeSettings: mergeSettings,
    normalizeInstanceUrl: normalizeInstanceUrl,
    resolveToolbarTarget: resolveToolbarTarget,
    sanitizeBookmarkPath: sanitizeBookmarkPath,
  };
}

// The trial selection belongs to this profile only. Never derive it from a
// synced URL or overwrite another device's server and toolbar preferences.
async function librarySettings() {
  if (globalThis.driveLibrary) return driveLibrary.settings;
  const { localTrial } = await chrome.storage.local.get(["localTrial"]);
  if (localTrial === true) return { ...DEFAULT_SETTINGS, instanceUrl: DavflareLocal.url, toolbarMode: "bookmarks" };
  return mergeSettings(await chrome.storage.sync.get(["instanceUrl", "bookmarkPath", "toolbarMode"]));
}

async function readLibraryConfig() {
  if (globalThis.driveLibrary) return driveLibrary.config;
  const settings = await librarySettings();
  if (settings.instanceUrl === "local:") return { ...DavflareLocal.config };
  const account = await libraryCredentials(settings.instanceUrl);
  return {
    instanceUrl: settings.instanceUrl, basePath: settings.bookmarkPath,
    username: account.davUsername || "", password: account.davPassword || "",
  };
}

function localStorageError(language) {
  return language === "zh" || language === "zh-CN"
    ? "无法读写本地书签，请检查浏览器存储空间和权限。"
    : (globalThis.DavflareI18n?.text ?? String)("Cannot access local bookmarks. Check browser storage space and permissions.");
}
