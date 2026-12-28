"use strict";
var CaptureWorker = (() => {
  async function edit(msg) {
    const cfg = await loadConfig();
    if (
      LibraryTools.scope(cfg) !== msg.scope ||
      Bookmarks.urlKey(msg.url) !== Bookmarks.urlKey(msg.before.url)
    )
      return { ok: false, kind: "conflict" };
    const client = DavflareReplica.client(cfg);
    const res = await client.getBookmarks();
    if (!res.ok) return res;
    const model = Bookmarks.parseRemoteLibrary(res);
    const { title, folder, tags, note, reading } = msg;
    const next = LibraryTools.change(
      model,
      msg.before,
      { title, folder, tags, note, reading },
      Bookmarks,
    );
    if (!next || !res.etag) return { ok: false, kind: "conflict" };
    const put = await client.putBookmarks({
      html: client.localFirst ? undefined : Bookmarks.serializeHtml(next),
      json: Bookmarks.modelToJsonText(next),
      etag: res.etag, pair: res.pair,
    });
    if (!put.ok) return put;
    if (!put.jsonSaved) return { ok: false, kind: "partial" };
    if (LibraryTools.scope(await loadConfig()) === msg.scope)
      await writeBookmarksCache(next, put.etag, put.pair, cfg);
    return { ok: true, status: "updated" };
  }
  const prefix = "davflare.pending.";
  async function queue(scope, entry) {
    const key = prefix + crypto.randomUUID();
    await chrome.storage.local.set({ [key]: { scope, entry } });
    return key;
  }
  let flushing;
  async function replay() {
    const cfg = await loadConfig(),
      scope = LibraryTools.scope(cfg);
    if (!cfg.instanceUrl || cfg.instanceUrl === DavflareLocal.url) return;
    const keys = (await LibraryTools.localKeys()).filter((k) =>
      k.startsWith(prefix),
    );
    if (!keys.length) return;
    const entries = await chrome.storage.local.get(keys);
    for (const key of keys) {
      const pending = entries[key];
      if (pending?.scope !== scope || pending?.partial) continue;
      if (LibraryTools.scope(await loadConfig()) !== scope) return;
      const result = await DavflareQuickSave.saveBookmark(
        {
          client: DavflareReplica.client(cfg),
          Bookmarks,
          readCache: async () => null,
          writeCache: async (model, etag, pair) => {
            if (LibraryTools.scope(await loadConfig()) === scope)
              await writeBookmarksCache(model, etag, pair, cfg);
          },
          parseRemote: parseRemoteLibrary,
        },
        pending.entry,
      );
      if (result.kind === "partial")
        await chrome.storage.local.set({
          [key]: { ...pending, partial: true },
        });
      if (!result.ok) break;
      if (result.status === "exists") {
        await chrome.storage.local.set({
          [key]: { ...pending, partial: true },
        });
        continue;
      }
      await chrome.storage.local.remove(key);
    }
  }
  function flush() {
    if (!flushing)
      flushing = replay().finally(() => {
        flushing = null;
      });
    return flushing;
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return;
    if (msg.type === "queue-bookmark") {
      if (!Bookmarks.isWebUrl(msg.entry?.url)) return;
      queue(msg.scope, msg.entry).then(
        (key) => reply({ ok: true, key }),
        () => reply({ ok: false }),
      );
    } else if (msg.type === "flush-bookmarks")
      flush().then(
        () => reply({ ok: true }),
        () => reply({ ok: false }),
      );
    else return;
    return true;
  });
  chrome.runtime.onStartup.addListener(() => flush().catch(() => {}));
  let keys = null;
  async function badge(tabId) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (!keys) {
        const cache = await readBookmarksCache();
        keys = new Set(
          (cache?.model.bookmarks || [])
            .filter((i) => !i.deleted)
            .map((i) => Bookmarks.urlKey(i.url)),
        );
      }
      const saved = keys.has(Bookmarks.urlKey(tab.url));
      await chrome.action.setBadgeText({ tabId, text: saved ? "✓" : null });
    } catch {
      /* Tab closed. */
    }
  }
  chrome.tabs.onActivated.addListener((e) => badge(e.tabId));
  chrome.tabs.onUpdated.addListener((id, c) => {
    if (c.url) badge(id);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      (area === "local" && (changes.localTrial || changes.trialRevision || changes.davflareRevision || changes.bookmarksCache || changes.driveAccount || changes.webdavAccount)) ||
      (area === "sync" && (changes.instanceUrl || changes.bookmarkPath))
    ) {
      keys = null;
      chrome.tabs
        .query({ active: true })
        .then((tabs) => tabs.forEach((t) => badge(t.id)));
    }
  });
  return { edit, queue };
})();
