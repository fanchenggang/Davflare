"use strict";

/**
 * Toolbar action popup (HamHome-style save dialog): left-clicking the toolbar
 * icon opens this popup on the current tab — prefill title/folder/tags, save
 * to the instance's WebDAV library, and offer entries into the shell home
 * page (bookmarks.html) and its settings view. The right-click quick-save in
 * background.js keeps working for one-click saves without the dialog.
 *
 * Remote libraries save to IndexedDB first. The worker owns the paired upload.
 */

var LAST_FOLDER_KEY = "popupLastFolder";
var CACHE_KEY = "bookmarksCache";

var COPY = {
  en: {
    titleLabel: "Title",
    folderLabel: "Folder",
    folderPlaceholder: "Root — pick or type a folder",
    tagsLabel: "Tags (comma separated)",
    noteLabel: "Note (optional)",
    viewInLibrary: "View in library",
    save: "Save",
    saving: "Saving…",
    saved: "Saved to your library.",
    exists: "This page is already in your library.",
    inTrash: "This page is in the trash — saving restores it with its folder, tags and note.",
    restored: "Restored from the trash.",
    skipPage: "Only http(s) pages can be saved.",
    needConfig: "Open Settings to connect Davflare or WebDAV, or try local storage.",
    goSettings: "Open settings",
    loading: "Loading library…",
    syncing: "Updating library…",
    retry: "Retry",
    errDisabled: "WebDAV is disabled on this instance.",
    errNotConfigured: "The server has no WebDAV credentials configured.",
    errUnauthorized: "Wrong WebDAV username or password. Check settings.",
    errNetwork: "Cannot reach the instance.",
    errTimeout: "The instance timed out (large library or slow network). Try again.",
    errConflict: "The library changed elsewhere — reloaded, please save again.",
    errOther: "The instance returned an unexpected response.",
    home: "Open Davflare",
    settings: "Settings",
    edgeTitle: "In-page save panel",
    edgeDesc:
      "Adds a floating save handle on this site. Only this site's origin is granted; disabling revokes that permission.",
    edgeDescServer:
      "This is your Davflare server. Disabling the panel keeps this site's permission (sync needs it).",
    edgeRevoked: "Disabled, and this site's permission was revoked.",
    edgeKeptServer: "Disabled. This site's permission stays because it is your Davflare server.",
    edgeRevokeFailed:
      "Disabled, but Chrome kept this site's permission — remove it under chrome://extensions → Davflare → Details.",
    edgeShortcut: "Toggle shortcut: {key}",
    edgeShortcutSet: "Set shortcut",
    edgeEnable: "Enable on this site",
    edgeDisable: "Disable on this site",
    edgeOn: "On",
    edgeOff: "Off",
    edgeUnsupported: "Needs a newer Chrome (scripting registration unavailable).",
    edgeDenied: "Origin permission was denied.",
    shortcutNone: "not set",
    shortcutFormat: "{key} saves this page",
  },
  zh: {
    titleLabel: "标题",
    folderLabel: "分类",
    folderPlaceholder: "留空为根目录，可输入或选择",
    tagsLabel: "标签（逗号分隔）",
    noteLabel: "备注（可选）",
    viewInLibrary: "在书签库中查看",
    save: "收藏",
    saving: "收藏中…",
    saved: "已收藏到书签库。",
    exists: "该页面已在书签库中。",
    inTrash: "该页面在回收站中，收藏后将恢复原书签（保留分类、标签和备注）。",
    restored: "已从回收站恢复。",
    skipPage: "只能收藏 http(s) 页面。",
    needConfig: "请在设置中连接 Davflare 或 WebDAV，或选择本地体验。",
    goSettings: "去设置",
    loading: "正在读取书签库…",
    syncing: "正在同步书签库…",
    retry: "重试",
    errDisabled: "该实例已关闭 WebDAV。",
    errNotConfigured: "服务端未配置 WebDAV 凭据。",
    errUnauthorized: "WebDAV 用户名或密码错误，请在设置里检查。",
    errNetwork: "无法连接实例。",
    errTimeout: "实例响应超时（库较大或网络慢），请重试。",
    errConflict: "书签库已在别处更新——已重新加载，请再点一次收藏。",
    errOther: "实例返回了未预期的响应。",
    home: "插件主页",
    settings: "设置",
    edgeTitle: "页面内收藏面板",
    edgeDesc: "在本站点显示悬浮收藏把手。只授予该站点来源权限；停用时一并撤销该权限。",
    edgeDescServer: "这是你配置的 Davflare 服务器站点：停用面板不会撤销该站点权限（同步需要它）。",
    edgeRevoked: "已停用，并已撤销本站点权限。",
    edgeKeptServer: "已停用。本站点是你的 Davflare 服务器，站点权限保留（同步需要）。",
    edgeRevokeFailed: "已停用，但 Chrome 未撤销本站点权限，可在 chrome://extensions → Davflare → 详细信息 中移除。",
    edgeShortcut: "面板快捷键：{key}",
    edgeShortcutSet: "设置快捷键",
    edgeEnable: "在此站点启用",
    edgeDisable: "在此站点停用",
    edgeOn: "已启用",
    edgeOff: "未启用",
    edgeUnsupported: "需要较新版本的 Chrome（不支持动态注册脚本）。",
    edgeDenied: "未授权该站点来源。",
    shortcutNone: "未设置",
    shortcutFormat: "{key} 快速收藏此页",
  },
};

var ERROR_KEY = {
  disabled: "errDisabled",
  notConfigured: "errNotConfigured",
  unauthorized: "errUnauthorized",
  network: "errNetwork",
  timeout: "errTimeout",
  conflict: "errConflict",
};

var state = {
  lang: "en",
  t: COPY.en,
  tab: null,
  url: "",
  model: null,
  etag: null,
  exists: false,
  trashed: false,
  ready: false,
  syncing: false,
};

function $(id) {
  return document.getElementById(id);
}

function pickLang() {
  return DavflareI18n.language();
}

function errorText(kind) {
  if (kind === "localStorage") return localStorageError(state.lang);
  if(kind==="invalidMetadata")return state.lang==="zh"?"书签 JSON 无法解析，请检查远端文件":(globalThis.DavflareI18n?.text ?? String)("Check the remote bookmarks.json file.");
  var key = ERROR_KEY[kind];
  if (key) return state.t[key];
  if (kind && String(kind).indexOf("http") === 0) {
    var code = String(kind).slice(4);
    return state.lang === "zh"
      ? "实例返回了未预期的响应（HTTP " + code + "）。"
      : DavflareI18n.text("Unexpected response from the instance (HTTP {code}).").replace("{code}", code);
  }
  return state.t.errOther;
}

function applyTheme() {
  if (typeof DavflareTheme !== "undefined" && DavflareTheme.subscribe) {
    DavflareTheme.subscribe(function (_, effective) { document.documentElement.dataset.theme = effective; });
  }
}

function setStatus(text, kind) {
  var el = $("saveStatus");
  el.textContent = text || "";
  el.className = "status" + (kind ? " " + kind : "");
}

/** Notice states replace the form: loading / restricted / unconfigured / error. */
function showNotice(text, buttonLabel, onButton) {
  $("saveForm").classList.add("hidden");
  var notice = $("bodyNotice");
  notice.textContent = text;
  notice.classList.remove("hidden");
  var btn = $("noticeBtn");
  if (buttonLabel && onButton) {
    btn.textContent = buttonLabel;
    btn.classList.remove("hidden");
    btn.onclick = onButton;
  } else {
    btn.classList.add("hidden");
    btn.onclick = null;
  }
}

function showForm() {
  $("bodyNotice").classList.add("hidden");
  $("noticeBtn").classList.add("hidden");
  $("saveForm").classList.remove("hidden");
}

async function loadConfig() { return readLibraryConfig(); }

/** Reuse an open shell tab when possible, else open a new one, then close the popup. */
async function focusOrCreateTab(target) {
  var base = chrome.runtime.getURL("bookmarks.html");
  var tabs = await chrome.tabs.query({ url: base + "*" });
  if (tabs && tabs.length > 0) {
    var tab = tabs[0];
    // Reusing an open shell tab still must land on the requested view
    // (e.g. Settings / default home from the popup), not just focus.
    await chrome.tabs.update(tab.id, { active: true, url: target });
    if (typeof tab.windowId === "number") {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
  } else {
    await chrome.tabs.create({ url: target });
  }
  window.close();
}

async function openShell(view) {
  var base = chrome.runtime.getURL("bookmarks.html");
  var resolved = view;
  // 「插件主页」无显式 view：落到设置里的默认视图（含未配置 → settings）。
  if (!resolved) {
    var stored = await librarySettings();
    resolved = resolveToolbarTarget(stored).action;
  }
  await focusOrCreateTab(base + "?view=" + encodeURIComponent(resolved));
}

/** Deep-link into the library with this page's URL pre-filled in search. */
function openInLibraryWithQuery() {
  var base = chrome.runtime.getURL("bookmarks.html");
  return focusOrCreateTab(base + "?q=" + encodeURIComponent(state.url));
}

/** The "view in library" jump shows whenever the page is already saved. */
function updateViewBtn() {
  var btn = $("viewBtn");
  if (state.exists) btn.classList.remove("hidden");
  else btn.classList.add("hidden");
}

function setSaveEnabled(enabled, label) {
  var btn = $("saveBtn");
  btn.disabled = !enabled;
  btn.textContent = label;
}

function writeCache(model, etag, pair) {
  if (state.replica || state.scope === LibraryTools.scope(DavflareLocal.config)) return;
  var normalized = Bookmarks.normalizeModel(model);
  var payload = {};
  payload[CACHE_KEY] = {
    scope: state.scope,
    model: normalized,
    etag: etag || null, pair,
    syncedAt: Date.now(),
    bytes:
      Bookmarks.serializeHtml(normalized).length +
      Bookmarks.modelToJsonText(normalized).length,
  };
  chrome.storage.local.set(payload, function () {
    void chrome.runtime.lastError;
  });
}

function parseRemoteLibrary(res) {
  return Bookmarks.parseRemoteLibrary(res);
}

/**
 * Apply a loaded model to the form (folders, exists, save button).
 * User-typed inputs are left alone unless prefill* flags are set.
 */
async function applyLoadedModel(model, etag, options) {
  var opts = options || {};
  if(state.model && Capture.dirty() && !opts.force)return;
  state.model = model;
  state.etag = etag || null; state.pair = opts.pair;

  var folders = Bookmarks.folderPaths(model);
  var datalist = $("folderOptions");
  datalist.innerHTML = "";
  for (var i = 0; i < folders.length; i++) {
    var opt = document.createElement("option");
    opt.value = folders[i];
    datalist.appendChild(opt);
  }

  // #130: a URL that only lives in the trash is not "already saved" —
  // saving revives it. Prefill the form with the original entry so what
  // the user sees is what gets restored (not the last-used folder).
  var trashed = Bookmarks.trashedByUrl(model, state.url);
  var key = Bookmarks.urlKey(state.url);
  state.trashed = Boolean(trashed);
  state.exists = Boolean(
    key &&
      !trashed &&
      model.bookmarks.some(function (b) {
        return Bookmarks.urlKey(b.url) === key;
      })
  );

  if (opts.prefillTitle && !$("saveTitle").value) {
    $("saveTitle").value =
      (trashed && trashed.title) || (state.tab && state.tab.title) || state.url;
  }
  if (opts.prefillFolder && trashed) {
    if (!$("saveFolder").value) $("saveFolder").value = trashed.folder || "";
    if (!$("saveTags").value) $("saveTags").value = (trashed.tags || []).join(", ");
    if (!$("saveNote").value) $("saveNote").value = trashed.note || "";
  } else if (opts.prefillFolder && !$("saveFolder").value) {
    var stored = await chrome.storage.local.get([LAST_FOLDER_KEY]);
    var last = stored && typeof stored[LAST_FOLDER_KEY] === "string" ? stored[LAST_FOLDER_KEY] : "";
    if (Bookmarks.folderPaths(model).indexOf(last) !== -1) {
      $("saveFolder").value = last;
    }
  }

  state.existing=model.bookmarks.find(b=>!b.deleted&&Bookmarks.urlKey(b.url)===key);
  state.exists=!!state.existing;
  Capture.populate(model,state.existing,trashed);
  if(!state.ready && ($("saveTags").value || $("saveNote").value)) $("annotations").open=true;
  $("captureMode").textContent = state.clip ? (state.lang === "zh" ? "网页剪藏" : (globalThis.DavflareI18n?.text ?? String)("Web clip"))
    : state.exists ? (state.lang === "zh" ? "编辑收藏" : (globalThis.DavflareI18n?.text ?? String)("Edit bookmark")) : state.t.save;
  $("removeSave").disabled=false;$("undoSave").disabled=false;
  showForm();updateViewBtn();state.ready=true;
  setSaveEnabled(true,state.exists?Capture.update():state.t.save);
  if (state.clip?.image && !state.clip.cover) {
    setStatus(state.lang === "zh" ? "无法读取缩略图，将保存图片网址与来源。" : (globalThis.DavflareI18n?.text ?? String)("No preview available. Saving the image URL and source."));
  } else setStatus(state.exists?state.t.exists:state.trashed ? state.t.inTrash:"",state.exists?"ok":"");
}

/**
 * Full remote GET + parse. Used when there is no usable cache.
 */
async function loadModel(opts) {
  var options = opts || {};
  state.ready = false;
  setSaveEnabled(false, state.t.save);
  if (options.prefillTitle) setStatus(state.t.loading);
  var client = globalThis.DavflareReplica?.client(options.cfg) || DavflareDav.createDavClient(options.cfg);
  var res = await client.getBookmarks();
  if (!res.ok) {
    if(["network","timeout"].includes(res.kind)&&!state.model){
      await applyLoadedModel(Bookmarks.emptyModel(),null,options);
      state.offline=true;setStatus(state.lang==="zh"?"离线 · 保存到本机等待同步":(globalThis.DavflareI18n?.text ?? String)("Offline · queue locally"));
      return;
    }
    showNotice(errorText(res.kind), state.t.retry, function () {
      init();
    });
    return;
  }
  state.replica = res.replica;
  state.offline = false;
  var model = parseRemoteLibrary(res);
  writeCache(model, res.etag || null, res.pair);
  await applyLoadedModel(model, res.etag || null, { ...options, pair: res.pair });
}

/**
 * Background revalidation (#69): If-None-Match when we have an etag so large
 * libraries stay cheap on the happy path. Failures are non-blocking when the
 * form is already usable from cache.
 */
async function softSync(cfg) {
  state.syncing = true;
  if (state.ready && !state.exists) setStatus(state.t.syncing);
  try {
    var client = DavflareDav.createDavClient(cfg);
    var opts = state.etag ? { ifNoneMatch: state.etag, pair: state.pair } : {};
    var res = await client.getBookmarks(opts);
    if (!res.ok) {
      if (!state.model) {
        showNotice(errorText(res.kind), state.t.retry, function () {
          init();
        });
      } else if (state.ready && !state.exists) {
        setStatus("");
      }
      return;
    }
    if (res.notModified) {
      if (state.ready && !state.exists) setStatus("");
      return;
    }
    if(!state.ready||Capture.dirty())return;
    var model = parseRemoteLibrary(res);
    writeCache(model, res.etag || null, res.pair);
    // Refresh exists / folders; keep whatever the user already typed.
    await applyLoadedModel(model, res.etag || null, { pair: res.pair });
  } finally {
    state.syncing = false;
  }
}

async function saveCurrent(event, remove=false) {
  event.preventDefault();
  if(!state.ready)return;
  const cfg=await loadConfig();
  if(!state.ready)return;
  if(LibraryTools.scope(cfg)!==state.scope){setStatus(state.t.errConflict,"err");return}
  const destination=$("captureCollection")?.value;
  const before=state.model,existing=state.existing;
  const note=$("saveNote").value.trim();
  const entry={
    title:$("saveTitle").value.trim()||state.tab.title||state.url,
    url:state.url,folder:$("saveFolder").value.trim().replace(/^\/+|\/+$/g,""),
    tags:Capture.tags(),note: note,
    cover:state.cover,reading:$("later").checked?"later":existing?.reading==="later"?"":existing?.reading,
    added:Date.now()
  };
  const added=existing?null:Bookmarks.addBookmark(before,entry,{ overwriteTitle: true });
  if (added?.overflow) {
    setStatus(state.lang==="zh"?"标签过多或过长，请减少标签。":(globalThis.DavflareI18n?.text ?? String)("Too many tags or a tag is too long."), "err");
    return;
  }
  const next=existing?LibraryTools.change(before,existing,entry,Bookmarks,remove):(added.added || added.merged)?added.model:null;
  if(!next){setStatus(state.t.errConflict,"err");return}
  if(state.offline){state.lastFailure="network";state.ready=false;}
  const saved=!state.offline&&await writeChange(cfg,next);
  if(!saved){
    if(!existing&&!state.trashed&&["network","timeout"].includes(state.lastFailure)){
      const result=await chrome.runtime.sendMessage({type:"queue-bookmark",entry,scope:state.scope});
      if(!result?.ok){state.ready=true;setSaveEnabled(true,state.t.retry);setStatus(state.t.errOther,"err");return}
      if(result?.ok){
        setStatus(state.lang==="zh"?"已存本机，联网后重试同步":(globalThis.DavflareI18n?.text ?? String)("Queued locally for retry"),"ok");
        state.ready=false;setSaveEnabled(false,state.lang==="zh"?"待同步":(globalThis.DavflareI18n?.text ?? String)("Pending"));
      }
    }
    return;
  }
  state.exists=!remove;state.trashed=remove;
  const label=existing&&!remove?(state.t.updated ?? (state.lang==="zh"?"已更新书签":(globalThis.DavflareI18n?.text ?? String)("Bookmark updated"))):remove?(state.lang==="zh"?"已移至回收站":(globalThis.DavflareI18n?.text ?? String)("Trashed")):added?.restored?state.t.restored:state.t.saved;
  setStatus(state.replica ? (state.lang==="zh"?"已存本机，待同步":(globalThis.DavflareI18n?.text ?? String)("Saved locally · sync pending")) : label,"ok");setSaveEnabled(false,label);updateViewBtn();
  $("removeSave").hidden=true;$("undoSave").hidden=false;
  $("undoSave").onclick=async()=>{
    $("undoSave").disabled=true;
    if(LibraryTools.scope(await loadConfig())!==state.scope){setStatus(state.t.errConflict,"err");return}
    if(await writeChange(cfg,before)){
      if($("retryCollection"))$("retryCollection").hidden=true;
      $("undoSave").hidden=true;
      await applyLoadedModel(before,state.etag,{force:true,pair:state.pair});
    }else $("undoSave").disabled=false;
  };
  if(!remove)chrome.storage.local.set({[LAST_FOLDER_KEY]:entry.folder});
  if(destination&&!remove){
    const id=next.bookmarks.find(b=>!b.deleted&&Bookmarks.urlKey(b.url)===Bookmarks.urlKey(entry.url))?.id;
    const retry=$("retryCollection");
    retry.textContent=state.lang==="zh"?"重试加入集合":(globalThis.DavflareI18n?.text ?? String)("Retry collection");
    retry.onclick=async()=>{
      retry.disabled=true;$("undoSave").disabled=true;
      try{
        if(state.scope!==LibraryTools.scope(await loadConfig()))throw Error("scope");
        await DavflareCollections.attach(cfg,destination,id);
        retry.hidden=true;setStatus(state.lang==="zh"?"已保存并加入集合":(globalThis.DavflareI18n?.text ?? String)("Saved to collection"),"ok");
      }catch{
        setStatus(state.lang==="zh"?"书签已保存，加入集合失败":(globalThis.DavflareI18n?.text ?? String)("Bookmark saved. Collection update failed."),"err");
        retry.hidden=false;
      }finally{retry.disabled=false;$("undoSave").disabled=false}
    };
    await retry.onclick();
  }
}

async function writeChange(cfg,next){
  state.ready=false;$("removeSave").disabled=true;setSaveEnabled(false,state.t.saving);state.lastFailure="";
  const client=globalThis.DavflareReplica?.client(cfg) || DavflareDav.createDavClient(cfg);
  const put=await client.putBookmarks({
    html:client.localFirst ? undefined : Bookmarks.serializeHtml(next),
    json:Bookmarks.modelToJsonText(next),etag:state.etag,pair:state.pair,
  });
  if(!put.ok||put.jsonSaved===false){
    state.lastFailure=put.kind;
    if(put.kind==="conflict" && !put.pending && !state.existing && !state.trashed && !$("undoSave").disabled){
      // A different tab edited an unrelated bookmark after the cache was populated.
      // Preserve the draft and offer a retry only if this URL is still absent.
      const latest=await client.getBookmarks();
      if(latest.ok && !latest.pending && LibraryTools.scope(await loadConfig())===state.scope){
        const model=parseRemoteLibrary(latest);
        if(!model.bookmarks.some(row=>Bookmarks.urlKey(row.url)===Bookmarks.urlKey(state.url))){
          state.model=model;
          state.etag=latest.etag;
          state.pair=latest.pair;
          writeCache(model,latest.etag,latest.pair);
          state.ready=true;
          setStatus(state.t.errConflict,"err");
          setSaveEnabled(true,state.t.retry);
          return false;
        }
      }
    }
    if (put.pending && put.stored) {
      setStatus(state.lang==="zh"?"网页地址已保存。打开书签库重试同步标签和备注。":(globalThis.DavflareI18n?.text ?? String)("HTML saved. Open the library to retry metadata sync."),"err");
      setSaveEnabled(false,state.t.retry);
      $("viewBtn").classList.remove("hidden");
      return false;
    }
    if(put.ok)state.etag=put.etag;
    setStatus(put.ok?(state.lang==="zh"?"标签同步失败，请重试":(globalThis.DavflareI18n?.text ?? String)("Retry syncing metadata")):errorText(put.kind),"err");
    state.ready=put.kind!=="conflict";$("removeSave").disabled=!state.ready;
    setSaveEnabled(state.ready,state.ready?state.t.retry:state.t.errConflict);
    if (!state.ready) {
      $("viewBtn").classList.remove("hidden");
      if (cfg.instanceUrl !== DavflareLocal.url) chrome.storage.local.remove(CACHE_KEY);
    }
    return false;
  }
  state.model=next;state.etag=put.etag||null;state.pair=put.pair;
  state.replica=put.replica;
  writeCache(next,state.etag,put.pair);
  return true;
}

function renderHeader() {
  var icon = $("pageIcon");
  var fallback = $("brandIcon");
  if (Bookmarks.isWebUrl(state.url)) {
    icon.src =
      chrome.runtime.getURL("_favicon/?pageUrl=") + encodeURIComponent(state.url) + "&size=32";
    icon.hidden = false;
    fallback.hidden = true;
    icon.onerror = function () {
      icon.hidden = true;
      fallback.hidden = false;
    };
  } else {
    icon.hidden = true;
    fallback.hidden = false;
  }
  $("pageTitle").textContent = (state.tab && state.tab.title) || "Davflare";
  $("pageUrl").textContent = state.url;
}

/* ---------- in-page edge panel toggle (round 4) ---------- */

var edge = { supported: false, pattern: "", enabled: false, granted: false, serverSite: false };
var EDGE_PENDING_KEY = "edgePanelPending";

function sendEdge(message) {
  return new Promise(function (resolve) {
    try {
      chrome.runtime.sendMessage(message, function (reply) {
        void chrome.runtime.lastError;
        resolve(reply || null);
      });
    } catch (err) {
      resolve(null);
    }
  });
}

function renderEdgeSection() {
  $("edgeSection").classList.remove("hidden");
  $("edgeTitle").textContent = state.t.edgeTitle;
  var stateEl = $("edgeState");
  var btn = $("edgeToggleBtn");
  if (!edge.supported) {
    $("edgeDesc").textContent = state.t.edgeUnsupported;
    stateEl.textContent = "";
    btn.classList.add("hidden");
    return;
  }
  $("edgeDesc").textContent = edge.serverSite ? state.t.edgeDescServer : state.t.edgeDesc;
  btn.classList.remove("hidden");
  btn.textContent = edge.enabled ? state.t.edgeDisable : state.t.edgeEnable;
  stateEl.textContent = edge.enabled ? state.t.edgeOn : state.t.edgeOff;
  stateEl.classList.toggle("on", edge.enabled);
}

async function refreshEdgeState() {
  var reply = await sendEdge({ type: "davflare-edge-state", pageUrl: state.url });
  edge.supported = Boolean(reply && reply.supported);
  edge.pattern = (reply && reply.pattern) || "";
  edge.enabled = Boolean(reply && reply.enabled);
  edge.granted = Boolean(reply && reply.granted);
  edge.serverSite = Boolean(reply && reply.serverSite);
  renderEdgeSection();
}

function edgeTabId() {
  return state.tab && typeof state.tab.id === "number" ? state.tab.id : undefined;
}

async function onEdgeToggle() {
  if (!edge.enabled) {
    // #137: Chrome's permission prompt usually CLOSES this popup, so nothing
    // after the await below may be needed for enabling to finish. Record the
    // intent first (not awaited — the click gesture must reach
    // permissions.request); background.js completes the job from
    // chrome.permissions.onAdded.
    var pending = {};
    pending[EDGE_PENDING_KEY] = {
      pattern: edge.pattern,
      pageUrl: state.url,
      tabId: edgeTabId(),
      at: Date.now(),
    };
    chrome.storage.local.set(pending);
    var granted;
    try {
      granted = await chrome.permissions.request({ origins: [edge.pattern] });
    } catch (err) {
      granted = false;
    }
    if (!granted) {
      chrome.storage.local.remove(EDGE_PENDING_KEY);
      $("edgeState").textContent = state.t.edgeDenied;
      $("edgeState").classList.remove("on");
      return;
    }
  }
  var btn = $("edgeToggleBtn");
  btn.disabled = true;
  var wasEnabled = edge.enabled;
  var reply = await sendEdge(
    wasEnabled
      ? { type: "davflare-edge-disable", pageUrl: state.url, tabId: edgeTabId() }
      : { type: "davflare-edge-enable", pageUrl: state.url, tabId: edgeTabId() }
  );
  btn.disabled = false;
  if (reply && reply.ok) {
    edge.enabled = !wasEnabled;
    renderEdgeSection();
    if (wasEnabled) $("edgeDesc").textContent = edgeDisableText(reply);
  } else {
    $("edgeState").textContent = state.t.edgeDenied;
    $("edgeState").classList.remove("on");
  }
}

/** Truthful outcome of a disable (#137): revoked / kept for the server / Chrome refused. */
function edgeDisableText(reply) {
  if (reply.keptForServer) return state.t.edgeKeptServer;
  if (reply.revoked) return state.t.edgeRevoked;
  return state.t.edgeRevokeFailed;
}

/** Panel shortcut line: Chrome does not bind a new suggested_key on an
 *  in-place upgrade (or on a conflict), so show 「未设置」 + a way to set it. */
function renderEdgeShortcut() {
  var el = $("edgeShortcut");
  var link = $("edgeShortcutSet");
  if (!el || !chrome.commands || typeof chrome.commands.getAll !== "function") return;
  chrome.commands.getAll(function (commands) {
    var cmd = null;
    for (var i = 0; i < (commands || []).length; i++) {
      if (commands[i] && commands[i].name === "toggle-edge-panel") cmd = commands[i];
    }
    if (!cmd) return;
    el.textContent = state.t.edgeShortcut.replace("{key}", cmd.shortcut || state.t.shortcutNone);
    link.textContent = state.t.edgeShortcutSet;
    link.classList.toggle("hidden", Boolean(cmd.shortcut));
  });
}

/** Foot note showing the configurable quick-save shortcut (if any). */
function renderShortcutHint() {
  if (!chrome.commands || typeof chrome.commands.getAll !== "function") return;
  chrome.commands.getAll(function (commands) {
    var save = null;
    for (var i = 0; i < (commands || []).length; i++) {
      if (commands[i] && commands[i].name === "save-current-page") save = commands[i];
    }
    if (!save) return;
    var key = save.shortcut || state.t.shortcutNone;
    $("shortcutHint").textContent = state.t.shortcutFormat.replace("{key}", key);
  });
}

async function init() {
  applyTheme();
  await DavflareI18n.ready;
  function localizePopup(updated) {
    const previous = updated && state.t;
    state.lang = pickLang();
    document.documentElement.lang = DavflareI18n.locales[state.lang].tag;
    state.t = DavflareI18n.copy("popup", COPY);
    var t = state.t;

    document.title = "Davflare";
    $("titleLabel").textContent = t.titleLabel;
    $("folderLabel").textContent = t.folderLabel;
    $("saveFolder").placeholder = t.folderPlaceholder;
    $("annotationsLabel").textContent = state.lang==="zh" ? "标签与备注" : (globalThis.DavflareI18n?.text ?? String)("Tags and note");
    $("tagsLabel").textContent = state.lang === "zh" ? "标签" : (globalThis.DavflareI18n?.text ?? String)("Tags");
    $("tagEntry").placeholder = state.lang === "zh" ? "输入后按回车" : (globalThis.DavflareI18n?.text ?? String)("Add a tag");
    $("saveNote").placeholder = state.lang === "zh" ? "记录值得回看的内容…" : (globalThis.DavflareI18n?.text ?? String)("What is worth revisiting?");
    $("noteLabel").textContent = t.noteLabel;
    $("viewBtn").textContent = t.viewInLibrary;
    $("homeBtn").textContent = t.home;
    $("settingsBtn").textContent = t.settings;

    if (previous) {
      const ui = DavflareI18n.text;
      $("removeSave").textContent = ui("Move to trash");
      $("laterLabel").textContent = ui("Read later");
      $("extract").textContent = ui("Get page info");
      $("extrasLabel").textContent = ui("Page tools & cover");
      $("undoSave").textContent = ui("Undo");
      $("edgeLabel").textContent = ui("Edge panel");
      $("captureMode").textContent = state.clip ? ui("Web clip") : state.exists ? ui("Edit bookmark") : t.save;
      for (const id of ["saveStatus","bodyNotice","noticeBtn","saveBtn"]) {
        const key = Object.keys(previous).find(k => previous[k] === $(id).textContent);
        if (key) $(id).textContent = t[key];
      }
      if (state.exists && !$("saveBtn").disabled) $("saveBtn").textContent = ui("Update bookmark");
      $("folderToggle").title = $("folderToggle").ariaLabel = ui("Select or type a new folder");
      renderShortcutHint();
      renderEdgeShortcut();
      renderEdgeSection();
    }
  }
  localizePopup();
  if (!globalThis.DavflarePreview) DavflareI18n.subscribe(localizePopup);
  const t = state.t;
  const clipId = new URLSearchParams(location.search).get("clip");
  if (clipId) {
    state.clip = state.clip || await Clips.consume(clipId).catch(() => null);
    if (!state.clip) {
      showNotice(state.lang === "zh" ? "剪藏已过期，请重新选择。" : (globalThis.DavflareI18n?.text ?? String)("Clip expired. Select it again."));
      return;
    }
    state.tab = { title: state.clip.title, url: state.clip.url };
  } else {
    var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    state.tab = tabs && tabs[0] ? tabs[0] : null;
  }
  state.url = (state.tab && state.tab.url) || "";
  renderHeader();
  renderShortcutHint();

  if (!Bookmarks.isWebUrl(state.url)) {
    showNotice(t.skipPage);
    return;
  }
  if (state.clip) $("edgeSection").closest("details").hidden = true;
  else {
    refreshEdgeState();
    renderEdgeShortcut();
  }

  var cfg = await loadConfig();
  if (!cfg.instanceUrl) {
    showNotice(t.needConfig, t.goSettings, function () {
      openShell("settings");
    });
    return;
  }

  if (cfg.instanceUrl === DavflareLocal.url) LAST_FOLDER_KEY = "trialLastFolder";
  await Capture.init(cfg);
  if (globalThis.DavflarePreview) await DavflarePreview.popup(state, COPY);
  const collections=globalThis.DavflareCollections;
  if(collections?.supported(cfg)){
    collections.list(cfg).then(rows=>{
      if(!rows.length||state.scope!==LibraryTools.scope(cfg))return;
      const select=$("captureCollection");
      select.ariaLabel=state.lang==="zh"?"加入集合（可选）":(globalThis.DavflareI18n?.text ?? String)("Collection (optional)");
      select.replaceChildren(new Option(select.ariaLabel,""),...rows.map(r=>new Option(r.title,r.id)));
      select.hidden=false;
    }).catch(()=>{});
  }
  if(navigator.onLine) chrome.runtime.sendMessage({type:"flush-bookmarks"}).catch(()=>{});
  if (globalThis.DavflareReplica?.enabled(cfg)) {
    return loadModel({ cfg, prefillTitle: true, prefillFolder: true });
  }
  // Cache-first (#69): enable Save from local library, then soft-sync.
  var stored = await chrome.storage.local.get([CACHE_KEY]);
  var cache = stored && stored[CACHE_KEY];
  if (cache && cache.model && cache.scope===state.scope) {
    await applyLoadedModel(Bookmarks.normalizeModel(cache.model), cache.etag || null, {
      pair: cache.pair,
      prefillTitle: true,
      prefillFolder: true,
    });
    // #75 / #69: skip soft-sync when the cache was written recently so Save
    // stays in the 2–3s path instead of re-downloading a large library.
    var syncedAt = typeof cache.syncedAt === "number" ? cache.syncedAt : 0;
    if (!cache.pair || !syncedAt || Date.now() - syncedAt > 120000) {
      softSync(cfg);
    }
    return;
  }

  await loadModel({ cfg: cfg, prefillTitle: true, prefillFolder: true });
}

$("saveForm").addEventListener("submit", saveCurrent);
$("viewBtn").addEventListener("click", function () {
  if (globalThis.DavflarePreview) return DavflarePreview.find(state.lang);
  openInLibraryWithQuery();
});
$("homeBtn").addEventListener("click", function () {
  openShell("");
});
$("settingsBtn").addEventListener("click", function () {
  openShell("settings");
});
$("edgeToggleBtn").addEventListener("click", function () {
  onEdgeToggle();
});
$("edgeShortcutSet").addEventListener("click", function () {
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

init();
