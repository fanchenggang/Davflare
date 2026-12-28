"use strict";
// Pure helpers shared by the library, popup and service worker.
var LibraryTools = (() => {
  const split = (value) => [
    ...new Set(
      String(value || "")
        .split(/[,，]/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
  const scope = (cfg) =>
    JSON.stringify([cfg.instanceUrl, cfg.basePath, cfg.username]);
  function domainOf(url) {
    try {
      const u = new URL(url);
      return ["http:", "https:"].includes(u.protocol) ? u.hostname : "";
    } catch { return ""; }
  }
  const index = new WeakMap();
  /**
   * @typedef {{id:string, url:string, title:string, folder:string, tags:string[], note:string, added:number, reading?:string, pinned?:boolean, cover?:string}} SearchEntry
   * @typedef {{query?:string, group?:string, tags?:string[], pinned?:boolean, now?:number, visits?:Record<string,{count:number, time:number}>}} Query
   * @param {Query} options
   * @param {object} [pinyin]
   * @param {{matchesQuery: (item:SearchEntry, word:string, pinyin:object) => boolean}} [view]
   * @returns {(item:SearchEntry) => boolean}
   */
  function createMatcher(options, pinyin, view) {
    const words = (options.query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const fixed = { now: Date.now(), ...options };
    return item => matches(item, fixed, pinyin, view, words);
  }
  /**
   * @param {SearchEntry} item
   * @param {Query} options
   * @param {object} [pinyin]
   * @param {{matchesQuery: (item:SearchEntry, word:string, pinyin:object) => boolean}} [view]
   * @param {string[]} [words]
   */
  function matches(item, options, pinyin, view, words) {
    const {
      tags = [],
      pinned,
      group,
      visits = {},
      query = "",
      now = Date.now(),
    } = options;
    if (
      (pinned && !item.pinned) ||
      !tags.every((tag) => item.tags.includes(tag))
    )
      return false;
    const visit = visits[item.id];
    switch (group) {
      case "covers":
        if (!item.cover) return false;
        break;
      case "notes":
        if (!item.note.trim()) return false;
        break;
      case "recent":
        if (item.added < now - 7 * 86400000) return false;
        break;
      case "visited":
      case "frequent":
        if (!visit?.count) return false;
        break;
      case "unfiled":
        if (item.folder) return false;
        break;
      case "untagged":
        if (item.tags.length) return false;
        break;
      case "later":
      case "read":
      case "archive":
        if (item.reading !== group) return false;
        break;
      case "stale":
        if ((visit?.time || item.added) > now - 90 * 86400000) return false;
        break;
      case "untitled":
        if (item.title.trim() && item.title !== item.url) return false;
        break;
    }
    if (!query.trim()) return true;
    let doc = index.get(item);
    if (!doc) {
      doc = {
        text: [item.title, item.url, item.folder, item.note, ...item.tags]
          .join("\n")
          .toLowerCase(),
        host: domainOf(item.url).toLowerCase(),
        hits: new Map(),
      };
      index.set(item, doc);
    }
    return (words || query.toLowerCase().trim().split(/\s+/)).every((word) => {
        if (word.startsWith("site:"))
          return (
            doc.host === word.slice(5) || doc.host.endsWith("." + word.slice(5))
          );
        if (doc.text.includes(word)) return true;
        if (!pinyin || !view || !/^[a-z0-9]+$/.test(word)) return false;
        if (!doc.hits.has(word)) {
          if (doc.hits.size >= 8) doc.hits.clear();
          doc.hits.set(word, view.matchesQuery(item, word, pinyin));
        }
        return doc.hits.get(word);
      });
  }
  function merge(model, ids, keep, codec) {
    const chosen = new Set(ids);
    const items = model.bookmarks.filter((i) => !i.deleted && chosen.has(i.id));
    const target = items.find((i) => i.id === keep);
    if (
      !target ||
      items.length < 2 ||
      items.some((i) => codec.urlKey(i.url) !== codec.urlKey(target.url))
    )
      throw Error("Invalid duplicate group");
    const merged = { ...target };
    for (const item of items) {
      if (item !== target && codec.mergeDetails(merged, item) === "overflow")
        throw new RangeError("Tag limit exceeded");
    }
    const next = codec.updateBookmark(model, keep, { tags: merged.tags, note: merged.note });
    return codec.softDeleteBookmarks(
      next,
      items.filter((i) => i !== target).map((i) => i.id),
      Date.now(),
    );
  }
  function suggest(page, rules) {
    let host;
    try {
      host = new URL(page.url).hostname.toLowerCase();
    } catch {
      return null;
    }
    return (rules || []).find((r) => {
      const key = r.match.toLowerCase().trim();
      return (
        key &&
        (key.startsWith("#")
          ? key.length > 1 &&
            (page.title + " " + page.url).toLowerCase().includes(key.slice(1))
          : host === key || host.endsWith("." + key))
      );
    });
  }
  // Never resolve an edit by URL alone. Two imported entries can share one URL.
  function change(model, before, patch, codec, remove = false) {
    const current = model.bookmarks.find(
      (i) => i.id === before.id && !i.deleted,
    );
    // HTML timestamps are rounded to seconds. Compare editable values
    // explicitly so property order and timestamp precision cannot block edits.
    const fields = [
      "title",
      "url",
      "folder",
      "tags",
      "note",
      "cover",
      "reading",
    ];
    if (
      !current ||
      fields.some(
        (k) => JSON.stringify(current[k]) !== JSON.stringify(before[k]),
      )
    )
      return null;
    if (remove)
      return codec.softDeleteBookmarks(model, [before.id], Date.now());
    return codec.updateBookmark(model, before.id, patch);
  }
  async function localKeys() {
    // getKeys arrived after the Chrome typings used in the extension.
    const storage = /** @type {{getKeys?: () => Promise<string[]>, get: (keys: null) => Promise<Record<string, unknown>>}} */ (chrome.storage.local);
    return storage.getKeys
      ? storage.getKeys()
      : Object.keys(await storage.get(null));
  }
  return { createMatcher, domainOf, split, scope, matches, merge, suggest, change, localKeys };
})();
if (typeof module !== "undefined" && module.exports)
  module.exports = LibraryTools;
globalThis.DavflareLibraryTools = LibraryTools;
