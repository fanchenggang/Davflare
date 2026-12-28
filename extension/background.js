"use strict";

importScripts("i18n.js", "collectionClient.js");
importScripts("url.js", "bookmarks.js", "dav.js", "quickSave.js", "edgePerms.js");

var MENU_SAVE = "davflare-save-page";
var MENU_SAVE_LINK = "davflare-save-link";
var MENU_MODE = "davflare-toggle-mode";
importScripts("credentials.js", "libraryTools.js", "clips.js", "localLibrary.js", "replica.js");
var CACHE_KEY = "bookmarksCache";

/* Edge panel (round 4): one dynamic content-script registration whose
   matches list mirrors the origins the user enabled from the popup. */
var EDGE_SCRIPT_ID = "davflare-edge-panel";
var EDGE_ORIGINS_KEY = "edgePanelOrigins";
// #137: {pattern, pageUrl, tabId, at} written by the popup right before
// permissions.request — the prompt closes the popup, so the background
// finishes enabling from chrome.permissions.onAdded.
var EDGE_PENDING_KEY = "edgePanelPending";

var MESSAGES = {
  en: {
    appTitle: "Davflare",
    errTitle: "Davflare — action failed",
    saveOk: "Bookmark saved to your library.",
    saveExists: "This page is already in your library.",
    saveRestored: "Restored from the trash.",
    skipPage: "Only http(s) pages can be saved.",
    needConfig: "Open Settings to connect Davflare or WebDAV, or try local storage.",
    modeTitle: "Default home view switched",
    modeDrive: "The home page will open your drive.",
    modeBookmarks: "The home page will open your bookmark library.",
    edgeNeedEnable:
      "Enable the in-page save panel for this site from the popup first.",
    edgeUnsupported: "The in-page save panel needs a newer Chrome.",
    edgeUnavailable: "This page cannot host the save panel.",
  },
  zh: {
    appTitle: "Davflare",
    errTitle: "Davflare — 操作失败",
    saveOk: "已收藏到书签库。",
    saveExists: "该页面已在书签库中。",
    saveRestored: "已从回收站恢复。",
    skipPage: "只能收藏 http(s) 页面。",
    needConfig: "请在设置中连接 Davflare 或 WebDAV，或选择本地体验。",
    modeTitle: "主页默认视图已切换",
    modeDrive: "插件主页将打开网盘。",
    modeBookmarks: "插件主页将打开书签库。",
    edgeNeedEnable: "请先在弹窗里为本站点启用页面内收藏面板。",
    edgeUnsupported: "页面内收藏面板需要较新版本的 Chrome。",
    edgeUnavailable: "当前页面无法使用收藏面板。",
  },
};

var ERROR_COPY = {
  disabled: { en: "WebDAV is disabled on this instance.", zh: "该实例已关闭 WebDAV。" },
  notConfigured: {
    en: "The server has no WebDAV credentials configured.",
    zh: "服务端未配置 WebDAV 凭据。",
  },
  unauthorized: {
    en: "Wrong WebDAV username or password. Check the settings view in the library page.",
    zh: "WebDAV 用户名或密码错误，请在书签库的设置里检查。",
  },
  network: { en: "Cannot reach the instance.", zh: "无法连接实例。" },
  timeout: {
    en: "The instance timed out (large library or slow network). Try again.",
    zh: "实例响应超时（库较大或网络慢），请重试。",
  },
  conflict: {
    en: "The library changed elsewhere. Please retry.",
    zh: "书签库已在别处更新，请重试。",
  },
  unexpected: {
    en: "Something went wrong while saving. Please retry.",
    zh: "收藏时出错，请重试。",
  },
};

function pickLang() {
  return globalThis.DavflareI18n?.language() || ((navigator.language || "en").startsWith("zh") ? "zh" : "en");
}

function t() {
  return globalThis.DavflareI18n?.copy("worker", MESSAGES) || MESSAGES[pickLang()];
}

function errorText(kind, detail) {
  var known = ERROR_COPY[kind];
  var base;
  if (known) {
    const lang = pickLang();
    const key = "err" + kind[0].toUpperCase() + kind.slice(1);
    base = known[lang] || (kind === "unexpected" ? DavflareI18n.text(known.en) :
      DavflareI18n.copy("popup", {})[key]) || known.en;
  } else if (kind && String(kind).indexOf("http") === 0) {
    var code = String(kind).slice(4);
    base =
      pickLang() === "zh"
        ? "实例返回了未预期的响应（HTTP " + code + "）。"
        : (globalThis.DavflareI18n?.text ?? String)("Unexpected response from the instance (HTTP {code}).").replace("{code}", code);
  } else {
    base =
      pickLang() === "zh"
        ? "实例返回了未预期的响应。"
        : (globalThis.DavflareI18n?.text ?? String)("Unexpected response from the instance.");
  }
  // #75: append throw/message detail on unexpected so QA is not blind.
  if (kind === "unexpected" && detail) {
    var clipped = String(detail).replace(/\s+/g, " ").trim().slice(0, 160);
    if (clipped) base = base + " (" + clipped + ")";
  }
  return base;
}

function flashBadge(text) {
  try {
    chrome.action.setBadgeBackgroundColor({ color: text === "!" ? "#c62828" : "#2e7d32" });
    chrome.action.setBadgeText({ text: text });
    setTimeout(function () {
      chrome.action.setBadgeText({ text: "" });
    }, 2500);
  } catch (err) {
    /* badge is best-effort */
  }
}

function notify(title, message) {
  try {
    chrome.notifications.create(
      "davflare-save-" + String(Date.now()),
      {
        type: "basic",
        iconUrl: chrome.runtime.getURL("icons/icon128.png"),
        title: title,
        message: message,
        priority: 2,
      },
      function () {
        void chrome.runtime.lastError;
      }
    );
  } catch (err) {
    /* notifications are best-effort feedback */
  }
}

function failFeedback(message) {
  flashBadge("!");
  notify(t().errTitle, message);
}

function okFeedback(message) {
  flashBadge("✓");
  notify(t().appTitle, message);
}

async function loadConfig() { return readLibraryConfig(); }

async function readBookmarksCache(cfg) {
  cfg = cfg || await loadConfig();
  if (cfg.instanceUrl === DavflareLocal.url) return DavflareLocal.readCache();
  if (DavflareReplica.enabled(cfg)) return DavflareReplica.readCache(cfg);
  var stored = await chrome.storage.local.get([CACHE_KEY]);
  var cache = stored && stored[CACHE_KEY];
  if (!cache || !cache.model || cache.scope!==LibraryTools.scope(cfg)) return null;
  return cache;
}

async function writeBookmarksCache(model, etag, pair, cfg) {
  cfg = cfg || await loadConfig();
  if (cfg.instanceUrl === DavflareLocal.url || DavflareReplica.enabled(cfg)) return;
  // Best-effort like the popup (#73): large libraries can exceed storage
  // quota; never throw into savePage and abort the WebDAV write.
  try {
    var normalized = Bookmarks.normalizeModel(model);
    var payload = {};
    payload[CACHE_KEY] = {
      scope: LibraryTools.scope(cfg),
      model: normalized,
      etag: etag || null, pair,
      syncedAt: Date.now(),
      bytes:
        Bookmarks.serializeHtml(normalized).length +
        Bookmarks.modelToJsonText(normalized).length,
    };
    await chrome.storage.local.set(payload);
  } catch (err) {
    /* ignore — remote write must still proceed / report its own result */
  }
}

function parseRemoteLibrary(res) {
  return Bookmarks.parseRemoteLibrary(res);
}

async function toggleDefaultMode() {
  var stored = await librarySettings();
  if (stored.instanceUrl === DavflareLocal.url || stored.instanceUrl.startsWith("webdav+")) {
    notify(t().modeTitle, t().modeBookmarks);
    return;
  }
  var next = mergeSettings(stored).toolbarMode === "bookmarks" ? "drive" : "bookmarks";
  await chrome.storage.sync.set({ toolbarMode: next });
  var copy = t();
  notify(copy.modeTitle, next === "bookmarks" ? copy.modeBookmarks : copy.modeDrive);
}

/**
 * Pure save core shared by the context menus, the shortcut fallback and the
 * in-page edge panel (round 4). Validation results and quickSave outcomes all
 * come back as {ok, …}; callers decide how to present them. No badge /
 * notification side effects here so the edge panel can show its own result.
 */
async function performSave(title, url, extra) {
  if (!Bookmarks.isWebUrl(url)) return { ok: false, kind: "skipPage" };
  var cfg = await loadConfig();
  if (!cfg.instanceUrl) return { ok: false, kind: "needConfig" };
  var page = { title: title || "", url: url, added: Date.now() };
  if(!extra){
    const key="studio."+LibraryTools.scope(cfg)+".rules";
    const rules=(await chrome.storage.local.get(key))[key]||{};
    const match=LibraryTools.suggest(page,rules.entries);
    page.folder=match?.folder||rules.folder||"";
    page.tags=match?.tags||[];
  }
  if (extra) {
    if(extra.reading)page.reading=extra.reading;
    if (typeof extra.folder === "string" && extra.folder) page.folder = extra.folder;
    if (Array.isArray(extra.tags) && extra.tags.length) page.tags = extra.tags;
    if (typeof extra.note === "string" && extra.note) page.note = extra.note;
  }
  const result=await DavflareQuickSave.saveBookmark(
    {
      client: DavflareReplica.client(cfg),
      Bookmarks: Bookmarks,
      readCache: () => readBookmarksCache(cfg),
      writeCache:async(model,etag,pair)=>{if(LibraryTools.scope(cfg)===LibraryTools.scope(await loadConfig()))await writeBookmarksCache(model,etag,pair,cfg)},
      parseRemote: parseRemoteLibrary,
    },
    page
  );
  if(!result.ok&&["network","timeout"].includes(result.kind)){
    await CaptureWorker.queue(LibraryTools.scope(cfg),page);
    return {ok:true,status:"queued"};
  }
  return result;
}

/** Human-readable one-liner for a performSave result (both feedback paths). */
function describeResult(result) {
  var copy = t();
  if (result.kind === "localStorage") return localStorageError(pickLang());
  if (result.ok) {
    if(result.status==="updated")return pickLang() === "zh"?"已更新书签":(globalThis.DavflareI18n?.text ?? String)("Bookmark updated");
    if(result.status==="queued")return pickLang() === "zh"?"已保存到本机，待联网同步":(globalThis.DavflareI18n?.text ?? String)("Queued for sync");
    if (result.status === "exists") return copy.saveExists;
    if (result.status === "restored") return copy.saveRestored; // trash revive (#130)
    return copy.saveOk;
  }
  if (result.kind === "skipPage") return copy.skipPage;
  if (result.kind === "needConfig") return copy.needConfig;
  return errorText(result.kind, result.message);
}

/**
 * Context-menu / fallback quick-save (#68 / #71 / #73).
 *
 * MV3 service workers are killed if the click listener does not return the
 * async work as a Promise — previously savePage was fire-and-forget, so a
 * large-library GET could be aborted mid-flight with no notification and no
 * write. We prefer the local bookmarksCache (+ etag) for a fast PUT, and on
 * 412 we re-GET the latest etag, merge, and retry PUT once (#71) so a stale
 * If-Match from cache does not leave the user with only a conflict toast.
 *
 * #73: wrap the whole body in try/catch so an unexpected throw after
 * flashBadge("…") still reaches failFeedback (badge + notification) instead
 * of dying silently when the SW tears down a rejected listener Promise.
 * #75: unexpected copy includes err.message; parseRemote prefers JSON so the
 * SW never needs DOMParser for a normal Davflare library GET.
 */
async function saveToLibrary(title, url) {
  flashBadge("…");
  try {
    var result = await performSave(title, url);
    if (result.ok) {
      okFeedback(describeResult(result));
      return;
    }
    failFeedback(describeResult(result));
  } catch (err) {
    var detail = err && err.message ? String(err.message) : String(err || "");
    failFeedback(errorText("unexpected", detail));
  }
}

async function savePage(tab) {
  return saveToLibrary((tab && tab.title) || "", (tab && tab.url) || "");
}

/**
 * "Save link to Davflare". Chrome's OnClickData has no linkText (#137), so
 * read the anchor text in the right-clicked frame: the menu click grants
 * activeTab for that tab, and "scripting" is already in the manifest — no
 * extra host permission. Falls back to linkText (other browsers), the
 * selection, then the URL (DavflareEdgePerms.linkTitle).
 */
async function saveLink(info, tab) {
  var url = (info && info.linkUrl) || "";
  var scraped = await scrapeLinkText(info, tab);
  var title = DavflareEdgePerms.linkTitle({
    scraped: scraped,
    linkText: info && info.linkText,
    selectionText: info && info.selectionText,
    linkUrl: url,
  });
  return saveToLibrary(title, url);
}

var LINK_TEXT_TIMEOUT_MS = 1500;

async function scrapeLinkText(info, tab) {
  if (!info || !info.linkUrl || !tab || typeof tab.id !== "number") return "";
  if (!chrome.scripting || typeof chrome.scripting.executeScript !== "function") return "";
  var frameId = typeof info.frameId === "number" && info.frameId >= 0 ? info.frameId : 0;
  var run = chrome.scripting
    .executeScript({
      target: { tabId: tab.id, frameIds: [frameId] },
      func: DavflareEdgePerms.findLinkText,
      args: [String(info.linkUrl), String(info.selectionText || "")],
    })
    .then(function (results) {
      var first = results && results[0];
      return first && typeof first.result === "string" ? first.result : "";
    })
    .catch(function () {
      return ""; // cross-origin frame / restricted page → fall back
    });
  var timeout = new Promise(function (resolve) {
    setTimeout(function () {
      resolve("");
    }, LINK_TEXT_TIMEOUT_MS);
  });
  return Promise.race([run, timeout]);
}

/**
 * #62 P1: the configurable shortcut triggers the same quick-save as the
 * toolbar popup. openPopup() shows that exact dialog; when it is
 * unavailable (older Chrome) or rejects, fall back to the silent
 * context-menu save path.
 */
async function quickSaveCurrentPage() {
  if (typeof chrome.action.openPopup === "function") {
    try {
      await chrome.action.openPopup();
      return;
    } catch (err) {
      /* fall through to the silent save */
    }
  }
  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tabs && tabs[0]) await savePage(tabs[0]);
}

chrome.commands.onCommand.addListener(function (command) {
  if(command==="search-library")return chrome.windows.create({
    url:chrome.runtime.getURL("finder.html"),type:"popup",width:590,height:485
  });
  if (command === "save-current-page") return quickSaveCurrentPage();
  if (command === "toggle-edge-panel") return toggleEdgePanel();
});

/* ---------- omnibox (#62 P1): "df <query>" searches the cached library ---------- */

var OMNI_LIMIT = 6;

function xmlEscape(text) {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function cachedBookmarksModel() {
  var cache = await readBookmarksCache();
  return cache && cache.model ? cache.model : { bookmarks: [] };
}

function omniDescription(item) {
  var parts = [xmlEscape(item.title || item.url)];
  if (item.tags && item.tags.length) {
    parts.push("<dim>" + xmlEscape(item.tags.join(", ")) + "</dim>");
  }
  parts.push("<url>" + xmlEscape(item.url) + "</url>");
  return parts.join(" ");
}

chrome.omnibox.onInputStarted.addListener(function () {
  chrome.omnibox.setDefaultSuggestion({
    description:
      pickLang() === "zh" ? "搜索 Davflare 书签…" : (globalThis.DavflareI18n?.text ?? String)("Search Davflare bookmarks…"),
  });
});

chrome.omnibox.onInputChanged.addListener(async function (text, suggest) {
  var model = await cachedBookmarksModel();
  var matches = Bookmarks.searchBookmarks(model, text, OMNI_LIMIT);
  if (!matches.length) {
    var emptyQ = String(text || "").trim();
    chrome.omnibox.setDefaultSuggestion({
      description:
        pickLang() === "zh"
          ? emptyQ
            ? "在书签库中搜索 “" + emptyQ.replace(/[<>&]/g, "") + "”…"
            : "搜索 Davflare 书签…"
          : emptyQ
            ? "Search library for “" + emptyQ.replace(/[<>&]/g, "") + "”…"
            : "Search Davflare bookmarks…",
    });
    suggest([]);
    return;
  }
  var suggestions = [];
  for (var i = 0; i < matches.length; i++) {
    suggestions.push({
      content: matches[i].url,
      description: omniDescription(matches[i]),
    });
  }
  // 第一条作为默认建议（回车直达），其余进下拉列表；末尾附带「在库中搜索」。
  chrome.omnibox.setDefaultSuggestion({ description: suggestions[0].description });
  var q = String(text || "").trim();
  if (q && suggestions.length) {
    suggestions.push({
      content: "davflare-search:" + q,
      description:
        pickLang() === "zh"
          ? "<dim>在书签库中搜索</dim> " + xmlEscape(q)
          : "<dim>Search library for</dim> " + xmlEscape(q),
    });
  }
  suggest(suggestions.slice(1));
});

chrome.omnibox.onInputEntered.addListener(async function (text, disposition) {
  var target = "";
  if (String(text || "").indexOf("davflare-search:") === 0) {
    // Explicit “search library” suggestion — open filtered library page.
    target = "";
    text = String(text).slice("davflare-search:".length);
  } else if (Bookmarks.isWebUrl(text)) {
    // 用户选中了某条建议：content 即书签 URL。
    target = text;
  } else {
    var model = await cachedBookmarksModel();
    var matches = Bookmarks.searchBookmarks(model, text, 1);
    if (matches.length) target = matches[0].url;
  }
  var open = function (url) {
    if (disposition === "newForegroundTab") chrome.tabs.create({ url: url, active: true });
    else if (disposition === "newBackgroundTab")
      chrome.tabs.create({ url: url, active: false });
    else chrome.tabs.update({ url: url });
  };
  if (target) {
    open(target);
    return;
  }
  // 没有命中：打开书签库并带上搜索词，便于继续筛选。
  var libraryUrl = chrome.runtime.getURL("bookmarks.html");
  var q = String(text || "").trim();
  if (q) {
    libraryUrl += "?q=" + encodeURIComponent(q);
  }
  if (disposition === "newForegroundTab" || disposition === "newBackgroundTab") {
    chrome.tabs.create({ url: libraryUrl, active: disposition === "newForegroundTab" });
  } else {
    chrome.tabs.update({ url: libraryUrl });
  }
});

// Return the Promise from the listener so MV3 keeps the service worker alive
// for the full async write + badge/notification (#68 / #73). Do not fire-and-
// forget savePage — a discarded Promise lets Chrome kill the SW mid-flight.
chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId === "davflare-clip-text" || info.menuItemId === "davflare-clip-image") {
    return Clips.open(info, tab).catch(() => failFeedback(errorText("unexpected")));
  }
  if (info.menuItemId === MENU_MODE) {
    return toggleDefaultMode();
  }
  if (info.menuItemId === MENU_SAVE) {
    return savePage(tab);
  }
  if (info.menuItemId === MENU_SAVE_LINK) {
    return saveLink(info, tab);
  }
});

// Startup and installation can overlap. Two removeAll callbacks would
// otherwise both register the same menu IDs after the second removal.
var rebuildingMenus = false;
globalThis.DavflareI18n?.subscribe(() => {
  if (rebuildingMenus || !chrome.contextMenus.update) return;
  for (const [id, title] of [
    [MENU_SAVE, "Save page to Davflare"], [MENU_SAVE_LINK, "Save link to Davflare"],
    ["davflare-clip-text", "Clip selection to Davflare"], ["davflare-clip-image", "Clip image to Davflare"],
    [MENU_MODE, "Switch default home view"],
  ]) chrome.contextMenus.update(id, { title: DavflareI18n.text(title) }, () => void chrome.runtime.lastError);
});
function ensureContextMenus() {
  if (rebuildingMenus) return;
  rebuildingMenus = true;
  chrome.contextMenus.removeAll(function () {
    var zh = pickLang() === "zh";
    rebuildingMenus = false;
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: MENU_SAVE,
        title: zh ? "收藏此页到 Davflare" : (globalThis.DavflareI18n?.text ?? String)("Save page to Davflare"),
        contexts: ["page"],
      },
      function () {
        void chrome.runtime.lastError;
      }
    );
    chrome.contextMenus.create(
      {
        id: MENU_SAVE_LINK,
        title: zh ? "收藏链接到 Davflare" : (globalThis.DavflareI18n?.text ?? String)("Save link to Davflare"),
        contexts: ["link"],
      },
      function () {
        void chrome.runtime.lastError;
      }
    );
    chrome.contextMenus.create({
      id: "davflare-clip-text", contexts: ["selection"],
      title: zh ? "剪藏选中文字到 Davflare" : (globalThis.DavflareI18n?.text ?? String)("Clip selection to Davflare"),
    });
    chrome.contextMenus.create({
      id: "davflare-clip-image", contexts: ["image"],
      title: zh ? "剪藏图片到 Davflare" : (globalThis.DavflareI18n?.text ?? String)("Clip image to Davflare"),
    });
    chrome.contextMenus.create(
      {
        id: MENU_MODE,
        title: zh ? "切换插件主页默认视图" : (globalThis.DavflareI18n?.text ?? String)("Switch default home view"),
        contexts: ["action"],
      },
      function () {
        void chrome.runtime.lastError;
      }
    );
  });
}

chrome.runtime.onInstalled.addListener(function (details) {
  if (details?.reason === "install" && chrome.runtime.getManifest().chrome_url_overrides?.newtab === "bookmarks.html") {
    chrome.tabs.create({ url: chrome.runtime.getURL("bookmarks.html?view=settings") });
  }
  ensureContextMenus();
  ensureEdgeRegistration();
});
chrome.runtime.onStartup.addListener(function () {
  ensureContextMenus();
  ensureEdgeRegistration();
});

/* ---------- in-page edge save panel (round 4) ----------
 *
 * Permission model: nothing is injected until the user enables a site from
 * the popup. Enabling requests the optional host permission for that origin
 * (inside the popup click gesture) and registers ONE dynamic content script
 * whose matches list mirrors chrome.storage.local.edgePanelOrigins.
 * Disabling re-registers without the origin (unregisters entirely when the
 * list empties) — revocation is real, not a UI hint.
 */

function edgePanelSupported() {
  return Boolean(
    chrome.scripting &&
      typeof chrome.scripting.registerContentScripts === "function" &&
      typeof chrome.scripting.getRegisteredContentScripts === "function"
  );
}

function originPatternOf(pageUrl) {
  return DavflareEdgePerms.originPatternOf(pageUrl);
}

function storagePayload(key, value) {
  var payload = {};
  payload[key] = value;
  return payload;
}

// enable / disable / permission events can race (popup message vs
// permissions.onAdded); run them one at a time so the single dynamic
// registration is never unregistered/registered concurrently.
var edgeQueue = Promise.resolve();
function serializeEdge(fn) {
  var run = edgeQueue.then(fn, fn);
  edgeQueue = run.catch(function () {});
  return run;
}

async function readEdgeOrigins() {
  var stored = await chrome.storage.local.get([EDGE_ORIGINS_KEY]);
  var list = stored && stored[EDGE_ORIGINS_KEY];
  if (!Array.isArray(list)) return [];
  return list.filter(function (o) {
    return typeof o === "string" && o.indexOf("http") === 0;
  });
}

/** Idempotently make the registration match `origins` (replace-on-change). */
async function syncEdgeRegistration(origins) {
  if (!edgePanelSupported()) return { supported: false };
  var registered = [];
  try {
    registered = await chrome.scripting.getRegisteredContentScripts({
      ids: [EDGE_SCRIPT_ID],
    });
  } catch (err) {
    registered = [];
  }
  if (registered && registered.length) {
    try {
      await chrome.scripting.unregisterContentScripts({ ids: [EDGE_SCRIPT_ID] });
    } catch (err) {
      /* fall through — register below is the source of truth */
    }
  }
  if (origins.length) {
    await chrome.scripting.registerContentScripts([
      {
        id: EDGE_SCRIPT_ID,
        matches: origins.slice(),
        js: ["i18n.js", "edgePanel.js"],
        runAt: "document_idle",
        persistAcrossSessions: true,
      },
    ]);
  }
  return { supported: true };
}

/** onInstalled / onStartup — Chrome persists dynamic registrations across
 *  restarts, but re-sync defensively; a stale registration with origins the
 *  user no longer lists is corrected here too. Never throw into startup. */
async function ensureEdgeRegistration() {
  try {
    var origins = await readEdgeOrigins();
    await syncEdgeRegistration(origins);
  } catch (err) {
    /* best-effort */
  }
}

async function isOriginGranted(pattern) {
  if (chrome.permissions && typeof chrome.permissions.contains === "function") {
    try {
      return await chrome.permissions.contains({ origins: [pattern] });
    } catch (err) {
      return false;
    }
  }
  return false;
}

/**
 * Enable after the origin was granted — called by the popup (when it
 * survives the prompt), by permissions.onAdded (when it did not, #137) or
 * by edgePanelState self-heal. Idempotent: a second call for an origin that
 * is already enabled only re-syncs and never re-injects (re-injection would
 * pop the panel open).
 */
function enableEdgePanel(pageUrl, tabId) {
  return serializeEdge(function () {
    return enableEdgePanelNow(pageUrl, tabId);
  });
}

async function enableEdgePanelNow(pageUrl, tabId) {
  if (!edgePanelSupported()) return { ok: false, reason: "unsupported" };
  var pattern = originPatternOf(pageUrl);
  if (!pattern) return { ok: false, reason: "restricted" };
  if (!(await isOriginGranted(pattern))) return { ok: false, reason: "denied" };
  await clearEdgePending(pattern);
  var origins = await readEdgeOrigins();
  var added = origins.indexOf(pattern) === -1;
  if (added) origins.push(pattern);
  await chrome.storage.local.set(storagePayload(EDGE_ORIGINS_KEY, origins));
  await syncEdgeRegistration(origins);
  // Pages already open predate the registration — inject on demand so the
  // handle shows up without a reload.
  if (added && typeof tabId === "number" && chrome.scripting.executeScript) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ["i18n.js", "edgePanel.js"],
      });
    } catch (err) {
      /* restricted page or navigation raced the inject — panel appears next load */
    }
  }
  return { ok: true, origins: origins };
}

/**
 * Disable: drop the origin from the registration, remove the panel from the
 * open tab, and revoke the optional host permission (#137) — EXCEPT for the
 * configured Davflare server origin, which WebDAV sync needs. The reply
 * says which happened so the popup text stays truthful.
 */
function disableEdgePanel(pageUrl, tabId) {
  return serializeEdge(function () {
    return disableEdgePanelNow(pageUrl, tabId);
  });
}

async function disableEdgePanelNow(pageUrl, tabId) {
  if (!edgePanelSupported()) return { ok: false, reason: "unsupported" };
  var pattern = originPatternOf(pageUrl);
  if (!pattern) return { ok: false, reason: "restricted" };
  await clearEdgePending(pattern);
  var origins = await readEdgeOrigins();
  var next = origins.filter(function (o) {
    return o !== pattern;
  });
  await chrome.storage.local.set(storagePayload(EDGE_ORIGINS_KEY, next));
  await syncEdgeRegistration(next);
  if (typeof tabId === "number" && chrome.tabs && chrome.tabs.sendMessage) {
    try {
      await chrome.tabs.sendMessage(tabId, { type: "davflare-edge-remove" });
    } catch (err) {
      /* no panel in that tab */
    }
  }
  var cfg = await loadConfig();
  var keptForServer = DavflareEdgePerms.isProtectedPattern(pattern, cfg.instanceUrl);
  var revoked = false;
  if (!keptForServer && chrome.permissions && typeof chrome.permissions.remove === "function") {
    try {
      revoked = Boolean(await chrome.permissions.remove({ origins: [pattern] }));
    } catch (err) {
      revoked = false;
    }
  }
  var stillGranted = await isOriginGranted(pattern);
  return {
    ok: true,
    origins: next,
    revoked: revoked && !stillGranted,
    keptForServer: keptForServer,
    stillGranted: stillGranted,
  };
}

async function readEdgePending() {
  var stored = await chrome.storage.local.get([EDGE_PENDING_KEY]);
  return stored ? stored[EDGE_PENDING_KEY] || null : null;
}

async function clearEdgePending(pattern) {
  var pending = await readEdgePending();
  if (pending && (!pattern || pending.pattern === pattern)) {
    await chrome.storage.local.remove(EDGE_PENDING_KEY);
  }
}

/** #137: the grant arrived while the popup was closed by the prompt. */
async function onEdgePermissionsAdded(perm) {
  var added = perm && Array.isArray(perm.origins) ? perm.origins : [];
  if (!added.length) return null;
  var pending = await readEdgePending();
  var pattern = DavflareEdgePerms.pendingMatch(pending, added, Date.now());
  if (!pattern) return null;
  return enableEdgePanel(pending.pageUrl, typeof pending.tabId === "number" ? pending.tabId : undefined);
}

/** Revoked elsewhere (chrome://extensions, toolbar site access): stop
 *  listing / registering that origin so popup state matches reality. */
async function onEdgePermissionsRemoved(perm) {
  var removed = perm && Array.isArray(perm.origins) ? perm.origins : [];
  if (!removed.length) return null;
  return serializeEdge(async function () {
    var origins = await readEdgeOrigins();
    var next = origins.filter(function (o) {
      return removed.indexOf(o) === -1;
    });
    if (next.length === origins.length) return null;
    await chrome.storage.local.set(storagePayload(EDGE_ORIGINS_KEY, next));
    await syncEdgeRegistration(next);
    return next;
  });
}

if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener(function (perm) {
    return onEdgePermissionsAdded(perm).catch(function () {});
  });
}
if (chrome.permissions && chrome.permissions.onRemoved) {
  chrome.permissions.onRemoved.addListener(function (perm) {
    return onEdgePermissionsRemoved(perm).catch(function () {});
  });
}

/** State for the popup toggle row. */
async function edgePanelState(pageUrl) {
  var pattern = originPatternOf(pageUrl || "");
  var cfg = await loadConfig();
  var state = {
    supported: edgePanelSupported(),
    pattern: pattern,
    enabled: false,
    granted: false,
    configured: Boolean(cfg.instanceUrl),
  };
  if (!pattern) return state;
  state.serverSite = DavflareEdgePerms.isProtectedPattern(pattern, cfg.instanceUrl);
  var origins = await readEdgeOrigins();
  state.enabled = origins.indexOf(pattern) !== -1;
  state.granted = await isOriginGranted(pattern);
  // Self-heal (#137): granted with a fresh pending enable but onAdded never
  // finished (service worker restarted mid-way) — finish it now.
  if (!state.enabled && state.granted && state.supported) {
    var pending = await readEdgePending();
    if (DavflareEdgePerms.pendingMatch(pending, [pattern], Date.now())) {
      var done = await enableEdgePanel(pageUrl, pending.tabId);
      state.enabled = Boolean(done && done.ok);
    }
  }
  return state;
}

/** Shortcut handler: toggle the panel on the active tab when its origin is
 *  enabled; otherwise point the user at the popup. Tabs loaded before the
 *  registration (or before a Chrome restart rebuilt it) get an on-demand
 *  executeScript fallback before the toggle message. */
async function toggleEdgePanel() {
  var copy = t();
  if (!edgePanelSupported()) {
    notify(copy.appTitle, copy.edgeUnsupported);
    return;
  }
  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  var tab = tabs && tabs[0];
  if (!tab || !tab.url) return;
  var pattern = originPatternOf(tab.url);
  var origins = await readEdgeOrigins();
  if (!pattern || origins.indexOf(pattern) === -1) {
    notify(copy.appTitle, copy.edgeNeedEnable);
    return;
  }
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "davflare-edge-toggle" });
  } catch (err) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["i18n.js", "edgePanel.js"],
      });
      await chrome.tabs.sendMessage(tab.id, { type: "davflare-edge-toggle" });
    } catch (err2) {
      notify(copy.errTitle, copy.edgeUnavailable);
    }
  }
}

/** Library snapshot for the panel's datalists, plus trash-revive prefill
 *  (#130) so the panel behaves like the popup when the URL is trashed. */
async function edgePanelMeta(pageUrl) {
  var cfg = await loadConfig();
  var cache = await readBookmarksCache();
  var model = cache && cache.model ? Bookmarks.normalizeModel(cache.model) : null;
  var folders = model ? Bookmarks.folderPaths(model) : [];
  var seen = {};
  var tags = [];
  if (model) {
    for (var i = 0; i < model.bookmarks.length; i++) {
      var list = model.bookmarks[i] && model.bookmarks[i].tags;
      if (!Array.isArray(list)) continue;
      for (var j = 0; j < list.length; j++) {
        var tag = list[j];
        if (tag && !seen[tag]) {
          seen[tag] = true;
          tags.push(tag);
        }
      }
    }
  }
  tags.sort(function (a, b) {
    return a.localeCompare(b, undefined, { sensitivity: "base" });
  });
  var trashed = model && pageUrl ? Bookmarks.trashedByUrl(model, pageUrl) : null;
  const key="studio."+LibraryTools.scope(cfg)+".rules";
  const rules=(await chrome.storage.local.get(key))[key]||{};
  return {
    ok: true,
    configured: Boolean(cfg.instanceUrl),
    folders: folders,
    tags: tags,
    suggestion:LibraryTools.suggest({url:pageUrl,title:""},rules.entries)||(rules.folder?{folder:rules.folder}:null),
    existing:model?.bookmarks.find(i=>!i.deleted&&Bookmarks.urlKey(i.url)===Bookmarks.urlKey(pageUrl))||null,
    scope: LibraryTools.scope(cfg),
    trashed: trashed
      ? {
          reading:trashed.reading,
          title: trashed.title || "",
          folder: trashed.folder || "",
          tags: Array.isArray(trashed.tags) ? trashed.tags.slice() : [],
          note: trashed.note || "",
        }
      : null,
  };
}

// Messages from the popup and the edge panel. Returning true keeps the
// sendResponse channel open for the async work (MV3 requirement).
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || typeof msg.type !== "string") return;
  if (msg.type === "davflare-edge-search" && sender?.tab && typeof msg.query==="string") {
    const url = new URL(chrome.runtime.getURL("bookmarks.html"));
    url.searchParams.set("q",msg.query.trim().slice(0,256));
    chrome.tabs.create({url:url.href,active:true}).then(()=>sendResponse({ok:true}),()=>sendResponse({ok:false}));
    return true;
  }
  if (msg.type === "davflare-edge-save") {
    (msg.retryCollection ? Promise.resolve({ok:true,status:"saved"}) : msg.before ? CaptureWorker.edit(msg) : performSave(String(msg.title || ""), String(msg.url || ""), {
      folder: typeof msg.folder === "string" ? msg.folder : "",
      tags: Array.isArray(msg.tags) ? msg.tags : [],
      reading:msg.reading,
      note: typeof msg.note === "string" ? msg.note : "",
    }))
      .then(async function (result) {
        if(result.ok && msg.collectionId && result.status!=="queued"){
          try{
            const cfg=await loadConfig();
            if(!sender?.tab||msg.scope!==LibraryTools.scope(cfg))throw Error("scope");
            const entry=(await readBookmarksCache(cfg))?.model?.bookmarks.find(b=>!b.deleted&&Bookmarks.urlKey(b.url)===Bookmarks.urlKey(msg.url));
            await DavflareCollections.attach(cfg,msg.collectionId,entry?.id);
            return sendResponse({ok:true,status:"saved",message:pickLang()==="zh"?"已加入集合":(globalThis.DavflareI18n?.text ?? String)("Saved to collection")});
          }catch{
            return sendResponse({ok:false,retryCollection:true,message:pickLang()==="zh"?"书签已保存，请重试加入集合":(globalThis.DavflareI18n?.text ?? String)("Bookmark saved. Retry adding to collection.")});
          }
        }
        // The panel renders `message`; badge/notification stay silent so the
        // in-page panel is the single feedback surface.
        sendResponse({
          ok: Boolean(result.ok),
          status: result.status || "",
          kind: result.kind || "",
          message: describeResult(result),
        });
      })
      .catch(function (err) {
        sendResponse({
          ok: false,
          kind: "unexpected",
          message: errorText("unexpected", err && err.message ? err.message : ""),
        });
      });
    return true;
  }
  if(msg.type==="davflare-edge-collections"&&sender?.tab){
    loadConfig().then(async cfg=>{
      if(msg.scope!==LibraryTools.scope(cfg)||!DavflareCollections.supported(cfg))return [];
      return (await DavflareCollections.list(cfg)).slice(0,12).map(({id,title})=>({id,title}));
    }).then(sendResponse,()=>sendResponse([]));
    return true;
  }
  if (msg.type === "davflare-edge-meta") {
    edgePanelMeta(typeof msg.url === "string" ? msg.url : "")
      .then(function (meta) {
        sendResponse(meta);
      })
      .catch(function () {
        sendResponse({
          ok: false,
          configured: false,
          folders: [],
          tags: [],
          trashed: null,
        });
      });
    return true;
  }
  if (msg.type === "davflare-edge-enable") {
    enableEdgePanel(msg.pageUrl, typeof msg.tabId === "number" ? msg.tabId : undefined)
      .then(sendResponse)
      .catch(function () {
        sendResponse({ ok: false, reason: "error" });
      });
    return true;
  }
  if (msg.type === "davflare-edge-disable") {
    disableEdgePanel(msg.pageUrl, typeof msg.tabId === "number" ? msg.tabId : undefined)
      .then(sendResponse)
      .catch(function () {
        sendResponse({ ok: false, reason: "error" });
      });
    return true;
  }
  if (msg.type === "davflare-edge-state") {
    edgePanelState(msg.pageUrl)
      .then(sendResponse)
      .catch(function () {
        sendResponse({ supported: false, enabled: false, granted: false });
      });
    return true;
  }
});

importScripts("captureWorker.js");
DavflareReplica.start();
