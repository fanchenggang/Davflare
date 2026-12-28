"use strict";

const { openNavDialog, submitNavPublish, copyNavUrl } = (() => {
  var pendingNav = null;
  var NAV_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

  function suggestNavSlug(name) {
    var normalized = String(name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "");
    var started = normalized.replace(/^[^a-z0-9]+/, "");
    var clipped = (started || "nav").slice(0, 63).replace(/-+$/, "");
    return clipped || "nav";
  }

  function currentNavTitle() {
    if (state.filter.kind === "folder") return folderLabel(state.filter.value);
    if (state.filter.kind === "tag") return state.filter.value || t.tags;
    if (state.filter.kind === "pinned") return t.navPinned;
    return t.navAll;
  }

  function bookmarksForNav() {
    var selected = selectedExistingIds();
    if (selected.length) {
      var want = Object.create(null);
      for (var i = 0; i < selected.length; i++) want[selected[i]] = true;
      var out = [];
      var all = state.model && state.model.bookmarks ? state.model.bookmarks : [];
      for (var j = 0; j < all.length; j++) {
        if (want[all[j].id] && !all[j].deleted) out.push(all[j]);
      }
      return { mode: "selected", items: out };
    }
    return { mode: "view", items: filteredItemsOrdered() };
  }

  function basicAuthHeader(user, pass) {
    return "Basic " + btoa(unescape(encodeURIComponent(String(user) + ":" + String(pass))));
  }

  function openNavDialog() {
    var picked = bookmarksForNav();
    var groups = BookmarksView.navGroupsFromBookmarks(picked.items, t.unfiled);
    var count = BookmarksView.navLinkCount(groups);
    var title = currentNavTitle();
    pendingNav = { mode: picked.mode, groups: groups, count: count, title: title };
    $("navError").textContent = "";
    $("navSuccess").classList.add("hidden");
    $("navUrl").value = "";
    $("navDialogTitle").textContent = t.navPublishTitle;
    $("navSummary").textContent = fmt(
      picked.mode === "selected" ? t.navSummarySelected : t.navSummaryView,
      { n: count }
    );
    $("navSlug").value = suggestNavSlug(title);
    $("navSlug").disabled = false;
    var blocked = "";
    if (count <= 0) blocked = t.navNone;
    else if (count > BookmarksView.NAV_LINK_LIMIT) {
      blocked = fmt(t.navTooMany, { n: count, max: BookmarksView.NAV_LINK_LIMIT });
    }
    $("navError").textContent = blocked;
    $("navSubmit").disabled = Boolean(blocked);
    $("navSubmit").textContent = t.navSubmit;
    $("navDialog").showModal();
    if (!blocked) $("navSlug").focus();
  }

  async function submitNavPublish(event) {
    event.preventDefault();
    if (!pendingNav) return;
    if (pendingNav.count <= 0) {
      $("navError").textContent = t.navNone;
      return;
    }
    if (pendingNav.count > BookmarksView.NAV_LINK_LIMIT) {
      $("navError").textContent = fmt(t.navTooMany, {
        n: pendingNav.count,
        max: BookmarksView.NAV_LINK_LIMIT,
      });
      return;
    }
    var slug = $("navSlug").value.trim().toLowerCase();
    if (!NAV_SLUG_RE.test(slug)) {
      $("navError").textContent = t.navBadSlug;
      return;
    }
    var made = await makeClient();
    if (storageMode(made.cfg.instanceUrl) !== "davflare" || !made.cfg.instanceUrl || (!made.cfg.fetchImpl && (!made.cfg.username || !made.cfg.password))) {
      $("navError").textContent = t.navNeedInstance;
      return;
    }
    var perm = made.cfg.fetchImpl ? { granted: true } : await ensureOriginPermission(made.cfg.instanceUrl);
    if (!perm.granted) {
      $("navError").textContent = t.navHostDenied;
      return;
    }
    $("navSubmit").disabled = true;
    $("navSubmit").textContent = t.navPublishing;
    $("navError").textContent = "";
    try {
      var base = String(made.cfg.instanceUrl).replace(/\/+$/, "");
      var request = made.cfg.fetchImpl || fetch;
      var res = await request(base + "/api/sites", {
        method: "POST",
        headers: {
          ...(!made.cfg.fetchImpl && { Authorization: basicAuthHeader(made.cfg.username, made.cfg.password) }),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: slug,
          nav: { lang: lang, title: pendingNav.title, groups: Studio.navGroups(pendingNav.groups), layout:$("navStyle").value },
        }),
      });
      var text = "";
      try {
        text = await res.text();
      } catch (readErr) {
        text = "";
      }
      if (!res.ok) {
        $("navError").textContent = text || t.navFailed;
        $("navSubmit").disabled = false;
        $("navSubmit").textContent = t.navSubmit;
        return;
      }
      var data = {};
      try {
        data = JSON.parse(text);
      } catch (parseErr) {
        data = {};
      }
      var published = data.slug || slug;
      $("navSuccess").classList.remove("hidden");
      $("navSlug").disabled = true;
      if (data.sitesHost) {
        var proto = "https:";
        try {
          proto = new URL(made.cfg.instanceUrl).protocol;
        } catch (urlErr) {
          proto = "https:";
        }
        var url = proto + "//" + data.sitesHost + "/" + published + "/";
        $("navUrl").value = url;
        $("navOpen").href = url;
        $("navError").textContent = "";
        flashStatus(fmt(t.navDone, { n: pendingNav.count }));
      } else {
        $("navUrl").value = "";
        $("navOpen").removeAttribute("href");
        $("navError").textContent = fmt(t.navNoHost, { slug: published });
      }
    } catch (err) {
      $("navError").textContent = t.navFailed;
      $("navSubmit").disabled = false;
      $("navSubmit").textContent = t.navSubmit;
    }
  }

  async function copyNavUrl() {
    var url = $("navUrl").value;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      flashStatus(t.linkCopied);
    } catch (err) {
      $("navError").textContent = t.navFailed;
    }
  }
  return { openNavDialog, submitNavPublish, copyNavUrl };
})();
