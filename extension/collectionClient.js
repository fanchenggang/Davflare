"use strict";

// This file only runs in the library, popup or service worker. The content
// script receives a short list of labels, never the remote configuration.
globalThis.DavflareCollections = (() => {
  const supported = (cfg) => /^https?:\/\//i.test(cfg?.instanceUrl);
  const path = (cfg) => decodeURIComponent(cfg.basePath || "bookmarks");
  const source = (cfg, bookmarkId) => ({
    kind: "bookmark",
    library: path(cfg),
    bookmarkId,
  });

  async function request(cfg, suffix, init = {}) {
    if (!supported(cfg)) throw Error("unsupported");
    const headers = new Headers(init.headers);
    headers.set("X-Davflare-UI", "1");
    if (!cfg.fetchImpl) {
      headers.set(
        "Authorization",
        "Basic " +
          btoa(unescape(encodeURIComponent(cfg.username + ":" + cfg.password))),
      );
    }
    const res = await (cfg.fetchImpl || fetch)(
      cfg.instanceUrl.replace(/\/+$/, "") + "/api/collections" + suffix,
      {
        ...init,
        headers,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      },
    );
    if (
      [404, 405].includes(res.status) ||
      (res.ok && !res.headers.get("content-type")?.includes("application/json"))
    )
      throw Error("upgrade");
    if (!res.ok) throw Error(String(res.status));
    return res.json();
  }

  async function list(cfg) {
    const rows = [];
    let cursor = "";
    do {
      const page = await request(cfg, "?cursor=" + encodeURIComponent(cursor));
      if (!Array.isArray(page?.collections)) throw Error("upgrade");
      rows.push(...page.collections);
      cursor = page.cursor;
    } while (cursor);
    return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async function add(cfg, target, ids, title) {
    // The server resolves bookmark IDs in the synced library.
    await globalThis.DavflareReplica?.ensureSynced(cfg);
    const id = target?.id || crypto.randomUUID(),
      mutationId = crypto.randomUUID();
    const headers = { "Content-Type": "application/json" };
    if (target) headers["If-Match"] = target.etag;
    try {
      return await request(cfg, "", {
        method: target ? "PATCH" : "POST",
        headers,
        body: JSON.stringify({
          id,
          mutationId,
          title,
          add: ids.map((value) => source(cfg, value)),
        }),
      });
    } catch (error) {
      // Never submit a duplicate create on a lost response.
      const saved = await request(cfg, "?id=" + encodeURIComponent(id)).catch(
        () => null,
      );
      if (saved?.revision !== mutationId) throw error;
      return {
        ...saved,
        failures: ids.flatMap((key, i) =>
          saved.items.some(
            (m) => m.library === path(cfg) && m.bookmarkId === key,
          )
            ? []
            : [i],
        ),
      };
    }
  }

  async function attach(cfg, targetId, bookmarkId) {
    const target = (await list(cfg)).find((row) => row.id === targetId);
    if (!target || !bookmarkId) throw Error("missing");
    const result = await add(cfg, target, [bookmarkId]);
    if (result.failures.length) throw Error("unavailable");
  }
  async function available(cfg) {
    try {
      return Array.isArray((await request(cfg, "?cursor="))?.collections);
    } catch (error) {
      if (error.message === "upgrade") return false;
      throw error;
    }
  }
  return { supported, available, list, add, attach, path };
})();
