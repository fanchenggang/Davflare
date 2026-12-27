"use strict";

const { loadConfig, makeClient, saveCache, markCacheValidated, renderFromCache, computeBytes, flushTrialRevision } = (() => {
  /* ---------- data ---------- */

  async function loadConfig() { return readLibraryConfig(); }

  function makeClient() {
    return loadConfig().then(function (cfg) {
      return { cfg: cfg, client: DavflareDav.createDavClient(cfg) };
    });
  }

  function saveCache() {
    if (state.scope === LibraryTools.scope(DavflareLocal.config)) return;
    var payload = {};
    payload[CACHE_KEY] = {
      scope: state.scope,
      model: state.model,
      etag: state.etag || null, pair: state.pair,
      syncedAt: state.syncedAt,
      bytes: state.bytes,
    };
    if (globalThis.driveLibrary) {
      driveLibrary.cache.write(payload[CACHE_KEY]);
      return;
    }
    return chrome.storage.local.set(payload).catch(()=>flashStatus(Studio.partialCache()));
  }

  // A popup can save a new revision during the conditional GET. Never
  // overwrite it with the older model just to renew a timestamp.
  async function markCacheValidated(scope) {
    try {
      const cached = (await chrome.storage.local.get([CACHE_KEY]))[CACHE_KEY];
      if (state.scope !== scope || cached?.scope !== scope || !cached.model ||
          cached.etag !== state.etag || cached.syncedAt !== state.syncedAt) return;
      state.syncedAt = Date.now();
      await chrome.storage.local.set({ [CACHE_KEY]: { ...cached, syncedAt: state.syncedAt } });
    } catch {
      // The current view is verified. A later tab can validate again.
    }
  }

  // Read inside the opening lock. Another tab may have refreshed while we waited.
  async function renderFromCache(scope) {
    let cache;
    try {
      cache = (await chrome.storage.local.get([CACHE_KEY]))[CACHE_KEY];
    } catch {
      return false; // A storage failure must not prevent a remote read.
    }
    if (scope !== state.scope || state.pending || cache?.scope !== scope ||
        !cache.model || !Number.isFinite(cache.syncedAt) || cache.syncedAt < state.syncedAt) return false;
    state.model = Bookmarks.normalizeModel(cache.model);
    state.etag = cache.etag || null;
    state.pair = cache.pair;
    state.syncedAt = cache.syncedAt;
    state.bytes = cache.bytes || 0;
    renderAll();
    const age = Date.now() - cache.syncedAt;
    return age >= 0 && age < 60_000;
  }

  /* ---------- live updates from other contexts (#77) ----------
   * popup / 右键快藏成功后会把最新 model+etag 写进 bookmarksCache（storage
   * 是两端共享的唯一通道）。库页面若已打开，靠 onChanged 把新收藏即时并入
   * 列表与搜索结果，不再需要整页刷新；写入失败（quota）时由工具栏的
   * 刷新按钮兜底。 */
  let trialRevision;
  function flushTrialRevision() {
    if (inflightSync || !trialRevision) return;
    const revision = trialRevision;
    trialRevision = null;
    if (revision !== state.etag && state.scope === LibraryTools.scope(DavflareLocal.config)) refresh();
  }
  if (!globalThis.driveLibrary) chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== "local") return;
    if (changes.localTrial && !savingStorageMode) {
      location.reload();
      return;
    }
    if (changes.trialRevision && state.scope === LibraryTools.scope(DavflareLocal.config)) {
      trialRevision = changes.trialRevision.newValue;
      flushTrialRevision();
      return;
    }
    var change = changes[CACHE_KEY];
    if (!change || !change.newValue || !change.newValue.model) return;
    if(change.newValue.scope===state.scope)applyExternalCache(change.newValue);
  });

  function applyExternalCache(cache) {
    // 自己刚写回的缓存（refresh/persist 的 saveCache 回声）：syncedAt 相同，
    // 内存已是该内容，重复渲染只会闪烁。
    if (cache.syncedAt && cache.syncedAt === state.syncedAt) return;
    // 本页有 PUT/GET 在途：等它收敛（成功写回或 412→refresh），避免中途
    // 换掉内存 model/etag 导致写入丢失或条件请求失效。
    if (inflightSync > 0 || state.pending) return;
    state.model = Bookmarks.normalizeModel(cache.model);
    state.etag = cache.etag || null; state.pair = cache.pair;
    state.syncedAt = cache.syncedAt || 0;
    state.bytes = cache.bytes || 0;
    renderAll();
  }

  function computeBytes() {
    return Bookmarks.serializeHtml(state.model).length + Bookmarks.modelToJsonText(state.model).length;
  }
  return { loadConfig, makeClient, saveCache, markCacheValidated, renderFromCache, computeBytes, flushTrialRevision };
})();
