"use strict";
(async () => {
  const term = document.getElementById("term"),
    results = document.getElementById("results"),
    zh = navigator.language.startsWith("zh");
  DavflareTheme.subscribe(
    (_, mode) => (document.documentElement.dataset.theme = mode),
  );
  term.placeholder = zh
    ? "搜索书签 · 回车打开"
    : "Search bookmarks · Enter to open";
  document.getElementById("library").textContent = zh
    ? "打开书签库"
    : "Library";
  document.getElementById("library").onclick = () =>
    chrome.tabs.create({
      url: chrome.runtime.getURL(
        "bookmarks.html?view=bookmarks&q=" + encodeURIComponent(term.value),
      ),
    });
  const cfg = mergeSettings(
    await chrome.storage.sync.get(["instanceUrl", "bookmarkPath"]),
  );
  const { bookmarksCache: cache } = await chrome.storage.local.get(["bookmarksCache"]);
  const {davUsername} = await libraryCredentials(cfg.instanceUrl);
  const items =
    cache?.scope ===
    LibraryTools.scope({
      instanceUrl: cfg.instanceUrl,
      basePath: cfg.bookmarkPath,
      username: davUsername || "",
    })
      ? cache.model.bookmarks
      : [];
  function render() {
    results.replaceChildren();
    const opts = { query: term.value };
    for (const item of items) {
      if (
        item.deleted ||
        !Bookmarks.isWebUrl(item.url) ||
        !LibraryTools.matches(
          item,
          opts,
          PinyinIndex.defaultTools,
          BookmarksView,
        )
      )
        continue;
      const link = document.createElement("a");
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = item.title || item.url;
      const sub = document.createElement("small");
      sub.textContent = [
        BookmarksView.domainOf(item.url),
        item.folder,
        ...item.tags,
      ]
        .filter(Boolean)
        .join(" · ");
      link.append(sub);
      results.append(link);
      if (results.children.length === 16) break;
    }
    if (!results.children.length)
      results.textContent = zh
        ? "没有缓存结果，请打开书签库同步。"
        : "No cached matches. Open library to sync.";
  }
  term.oninput = render;
  render();
  document.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape" && !term.value) window.close();
    if (e.key === "Enter" && e.target === term)
      results.firstElementChild?.click();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const active = document.activeElement;
      (e.key === "ArrowDown"
        ? active === term
          ? results.firstElementChild
          : active.nextElementSibling
        : active.previousElementSibling || term
      )?.focus();
    }
  };
})();
