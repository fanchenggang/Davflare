"use strict";
// Show only local text. Commit still uses the original revision validators.
async function reviewBookmarkImport(next, stats, total, base = state.model, destination = "") {
  const {scope, model, etag, pair} = state;
  const zh = lang === "zh";
  const dialog = document.createElement("dialog");
  dialog.className = "importReview";
  dialog.setAttribute("aria-labelledby","importReviewTitle");
  const append = (parent, tag, value = "") => {
    const el = document.createElement(tag);
    el.textContent = value;
    parent.append(el);
    return el;
  };
  append(dialog,"h2",zh?"预览导入变更":(globalThis.DavflareI18n?.text ?? String)("Preview import")).id = "importReviewTitle";
  if (destination) append(dialog,"p",destination);
  append(dialog,"p",fmt(t.importSummary, {total, ...stats}));
  const previous = new Map(base.bookmarks.map(b=>[b.id,b]));
  const examples = append(dialog,"ol");
  const describe = b => [b.folder,...b.tags,b.note].filter(Boolean).join(" · ").slice(0,160)||"—";
  let added = 0, merged = 0;
  for (const b of next.bookmarks) {
    const old = previous.get(b.id);
    if (old && (merged>=3 || (old.note===b.note && JSON.stringify(old.tags)===JSON.stringify(b.tags)))) continue;
    if (!old && added>=3) continue;
    if (old) merged++; else added++;
    const change = old ? describe(old)+" → "+describe(b) : describe(b);
    append(examples,"li",(b.title||b.url).slice(0,100)+"\n"+change);
    if(merged===3 && added===3)break;
  }
  const footer=append(dialog,"footer");
  const cancel=append(footer,"button",t.cancel);
  cancel.className="ghost";
  const apply=append(footer,"button",zh?"确认导入":(globalThis.DavflareI18n?.text ?? String)("Confirm import"));
  apply.className="primary";
  document.body.append(dialog);
  const confirmed=await new Promise(resolve=>{
    dialog.onclose=()=>resolve(dialog.returnValue==="apply");
    cancel.onclick=()=>dialog.close("cancel");
    apply.onclick=()=>dialog.close("apply");
    dialog.showModal();
    cancel.focus();
  }).finally(()=>dialog.remove());
  if(!confirmed)return false;
  const current=await makeClient();
  if(scope!==state.scope || scope!==LibraryTools.scope(current.cfg) || model!==state.model ||
     etag!==state.etag || pair!==state.pair || inflightSync || state.pending){
    showBanner(t.errConflict);
    return false;
  }
  return true;
}


const { exportHtml, exportJson, chromeBookmarksAvailable, warmBookmarksPermissionCache, bookmarksPermissionDeniedMessage, ensureBookmarksPermission, closeChromeConflictDialog, exportChromeWrite, exportHamHomeWrite, openImportDialog, openExportDialog, onImportFilePicked } = (() => {
  function exportHtml() {
    downloadText("bookmarks.html", "text/html", Bookmarks.serializeHtml(state.model));
    flashStatus(t.exported);
  }

  function exportJson() {
    downloadText(
      "davflare-bookmarks.json",
      "application/json",
      Bookmarks.modelToJsonText(state.model)
    );
    flashStatus(t.exportedJson);
  }

  /* ---------- write back to the browser bookmarks bar (#64) ---------- */

  function chromeBookmarksAvailable() {
    // optional_permissions: chrome.bookmarks may be undefined until granted.
    // Gate only on chrome.permissions so we can still call permissions.request.
    return typeof chrome !== "undefined" && !!chrome.permissions;
  }

  /** In-memory grant cache so click handlers can skip contains() (which would burn the user gesture). */
  var bookmarksPermGranted = null;

  async function warmBookmarksPermissionCache() {
    if (!chromeBookmarksAvailable()) {
      bookmarksPermGranted = false;
      return;
    }
    try {
      bookmarksPermGranted = await chrome.permissions.contains({
        permissions: ["bookmarks"],
      });
    } catch (err) {
      bookmarksPermGranted = false;
    }
  }

  function bookmarksPermissionDeniedMessage() {
    return t.exportChromeDenied + " " + t.exportChromeDeniedHint;
  }

  if (typeof chrome !== "undefined" && chrome.permissions && chrome.permissions.onAdded) {
    try {
      chrome.permissions.onAdded.addListener(function (perm) {
        if (perm && Array.isArray(perm.permissions) && perm.permissions.indexOf("bookmarks") >= 0) {
          bookmarksPermGranted = true;
        }
      });
      chrome.permissions.onRemoved.addListener(function (perm) {
        if (perm && Array.isArray(perm.permissions) && perm.permissions.indexOf("bookmarks") >= 0) {
          bookmarksPermGranted = false;
        }
      });
    } catch (permListenErr) {
      /* older Chromium */
    }
  }

  /** Fill the target-folder select from the browser's bookmark tree. */
  async function populateChromeFolderSelect() {
    var select = $("exportChromeFolder");
    select.textContent = "";
    var tree = await chrome.bookmarks.getTree();
    var root = tree && tree[0];
    var defaultId = null;
    function walk(node, prefix) {
      if (!Array.isArray(node.children)) return;
      for (var i = 0; i < node.children.length; i++) {
        var child = node.children[i];
        if (child.url) continue;
        var label = prefix ? prefix + " / " + child.title : child.title;
        var opt = document.createElement("option");
        opt.value = child.id;
        opt.textContent = label;
        select.appendChild(opt);
        if (defaultId === null) defaultId = child.id;
        walk(child, label);
      }
    }
    walk(root || {}, "");
    if (!defaultId) {
      var fallback = document.createElement("option");
      fallback.value = root ? root.id : "";
      fallback.textContent = root ? root.title || "Bookmarks" : "Bookmarks";
      select.appendChild(fallback);
      defaultId = fallback.value;
    }
    select.value = defaultId;
  }

  async function ensureBookmarksPermission() {
    if (!chromeBookmarksAvailable()) return false;
    if (bookmarksPermGranted === true) return true;
    try {
      // Do NOT await permissions.contains here — that await consumes the click
      // user-gesture token and chrome.permissions.request then silently returns
      // false with no system dialog (common PM failure mode on unpacked builds).
      // permissions.request is a no-op (resolves true) when already granted.
      var proceed = true;
      try {
        proceed = window.confirm(
          t.permBookmarksTitle + "\n\n" + t.permBookmarksBody
        );
      } catch (confirmErr) {
        proceed = true;
      }
      if (!proceed) return false;
      var ok = Boolean(await chrome.permissions.request({ permissions: ["bookmarks"] }));
      bookmarksPermGranted = ok;
      return ok;
    } catch (err) {
      bookmarksPermGranted = false;
      return false;
    }
  }

  function collectSubtreeUrls(node, out) {
    if (!node) return;
    if (node.url) {
      var key = Bookmarks.urlKey(node.url);
      if (key) out.push(key);
    }
    if (Array.isArray(node.children)) {
      for (var i = 0; i < node.children.length; i++) collectSubtreeUrls(node.children[i], out);
    }
  }

  /** Map urlKey → { id, title } for bookmarks under a Chrome folder tree. */
  function collectSubtreeUrlMap(node, out) {
    if (!node) return;
    if (node.url) {
      var key = Bookmarks.urlKey(node.url);
      if (key && !out[key]) {
        out[key] = { id: node.id || "", title: node.title || "" };
      }
    }
    if (Array.isArray(node.children)) {
      for (var i = 0; i < node.children.length; i++) {
        collectSubtreeUrlMap(node.children[i], out);
      }
    }
  }

  function countSubtree(node) {
    if (!node || !Array.isArray(node.children)) return 0;
    return node.children.length;
  }

  async function createChromePlan(nodes, parentId) {
    var created = 0;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var made = await chrome.bookmarks.create({
        parentId: parentId,
        title: node.title || "",
        url: node.url || undefined,
      });
      if (node.url) {
        created += 1;
      } else if (node.children && node.children.length && made) {
        created += await createChromePlan(node.children, made.id);
      }
    }
    return created;
  }

  var pendingChromeConflict = null;

  function closeChromeConflictDialog(action) {
    var pending = pendingChromeConflict;
    pendingChromeConflict = null;
    $("chromeConflictDialog").close();
    if (pending && typeof pending.resolve === "function") pending.resolve(action || "cancel");
  }

  function promptChromeConflicts(analysis) {
    return new Promise(function (resolve) {
      pendingChromeConflict = { resolve: resolve };
      $("chromeConflictTitle").textContent = t.chromeConflictTitle;
      $("chromeConflictSummary").textContent = fmt(t.chromeConflictSummary, {
        c: analysis.conflicts.length,
        n: analysis.newCount,
      });
      $("chromeConflictHint").textContent = t.chromeConflictHint;
      var list = $("chromeConflictList");
      list.textContent = "";
      var max = Math.min(analysis.conflicts.length, 40);
      for (var i = 0; i < max; i++) {
        var c = analysis.conflicts[i];
        var li = document.createElement("li");
        var titles = document.createElement("div");
        titles.className = "conflictTitles";
        var lib = document.createElement("span");
        lib.textContent = fmt(t.chromeConflictLib, { t: c.libraryTitle });
        var bro = document.createElement("span");
        bro.textContent = fmt(t.chromeConflictBrowser, { t: c.browserTitle || "—" });
        titles.appendChild(lib);
        titles.appendChild(bro);
        var url = document.createElement("div");
        url.className = "conflictUrl";
        url.textContent = c.url;
        li.appendChild(titles);
        li.appendChild(url);
        list.appendChild(li);
      }
      if (analysis.conflicts.length > max) {
        var more = document.createElement("li");
        more.textContent = "… +" + (analysis.conflicts.length - max);
        list.appendChild(more);
      }
      $("chromeConflictSkip").textContent = t.chromeConflictSkip;
      $("chromeConflictOverwrite").textContent = t.chromeConflictOverwrite;
      $("chromeConflictCancel").textContent = t.chromeConflictCancel;
      // Prefer-skip checkbox nudges the primary action.
      var preferSkip = $("exportChromeSkip").checked;
      $("chromeConflictSkip").classList.toggle("primary", preferSkip);
      $("chromeConflictSkip").classList.toggle("ghost", !preferSkip);
      $("chromeConflictOverwrite").classList.toggle("primary", !preferSkip);
      $("chromeConflictOverwrite").classList.toggle("ghost", preferSkip);
      $("chromeConflictDialog").showModal();
    });
  }

  async function overwriteChromeConflicts(conflicts) {
    var updated = 0;
    for (var i = 0; i < conflicts.length; i++) {
      var c = conflicts[i];
      if (!c.browserId) continue;
      try {
        await chrome.bookmarks.update(c.browserId, { title: c.libraryTitle || c.url });
        updated += 1;
      } catch (err) {
        /* best-effort title sync */
      }
    }
    return updated;
  }

  async function exportChromeWrite() {
    $("exportChromeStatus").textContent = "";
    if (!chromeBookmarksAvailable()) {
      $("exportChromeStatus").textContent = bookmarksPermissionDeniedMessage();
      return;
    }
    // ensureBookmarksPermission must be the first await after the click so
    // permissions.request keeps the user-gesture (see #107).
    if (!(await ensureBookmarksPermission())) {
      $("exportChromeStatus").textContent = bookmarksPermissionDeniedMessage();
      return;
    }
    if (!chrome.bookmarks) {
      $("exportChromeStatus").textContent = bookmarksPermissionDeniedMessage();
      return;
    }
    if (!$("exportChromeFolder").value) await populateChromeFolderSelect();
    var folderId = $("exportChromeFolder").value;
    if (!folderId) {
      $("exportChromeStatus").textContent = bookmarksPermissionDeniedMessage();
      return;
    }
    var clear = $("exportChromeClear").checked;
    var subtree = await chrome.bookmarks.getSubTree(folderId);
    var target = subtree && subtree[0];
    if (!target) {
      $("exportChromeStatus").textContent = t.exportChromeDenied;
      return;
    }
    if (clear && countSubtree(target) > 0) {
      var doomed = countSubtree(target);
      var confirmed = await new Promise(function (resolve) {
        confirmThen(
          fmt(t.exportChromeClearConfirm, { n: doomed }),
          function () {
            resolve(true);
          },
          function () {
            resolve(false);
          }
        );
      });
      if (!confirmed) return;
      for (var i = 0; i < target.children.length; i++) {
        await chrome.bookmarks.removeTree(target.children[i].id);
      }
    }

    var fresh = await chrome.bookmarks.getSubTree(folderId);
    var current = fresh && fresh[0];
    var existingMap = Object.create(null);
    collectSubtreeUrlMap(current, existingMap);
    var analysis = Bookmarks.collectChromeWriteConflicts(state.model, existingMap);
    var mode = "skip"; // after clear, no conflicts expected
    if (analysis.conflicts.length > 0) {
      mode = await promptChromeConflicts(analysis);
      if (mode === "cancel") return;
    }

    var existingUrls = Object.keys(existingMap);
    var created = 0;
    var updated = 0;
    if (mode === "overwrite") {
      updated = await overwriteChromeConflicts(analysis.conflicts);
      // Create only URLs that are not already present.
      var plan = Bookmarks.buildChromeWritePlan(state.model, existingUrls, {
        skipDuplicates: true,
      });
      created = await createChromePlan(plan, folderId);
    } else {
      // skip conflicts (default) — never silently duplicate same URL
      var planSkip = Bookmarks.buildChromeWritePlan(state.model, existingUrls, {
        skipDuplicates: true,
      });
      created = await createChromePlan(planSkip, folderId);
    }
    $("exportDialog").close();
    flashStatus(fmt(t.exportChromeDone, { n: created + updated }));
  }

  /* ---------- HamHome round-trip write (#64) ---------- */

  async function exportHamHomeWrite() {
    var made = await makeClient();
    if (!made.cfg.instanceUrl) {
      showBanner(t.needConfig, t.openSettings, openSettings);
      return;
    }
    var hh = DavflareDav.createDavClient({
      ...made.cfg, basePath: "HamHomeSync",
    });
    // Read the current remote tree first: our entries merge into it so
    // HamHome's own sync never loses data (#64).
    var meta = await hh.getFile("bookmarks/meta.json");
    if (!meta.ok) {
      showBanner(errorText(meta.kind), t.openSettings, openSettings);
      return;
    }
    var cats = await hh.getFile("categories.json");
    // Abort on read failure — never treat a network/auth error as "empty remote"
    // or we would overwrite HamHome categories.json with a rebuilt tree (#80 review).
    if (!cats.ok) {
      showBanner(errorText(cats.kind), t.openSettings, openSettings);
      return;
    }
    var res = HamHome.exportTo(
      state.model,
      meta.missing ? null : meta.text,
      cats.missing ? null : cats.text,
      Date.now()
    );
    if (!res.ok) {
      showBanner(t.hhInvalid);
      return;
    }
    var putCats = await hh.putFile(
      "categories.json",
      res.categories,
      "application/json; charset=utf-8"
    );
    if (!putCats.ok) {
      showBanner(errorText(putCats.kind), t.openSettings, openSettings);
      return;
    }
    // meta.json last, mirroring HamHome's own safe write order.
    var putMeta = await hh.putFile(
      "bookmarks/meta.json",
      res.meta,
      "application/json; charset=utf-8"
    );
    if (!putMeta.ok) {
      showBanner(errorText(putMeta.kind), t.openSettings, openSettings);
      return;
    }
    $("exportDialog").close();
    flashStatus(t.exportedHamHome);
  }

  /* ---------- import dialog (issue #65) ---------- */

  function openImportDialog() {
    setImportStatus("");
    $("importFile").value = "";
    const trialButton = $("importTrialBtn");
    trialButton.hidden = true;
    if (!globalThis.driveLibrary && state.scope && state.scope !== LibraryTools.scope(DavflareLocal.config)) {
      trialButton.textContent = lang === "zh" ? "从本地体验导入" : (globalThis.DavflareI18n?.text ?? String)("Import from local trial");
      trialButton.onclick = () => runImport(importTrial);
      chrome.storage.local.get(["localTrial", "trialRevision"]).then(({ localTrial, trialRevision }) => {
        trialButton.hidden = localTrial || !trialRevision;
      });
    }
    $("importDialog").showModal();
  }

  function openExportDialog() {
    $("exportChromeStatus").textContent = "";
    $("exportDialog").showModal();
    // Pre-fill the Chrome folder list when permission is already granted;
    // otherwise exportChromeWrite asks for it on demand.
    if (chromeBookmarksAvailable()) {
      chrome.permissions
        .contains({ permissions: ["bookmarks"] })
        .then(function (granted) {
          if (granted && !$("exportChromeFolder").value) populateChromeFolderSelect();
        })
        .catch(function () {});
    }
  }

  function setImportStatus(message, kind = "") {
    const status = $("importStatus");
    status.className = "status " + kind;
    status.textContent = message;
    $("importCancel").textContent = kind === "ok" ? t.importFinish : t.cancel;
    if (message) status.scrollIntoView({ block: "nearest" });
  }

  // Merge only into a current library. Never turn an existing file without
  // a validator into an unconditional write or mistake it for a first upload.
  async function importBookmarkFile(file) {
    let res;
    try {
      res = Bookmarks.importBackup(await file.text(), HamHome);
    } catch {
      return setImportStatus(t.importInvalid, "err");
    }
    if (!res.ok) {
      setImportStatus(res.reason === "empty" ? t.importEmpty : t.importInvalid, "err");
      return;
    }
    if (inflightSync) {
      setImportStatus(t.importNoVersion, "err");
      return;
    }
    const made = await makeClient();
    if (!made.cfg.instanceUrl) return setImportStatus(t.needConfig, "err");
    if (state.scope !== LibraryTools.scope(made.cfg)) return setImportStatus(t.errConflict, "err");
    if (!state.etag) {
      const latest = await made.client.getBookmarks();
      if (!latest.ok) return setImportStatus(errorText(latest.kind), "err");
      if (!latest.missing && !latest.etag) return setImportStatus(t.importNoVersion, "err");
      if (state.scope !== LibraryTools.scope(made.cfg)) return setImportStatus(t.errConflict, "err");
      state.model = Bookmarks.parseRemoteLibrary(latest);
      state.etag = latest.etag; state.pair = latest.pair;
      renderAll();
    }
    const stats = {};
    const next = Bookmarks.mergeModels(state.model, res.model, stats);
    const added = next.bookmarks.length - state.model.bookmarks.length;
    stats.failed += res.failed;
    stats.skipped += res.skipped;
    const total = res.model.bookmarks.length + res.failed + res.skipped;
    if (added || stats.merged || next.folders.length !== state.model.folders.length) {
      if (!(await reviewBookmarkImport(next,stats,total))) return setImportStatus("");
      setImportStatus(fmt(t.importSaving, { n: added }));
      const result = await Studio.commit(next, null, { clear: false });
      if (result === "failed") {
        return setImportStatus($("banner").firstChild?.textContent || t.errNetwork, "err");
      }
      resetFilters();
      if (result === "partial") {
        return setImportStatus(Studio.partial(), "err");
      }
    }
    setImportStatus(fmt(t.importSummary, { total, ...stats }), "ok");
  }

  async function importTrial() {
    const { cfg, client } = await makeClient();
    const scope = LibraryTools.scope(cfg);
    if (!cfg.instanceUrl || cfg.instanceUrl === DavflareLocal.url || scope !== state.scope ||
        state.pending || inflightSync) return setImportStatus(t.errConflict, "err");
    const source = await DavflareLocal.createClient().getBookmarks();
    if (!source.ok) return setImportStatus(errorText(source.kind), "err");
    if (await client.pendingWrite()) return setImportStatus(t.errConflict, "err");
    const latest = await client.getBookmarks();
    if (!latest.ok) return setImportStatus(errorText(latest.kind), "err");
    if (!latest.missing && !latest.etag) return setImportStatus(t.importNoVersion, "err");
    const current = Bookmarks.parseRemoteLibrary(latest);
    const seen = new Set(current.bookmarks.map(item => Bookmarks.urlKey(item.url)));
    const additions = [];
    for (const item of Bookmarks.parseRemoteLibrary(source).bookmarks) {
      const key = Bookmarks.urlKey(item.url);
      if (item.deleted || !Bookmarks.isWebUrl(item.url) || seen.has(key)) continue;
      seen.add(key);
      additions.push({ ...item, id: Bookmarks.makeId() });
    }
    const n = additions.length;
    const zh = lang === "zh";
    if (!n) return setImportStatus(zh ? "没有可新增的本地书签。" : (globalThis.DavflareI18n?.text ?? String)("No new local bookmarks."), "ok");
    const destination = cfg.instanceUrl.replace(/^webdav\+/, "") + "/" +
      (storageMode(cfg.instanceUrl) === "davflare" ? "webdav/" : "") + cfg.basePath;
    const message = zh
      ? `将 ${n} 条本地书签（含文件夹、标签、备注和封面）复制到 ${destination}？本地副本会保留。跳过重复网址、回收站、快照和工作区。`
      : fmt((globalThis.DavflareI18n?.text ?? String)("Copy {n} local bookmarks with folders, tags, notes and covers to {destination}? Local copies stay here. Duplicates, trash, snapshots and workspaces are skipped."), {n, destination});
    const next = Bookmarks.normalizeModel({
      bookmarks: current.bookmarks.concat(additions),
      folders: current.folders.concat(additions.map(item => item.folder).filter(Boolean)),
    });
    const total = Bookmarks.parseRemoteLibrary(source).bookmarks.length;
    if (!(await reviewBookmarkImport(next,{added:n,merged:0,failed:0,skipped:total-n},total,current,message))) return setImportStatus("");
    if (scope !== state.scope || inflightSync || state.pending) return setImportStatus(t.errConflict, "err");
    state.model = current;
    state.etag = latest.etag;
    state.pair = latest.pair;
    setImportStatus(fmt(t.importSaving, { n }));
    const result = await Studio.commit(next, null);
    if (result === "partial") return setImportStatus(Studio.partial(), "err");
    if (result !== "saved") return setImportStatus($("banner").firstChild?.textContent || t.errOther, "err");
    setImportStatus(zh ? `已复制 ${n} 条书签，本地副本已保留。` : fmt((globalThis.DavflareI18n?.text ?? String)("Copied {n} bookmarks. Local copies retained."), {n}), "ok");
  }

  async function onImportFilePicked(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (file) await runImport(() => importBookmarkFile(file));
  }

  async function runImport(operation) {
    const dialog = $("importDialog");
    if (dialog.hasAttribute("aria-busy")) return;
    const buttons = dialog.querySelectorAll("button:enabled");
    const blockCancel = event => event.preventDefault();
    dialog.addEventListener("cancel", blockCancel);
    dialog.setAttribute("aria-busy", "true");
    buttons.forEach(button => { button.disabled = true; });
    setImportStatus(t.importReading);
    try {
      await operation();
    } catch {
      setImportStatus(t.errOther, "err");
    } finally {
      buttons.forEach(button => { button.disabled = false; });
      dialog.removeAttribute("aria-busy");
      dialog.removeEventListener("cancel", blockCancel);
      $("importCancel").focus({ preventScroll: true });
    }
  }
  return { exportHtml, exportJson, chromeBookmarksAvailable, warmBookmarksPermissionCache, bookmarksPermissionDeniedMessage, ensureBookmarksPermission, closeChromeConflictDialog, exportChromeWrite, exportHamHomeWrite, openImportDialog, openExportDialog, onImportFilePicked };
})();
