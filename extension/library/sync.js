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
      useRemote.textContent = lang === "zh" ? "使用远端版本" : (globalThis.DavflareI18n?.text ?? String)("Use remote copy");
      useRemote.onclick = async () => {
        if (!confirm(lang==="zh"?"放弃本机待同步版本？":(globalThis.DavflareI18n?.text ?? String)("Discard the pending local version?"))) return;
        const {cfg, client}=await makeClient();
        if (scope !== LibraryTools.scope(cfg) || state.scope !== scope) return;
        const latest=await (client.readForRecovery || client.getBookmarks)();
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

  let firstRefresh = true;
  async function refresh(forceIcons = false) {
    const opening = firstRefresh;
    firstRefresh = false;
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
        state.replica=null;state.scope=scope;globalThis.updateCollectionScope?.().catch(()=>{});state.pending=null;state.etag=null;state.pair=undefined;state.syncedAt=0;state.model=Bookmarks.emptyModel();clearSelection();cancelPendingUndo();
      }
      // Only coalesce remote extension startup. Manual refresh, recovery,
      // local IndexedDB and the Web library keep their own consistency rules.
      const reuse = !made.client.localFirst && opening && !forceIcons && !globalThis.driveLibrary &&
        made.cfg.instanceUrl !== DavflareLocal.url;
      const read = () => readLibrary(made, scope, opening, forceIcons, reuse);
      if (reuse && navigator.locks) {
        await navigator.locks.request("davflare.start." + scope, read);
      } else {
        await read();
      }
    } catch (err) {
      showLibraryError("network");
      renderAll();
    } finally {
      inflightSync--;
      lockEdits(state.unavailable || inflightSync > 0);
      flushTrialRevision();
    }
  }

  async function readLibrary(made, scope, opening, forceIcons, reuse) {
    if (scope !== state.scope) return;
    const initial = globalThis.driveLibrary?.takeInitial();
    if (made.client.localFirst && forceIcons === true) {
      await DavflareReplica.requestSync(scope, true).catch(() => {});
    }
    const pending = state.pending || await made.client.pendingWrite();
    if (scope !== state.scope) return;
    if (pending) {
      state.model = Bookmarks.normalizeModel(JSON.parse(pending.json));
      showRecovery(pending, !state.pendingVolatile);
      renderAll();
      return;
    }
    // Fetch the snapshot index once per refresh, off the critical path.
    const hadSnapshots = appState.snapshots.snapshots.length;
    loadSnapshots(made).then(ok => {
      if (ok && state.scope === scope && state.syncedAt && (hadSnapshots || appState.snapshots.snapshots.length)) renderItems();
    }).catch(() => {});
    if (reuse) {
      const fresh = await renderFromCache(scope);
      if (scope !== state.scope) return;
      if (fresh) {
        state.unavailable = false;
        return;
      }
    }
    // Pending writes take precedence. Only prime an unopened library, never
    // reapply old validators during conflict recovery or an explicit refresh.
    if (opening && globalThis.driveLibrary && !state.syncedAt && !state.etag) {
      const cached = driveLibrary.cache.read();
      if (cached) {
        state.model = Bookmarks.normalizeModel(cached.model);
        state.etag = cached.etag;
        state.pair = cached.pair;
        state.syncedAt = cached.syncedAt;
        state.bytes = cached.bytes;
        renderAll();
      }
    }
    var getOpts = state.etag
      ? {
          ifNoneMatch: state.etag,
          pair: state.pair,
          ...(state.pair?.delta === 1 ? { base: state.model } : {}),
        }
      : {};
    const request = initial && !state.etag
      ? initial.then(result => result || made.client.getBookmarks(getOpts))
      : made.client.getBookmarks(getOpts);
    var res = await request;
    if (scope !== state.scope) return;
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
    state.replica = res.replica;
    if (state.replica) state.syncedAt = state.replica.syncedAt;
    if (res.notModified) {
      // A validated pair is fresh too. Publish before releasing the lock.
      if (!state.replica && !globalThis.driveLibrary && made.cfg.instanceUrl !== DavflareLocal.url) {
        await markCacheValidated(scope);
        if (scope !== state.scope) return;
      }
      hideBanner();
      SiteIcons.sync(made, forceIcons === true);
      if (globalThis.driveLibrary && !document.querySelector("#cards .skel, #rows .skel")) renderSyncInfo();
      else renderAll();
      return;
    }
    // Loading a library must never permanently delete trashed bookmarks.
    state.model = Bookmarks.parseRemoteLibrary(res);
    state.etag = res.etag; state.pair = res.pair;
    state.bytes = (res.html || "").length + (res.jsonText || "").length;
    state.syncedAt = state.replica?.syncedAt ?? Date.now();
    await saveCache();
    if (scope !== state.scope) return;
    hideBanner();
    renderAll();
    SiteIcons.sync(made, forceIcons === true);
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
        html: made.client.localFirst ? undefined : Bookmarks.serializeHtml(state.model),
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
        state.replica = put.replica;
        state.etag = put.etag || null; state.pair = put.pair;
        state.bytes = computeBytes();
        state.syncedAt = state.replica?.syncedAt ?? Date.now();
        saveCache();
        SiteIcons.sync(made);
        hideBanner();
        renderAll();
        return true;
      }
      if (put.kind === "conflict") {
        state.etag=null;
        writingLibrary = false;
        await refresh();
        showBanner(made.client.localFirst
          ? (lang === "zh" ? "本机书签已更新，请核对后重试。" : (globalThis.DavflareI18n?.text ?? String)("Local bookmarks changed. Review and retry."))
          : t.errConflict);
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
