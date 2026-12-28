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
  if (!config.replica) return;

  // Model only the extension APIs missing from a loopback web page. The
  // library tab hosts the alarm listener so closing a popup can't cancel it.
  const listeners = new Set();
  chrome.storage.onChanged = { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) };
  const notify = value => {
    for (const fn of listeners) fn({ davflareRevision: { newValue: value } }, "local");
  };
  const set = chrome.storage.local.set;
  chrome.storage.local.set = async values => {
    await set(values);
    if (values.davflareRevision) {
      localStorage.setItem("qa-revision", JSON.stringify(values.davflareRevision));
      notify(values.davflareRevision);
    }
  };
  const library = location.pathname.endsWith("/bookmarks.html");
  const alarms = new Map();
  let onAlarm;
  const schedule = ({name, when}) => {
    clearTimeout(alarms.get(name));
    alarms.set(name, setTimeout(() => onAlarm({name}), Math.max(0, when - Date.now())));
  };
  window.addEventListener("storage", e => {
    if (e.key === "qa-revision" && e.newValue) notify(JSON.parse(e.newValue));
    if (library && e.key === "qa-alarm" && e.newValue) schedule(JSON.parse(e.newValue));
  });
  chrome.alarms = {
    onAlarm: { addListener: fn => { onAlarm = fn; } },
    async create(name, { when }) {
      localStorage.setItem("qa-alarm", JSON.stringify({name, when}));
      if (library) schedule({name, when});
    },
  };
  Object.assign(chrome.runtime, {
    id: "loopback-test", onInstalled: event, onStartup: event,
    sendMessage: async msg => msg.type === "sync-library" ? DavflareReplica.sync(msg.scope, msg.force) : {},
  });
  if (library) window.addEventListener("DOMContentLoaded", () => DavflareReplica.start());
  const item = new URLSearchParams(location.search).get("item");
  chrome.tabs.query = async () => [{ id: 1, title: "Toolbar " + item, url: "https://example.org/qa/" + item }];
})();
