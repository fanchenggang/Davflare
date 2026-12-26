"use strict";

const { loadConfig, makeClient, saveCache, renderFromCache, computeBytes } = (() => {
  /* ---------- data ---------- */

  async function loadConfig() {
    var sync = await chrome.storage.sync.get(["instanceUrl", "bookmarkPath"]);
    var local = await chrome.storage.local.get(["davUsername", "davPassword"]);
    var merged = mergeSettings(sync);
    return {
      instanceUrl: merged.instanceUrl,
      basePath: merged.bookmarkPath,
      username: typeof local.davUsername === "string" ? local.davUsername : "",
      password: typeof local.davPassword === "string" ? local.davPassword : "",
    };
  }

  function makeClient() {
    return loadConfig().then(function (cfg) {
      return { cfg: cfg, client: DavflareDav.createDavClient(cfg) };
    });
  }

  function saveCache() {
    var payload = {};
    payload[CACHE_KEY] = {
      scope: state.scope,
      model: state.model,
      etag: state.etag || null, pair: state.pair,
      syncedAt: state.syncedAt,
      bytes: state.bytes,
    };
    chrome.storage.local.set(payload).catch(()=>flashStatus(Studio.partialCache()));
  }

  function renderFromCache() {
    chrome.storage.local.get([CACHE_KEY], async function (stored) {
      var cache = stored && stored[CACHE_KEY];
      const scope=LibraryTools.scope(await loadConfig());
      if (cache && cache.model && cache.scope===scope && !state.syncedAt && !state.pending) {
        Studio.setScope(scope);
        state.scope=scope;
        state.model = Bookmarks.normalizeModel(cache.model);
        state.etag = cache.etag || null; state.pair = cache.pair;
        state.syncedAt = cache.syncedAt || 0;
        state.bytes = cache.bytes || 0;
        renderAll();
      }
    });
  }

  /* ---------- live updates from other contexts (#77) ----------
   * popup / 右键快藏成功后会把最新 model+etag 写进 bookmarksCache（storage
   * 是两端共享的唯一通道）。库页面若已打开，靠 onChanged 把新收藏即时并入
   * 列表与搜索结果，不再需要整页刷新；写入失败（quota）时由工具栏的
   * 刷新按钮兜底。 */
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== "local") return;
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
  return { loadConfig, makeClient, saveCache, renderFromCache, computeBytes };
})();
