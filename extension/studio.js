"use strict";
// Library-specific UI. Bookmarks continues to own the on-disk model.
var Studio = (() => {
  const tr = (zh, en) => (lang === "zh" ? zh : (globalThis.DavflareI18n?.text ?? String)(en));
  const groups = {
    "": ["全部分类", "All bookmarks"],
    covers: ["有封面", "With covers"],
    notes: ["有笔记", "With notes"],
    recent: ["最近 7 天添加", "Added this week"],
    visited: ["最近访问", "Recently opened"],
    frequent: ["经常访问", "Most opened"],
    later: ["稍后阅读", "Read later"],
    read: ["已读", "Read"],
    archive: ["已归档", "Archived"],
    unfiled: ["未分类", "Unfiled"],
    untagged: ["无标签", "No tags"],
    untitled: ["缺少标题", "Missing titles"],
    stale: ["90 天未打开", "Not opened in 90 days"],
  };
  let tags = [],
    pinned = false,
    group = "",
    limit = 120,
    signature = "",
    drag = "",
    prefs = {},
    visits = {},
    prefKey = "",
    rulesKey = "";
  const partial = () =>
    tr(
      "已写入 HTML，标签和备注同步失败，请重试。",
      "HTML saved. Retry syncing tags and notes.",
    );
  const button = (label, fn, cls = "ghost") => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = cls;
    el.textContent = label;
    el.onclick = fn;
    return el;
  };
  function savePrefs() {
    if (prefKey) localStorage.setItem(prefKey, JSON.stringify(prefs));
    document.body.dataset.density = prefs.density || "";
    document.body.dataset.accent = prefs.accent || "";
    document.body.dataset.canvas = prefs.canvas || "";
  }
  function keepFilters() {
    if (state.filter.kind === "tag" && !tags.includes(state.filter.value))
      tags.push(state.filter.value);
    if (state.filter.kind === "pinned") pinned = true;
  }
  const tagged = (name) =>
    tags.includes(name) ||
    (state.filter.kind === "tag" && state.filter.value === name);
  function reset() {
    tags = [];
    pinned = false;
    group = "";
    $("collection").value = "";
    limit = 120;
  }
  function apply(next) {
    if (next.kind === "all") {
      reset();
      state.filter = next;
      return;
    }
    if (next.kind === "folder") {
      keepFilters();
      state.filter = next;
      return;
    }
    keepFilters();
    if (state.filter.kind !== "folder")
      state.filter = { kind: "all", value: "" };
    if (next.kind === "tag") {
      tags = tags.includes(next.value)
        ? tags.filter((x) => x !== next.value)
        : [...tags, next.value];
    } else if (next.kind === "pinned") pinned = !pinned;
    // Preserve single-filter presets and the existing sidebar active state.
    if (state.filter.kind === "all") {
      if (tags.length === 1) state.filter = { kind: "tag", value: tags.pop() };
      else if (pinned) {
        state.filter = { kind: "pinned", value: "" };
        pinned = false;
      }
    }
  }
  function summary() {
    return [
      group ? tr(...groups[group]) : "",
      ...tags.map((x) => "#" + x),
      pinned ? t.navPinned : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function filter(items) {
    const opts = {
      query: state.query,
      group,
      visits,
      tags,
      pinned,
      now: Date.now(),
    };
    const result = items.filter(LibraryTools.createMatcher(opts, PINYIN, BookmarksView));
    const metric =
      group === "visited" ? "time" : group === "frequent" ? "count" : "";
    if (metric)
      result.sort((a, b) => visits[b.id][metric] - visits[a.id][metric]);
    if (group === "recent") result.sort((a, b) => b.added - a.added);
    return result;
  }
  function tagChip(el, name) {
    const color = prefs.colors?.[name];
    if (typeof color === "string")
      el.style.borderInlineStart = "3px solid " + color;
    el.onclick = () => applyLibraryFilter({ kind: "tag", value: name });
    if (el.tagName !== "BUTTON") {
      el.role = "button";
      el.tabIndex = 0;
      el.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          el.click();
        }
      };
    }
  }
  function page(items) {
    const key = JSON.stringify([
      state.filter,
      state.query,
      state.since,
      state.sort,
      group,
      tags,
      pinned,
    ]);
    if (key !== signature) {
      limit = 120;
      signature = key;
    }
    const virtual = state.view === "list" && items.length > 120;
    $("nextItems").hidden = virtual || items.length <= limit;
    $("nextItems").textContent =
      tr("显示更多", "Show more") +
      " · " +
      Math.min(limit, items.length) +
      " / " +
      items.length;
    $("resultCount").textContent = String(items.length);
    $("laterCount").textContent = String(
      LibraryActions.summary(state.model, Bookmarks, BookmarksView).later,
    );
    $("navLater").classList.toggle(
      "active",
      appState.view === "bookmarks" && group === "later",
    );
    $("navLater").setAttribute("aria-pressed", String(group === "later"));
    $("studioName").textContent =
      state.filter.kind === "folder"
        ? folderLabel(state.filter.value)
        : group
          ? tr(...groups[group])
          : tr("书签库", "Bookmarks");
    $("studioName").title = $("studioName").textContent;
    $("navPinned").classList.toggle(
      "active",
      appState.view === "bookmarks" &&
        (pinned || state.filter.kind === "pinned"),
    );
    $("navAll").classList.toggle(
      "active",
      appState.view === "bookmarks" &&
        state.filter.kind === "all" &&
        !summary(),
    );
    const top = BookmarksView.tagList(state.model)
      .slice(0, 7)
      .map((x) => x.name);
    if (state.filter.kind === "tag") top.unshift(state.filter.value);
    for (const node of document.querySelectorAll(".tagCloudItem")) {
      const chip = node.querySelector(".tagChip");
      if (chip && prefs.colors?.[chip.textContent])
        chip.style.borderInlineStart =
          "3px solid " + prefs.colors[chip.textContent];
    }
    $("quickTags").replaceChildren(
      ...[...new Set([...tags, ...top])].map((name) => {
        const el = button("# " + name, null, "studioTag");
        tagChip(el, name);
        el.setAttribute("aria-pressed", String(tagged(name)));
        return el;
      }),
    );
    return virtual ? items : items.slice(0, limit);
  }
  function visual(link, item) {
    const gallery = state.view === "gallery";
    if (!gallery && !item.cover) return;
    const media = document.createElement("div");
    media.className = "previewArt";
    media.setAttribute("aria-hidden", "true");
    media.style.setProperty("--site-hue", BookmarksView.siteHue(item.url));
    if (item.cover) {
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.className = "localCover";
      img.onerror = () => {
        if (gallery) media.replaceChildren(faviconNode(item));
        else media.remove();
      };
      img.src = item.cover;
      media.append(img);
    } else if (item.note) {
      media.removeAttribute("aria-hidden");
      const quote = document.createElement("span");
      quote.textContent = item.note;
      media.append(quote);
    } else {
      media.append(faviconNode(item));
    }
    link.prepend(media);
  }
  function decorate(node, item) {
    node.dataset.bookmarkId = item.id;

    if (item.reading) node.dataset.reading = tr(...groups[item.reading]);
    if (visits[item.id])
      node.title =
        tr("本机打开次数", "Local opens") + " · " + visits[item.id].count;
    function visit(e) {
      if (
        !e.target.closest("a,.cardAct.open") ||
        (e.type === "auxclick" && e.button !== 1)
      )
        return;
      visits[item.id] = {
        time: Date.now(),
        count: (visits[item.id]?.count || 0) + 1,
      };
      if (prefKey)
        localStorage.setItem(prefKey + ".visits", JSON.stringify(visits));
    }
    node.addEventListener("click", visit);
    node.addEventListener("auxclick", visit);
  }
  const paths = {
    gallery:
      "M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M17 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
    clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
    drive: "M3 17a4 4 0 0 1 2-7.5A7 7 0 0 1 18 9a4.5 4.5 0 0 1 0 9H5Z",
    workspace: "M3 5h18v15H3zM3 10h18M9 10v10",
    tabs: "M3 6h13v12H3zM19 8v8M22 10v4",
    health: "M2 12h5l3-8 4 16 3-8h5",
    folder: "M3 6V4h7l2 3h9v13H3Z",
    library: "M4 4v16M9 4v16M14 5l6 15",
    plus: "M12 5v14M5 12h14",
    spark: "M10 4q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9ZM19 2v6M16 5h6",
    settings:
      "M9 3h6l1 3 3 1 2 4-2 2 1 4-4 3-3-1-3 2-4-2v-3l-3-2v-4l3-2V5zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
    refresh: "M20 10a8 8 0 1 0-1 6M20 4v6h-6",
    filter:
      "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
    more: "M5 12h.1M12 12h.1M19 12h.1",
    bookmark: "M6 3h12v18l-6-4-6 4z",
    copies: "M9 9h11v12H9zM5 15H3V3h11v2",
    open: "M14 4h6v6M20 4 9 15M10 5H4v15h15v-6",
    snap: "M3 7h5l2-3h4l2 3h5v13H3z M16 13a4 4 0 1 0-8 0a4 4 0 1 0 8 0",
    pin: "M6 3h12M9 3v6l-4 5h14l-4-5V3M12 14v7",
    edit: "M4 16 16 4l4 4L8 20H4zM13 7l4 4",
    del: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
    tiles: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    grid: "M3 3h7v11H3zM14 3h7v6h-7zM3 18h7v3H3zM14 13h7v8h-7z",
    list: "M4 5h16M4 12h16M4 19h16",
  };
  function glyph(k) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", paths[k]);
    svg.append(path);
    svg.classList.add("studioIcon");
    return svg;
  }
  function icon(el, k) {
    el.replaceChildren(glyph(k));
  }
  function finishItems() {
    const root = state.view === "list" ? $("rows") : $("cards");
    for (const el of root.querySelectorAll(
      ".pin,.edit,.del,.cardAct.open,.cardAct.snap",
    )) {
      const key = ["pin", "edit", "del", "open", "snap"].find((k) =>
        el.classList.contains(k),
      );
      if (key && el.children.length === 0) icon(el, key);
    }
    for (const node of root.querySelectorAll("[data-reading]")) {
      const host = node.querySelector(".cardTags,.rowChips");
      if (host) {
        const badge = document.createElement("span");
        badge.className = "chip reading";
        badge.textContent = node.dataset.reading;
        host.prepend(badge);
      }
    }
    const words = state.query
      .trim()
      .split(/\s+/)
      .filter((w) => w && !w.startsWith("site:"))
      .slice(0, 12);
    if (words.length) {
      const pattern = new RegExp(
        "(" +
          words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") +
          ")",
        "ig",
      );
      for (const el of root.querySelectorAll(
        "h3,.domain,.note,.rowTitle,.rowNote,.rowDomain,.cardTags .tag,.rowChips .tag",
      )) {
        const pieces = el.textContent.split(pattern);
        if (pieces.length > 1)
          el.replaceChildren(
            ...pieces.map((text, i) => {
              if (!(i % 2)) return text;
              const mark = document.createElement("mark");
              mark.textContent = text;
              return mark;
            }),
          );
      }
    }
  }
  function sortTree(node) {
    const pos = new Map((prefs.order || []).map((s, i) => [s, i]));
    function sort(n) {
      n.children.sort(
        (a, b) => (pos.get(a.path) ?? Infinity) - (pos.get(b.path) ?? Infinity),
      );
      n.children.forEach(sort);
    }
    sort(node);
  }
  function folder(wrap, node) {
    if (!node.path) return;
    wrap.dataset.folder = node.path;
    wrap.draggable = true;
    wrap.ondragstart = (e) => {
      drag = node.path;
      e.dataTransfer.setData("text/plain", drag);
    };
    wrap.ondragend = () => {
      drag = "";
    };
    wrap.ondragover = (e) => {
      if (drag) e.preventDefault();
    };
    wrap.ondrop = (e) => {
      if (!drag || drag === node.path) return;
      e.preventDefault();
      const parent = (s) => s.split("/").slice(0, -1).join("/");
      if (parent(drag) !== parent(node.path)) {
        flashStatus(
          tr(
            "跨层移动请使用重命名，输入完整路径",
            "Use Rename with a full path to change level",
          ),
        );
        return;
      }
      const order = [...document.querySelectorAll("[data-folder]")]
        .map((x) => x.dataset.folder)
        .filter((x) => x !== drag);
      order.splice(
        order.indexOf(node.path) +
          (e.clientY > wrap.getBoundingClientRect().top + wrap.offsetHeight / 2
            ? 1
            : 0),
        0,
        drag,
      );
      prefs.order = order;
      drag = "";
      savePrefs();
      renderNav();
    };
  }
  function commit(next, message, options) {
    return LibraryActions.commit(
      { state, persist, showBanner, clearSelection, renderAll, showUndoToast, tr, t },
      next, message, options,
    );
  }
  function mergeButton(host, g) {
    host.append(
      button(tr("合并标签和备注", "Merge tags and notes"), async () => {
        const keep = appState.dupKeep[g.key];
        let merged;
        try {
          merged = LibraryTools.merge(state.model, g.items.map(i => i.id), keep, Bookmarks);
        } catch (err) {
          return showBanner(err instanceof RangeError ? t.mergeOverflow : t.errConflict);
        }
        const before = state.model;
        const after = merged.bookmarks.find(item => item.id === keep);
        const preview = [
          tr("保留书签 · ", "Keep · ") + (after.title || after.url),
          tr("合并后的标签 · ", "Merged tags · ") + (after.tags.join(", ") || "—"),
          tr("合并后的备注", "Merged note") + "\n" + (after.note || "—"),
          tr("其余副本将移至回收站，关联的实时分享将隐藏这些副本。", "Other copies move to trash and disappear from live shares."),
        ].join("\n\n");
        confirmThen(preview, async () => {
          if (state.model !== before || state.readOnly || state.pending) return showBanner(t.errConflict);
          await commit(merged,tr("已合并，副本移至回收站", "Merged and moved copies to trash"));
        });
        $("confirmOk").textContent = tr("确认合并", "Merge");
        $("confirmDialog").addEventListener("close", () => {
          $("confirmOk").textContent = t.deleteLabel;
        }, { once:true });
      }),
    );
  }
  async function bulk(mode) {
    const ids = new Set(selectedExistingIds());
    const urls = [
      ...new Set(
        liveBookmarks()
          .filter((b) => ids.has(b.id) && Bookmarks.isWebUrl(b.url))
          .map((b) => b.url),
      ),
    ];
    if (!urls.length) return;
    try {
      if (mode === "copy") {
        await navigator.clipboard.writeText(urls.join("\n"));
        flashStatus(tr("已复制链接", "Links copied"));
        return;
      }
      if (
        urls.length > 10 &&
        !confirm(tr("打开标签页数量", "Open tabs") + " · " + urls.length + "?")
      )
        return;
      if (globalThis.driveLibrary) {
        for (const url of urls) window.open(url, "_blank", "noopener,noreferrer");
        return;
      }
      const tabs = [];
      for (const url of urls)
        tabs.push((await chrome.tabs.create({ url, active: false })).id);
      if (mode === "group") {
        const groupId = await chrome.tabs.group({ tabIds: tabs });
        await chrome.tabGroups.update(groupId, {
          title: state.query || tr("书签", "Bookmarks"),
        });
      }
    } catch (err) {
      showBanner(err.message);
    }
  }
  function selectGroup(value) {
    group = value;
    $("collection").value = value;
    clearSelection();
    if (appState.view !== "bookmarks") switchView("bookmarks");
    renderAll();
  }
  function init(relabel = false) {
    // Keep current filters and editor selections. Only installation registers
    // the online handler, flushes pending writes or loads the storage scope.
    const options = ["collection", "reading", "addReading", "navStyle", "navOrder"];
    const values = options.map(id => $(id).value);
    for (const id of options) $(id).replaceChildren();
    $("studioName").textContent = tr("书签库", "Bookmarks");
    $("createBtn").replaceChildren(glyph("plus"), t.add);
    $("collectionTitle").textContent = tr("我的收藏", "Collections");
    $("laterText").textContent = tr("稍后阅读", "Read later");
    $("navLater").onclick = () => {
      resetFilters();
      selectGroup("later");
    };
    $("navHealth").textContent = tr("书签体检", "Library health");
    $("navHealth").onclick = () => StudioTools.health(visits);
    $("intelligence").replaceChildren(glyph("spark"), "AI");
    $("intelligence").title = $("intelligence").ariaLabel = tr(
      "语义搜索与智能分类",
      "Semantic search and classification",
    );
    $("intelligence").onclick = () => AssistantDialog.open();
    $("createBtn").onclick = openAddDialog;
    $("toolsBtn").replaceChildren(glyph("settings"), tr("整理与偏好", "Tools"));
    $("toolsBtn").onclick = () =>
      StudioTools.open(prefs, savePrefs, commit, rulesKey);
    $("toolsClose").onclick = () => $("studioDialog").close();
    $("toolsClose").ariaLabel = tr("关闭", "Close");
    for (const [id, key] of [
      ["switchBookmarks", "library"],
      ["switchDrive", "drive"],
      ["switchWorkspaces", "workspace"],
      ["switchTabRules", "tabs"],
      ["switchSettings", "settings"],
      ["navHealth", "health"],
      ["navLater", "clock"],
      ["navAll", "bookmark"],
      ["navPinned", "pin"],
      ["navDuplicates", "copies"],
      ["navTrash", "del"],
    ])
      {
        $(id).querySelector(":scope > svg")?.remove();
        $(id).prepend(glyph(key));
      }
    if (!relabel) $("search").before(glyph("search"));
    $("search").ariaLabel = tr("搜索书签", "Search bookmarks");
    document.querySelector(".topbar")?.setAttribute("aria-label", tr("筛选与排序", "Filters"));
    document.querySelector(".viewToggle")?.setAttribute("aria-label", tr("导航样式", "Layout"));
    for (const [id, key] of [
      ["libRefresh", "refresh"],
      ["libraryMenu", "more"],
    ]) {
      const el = $(id);
      el.ariaLabel = el.title = el.textContent;
      icon(el, key);
    }
    $("refine").replaceChildren(glyph("filter"), tr("筛选与排序", "Filters"));
    for (const id of ["refine", "toolsBtn", "createBtn"])
      $(id).title = $(id).ariaLabel = $(id).textContent;
    $("refine").onclick = () => {
      const row = $("refineRow");
      row.hidden = !row.hidden;
      $("refine").setAttribute("aria-expanded", String(!row.hidden));
    };
    $("collection").ariaLabel = tr("智能分类", "Collection");
    for (const [key, label] of Object.entries(groups))
      $("collection").add(new Option(tr(...label), key));
    $("collection").onchange = (e) => selectGroup(e.target.value);
    $("readingLabel").textContent = tr("阅读状态", "Reading status");
    $("detailFolderLabel").textContent = tr("文件夹", "Folder");
    for (const key of ["", "later", "read", "archive"])
      $("reading").add(
        new Option(key ? tr(...groups[key]) : tr("未设置", "None"), key),
      );
    $("addReading").replaceChildren(...Array.from($("reading").options, option => option.cloneNode(true)));
    $("addReadingLabel").textContent = $("readingLabel").textContent;
    $("addFolderLabel").textContent = $("detailFolderLabel").textContent;
    $("addTagsLabel").textContent = t.tagInputLabel;
    $("addNoteLabel").textContent = t.noteInputLabel;
    $("viewGallery").onclick = () => setView("gallery");
    $("viewTiles").onclick = () => setView("tiles");
    for (const [id, key, title] of [
      ["viewTiles", "tiles", tr("整齐网格", "Grid")],
      ["viewGrid", "grid", tr("瀑布流", "Masonry")],
      ["viewList", "list", tr("列表", "List")],
      ["viewGallery", "gallery", tr("画廊", "Gallery")],
    ]) {
      const el = $(id);
      el.title = el.ariaLabel = title;
      icon(el, key);
    }
    for (const [key, label] of [
      ["copy", tr("复制链接", "Copy")],
      ["open", tr("打开", "Open")],
      ["group", tr("创建标签组", "Group tabs")],
    ]) {
      $(key + "Links").textContent = label;
      $(key + "Links").onclick = () => bulk(key);
    }
    $("nextItems").onclick = () => {
      limit += 120;
      renderItems();
    };
    $("search").placeholder = tr(
      "搜索书签、拼音或 site:域名",
      "Search bookmarks or site:domain",
    );
    $("navStyleLabel").textContent = tr("导航样式", "Layout");
    $("navOrderLabel").textContent = tr("链接排序", "Sort links");
    [
      ["list", tr("列表", "List")],
      ["tiles", tr("图标网格", "Icon grid")],
      ["compact", tr("紧凑", "Compact")],
    ].forEach(([k, label]) => $("navStyle").add(new Option(label, k)));
    [
      ["", tr("保持顺序", "Original")],
      ["title", tr("按标题", "Title")],
      ["domain", tr("按域名", "Domain")],
    ].forEach(([k, label]) => $("navOrder").add(new Option(label, k)));
    if (relabel) {
      options.forEach((id, i) => { $(id).value = values[i]; });
      return;
    }
    const sync = () =>
      !globalThis.driveLibrary && chrome.runtime.sendMessage({ type: "flush-bookmarks" }).catch(() => {});
    window.addEventListener("online", sync);
    if (navigator.onLine) sync();
    loadConfig().then((cfg) => {
      if (!prefKey) setScope(LibraryTools.scope(cfg));
    });
    if (location.search.includes("focus=1"))
      setTimeout(() => $("search").focus(), 0);
  }
  function setScope(scope) {
    prefKey = "studio." + scope;
    rulesKey = prefKey + ".rules";
    prefs = {};
    visits = {};
    try {
      prefs = JSON.parse(localStorage.getItem(prefKey) || "{}");
      visits = JSON.parse(localStorage.getItem(prefKey + ".visits") || "{}");
      savePrefs();
    } catch {}
  }
  function navGroups(groups) {
    const key = $("navOrder").value;
    const text = (link) =>
      key === "domain" ? BookmarksView.domainOf(link.href) : link.title;
    return key
      ? groups.map((g) => ({
          ...g,
          links: g.links.slice().sort((a, b) => text(a).localeCompare(text(b))),
        }))
      : groups;
  }
  return {
    setScope,
    glyph,
    selectGroup,
    navGroups,
    partialCache: () => tr("本地缓存空间不足", "Local cache full"),
    init,
    page,
    finishItems,
    apply,
    keepFilters,
    reset,
    summary,
    tagged,
    active: () => !!summary(),
    filter,
    visual,
    decorate,
    tagChip,
    sortTree,
    folder,
    folderIcon: (path) =>
      typeof prefs.icons?.[path] === "string" ? prefs.icons[path] + " " : "",
    mergeButton,
    commit,
    partial,
  };
})();
