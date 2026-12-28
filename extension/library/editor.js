"use strict";

const { saveLibraryDialog, openAddDialog, openMoveDialog, copyBookmarkLink, openTagDialog, submitTagForm, submitAdd, importChromeBookmarks, importHamHome, downloadText, fillFolderDatalist, openFolderDialog, submitFolderDialog } = (() => {
  /* ---------- tag / note editing ---------- */

  function saveLibraryDialog(dialogId, next, undoMessage) {
    return LibraryActions.saveLibraryDialog({ $, t, commit: Studio.commit }, dialogId, next, undoMessage);
  }

  function openAddDialog() {
    fillFolderDatalist();
    $("addError").textContent = "";
    $("addDialog").showModal();
    $("addUrl").focus();
  }

  /**
   * "Move to folder" dialog for one bookmark: lists Unfiled plus every folder
   * with its count. Keep the chooser open if the move could not be saved.
   */
  function openMoveDialog(item) {
    editingBookmarkId = item.id;
    $("moveTarget").textContent = item.title || BookmarksView.domainOf(item.url) || item.url;
    $("moveError").textContent = "";
    var list = $("moveFolderList");
    list.textContent = "";
    // folderList already includes the unfiled entry ("" path) — don't prepend it.
    var entries = BookmarksView.folderList(state.model);
    var current = String(item.folder || "");
    for (var i = 0; i < entries.length; i++) {
      (function (entry) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "moveItem" + (entry.name === current ? " current" : "");
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", entry.name === current ? "true" : "false");
        var label = document.createElement("span");
        label.textContent = folderLabel(entry.name);
        btn.appendChild(label);
        var badge = document.createElement("span");
        badge.className = "count";
        badge.textContent = String(entry.count);
        btn.appendChild(badge);
        btn.addEventListener("click", async function () {
          if (entry.name === current) return $("moveDialog").close();
          const next = Bookmarks.moveBookmarks(state.model, [item.id], entry.name);
          if (await saveLibraryDialog("moveDialog", next)) {
            flashStatus(fmt(t.moveDone, { n: 1 }));
          }
        });
        list.appendChild(btn);
      })(entries[i]);
    }
    $("moveDialog").showModal();
    var first = list.querySelector("button");
    if (first) first.focus();
  }

  function copyBookmarkLink(item) {
    var url = String(item && item.url || "");
    if (!url) return;
    var flash = function () {
      flashStatus(t.linkCopied);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(flash, function () {
        /* clipboard denied — nothing to report */
      });
    }
  }

  function openTagDialog(item) {
    editingBookmarkId = item.id;
    tagDialogBookmark = item;
    $("tagTarget").textContent = item.title || BookmarksView.domainOf(item.url) || item.url;
    $("tagTitleInput").value = item.title || "";
    $("tagUrlInput").value = item.url || "";
    $("mergeChanges").hidden = true;
    $("tagError").textContent = "";
    $("tagError").classList.add("hidden");
    $("tagInput").value = (Array.isArray(item.tags) ? item.tags : []).join(", ");
    $("noteInput").value = item.note || "";
    fillFolderDatalist();
    $("detailFolder").value=item.folder;
    $("reading").value=item.reading||"";
    $("tagTitleLabel").textContent=lang==="zh"?"标题":(globalThis.DavflareI18n?.text ?? String)("Title");
    if (globalThis.driveLibrary) $("snapSection").hidden = true;
    $("tagDialog").showModal();
    $("tagTitleInput").focus();
    loadSnapshots().then(renderSnapSection);
  }

  function readTags(input, error) {
    const tags = $(input).value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
    if (!Bookmarks.invalidTags(tags)) return tags;
    $(error).textContent = lang === "zh" ? "最多 32 个标签，每个最多 64 个字符。" : (globalThis.DavflareI18n?.text ?? String)("Use up to 32 tags of at most 64 characters each.");
    $(error).classList.remove("hidden");
    $(error).scrollIntoView({ block: "nearest" });
    $(input).focus();
    return null;
  }

  // After a 412 keep the inputs intact. Merge against the fresh model only
  // on request, and require a second Save with the new pair of validators.
  function offerMerge(latest) {
    const merge = $("mergeChanges");
    const old = tagDialogBookmark;
    merge.hidden = !latest || latest.deleted || latest.url !== old.url;
    if (merge.hidden) return;
    merge.textContent = lang === "zh" ? "合并远端更改并检查" : (globalThis.DavflareI18n?.text ?? String)("Merge remote changes and review");
    $("tagError").textContent = [t.errConflict, latest.title, latest.folder, latest.reading,
      latest.tags.join(", "), latest.note].filter(Boolean).join(" · ");
    merge.onclick = () => {
      const tags = readTags("tagInput", "tagError");
      if (!tags) return;
      for (const [key, id] of [["title", "tagTitleInput"], ["folder", "detailFolder"], ["reading", "reading"], ["note", "noteInput"]]) {
        const field = $(id);
        if (field.value === (old[key] || "")) field.value = latest[key] || "";
        else if (key === "note" && latest.note !== old.note && latest.note !== field.value)
          field.value = [latest.note, field.value].filter(Boolean).join("\n\n");
      }
      if (JSON.stringify(tags) === JSON.stringify(old.tags)) $("tagInput").value = latest.tags.join(", ");
      else if (JSON.stringify(latest.tags) !== JSON.stringify(old.tags))
        $("tagInput").value = [...new Set([...latest.tags, ...tags])].join(", ");
      tagDialogBookmark = latest;
      merge.hidden = true;
      $("tagError").classList.add("hidden");
      $("tagTitleInput").focus();
    };
  }

  async function submitTagForm(event) {
    event.preventDefault();
    var item = null;
    for (var i = 0; i < state.model.bookmarks.length; i++) {
      if (state.model.bookmarks[i].id === editingBookmarkId) {
        item = state.model.bookmarks[i];
        break;
      }
    }
    // URL edits go through setBookmarkUrl: it rejects junk and URLs that
    // collide with another entry (a silent merge would strand rich fields).
    if (!item || JSON.stringify(item) !== JSON.stringify(tagDialogBookmark)) {
      $("tagError").textContent = lang === "zh"
        ? "原书签已更改或移除。请复制要保留的内容，取消后重新打开。"
        : (globalThis.DavflareI18n?.text ?? String)("Bookmark changed or removed. Copy your edits, cancel and reopen.");

      offerMerge(item);
      $("tagError").classList.remove("hidden");
      $("tagError").scrollIntoView({ block: "nearest" });
      return;
    }
    let next = state.model;
    var nextUrl = $("tagUrlInput").value.trim();
    if (Bookmarks.urlKey(nextUrl) !== Bookmarks.urlKey(item.url)) {
      var moved = Bookmarks.setBookmarkUrl(state.model, item.id, nextUrl);
      if (!moved.ok) {
        var err = $("tagError");
        err.textContent = moved.reason === "exists" ? t.exists : t.tagUrlInvalid;
        err.classList.remove("hidden");
        $("tagUrlInput").focus();
        return;
      }
      next = moved.model;
    }
    const tags = readTags("tagInput", "tagError");
    if (!tags) return;
    var nextTitle = $("tagTitleInput").value.trim();
    next = Bookmarks.updateBookmark(next, editingBookmarkId, {
      title: nextTitle || item.title,
      folder: $("detailFolder").value.trim(),
      reading: $("reading").value,
      tags,
      note: $("noteInput").value,
    });
    var ok = await saveLibraryDialog("tagDialog", next);
    if (!ok && $("tagDialog").open) {
      const latest = state.model.bookmarks.find(entry => entry.id === editingBookmarkId);
      if (JSON.stringify(latest) !== JSON.stringify(item)) offerMerge(latest);
    }
    if (ok) flashStatus(t.added);
  }

  /* ---------- add bookmark / import / export ---------- */

  async function submitAdd(event) {
    event.preventDefault();
    var url = $("addUrl").value.trim();
    if (!Bookmarks.isWebUrl(url)) {
      $("addError").textContent = t.invalidUrl;
      return;
    }
    const tags = readTags("addTags", "addError");
    if (!tags) return;
    var typedTitle = $("addTitleInput").value.trim();
    var title = typedTitle || BookmarksView.domainOf(url) || url;
    // #130: re-adding a trashed URL revives the original entry (folder, tags,
    // note, added time kept); a title only replaces the old one when typed.
    var add = Bookmarks.addBookmark(
      state.model,
      { title, url, added: Date.now(), tags, folder: $("addFolder").value.trim(),
        reading: $("addReading").value, note: $("addNote").value },
      { overwriteTitle: Boolean(typedTitle) }
    );
    if (!add.added && !add.merged) {
      $("addError").textContent = add.overflow ? t.mergeOverflow : t.exists;
      return;
    }
    const saved = await saveLibraryDialog("addDialog", add.model);
    if (!$("addDialog").open) {
      $("addForm").reset();
    }
    if (saved) flashStatus(add.restored ? fmt(t.trashRestored, { n: 1 }) : t.added);
  }

  async function importChromeBookmarks() {
    if (!chromeBookmarksAvailable()) {
      showBanner(bookmarksPermissionDeniedMessage());
      return;
    }
    // Same pre-prompt + permissions.request path as exportChromeWrite (#109 / #107).
    // Must stay first awaits after click so the user-gesture token reaches request().
    if (!(await ensureBookmarksPermission())) {
      showBanner(bookmarksPermissionDeniedMessage());
      return;
    }
    if (!chrome.bookmarks) {
      showBanner(bookmarksPermissionDeniedMessage());
      return;
    }
    const scope = state.scope;
    var tree = await chrome.bookmarks.getTree();
    if (scope !== state.scope) return showBanner(t.errConflict);
    var incoming = [];
    function walk(nodes, folderPath) {
      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        if (node.url) {
          if (Bookmarks.isWebUrl(node.url)) {
            incoming.push({
              title: node.title || "",
              url: node.url,
              folder: folderPath,
              added: node.dateAdded || 0,
            });
          }
        } else if (Array.isArray(node.children)) {
          var nextPath = node.title
            ? (folderPath ? folderPath + "/" : "") + node.title
            : folderPath;
          walk(node.children, nextPath);
        }
      }
    }
    walk(tree || [], "");

    const stats = {};
    const next = Bookmarks.mergeModels(state.model, { bookmarks: incoming }, stats);
    if (!(await reviewBookmarkImport(next, stats, incoming.length))) return;
    if (await Studio.commit(next) === "saved")
      flashStatus(fmt(t.importSummary, { total: incoming.length, ...stats }));
  }

  /**
   * HamHome migration (issue #53): read-only import from the same instance's
   * /HamHomeSync/ directory (bookmarks/meta.json + categories.json), merged by URL.
   * Path matches HamHome sync-engine: META_JSON=/HamHomeSync/bookmarks/meta.json.
   */
  async function importHamHome() {
    var made = await makeClient();
    if (!made.cfg.instanceUrl) {
      showBanner(t.needConfig, t.openSettings, openSettings);
      return;
    }
    var hh = DavflareDav.createDavClient({
      ...made.cfg, basePath: "HamHomeSync",
    });
    var meta = await hh.getFile("bookmarks/meta.json");
    if (!meta.ok) {
      showBanner(errorText(meta.kind), t.openSettings, openSettings);
      return;
    }
    if (meta.missing) {
      showBanner(t.hhNotFound);
      return;
    }
    var cats = await hh.getFile("categories.json");
    var result = HamHome.importFrom(
      meta.text,
      cats.ok && !cats.missing ? cats.text : null
    );
    if (!result.ok) {
      showBanner(t.hhInvalid);
      return;
    }
    const stats = {};
    if (state.scope !== LibraryTools.scope(made.cfg)) return showBanner(t.errConflict);
    const next = Bookmarks.mergeModels(state.model, result.model, stats);
    if (!(await reviewBookmarkImport(next, stats, result.model.bookmarks.length))) return;
    if (await Studio.commit(next) === "saved")
      flashStatus(fmt(t.importSummary, { total: result.model.bookmarks.length, ...stats }));
  }

  function downloadText(filename, mime, text) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 5000);
  }

  /* ---------- folder create / rename (#63) ---------- */

  var folderDialogMode = "new";
  var folderDialogTarget = "";

  function fillFolderDatalist() {
    var datalist = $("folderOptionsList");
    datalist.textContent = "";
    var paths = Bookmarks.folderPaths(state.model);
    for (var i = 0; i < paths.length; i++) {
      var opt = document.createElement("option");
      opt.value = paths[i];
      datalist.appendChild(opt);
    }
  }

  function openFolderDialog(mode, path) {
    folderDialogMode = mode === "rename" ? "rename" : "new";
    folderDialogTarget = typeof path === "string" ? path : "";
    $("folderError").textContent = "";
    $("folderDialogTitle").textContent =
      folderDialogMode === "rename" ? t.folderRenameTitle : t.folderAddTitle;
    $("folderInput").value = folderDialogMode === "rename" ? folderDialogTarget : "";
    fillFolderDatalist();
    $("folderDialog").showModal();
    $("folderInput").focus();
  }

  async function submitFolderDialog(event) {
    event.preventDefault();
    var value = $("folderInput").value.trim().replace(/^\/+|\/+$/g, "");
    if (!value) {
      $("folderError").textContent = t.invalidName;
      return;
    }
    var segs = value.split("/");
    for (var s = 0; s < segs.length; s++) {
      if (!segs[s] || segs[s] === "." || segs[s] === "..") {
        $("folderError").textContent = t.invalidName;
        return;
      }
    }
    if (folderDialogMode === "rename") {
      if (value === folderDialogTarget) {
        $("folderDialog").close();
        return;
      }
      const renamed = Bookmarks.renameFolder(state.model, folderDialogTarget, value);
      if (!(await saveLibraryDialog("folderDialog", renamed))) return;
      // Keep the active folder filter pointing at the renamed path.
      if (state.filter.kind === "folder") {
        if (state.filter.value === folderDialogTarget) {
          state.filter.value = value;
        } else if (state.filter.value.indexOf(folderDialogTarget + "/") === 0) {
          state.filter.value = value + state.filter.value.slice(folderDialogTarget.length);
        }
      }
    } else {
      if (Bookmarks.folderPaths(state.model).indexOf(value) !== -1) {
        $("folderError").textContent = t.folderExists;
        return;
      }
      if (!(await saveLibraryDialog("folderDialog", Bookmarks.addFolder(state.model, value)))) return;
      state.filter = { kind: "folder", value: value };
    }
    renderAll();
  }
  return { saveLibraryDialog, openAddDialog, openMoveDialog, copyBookmarkLink, openTagDialog, submitTagForm, submitAdd, importChromeBookmarks, importHamHome, downloadText, fillFolderDatalist, openFolderDialog, submitFolderDialog };
})();
