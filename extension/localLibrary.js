"use strict";

// Per-profile trial. Only a revision token crosses chrome.storage. IndexedDB
// holds the authoritative JSON, including trash, notes and empty folders.
var DavflareLocal = (() => {
  const url = "local:";
  const library = "bookmarks.json";
  const config = { instanceUrl: url, basePath: "bookmarks", username: "", password: "" };
  const failure = { ok: false, kind: "localStorage" };
  function transact(key, change) {
    return new Promise((resolve) => {
      const open = indexedDB.open("davflare-trial", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("files");
      open.onerror = () => resolve(failure);
      open.onsuccess = () => {
        const db = open.result;
        let result = failure;
        try {
          const tx = db.transaction("files", change ? "readwrite" : "readonly");
          tx.onabort = () => resolve(failure);
          tx.oncomplete = () => resolve(result);
          const files = tx.objectStore("files");
          const read = files.get(key);
          read.onsuccess = () => {
            const current = read.result;
            if (!change) {
              result = { ok: true, missing: !current, etag: null, text: null, ...current };
            } else if (change.remove) {
              files.delete(key);
              result = { ok: true };
            } else if ((current?.etag || null) !== change.expected) {
              result = { ok: false, kind: "conflict" };
            } else {
              const etag = '"' + crypto.randomUUID() + '"';
              files.put({ text: change.text, etag, updated: Date.now() }, key);
              result = { ok: true, etag };
            }
          };
        } catch {
          resolve(failure);
        } finally {
          db.close(); // Existing transactions finish before the connection closes.
        }
      };
    }).catch(() => failure);
  }

  function pair(etag) {
    return { html: etag, metadata: etag };
  }

  function createClient() {
    const getFile = (name) => transact(name);
    const putFile = (name, text, type, etag, options) =>
      transact(name, { text, expected: options?.createOnly ? null : etag || null });
    return {
      paths: { dir: "IndexedDB" },
      pendingWrite: async () => null,
      getFile,
      putFile,
      deleteFile: (name) => transact(name, { remove: true }),
      async getBookmarks(options) {
        const file = await getFile(library);
        if (!file.ok) return file;
        if (file.text && !DavflareBookmarks.modelFromJson(file.text).ok)
          return { ok: false, kind: "invalidMetadata" };
        const notModified = Boolean(file.etag && file.etag === options?.ifNoneMatch);
        return { ...file, notModified, jsonText: file.text, pair: pair(file.etag) };
      },
      async putBookmarks(payload) {
        if (!DavflareBookmarks.modelFromJson(payload.json).ok)
          return { ok: false, kind: "invalidMetadata" };
        const result = await putFile(library, payload.json, "application/json", payload.etag);
        if (!result.ok) return result;
        // A failed notification must never turn a committed write into a failure.
        await chrome.storage.local.set({ trialRevision: result.etag }).catch(() => {});
        return { ...result, jsonSaved: true, pair: pair(result.etag) };
      },
    };
  }

  async function readCache() {
    const file = await createClient().getBookmarks();
    if (!file.ok || file.missing) return null;
    return {
      scope: LibraryTools.scope(config),
      model: DavflareBookmarks.parseRemoteLibrary(file),
      etag: file.etag, pair: file.pair, syncedAt: file.updated,
    };
  }

  return { url, config, createClient, readCache };
})();
