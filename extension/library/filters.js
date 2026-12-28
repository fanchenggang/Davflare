"use strict";

const { loadPresets, loadFavorites, renderFavoritesNav, ensurePinnedFavoriteStar, makeFavoriteStar, refreshStoragePanel, renderPresetSelect, applyPreset, openPresetDialog, submitPreset, deleteActivePreset } = (() => {
  /* ---------- filter presets (#63 P2) ---------- */

  const preferences = librarySettings().then(settings =>
    globalThis.driveLibrary ? driveLibrary.preferences :
    settings.instanceUrl === DavflareLocal.url ? chrome.storage.local : chrome.storage.sync);
  var PRESETS_KEY = "bookmarkPresets";
  var FAVORITES_KEY = "bookmarkFavorites";

  function sinceLabel(kind) {
    var labels = {
      all: t.sinceAll,
      today: t.sinceToday,
      week: t.sinceWeek,
      month: t.sinceMonth,
      year: t.sinceYear,
    };
    return labels[kind] || t.sinceAll;
  }

  async function loadPresets() {
    try {
      var stored = await (await preferences).get([PRESETS_KEY]);
      appState.presets = BookmarksView.normalizePresets(stored && stored[PRESETS_KEY]);
    } catch (err) {
      appState.presets = [];
    }
    renderPresetSelect();
  }


  async function savePresets() {
    var payload = {};
    payload[PRESETS_KEY] = appState.presets;
    await (await preferences).set(payload);
  }

  /* ---------- sidebar favorites (phase 3) ---------- */

  async function loadFavorites() {
    try {
      var stored = await (await preferences).get([FAVORITES_KEY]);
      appState.favorites = BookmarksView.normalizeFavorites(
        stored && stored[FAVORITES_KEY]
      );
    } catch (err) {
      appState.favorites = [];
    }
  }

  async function saveFavorites() {
    var payload = {};
    payload[FAVORITES_KEY] = appState.favorites;
    try {
      await (await preferences).set(payload);
    } catch (err) {
      /* ignore quota */
    }
  }

  function favoriteEntry(kind, value) {
    return { kind: kind, value: kind === "pinned" ? "" : value || "" };
  }

  function favLabel(entry) {
    if (!entry) return "";
    if (entry.kind === "pinned") return t.favKindPinned;
    if (entry.kind === "tag") return entry.value;
    return folderLabel(entry.value || "");
  }

  function favKindPrefix(entry) {
    if (!entry) return "";
    if (entry.kind === "tag") return t.favKindTag;
    if (entry.kind === "pinned") return t.favKindPinned;
    return t.favKindFolder;
  }

  function applyFavorite(entry) {
    Studio.reset();clearSelection();
    if (!entry) return;
    if (entry.kind === "pinned") {
      state.filter = { kind: "pinned", value: "" };
    } else if (entry.kind === "tag") {
      state.filter = { kind: "tag", value: entry.value };
    } else {
      state.filter = { kind: "folder", value: entry.value || "" };
    }
    renderAll();
  }

  async function toggleFavoriteEntry(kind, value) {
    appState.favorites = BookmarksView.toggleFavorite(
      appState.favorites,
      favoriteEntry(kind, value)
    );
    await saveFavorites();
    renderNav();
  }

  function renderFavoritesNav() {
    var title = $("favoritesTitle");
    var host = $("favoritesNav");
    if (!title || !host) return;
    title.textContent = t.favoritesTitle;
    host.textContent = "";
    var list = BookmarksView.normalizeFavorites(appState.favorites);
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "navEmptyFav";
      empty.textContent = t.favoritesEmpty;
      host.appendChild(empty);
      return;
    }
    for (var i = 0; i < list.length; i++) {
      (function (entry) {
        var wrap = document.createElement("div");
        wrap.className = "favItemWrap";
        var active =
          (entry.kind === "pinned" && state.filter.kind === "pinned") ||
          (entry.kind === "folder" &&
            state.filter.kind === "folder" &&
            state.filter.value === (entry.value || "")) ||
          (entry.kind === "tag" &&
            state.filter.kind === "tag" &&
            state.filter.value === entry.value);
        var btn = navButton(favLabel(entry), null, active, function () {
          applyFavorite(entry);
        });
        var kind = document.createElement("span");
        kind.className = "favKind";
        kind.textContent = favKindPrefix(entry) + " · ";
        if (btn.firstChild) btn.insertBefore(kind, btn.firstChild);
        else btn.appendChild(kind);
        wrap.appendChild(btn);
        var rm = document.createElement("button");
        rm.type = "button";
        rm.className = "favRemove";
        rm.title = t.favRemove;
        rm.setAttribute("aria-label", t.favRemove);
        rm.textContent = "×";
        rm.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          toggleFavoriteEntry(entry.kind, entry.value);
        });
        wrap.appendChild(rm);
        host.appendChild(wrap);
      })(list[i]);
    }
  }


  function ensurePinnedFavoriteStar() {
    var pinned = $("navPinned");
    if (!pinned) return;
    var wrap = pinned.closest
      ? pinned.closest(".navItemWrap")
      : null;
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "navItemWrap hasStar pinnedWrap";
      pinned.parentNode.insertBefore(wrap, pinned);
      wrap.appendChild(pinned);
    } else {
      wrap.classList.add("hasStar");
    }
    var existing = wrap.querySelector(".navFolderStar, .navTagStar");
    if (existing) existing.remove();
    wrap.appendChild(makeFavoriteStar("pinned", ""));
  }

  function makeFavoriteStar(kind, value) {
    var star = document.createElement("button");
    star.type = "button";
    star.className = kind === "tag" ? "navTagStar" : "navFolderStar";
    var on = BookmarksView.isFavorite(appState.favorites, favoriteEntry(kind, value));
    star.setAttribute("aria-pressed", on ? "true" : "false");
    star.title = on ? t.favRemove : t.favAdd;
    star.setAttribute("aria-label", on ? t.favRemove : t.favAdd);
    star.textContent = on ? "★" : "☆";
    star.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleFavoriteEntry(kind, value);
    });
    return star;
  }

  /* ---------- storage visibility (phase 3) ---------- */

  function utf8Bytes(text) {
    try {
      if (typeof TextEncoder !== "undefined") {
        return new TextEncoder().encode(String(text || "")).length;
      }
    } catch (err) {
      /* fall through */
    }
    return String(text || "").length;
  }

  async function measureLibraryStorage() {
    var made = await makeClient();
    if (!made.cfg.instanceUrl) {
      return { error: "needConfig", summary: null };
    }
    var client = made.client;
    var path = "";
    try {
      path = (client.paths && client.paths.dir) || "";
    } catch (err) {
      path = "";
    }
    var bookmarks = 0;
    var workspaces = 0;
    var tabRules = 0;
    var snapshotsIndex = 0;
    var snapshotsHtml = 0;
    var failed = false;

    // Bookmarks: prefer in-memory encode (matches what we would PUT), else GET.
    try {
      bookmarks = computeBytes();
    } catch (err2) {
      bookmarks = state.bytes || 0;
    }

    async function sizeOf(fileName) {
      var res = await client.getFile(fileName);
      if (!res.ok) {
        failed = true;
        return 0;
      }
      if (res.missing) return 0;
      return utf8Bytes(res.text || "");
    }

    if (made.cfg.instanceUrl === DavflareLocal.url) bookmarks = await sizeOf("bookmarks.json");
    workspaces = await sizeOf(WS_FILE);
    tabRules = await sizeOf(RULES_FILE);

    var snapRes = await client.getFile(SNAP_FILE);
    if (!snapRes.ok) {
      failed = true;
    } else if (!snapRes.missing) {
      snapshotsIndex = utf8Bytes(snapRes.text || "");
      var parsed = null;
      try {
        parsed = JSON.parse(snapRes.text || "null");
      } catch (err3) {
        parsed = null;
      }
      var normalized = Snapshots.normalize(parsed);
      snapshotsHtml = BookmarksView.sumSnapshotSizes(normalized);
      appState.snapshots = normalized;
      if (snapRes.etag) appState.snapshotsEtag = snapRes.etag;
    }

    return {
      error: failed ? "partial" : null,
      summary: BookmarksView.summarizeStorage({
        path: path,
        bookmarks: bookmarks,
        workspaces: workspaces,
        tabRules: tabRules,
        snapshotsIndex: snapshotsIndex,
        snapshotsHtml: snapshotsHtml,
      }),
    };
  }

  function renderStorageSummary(summary) {
    var dash = "—";
    function set(id, n) {
      var el = $(id);
      if (!el) return;
      el.textContent =
        typeof n === "number" && n > 0 ? BookmarksView.formatBytes(n) : n === 0 ? "0 B" : dash;
    }
    state.storagePath = summary?.path || "";
    if (!summary) {
      if ($("storagePathHint")) $("storagePathHint").textContent = "";
      set("storageBookmarks");
      set("storageWorkspaces");
      set("storageTabRules");
      set("storageSnaps");
      set("storageTotal");
      return;
    }
    set("storageBookmarks", summary.bookmarks);
    set("storageWorkspaces", summary.workspaces);
    set("storageTabRules", summary.tabRules);
    set("storageSnaps", summary.snapshotsIndex + summary.snapshotsHtml);
    set("storageTotal", summary.total);
    var pathHint = $("storagePathHint");
    if (pathHint) {
      pathHint.textContent = summary.path
        ? fmt(t.storagePath, { p: summary.path })
        : "";
    }
  }


  /** Omnibox / deep-link: bookmarks.html?q=term opens the library filtered. */
  function applyLibraryQueryFromUrl() {
    var q = "";
    try {
      q = new URLSearchParams(location.search).get("q") || "";
    } catch (err) {
      q = "";
    }
    q = String(q || "").trim();
    if (!q) return;
    state.query = q;
    var search = $("search");
    if (search) search.value = q;
    switchView("bookmarks");
    renderAll();
    renderItems();
  }

  async function refreshStoragePanel() {
    var status = $("storageStatus");
    if (status) status.textContent = t.storageLoading;
    var result = await measureLibraryStorage();
    if (!result.summary) {
      if (status) status.textContent = t.storageNeedConfig;
      renderStorageSummary(null);
      return;
    }
    renderStorageSummary(result.summary);
    if (status) {
      status.textContent =
        result.error === "partial" ? t.storageFailed : t.storageDone;
    }
  }


  /** The preset matching the active tag+since filter, if any. */
  function activePreset() {
    return BookmarksView.findActivePreset(
      appState.presets,
      state.filter.kind,
      state.filter.value,
      state.since
    );
  }

  function presetOptionLabel(p) {
    var filter = BookmarksView.presetFilterLabel(p, {
      pinned: t.presetKindPinned,
      unfiled: t.presetUnfiled,
    });
    var kind =
      p.kind === "folder"
        ? t.presetKindFolder
        : p.kind === "pinned"
          ? t.presetKindPinned
          : t.presetKindTag;
    return p.name + "（" + kind + ":" + filter + " · " + sinceLabel(p.since) + "）";
  }

  function renderPresetSelect() {
    var select = $("presetSelect");
    select.textContent = "";
    var placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = t.presetPlaceholder;
    select.appendChild(placeholder);
    for (var i = 0; i < appState.presets.length; i++) {
      var p = appState.presets[i];
      var opt = document.createElement("option");
      opt.value = p.name;
      opt.textContent = presetOptionLabel(p);
      select.appendChild(opt);
    }
    var active = activePreset();
    select.value = active ? active.name : "";
    $("presetDelete").hidden = !active;
    var wrap = $("presetWrap");
    if (wrap) wrap.classList.toggle("isActive", Boolean(active));
  }

  function applyPreset(name) {
    var preset = null;
    for (var i = 0; i < appState.presets.length; i++) {
      if (appState.presets[i].name === name) {
        preset = appState.presets[i];
        break;
      }
    }
    if (!preset) {
      renderPresetSelect();
      return;
    }
    Studio.reset();clearSelection();
    var kind = preset.kind === "folder" || preset.kind === "pinned" ? preset.kind : "tag";
    if (kind === "pinned") {
      state.filter = { kind: "pinned", value: "" };
    } else if (kind === "folder") {
      state.filter = { kind: "folder", value: preset.value || "" };
    } else {
      state.filter = { kind: "tag", value: preset.value || preset.tag || "" };
    }
    state.since = preset.since;
    $("sinceSelect").value = preset.since;
    // renderAll → renderPresetSelect so ✕ / selected option update immediately (#84).
    renderAll();
  }

  function openPresetDialog() {
    var kind = state.filter.kind;
    if (kind !== "tag" && kind !== "folder" && kind !== "pinned") {
      showBanner(t.presetNeedTag);
      return;
    }
    if (kind === "tag" && !state.filter.value) {
      showBanner(t.presetNeedTag);
      return;
    }
    $("presetError").textContent = "";
    $("presetName").value = "";
    var filterText =
      kind === "pinned"
        ? t.presetKindPinned
        : kind === "folder"
          ? folderLabel(state.filter.value)
          : state.filter.value;
    var kindLabel =
      kind === "folder"
        ? t.presetKindFolder
        : kind === "pinned"
          ? t.presetKindPinned
          : t.presetKindTag;
    $("presetSummary").textContent =
      kindLabel + ":" + filterText + " · " + sinceLabel(state.since);
    $("presetDialog").showModal();
    $("presetName").focus();
  }

  async function submitPreset(event) {
    event.preventDefault();
    var name = $("presetName").value.trim().slice(0, 40);
    if (!name) {
      $("presetError").textContent = t.invalidName;
      return;
    }
    var kind = state.filter.kind;
    if (kind !== "tag" && kind !== "folder" && kind !== "pinned") {
      $("presetError").textContent = t.presetNeedTag;
      return;
    }
    var kept = appState.presets.filter(function (p) {
      return p.name !== name;
    });
    var row = { name: name, kind: kind, value: state.filter.value || "", since: state.since };
    if (kind === "tag") row.tag = state.filter.value;
    kept.push(row);
    appState.presets = BookmarksView.normalizePresets(kept);
    await savePresets();
    $("presetDialog").close();
    renderPresetSelect();
    flashStatus(t.presetSaved);
  }

  function deleteActivePreset() {
    var preset = activePreset();
    if (!preset) return;
    confirmThen(fmt(t.presetDeleteConfirm, { p: preset.name }), async function () {
      appState.presets = appState.presets.filter(function (p) {
        return p.name !== preset.name;
      });
      await savePresets();
      renderPresetSelect();
    });
  }
  return { loadPresets, loadFavorites, renderFavoritesNav, ensurePinnedFavoriteStar, makeFavoriteStar, refreshStoragePanel, renderPresetSelect, applyPreset, openPresetDialog, submitPreset, deleteActivePreset };
})();
