"use strict";

const { refresh, persist } = (() => {
  function showLibraryError(kind) {
    state.unavailable = true;
    if (kind === "conflict") {
      showBanner(t.pairConflict, t.retry, refresh);
      return;
    }
    if(kind==="invalidMetadata"){showBanner(t.invalidMetadata);return;}
    // Auth/config problems → settings; everything else → retry (#69).
    if (
      kind === "unauthorized" ||
      kind === "notConfigured" ||
      kind === "disabled" ||
      kind === "network"
    ) {
      showBanner(errorText(kind), t.openSettings, openSettings);
    } else {
      showBanner(errorText(kind), t.retry, function () {
        refresh();
      });
    }
  }

  function showRecovery(saved, stored = true, conflict = false) {
    state.pending = saved;
    state.pendingVolatile = !stored;
    state.unavailable = true;
    const warning = stored ? "" : t.recoveryFull;
    const scope = state.scope;
    const retry = async () => {
      if (inflightSync || state.scope !== scope || state.pending !== saved) return;
      inflightSync++;
      try {
        const {cfg, client} = await makeClient();
        if (scope !== LibraryTools.scope(cfg)) return;
        const result = await client.retryMetadata(saved);
        if (scope !== state.scope) return;
        if (!result.ok) {
          showRecovery(saved, stored, result.kind === "conflict");
          return;
        }
        state.pending = null;
        state.etag = null;
        await refresh();
      } finally {
        inflightSync--;
        lockEdits(state.unavailable);
      }
    };
    showBanner(conflict ? t.errConflict : Studio.partial()+warning, t.retry, retry);
    if (conflict) {
      const exportDraft = document.createElement("button");
      exportDraft.textContent = t.exportPending;
      exportDraft.onclick = () => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([saved.json], {type:"application/json"}));
        link.download = "bookmarks-pending.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      };
      const useRemote = document.createElement("button");
      useRemote.textContent = lang === "zh" ? "使用远端版本" : "Use remote copy";
      useRemote.onclick = async () => {
        if (!confirm(lang==="zh"?"放弃本机待同步版本？":"Discard the pending local version?")) return;
        const {cfg, client}=await makeClient();
        if (scope !== LibraryTools.scope(cfg) || state.scope !== scope) return;
        const latest=await client.getBookmarks();
        if (!latest.ok || !latest.etag) return showRecovery(saved, stored, true);
        await client.forgetPending(saved);
        state.pending=null;
        state.etag=null;
        await refresh();
      };
      $("banner").append(exportDraft, useRemote);
    }
  }

  function lockEdits(locked) {
    state.readOnly = locked;
    for (const id of ["createBtn", "addBtn", "folderAddBtn", "importBtn", "undoBtn"]) $(id).disabled = locked;
  }

  async function refresh() {
    if (writingLibrary) return;
    lockEdits(true);
    hideBanner();
    showSkeleton();
    inflightSync++;
    try {
      var made = await makeClient();
      if (!made.cfg.instanceUrl) {
        showBanner(t.needConfig, t.openSettings, openSettings);
        renderAll();
        return;
      }
      const scope=LibraryTools.scope(made.cfg);
      if(scope!==state.scope){
        Studio.setScope(scope);
        state.scope=scope;state.pending=null;state.etag=null;state.pair=undefined;state.syncedAt=0;state.model=Bookmarks.emptyModel();clearSelection();cancelPendingUndo();
      }
      const pending = state.pending || await made.client.pendingWrite();
      if (scope !== state.scope) return;
      if (pending) {
        state.model = Bookmarks.normalizeModel(JSON.parse(pending.json));
        showRecovery(pending, !state.pendingVolatile);
        renderAll();
        return;
      }
      var getOpts = state.etag ? { ifNoneMatch: state.etag, pair: state.pair } : {};
      var res = await made.client.getBookmarks(getOpts);
      if(scope!==state.scope)return;
      if (!res.ok) {
        showLibraryError(res.kind);
        renderAll();
        return;
      }
      if (!res.notModified && !res.missing && !res.etag) {
        showLibraryError("conflict");
        renderAll();
        return;
      }
      state.unavailable = false;
      if (res.notModified) {
        hideBanner();
        renderAll();
        return;
      }
      // Loading a library must never permanently delete trashed bookmarks.
      state.model = Bookmarks.parseRemoteLibrary(res);
      state.etag = res.etag; state.pair = res.pair;
      state.bytes = computeBytes();
      state.syncedAt = Date.now();
      saveCache();
      hideBanner();
      renderAll();
      // Phase 2: keep snapshot badges visible without opening the editor.
      loadSnapshots().then(function () {
        renderItems();
      });
    } catch (err) {
      showLibraryError("network");
      renderAll();
    } finally {
      inflightSync--;
      lockEdits(state.unavailable || inflightSync > 0);
      flushTrialRevision();
    }
  }

  async function persist(onPartial) {
    if (state.unavailable || inflightSync) return false;
    writingLibrary = true;
    lockEdits(true);
    inflightSync++;
    try {
      var made = await makeClient();
      if (!made.cfg.instanceUrl) {
        showBanner(t.needConfig, t.openSettings, openSettings);
        return false;
      }
      if(state.scope!==LibraryTools.scope(made.cfg)){showBanner(t.errConflict);return false;}
      const pending = state.pending || await made.client.pendingWrite();
      if (pending) { showRecovery(pending, !state.pendingVolatile); return false; }
      var put = await made.client.putBookmarks({
        html: Bookmarks.serializeHtml(state.model),
        json: Bookmarks.modelToJsonText(state.model),
        etag: state.etag, pair: state.pair,
      });
      if (put.ok && put.jsonSaved===false) {
        state.etag=put.etag||null;
        if (typeof onPartial === "function") onPartial();
        showRecovery(put.pending, put.stored);
        return false;
      }
      if (put.ok) {
        state.etag = put.etag || null; state.pair = put.pair;
        state.bytes = computeBytes();
        state.syncedAt = Date.now();
        saveCache();
        hideBanner();
        renderAll();
        return true;
      }
      if (put.kind === "conflict") {
        state.etag=null;
        writingLibrary = false;
        await refresh();
        showBanner(t.errConflict);
        return false;
      }
      showBanner(errorText(put.kind), t.openSettings, openSettings);
      return false;
    } finally {
      writingLibrary = false;
      lockEdits(state.unavailable);
      inflightSync--;
      flushTrialRevision();
    }
  }
  return { refresh, persist };
})();
