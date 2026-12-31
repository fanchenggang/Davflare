"use strict";

// One durable replica per server, path and account. WebDAV validators never
// double as local revision numbers. Only a completed transaction is published.
var DavflareReplica = (() => {
  const alarm = "davflare.bookmarks.flush";
  const periodic = "davflare.bookmarks.periodic";
  const delay = 30_000;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const revision = () => "local-" + crypto.randomUUID();
  const enabled = cfg => !!(globalThis.chrome?.runtime?.id && !globalThis.driveLibrary &&
    cfg.instanceUrl && cfg.instanceUrl !== DavflareLocal.url);
  const scoped = cfg => LibraryTools.scope(cfg);
  const validators = r => ({ etag: r.etag || null, pair: r.pair });
  const status = r => ({
    revision: r.revision, dirty: r.dirty, error: r.error, syncedAt: r.syncedAt,
    conflicts: r.conflict?.ids.length || 0,
  });

  // Read, compare and replace in one IDB transaction. No network operation
  // holds a transaction open, even during a slow paired-file upload.
  function transaction(scope, update) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("davflare-bookmarks", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("libraries");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("libraries", update ? "readwrite" : "readonly");
        db.close();
        const store = tx.objectStore("libraries");
        const request = store.get(scope);
        let result;
        tx.onabort = () => reject(tx.error || Error("localStorage"));
        tx.oncomplete = () => resolve(result);
        request.onsuccess = () => {
          const current = request.result;
          result = update ? update(current) : current;
          if (update && result) store.put(result, scope);
        };
      };
    });
  }

  async function publish(scope, row) {
    if (!row) return;
    await chrome.storage.local.set({ davflareRevision: { scope, ...status(row) } }).catch(() => {});
  }

  async function schedule(ms) {
    return chrome.alarms.create(alarm, { when: Date.now() + ms });
  }

  function initial(model, remote, syncedAt) {
    return { model, base: model, remote: validators(remote), revision: revision(),
      dirty: false, syncedAt, error: null };
  }

  async function cached(cfg) {
    const scope = scoped(cfg);
    const current = await transaction(scope);
    if (current) return current;
    // Migrate only a matching, previously validated extension cache.
    const old = (await chrome.storage.local.get("bookmarksCache")).bookmarksCache;
    if (old?.scope !== scope || !old.etag || old.pair?.html !== old.etag ||
        old.pair.metadata === undefined || !Array.isArray(old.model?.bookmarks)) return;
    if (await DavflareDav.createDavClient(cfg).pendingWrite()) return;
    return transaction(scope, row => row || initial(Bookmarks.normalizeModel(old.model), old, 0));
  }

  async function readCache(cfg) {
    const scope = scoped(cfg);
    const row = await cached(cfg);
    return row && { scope, model: row.model, etag: row.revision, syncedAt: row.syncedAt, replica: status(row) };
  }

  // Resolve only disjoint changes automatically. An edit vs. deletion, or
  // two different versions of the same row, requires an explicit decision.
  function merge(base, local, remote, choices = new Map()) {
    const index = model => new Map(model.bookmarks.map(b => [b.id, b]));
    const original = index(base), ours = index(local), theirs = index(remote);
    const rows = [], ids = [];
    for (const id of new Set([...theirs.keys(), ...ours.keys(), ...original.keys()])) {
      const a = original.get(id), b = ours.get(id), c = theirs.get(id);
      let value = b;
      if (same(b, a)) value = c;
      else if (!same(c, a) && !same(b, c)) {
        if (!choices.has(id)) ids.push(id);
        else if (choices.get(id) === "remote") value = c;
      }
      if (value) rows.push(value);
    }
    const folders = new Set(remote.folders);
    for (const f of base.folders) if (!local.folders.includes(f)) folders.delete(f);
    for (const f of local.folders) if (!base.folders.includes(f)) folders.add(f);
    return { ids, model: Bookmarks.normalizeModel({ bookmarks: rows, folders: [...folders] }) };
  }

  async function save(scope, model, expected) {
    const row = await transaction(scope, current => {
      if (!current || current.revision !== expected) return;
      return { ...current, model, revision: revision(), dirty: true, due: Date.now() + delay,
        error: current.conflict ? "conflict" : null };
    });
    if (!row) return { ok: false, kind: "conflict" };
    await Promise.all([publish(scope, row), schedule(delay).catch(() => {})]);
    return { ok: true, jsonSaved: true, etag: row.revision, replica: status(row) };
  }

  function requestSync(scope, force = false) {
    return chrome.runtime.sendMessage({ type: "sync-library", scope, force });
  }

  function client(cfg) {
    const remote = DavflareDav.createDavClient(cfg);
    if (!enabled(cfg)) return remote;
    const scope = scoped(cfg);
    return {
      ...remote, localFirst: true,
      // Older partial saves still use the existing repair UI. Once a
      // replica exists, the worker repairs its own uploads independently.
      async pendingWrite() {
        return await transaction(scope) ? null : remote.pendingWrite();
      },
      readForRecovery: remote.getBookmarks,
      async getBookmarks(options = {}) {
        let row;
        try { row = await cached(cfg); }
        catch { return { ok: false, kind: "localStorage" }; }
        if (!row) {
          if (await remote.pendingWrite()) return { ok: false, kind: "conflict" };
          const res = await remote.getBookmarks();
          if (!res.ok) return res;
          if (res.missing ? res.jsonText : !res.etag) return { ok: false, kind: "conflict" };
          const model = Bookmarks.parseRemoteLibrary(res);
          row = await transaction(scope, current => current || initial(model, res, Date.now())).catch(() => null);
          if (!row) return { ok: false, kind: "localStorage" };
          await publish(scope, row);
        } else if (!row.conflict && (row.dirty ? row.due <= Date.now() :
            Date.now() - row.syncedAt > 60_000 && !(row.due > Date.now()))) {
          requestSync(scope).catch(() => {});
        }
        return { ok: true, etag: row.revision, replica: status(row),
          notModified: options.ifNoneMatch === row.revision,
          jsonText: JSON.stringify(row.model) };
      },
      async putBookmarks(payload) {
        const parsed = Bookmarks.modelFromJson(payload.json);
        if (!parsed.ok) return { ok: false, kind: "invalidMetadata" };
        return save(scope, parsed.model, payload.etag).catch(() => ({ ok: false, kind: "localStorage" }));
      },
    };
  }

  function rebase(row, incoming, remote, choices) {
    const next = row.dirty ? merge(row.base, row.model, incoming, choices) : { model: incoming, ids: [] };
    if (next.ids.length) {
      return { ...row, conflict: { incoming, remote, ids: next.ids, token: revision() }, error: "conflict" };
    }
    const changed = !same(next.model, row.model);
    return { ...row, model: next.model, base: incoming, remote,
      revision: changed ? revision() : row.revision, dirty: !same(next.model, incoming),
      syncedAt: Date.now(), due: row.dirty ? row.due : 0, conflict: null, error: null, intent: null };
  }

  async function resolveConflict(scope, token, expected, choices) {
    const row = await transaction(scope, current => {
      if (!current?.conflict || current.conflict.token !== token || current.revision !== expected) return;
      const { incoming, remote } = current.conflict;
      return rebase(current, incoming, remote, choices);
    });
    if (!row || row.conflict) return false;
    await publish(scope, row);
    if (row.dirty) await schedule(delay);
    return true;
  }

  async function run(cfg, force) {
    const scope = scoped(cfg);
    const client = DavflareDav.createDavClient(cfg);
    let row = await transaction(scope);
    if (!row) return { ok: true };
    if (row.conflict) return { ok: false, kind: "conflict" };
    if (!force && row.due > Date.now()) {
      await schedule(row.due - Date.now());
      return { ok: true, pending: true };
    }
    if (!force && !row.dirty && Date.now() - row.syncedAt < 60_000) return { ok: true };

    async function fail(kind) {
      const retry = kind === "conflict" ? delay : 120_000;
      const current = await transaction(scope, x => ({ ...x, error: kind || "network", due: Date.now() + retry }));
      await publish(scope, current);
      if (current.dirty && !current.conflict) await schedule(retry);
      return { ok: false, kind: current.error };
    }

    // A suspended worker may have sent just HTML, or lost the response to
    // both PUTs. Repair only our exact revision and the original JSON ETag.
    const pending = await client.pendingWrite();
    if (pending) {
      const repaired = await client.retryMetadata(pending);
      if (!repaired.ok) {
        if (repaired.kind !== "conflict" || pending.revision !== row.intent?.revision) return fail(repaired.kind);
        // A newer complete remote pair can supersede a partially acknowledged
        // write. The local model and its base still contain the original edit.
        const latest = await client.getBookmarks();
        if (!latest.ok || !latest.pair?.revision || latest.pair.revision === pending.revision)
          return fail("conflict");
        await client.forgetPending(pending);
      }
    }
    const tag = row.remote.etag;
    let read = await client.getBookmarks(
      tag
        ? {
            ifNoneMatch: tag,
            pair: row.remote.pair,
            ...(row.remote.pair?.delta === 1 ? { base: row.base } : {}),
          }
        : {}
    );
    if (!read.ok && read.kind === "conflict" && row.intent && !pending) {
      const repaired = await client.retryMetadata(row.intent);
      if (!repaired.ok) return fail(repaired.kind);
      read = await client.getBookmarks();
    }
    if (!read.ok) return fail(read.kind);
    if (!read.notModified && !read.missing && !read.etag) return fail("invalidMetadata");
    if (read.missing && (tag || read.jsonText || row.base.bookmarks.length || row.base.folders.length))
      return fail("missingLibrary");
    // A server may ignore If-None-Match and return the full files. Reuse the
    // original IDs for unchanged HTML-only libraries (HTML has no IDs).
    const unchanged = read.notModified || (tag && tag === read.etag &&
      read.pair?.metadata !== undefined && read.pair.metadata === row.remote.pair?.metadata);
    const incoming = unchanged ? row.base : Bookmarks.parseRemoteLibrary(read);
    const remote = read.notModified ? row.remote : validators(read);
    row = await transaction(scope, current => {
      // Acknowledging our interrupted write must not conflict with a later
      // local edit to that same bookmark.
      if (current.intent && remote.pair?.revision === current.intent.revision) {
        current.base = Bookmarks.normalizeModel(JSON.parse(current.intent.json));
      }
      return rebase(current, incoming, remote);
    });
    await publish(scope, row);
    if (row.conflict) return { ok: false, kind: "conflict" };
    if (!row.dirty) return { ok: true };
    if (!force && row.due > Date.now()) {
      await schedule(row.due - Date.now());
      return { ok: true, pending: true };
    }
    if (remote.etag && (!remote.pair || remote.pair.metadata === undefined ||
        /^W\//i.test(remote.etag))) return fail("invalidMetadata");
    const encoded = Bookmarks.encodePair(Bookmarks.serializeHtml(row.model), Bookmarks.modelToJsonText(row.model));
    const intent = { json: encoded.json, revision: encoded.revision,
      previousMetadata: remote.pair?.metadata ?? null };
    const prepared = await transaction(scope, current =>
      current.revision === row.revision ? { ...current, intent } : undefined);
    if (!prepared) return { ok: true, pending: true };
    if (scoped(await readLibraryConfig()) !== scope) return fail("accountChanged");
    const put = await client.putBookmarks({ ...encoded, ...remote });
    if (!put.ok || !put.jsonSaved) return fail(put.kind || "partial");
    const finished = await transaction(scope, current => ({
      ...current, base: row.model, remote: validators(put), intent: null,
      dirty: current.revision !== row.revision, due: current.revision !== row.revision ? current.due : 0,
      syncedAt: Date.now(), error: null,
    }));
    await publish(scope, finished);
    if (finished.dirty) await schedule(delay);
    return { ok: true, pending: finished.dirty };
  }

  function sync(scope, force = false) {
    return navigator.locks.request("davflare.sync." + scope, async () => {
      const cfg = await readLibraryConfig();
      if (!enabled(cfg) || scoped(cfg) !== scope) return { ok: false, kind: "accountChanged" };
      return run(cfg, force);
    });
  }

  async function ensureSynced(cfg) {
    if (!enabled(cfg)) return;
    const scope = scoped(cfg);
    const row = await transaction(scope);
    if (!row?.dirty) return;
    const result = typeof document === "undefined" ? await sync(scope, true) : await requestSync(scope, true);
    if (!result?.ok || result.pending) throw Error("unsynced");
  }

  function start() {
    const wake = async () => {
      const cfg = await readLibraryConfig();
      if (enabled(cfg)) await sync(scoped(cfg));
    };
    const startup = async () => {
      await chrome.alarms.create(periodic, { periodInMinutes: 30 });
      await wake();
    };
    chrome.alarms.onAlarm.addListener(event => {
      if (event.name === periodic || event.name === alarm) wake().catch(() => schedule(120_000));
    });
    chrome.runtime.onStartup.addListener(startup);
    chrome.runtime.onInstalled.addListener(startup);
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (msg?.type !== "sync-library" || !sender.url?.startsWith(chrome.runtime.getURL(""))) return;
      sync(msg.scope, msg.force).then(reply, () => reply({ ok: false, kind: "localStorage" }));
      return true;
    });
  }

  return { enabled, client, readCache, requestSync, ensureSynced, start,
    read: scope => transaction(scope), resolveConflict, sync, merge, status };
})();
