// Loaded only into the disposable loopback Pages copy. No extension permissions or user storage.
(() => {
  const config = JSON.parse(sessionStorage.getItem("qa-config"));
  if (location.hostname !== "127.0.0.1" || !config) throw Error("Local test fixture required");
  const area = (values) => ({
    async get(keys, callback) {
      if (values === config && [keys].flat().includes("bookmarksCache"))
        values.bookmarksCache = JSON.parse(localStorage.getItem("qa-library-cache") || "null");
      const result = Object.fromEntries([keys].flat().filter(k => k in values).map(k => [k, values[k]]));
      callback?.(result);
      return result;
    },
    async set(data) {
      Object.assign(values, data);
      if (values === config && data.bookmarksCache)
        localStorage.setItem("qa-library-cache", JSON.stringify(data.bookmarksCache));
    },
    async remove(key) { delete values[key]; },
  });
  const event = { addListener() {}, removeListener() {} };
  Object.assign(window.chrome ||= {}, {
    storage: {
      sync: area({ instanceUrl: location.origin, bookmarkPath: "bookmarks", toolbarMode: "bookmarks" }),
      local: area(config), session: area({}), onChanged: event,
    },
    permissions: { contains: async () => true },
    runtime: {
      getURL: path => new URL(path.startsWith("_favicon") ? "/favicon.png" : path, location.href).href,
      getManifest: () => ({ chrome_url_overrides: { newtab: "bookmarks.html" } }),
      sendMessage: async () => ({}), onMessage: event,
    },
    tabs: { query: async () => [{ id: 1, title: "Toolbar QA", url: "https://example.org/toolbar" }] },
  });
})();
