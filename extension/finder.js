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
    : (globalThis.DavflareI18n?.text ?? String)("Search bookmarks · Enter to open");
  document.getElementById("library").textContent = zh
    ? "打开书签库"
    : (globalThis.DavflareI18n?.text ?? String)("Library");
  document.getElementById("library").onclick = () =>
    chrome.tabs.create({
      url: chrome.runtime.getURL(
        "bookmarks.html?view=bookmarks&q=" + encodeURIComponent(term.value),
      ),
    });
  const preview = await globalThis.DavflarePreview?.finder();
  const i18n = globalThis.DavflareI18n;
  if (i18n && !preview) {
    const relabel = () => {
      document.documentElement.lang = i18n.locales[i18n.language()].tag;
      term.placeholder = term.ariaLabel = i18n.text("Search bookmarks · Enter to open");
      document.getElementById("library").textContent = i18n.text("Library");
      term.oninput?.();
    };
    await i18n.ready;
    i18n.subscribe(relabel);
    relabel();
  }
  const cfg = await readLibraryConfig();
  const cache = cfg.instanceUrl === DavflareLocal.url
    ? await DavflareLocal.readCache()
    : await DavflareReplica.readCache(cfg);
  const items = cache?.scope === LibraryTools.scope(cfg) ? cache.model.bookmarks : [];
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
      results.textContent = preview?.empty ?? i18n?.text("No matches. Open the library to check.") ?? (zh
        ? "未找到匹配项，请打开书签库查看。"
        : (globalThis.DavflareI18n?.text ?? String)("No matches. Open the library to check."));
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
