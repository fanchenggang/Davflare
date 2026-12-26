"use strict";

const { refresh, persist } = (() => {
  function showLibraryError(kind) {
    state.unavailable = true;
    if (kind === "conflict") {
      showBanner(lang==="zh"?"书签文件版本不一致，请在原设备重试同步。":"Bookmark files are out of sync. Retry on the original device.", t.retry, refresh);
      return;
    }
    if(kind==="invalidMetadata"){showBanner(lang==="zh"?"书签 JSON 无法解析，请检查远端文件":"Invalid bookmarks.json. Check the remote file.");return;}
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
    state.unavailable = true;
    const warning = stored ? "" : (lang === "zh" ? " 本机空间不足，请保留此页。" : " Storage full. Keep this page open.");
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
      }
    };
    showBanner(conflict ? t.errConflict : Studio.partial()+warning, t.retry, retry);
    if (conflict) {
      const exportDraft = document.createElement("button");
      exportDraft.textContent = lang === "zh" ? "导出待同步版本" : "Export pending copy";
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

  async function refresh() {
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
        state.scope=scope;state.pending=null;state.etag=null;state.syncedAt=0;state.model=Bookmarks.emptyModel();clearSelection();cancelPendingUndo();
      }
      const pending = state.pending || await made.client.pendingWrite();
      if (scope !== state.scope) return;
      if (pending) {
        state.model = Bookmarks.normalizeModel(JSON.parse(pending.json));
        showRecovery(pending);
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
    }
  }

  async function persist(onPartial) {
    inflightSync++;
    try {
      var made = await makeClient();
      if (!made.cfg.instanceUrl) {
        showBanner(t.needConfig, t.openSettings, openSettings);
        return false;
      }
      if(state.scope!==LibraryTools.scope(made.cfg)){showBanner(t.errConflict);return false;}
      const pending = state.pending || await made.client.pendingWrite();
      if (pending) { showRecovery(pending); return false; }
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
        await refresh();
        showBanner(t.errConflict);
        return false;
      }
      showBanner(errorText(put.kind), t.openSettings, openSettings);
      return false;
    } finally {
      inflightSync--;
    }
  }
  return { refresh, persist };
})();
