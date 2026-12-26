"use strict";

(async () => {
  const $ = (id) => document.getElementById(id);
  const zh = navigator.language.toLowerCase().startsWith("zh");
  const tr = (cn, en) => (zh ? cn : en);
  document.documentElement.lang = zh ? "zh-CN" : "en";
  if (zh) {
    for (const [id, text] of Object.entries({
      library: "完整书签库",
      settings: "设置",
      heading: "打开书签",
      pinned: "置顶",
      later: "稍后阅读",
      visited: "最近访问",
      more: "显示更多",
      refresh: "重试",
    }))
      $(id).textContent = text;
  }
  const input = $("query");
  input.placeholder = tr(
    "搜索标题、标签或 site:域名",
    "Search titles, tags or site:domain",
  );
  input.setAttribute("aria-label", tr("搜索全部书签", "Search all bookmarks"));
  const status = $("sync");
  status.textContent = tr("正在读取…", "Loading…");
  const groups = ["pinned", "later", "visited"];
  const settings = mergeSettings(
    await chrome.storage.sync.get(["instanceUrl", "bookmarkPath"]),
  );
  const local = await chrome.storage.local.get(["davUsername", "davPassword"]);
  const cfg = {
    instanceUrl: settings.instanceUrl,
    basePath: settings.bookmarkPath,
    username: local.davUsername || "",
    password: local.davPassword || "",
  };
  if (!cfg.instanceUrl) {
    location.replace("bookmarks.html?view=settings");
    return;
  }
  const client = DavflareDav.createDavClient(cfg);
  const scope = LibraryTools.scope(cfg);
  const visitKey = "studio." + scope + ".visits";
  function readVisits() {
    try {
      return JSON.parse(localStorage.getItem(visitKey)) || {};
    } catch {
      return {};
    }
  }
  let visits = readVisits();
  let active = "pinned",
    rows = [],
    limit = 12,
    syncedAt = 0;
  function record(id) {
    visits = readVisits();
    visits[id] = { time: Date.now(), count: (visits[id]?.count || 0) + 1 };
    try {
      localStorage.setItem(visitKey, JSON.stringify(visits));
    } catch {
      /* optional */
    }
  }
  function row(item) {
    const link = document.createElement("a");
    link.href = item.url;
    link.rel = "noreferrer";
    link.title = item.url;
    link.onclick = () => record(item.id);
    link.onauxclick = (e) => {
      if (e.button === 1) record(item.id);
    };
    const site = document.createElement("span");
    const host = LibraryTools.domainOf(item.url);
    site.className = "site";
    site.ariaHidden = "true";
    site.style.setProperty(
      "--hue",
      String([...host].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 0)),
    );
    site.textContent = host
      .replace(/^www\./, "")
      .slice(0, 1)
      .toUpperCase();
    const meta = document.createElement("span");
    meta.className = "meta";
    const title = document.createElement("b");
    title.textContent = item.title || host;
    const hint = document.createElement("small");
    hint.textContent = [host, item.folder].filter(Boolean).join(" · ");
    meta.append(title, hint);
    const arrow = document.createElement("span");
    arrow.className = "arrow";
    arrow.ariaHidden = "true";
    arrow.textContent = "↗";
    link.append(site, meta, arrow);
    return link;
  }
  function render() {
    const query = input.value.trim();
    for (const id of groups)
      $(id).setAttribute("aria-pressed", String(!query && active === id));
    if (!syncedAt) return;
    const items = rows.filter((item) =>
      LibraryTools.matches(
        item,
        query
          ? { query }
          : { group: active, pinned: active === "pinned", visits },
      ),
    );
    if (!query && active === "visited")
      items.sort((a, b) => visits[b.id].time - visits[a.id].time);
    $("links").replaceChildren(...items.slice(0, limit).map(row));
    $("more").hidden = items.length <= limit;
    $("empty").hidden = items.length > 0;
    $("empty").textContent = query
      ? tr(
          "没有匹配的书签，试试其他关键词。",
          "No results. Try another search.",
        )
      : {
          pinned: tr(
            "在完整书签库中置顶常用网页，或直接搜索全部书签。",
            "Pin pages in the library or search all bookmarks.",
          ),
          later: tr("没有待读的书签。", "Your reading list is empty."),
          visited: tr(
            "从这里或书签库打开的网页会显示在此处。",
            "Pages opened here or in the library appear here.",
          ),
        }[active];
  }
  function showCache(cache) {
    if (
      cache?.scope !== scope ||
      !cache.model ||
      !cache.syncedAt ||
      cache.syncedAt <= syncedAt
    )
      return;
    rows = Bookmarks.normalizeModel(cache.model).bookmarks.filter(
      (item) => !item.deleted && LibraryTools.domainOf(item.url),
    );
    syncedAt = cache.syncedAt;
    status.textContent =
      tr("上次同步 ", "Last sync ") + new Date(syncedAt).toLocaleString();
    $("refresh").hidden = true;
    render();
  }
  for (const id of groups)
    $(id).onclick = () => {
      input.value = "";
      active = id;
      limit = 12;
      render();
    };
  input.oninput = () => {
    limit = 12;
    render();
  };
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") $("links").querySelector("a")?.click();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      $("links").querySelector("a")?.focus();
    }
  };
  $("more").onclick = () => {
    const next = limit;
    limit += 24;
    render();
    $("links").children[next]?.focus();
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      (area === "sync" && (changes.instanceUrl || changes.bookmarkPath)) ||
      (area === "local" && (changes.davUsername || changes.davPassword))
    ) {
      $("links").replaceChildren();
      location.reload();
    } else if (area === "local" && changes.bookmarksCache)
      showCache(changes.bookmarksCache.newValue);
  });
  window.addEventListener("storage", (e) => {
    if (e.key === visitKey) {
      visits = readVisits();
      render();
    }
  });
  const cached = async () =>
    (await chrome.storage.local.get(["bookmarksCache"])).bookmarksCache;
  async function sync(force = false) {
    $("refresh").hidden = true;
    // Serialize cold loads across simultaneously opened tabs, then check freshness again.
    await navigator.locks.request("davflare.start." + scope, async () => {
      const cache = await cached();
      showCache(cache);
      if (await client.pendingWrite()) {
        status.textContent = tr(
          "待同步，请打开完整书签库",
          "Pending changes. Open the full library.",
        );
        return;
      }
      if (!force && syncedAt && Date.now() - syncedAt < 60000) return;
      const startedAt = syncedAt;
      const result = await client.getBookmarks(
        cache?.scope === scope && cache.model && cache.syncedAt
          ? { ifNoneMatch: cache.etag, pair: cache.pair }
          : {},
      );
      if (syncedAt > startedAt) return;
      if (!result.ok) {
        status.textContent = syncedAt
          ? tr("同步失败 · 缓存于 ", "Sync failed · Cached ") +
            new Date(syncedAt).toLocaleString()
          : tr("暂时无法读取书签", "Cannot load bookmarks");
        $("refresh").hidden = false;
        return;
      }
      const latest = await cached();
      if (latest?.scope === scope && latest.syncedAt > startedAt) {
        showCache(latest);
        return;
      }
      const model = result.notModified
        ? cache.model
        : Bookmarks.parseRemoteLibrary(result);
      const next = {
        scope,
        model,
        syncedAt: Date.now(),
        etag: result.etag, pair: result.pair,
        bytes: result.notModified
          ? cache.bytes
          : (result.html || "").length + (result.jsonText || "").length,
      };
      showCache(next);
      try {
        await chrome.storage.local.set({ bookmarksCache: next });
      } catch {
        status.textContent = tr(
          "已加载 · 本机缓存空间不足",
          "Loaded · Local cache full",
        );
      }
    });
  }
  $("refresh").onclick = () => sync(true);
  showCache(await cached());
  await sync();
})().catch(() => {
  document.getElementById("sync").textContent = navigator.language.startsWith(
    "zh",
  )
    ? "读取失败，请刷新重试"
    : "Could not load. Reload to retry.";
});
