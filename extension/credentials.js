"use strict";

// One non-exportable device key shared by the extension's pages and service
// worker. It protects the password at rest, not a compromised Chrome profile.
const DavflareCredentials = (() => {
  let pendingKey;
  async function openKey() {
    const candidate = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
    );
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("davflare-credentials", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("keys");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        // A single read/write transaction serializes concurrent first launches.
        const tx = db.transaction("keys", "readwrite");
        const keys = tx.objectStore("keys");
        const read = keys.get("device");
        read.onsuccess = () => {
          if (!read.result) keys.put(candidate, "device");
        };
        tx.oncomplete = () => resolve(read.result || candidate);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  }
  function deviceKey() {
    return pendingKey ||= openKey().catch(error => {
      pendingKey = null;
      throw error;
    });
  }
  const encode = text => new TextEncoder().encode(text);
  const slot = endpoint => endpoint.startsWith("webdav+") ? "webdavAccount" : "driveAccount";
  const legacy = endpoint => endpoint.startsWith("webdav+") ? ["standaloneDav"] : ["davUsername", "davPassword"];
  async function save(endpoint, account) {
    const area = chrome.storage.local;
    if (!endpoint || !account.davUsername || !account.davPassword) {
      await area.remove([slot(endpoint), ...legacy(endpoint)]);
      return;
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encode(endpoint) },
      await deviceKey(), encode(JSON.stringify(account)),
    );
    await area.set({ [slot(endpoint)]: { endpoint, iv: [...iv], data: [...new Uint8Array(encrypted)] } });
    await area.remove(legacy(endpoint));
  }
  async function read(endpoint) {
    if (!endpoint) return {};
    const name = slot(endpoint);
    const stored = await chrome.storage.local.get([name, ...legacy(endpoint)]);
    const record = stored[name];
    if (!record) {
      // Unpacked pre-store builds have no endpoint binding for the drive.
      // Never send an old password to the wrong synced destination.
      const old = stored.standaloneDav;
      if (old?.endpoint === endpoint && old.davUsername && old.davPassword) {
        await save(endpoint, old);
        return old;
      }
      return {};
    }
    if (record.endpoint !== endpoint) return {};
    try {
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(record.iv), additionalData: encode(endpoint) },
        await deviceKey(), new Uint8Array(record.data),
      );
      return JSON.parse(new TextDecoder().decode(plain));
    } catch {
      // A restored profile may not have the original key. Require sign-in.
      return {};
    }
  }
  return { read, save };
})();
