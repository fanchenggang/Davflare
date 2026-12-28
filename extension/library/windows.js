"use strict";

const { loadWorkspaces, persistWorkspaces, renderWorkspaces, saveCurrentWindow, wsSelectedCount } = (() => {
  /* ---------- workspaces ---------- */

  async function loadWorkspaces() {
    showIn("bannerWs", "");
    $("bannerWs").classList.add("hidden");
    var made = await makeClient();
    if (!made.cfg.instanceUrl) {
      showWsBanner(t.needConfig, t.openSettings, openSettings);
      renderWorkspaces();
      return;
    }
    var res = await made.client.getFile(WS_FILE);
    if (!res.ok) {
      showWsBanner(errorText(res.kind), t.openSettings, openSettings);
      renderWorkspaces();
      return;
    }
    appState.workspacesScope = LibraryTools.scope(made.cfg);
    appState.workspacesEtag = res.etag;
    var parsed = null;
    if (res.text) {
      try {
        parsed = JSON.parse(res.text);
      } catch (err) {
        parsed = null;
      }
    }
    appState.workspaces = Workspaces.normalize(parsed);
    appState.wsSelected = {};
    renderWorkspaces();
  }

  async function persistWorkspaces() {
    var made = await makeClient();
    if (!made.cfg.instanceUrl) {
      showWsBanner(t.needConfig, t.openSettings, openSettings);
      return false;
    }
    if (appState.workspacesScope !== LibraryTools.scope(made.cfg)) {
      showWsBanner(t.errConflict);
      return false;
    }
    var put = await made.client.putFile(
      WS_FILE,
      JSON.stringify(appState.workspaces, null, 2),
      "application/json; charset=utf-8",
      appState.workspacesEtag
    );
    if (put.ok) {
      appState.workspacesEtag = put.etag;
      return true;
    }
    if (put.kind === "conflict") {
      showWsBanner(t.errConflict);
      await loadWorkspaces();
      return false;
    }
    showWsBanner(errorText(put.kind), t.openSettings, openSettings);
    return false;
  }

  function findWorkspace(id) {
    var list = appState.workspaces.workspaces;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function wsCheckedKey(wsId, idx) {
    return wsId + ":" + idx;
  }

  function renderWorkspaces() {
    var list = appState.workspaces.workspaces;
    var container = $("wsList");
    container.textContent = "";
    $("wsCount").textContent = fmt(t.wsCount, { n: list.length });

    var empty = $("wsEmpty");
    if (!list.length) {
      renderEmptyState(empty, {
        title: t.emptyWsTitle,
        desc: t.wsEmpty,
        actions: [{ label: t.saveWindow, kind: "primary", onClick: saveCurrentWindow }],
      });
      return;
    }
    empty.classList.add("hidden");

    for (var i = 0; i < list.length; i++) {
      (function (ws) {
        container.appendChild(wsCard(ws));
      })(list[i]);
    }
  }

  function wsCard(ws) {
    var card = document.createElement("article");
    card.className = "wsCard";

    var head = document.createElement("header");
    head.className = "wsHead";
    var title = document.createElement("h3");
    title.textContent = ws.name;
    var meta = document.createElement("span");
    meta.className = "wsMeta";
    meta.textContent =
      ws.pages.length + " · " + BookmarksView.formatDate(ws.createdAt, lang);
    head.appendChild(title);
    head.appendChild(meta);
    head.appendChild(
      iconButton("del", "✕", function () {
        confirmThen(t.confirmDelete, async function () {
          appState.workspaces = Workspaces.remove(appState.workspaces, ws.id);
          if (await persistWorkspaces()) renderWorkspaces();
        });
      })
    );
    card.appendChild(head);

    var actions = document.createElement("div");
    actions.className = "wsActions";
    var restoreAll = document.createElement("button");
    restoreAll.className = "primary";
    restoreAll.type = "button";
    restoreAll.textContent = t.restoreAll;
    restoreAll.addEventListener("click", function () {
      restoreWorkspace(ws.id, null);
    });
    var restoreSel = document.createElement("button");
    restoreSel.className = "ghost";
    restoreSel.type = "button";
    restoreSel.textContent = t.restoreSelected;
    restoreSel.disabled = wsSelectedCount(ws) === 0;
    restoreSel.addEventListener("click", function () {
      var idxs = [];
      for (var k = 0; k < ws.pages.length; k++) {
        if (appState.wsSelected[wsCheckedKey(ws.id, k)]) idxs.push(k);
      }
      restoreWorkspace(ws.id, idxs);
    });
    var renameBtn = document.createElement("button");
    renameBtn.className = "ghost";
    renameBtn.type = "button";
    renameBtn.textContent = t.rename;
    renameBtn.addEventListener("click", function () {
      openWsNameDialog(ws);
    });
    var updateBtn = document.createElement("button");
    updateBtn.className = "ghost";
    updateBtn.type = "button";
    updateBtn.textContent = t.wsUpdateFromWindow;
    updateBtn.addEventListener("click", function () {
      updateWorkspaceFromWindow(ws);
    });
    actions.appendChild(restoreAll);
    actions.appendChild(restoreSel);
    actions.appendChild(renameBtn);
    actions.appendChild(updateBtn);
    card.appendChild(actions);

    var selectBar = document.createElement("div");
    selectBar.className = "wsSelectBar";
    var selAll = document.createElement("button");
    selAll.className = "ghost";
    selAll.type = "button";
    selAll.textContent = t.wsSelectAll;
    selAll.addEventListener("click", function () {
      setWsPageSelection(ws, true);
    });
    var selNone = document.createElement("button");
    selNone.className = "ghost";
    selNone.type = "button";
    selNone.textContent = t.wsSelectNone;
    selNone.addEventListener("click", function () {
      setWsPageSelection(ws, false);
    });
    var selHint = document.createElement("span");
    selHint.className = "wsSelectedHint";
    selHint.textContent = fmt(t.wsSelectedCount, { n: wsSelectedCount(ws) });
    selectBar.appendChild(selAll);
    selectBar.appendChild(selNone);
    selectBar.appendChild(selHint);
    card.appendChild(selectBar);

    var pages = document.createElement("div");
    pages.className = "wsPages";
    for (var i = 0; i < ws.pages.length; i++) {
      (function (page, idx) {
        pages.appendChild(wsPageRow(ws.id, page, idx));
      })(ws.pages[i], i);
    }
    card.appendChild(pages);
    return card;
  }

  function wsPageRow(wsId, page, idx) {
    var row = document.createElement("label");
    row.className = "pageRow";
    var box = document.createElement("input");
    box.type = "checkbox";
    box.checked = Boolean(appState.wsSelected[wsCheckedKey(wsId, idx)]);
    box.addEventListener("change", function () {
      appState.wsSelected[wsCheckedKey(wsId, idx)] = box.checked;
      renderWorkspaces();
    });
    row.appendChild(box);
    row.appendChild(faviconNode({ url: page.url, title: page.title }));
    var text = document.createElement("span");
    text.className = "pageRowTitle";
    text.textContent = page.title || BookmarksView.domainOf(page.url) || page.url;
    text.title = page.url || "";
    row.appendChild(text);
    if (page.pinned) {
      var pin = document.createElement("span");
      pin.className = "chip";
      pin.textContent = t.pinMark;
      row.appendChild(pin);
    }
    if (page.tabGroup && page.tabGroup.title) {
      var chip = document.createElement("span");
      chip.className = "chip tag";
      chip.textContent = fmt(t.groupMark, { t: page.tabGroup.title });
      row.appendChild(chip);
    }
    return row;
  }

  async function collectCurrentWindowPages() {
    var tabs = await chrome.tabs.query({ currentWindow: true });
    var pages = [];
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      if (!Workspaces.isWebUrl(tab.url)) continue;
      var group = null;
      if (tab.groupId && tab.groupId !== -1 && chrome.tabGroups) {
        try {
          var g = await chrome.tabGroups.get(tab.groupId);
          if (g && g.title) group = { title: g.title, color: g.color };
        } catch (err) {
          group = null;
        }
      }
      pages.push({
        url: tab.url,
        title: tab.title || "",
        pinned: Boolean(tab.pinned),
        tabGroup: group,
      });
    }
    return pages;
  }

  async function saveCurrentWindow() {
    var pages = await collectCurrentWindowPages();
    if (!pages.length) {
      showWsBanner(t.wsNoPages);
      return;
    }
    openWsNameDialog(null, pages);
  }

  function wsSelectedCount(ws) {
    var n = 0;
    for (var i = 0; i < ws.pages.length; i++) {
      if (appState.wsSelected[wsCheckedKey(ws.id, i)]) n += 1;
    }
    return n;
  }

  function setWsPageSelection(ws, checked) {
    for (var i = 0; i < ws.pages.length; i++) {
      appState.wsSelected[wsCheckedKey(ws.id, i)] = Boolean(checked);
    }
    renderWorkspaces();
  }

  async function updateWorkspaceFromWindow(ws) {
    var pages = await collectCurrentWindowPages();
    if (!pages.length) {
      showWsBanner(t.wsNoPages);
      return;
    }
    confirmThen(
      fmt(t.wsUpdateConfirm, { name: ws.name, n: ws.pages.length, m: pages.length }),
      async function () {
        appState.workspaces = Workspaces.upsert(appState.workspaces, {
          id: ws.id,
          name: ws.name,
          createdAt: ws.createdAt,
          pages: pages,
        });
        if (await persistWorkspaces()) {
          var updated = findWorkspace(ws.id);
          if (updated) setWsPageSelection(updated, false);
          else renderWorkspaces();
          showWsBanner(fmt(t.wsUpdated, { n: pages.length }));
        }
      }
    );
  }

  async function restoreWorkspace(wsId, selectedIdxs) {
    var ws = findWorkspace(wsId);
    if (!ws) return;
    var pages = Workspaces.restorablePages(ws, selectedIdxs);
    if (!pages.length) return;
    var win = await chrome.windows.create({
      url: pages.map(function (p) {
        return p.url;
      }),
      focused: true,
    });
    var created = (win && win.tabs) || [];
    var groupsByTitle = {};
    for (var i = 0; i < pages.length && i < created.length; i++) {
      if (pages[i].pinned) chrome.tabs.update(created[i].id, { pinned: true });
      var g = pages[i].tabGroup;
      if (g && g.title && chrome.tabGroups) {
        var entry = groupsByTitle[g.title] || (groupsByTitle[g.title] = { color: g.color, tabIds: [] });
        entry.tabIds.push(created[i].id);
      }
    }
    var titles = Object.keys(groupsByTitle);
    for (var j = 0; j < titles.length; j++) {
      try {
        var gid = await chrome.tabs.group({ tabIds: groupsByTitle[titles[j]].tabIds });
        await chrome.tabGroups.update(gid, {
          title: titles[j],
          color: groupsByTitle[titles[j]].color,
        });
      } catch (err) {
        /* grouping saved tabs is best-effort */
      }
    }
    showWsBanner(fmt(t.wsRestored, { n: pages.length }));
  }
  return { loadWorkspaces, persistWorkspaces, renderWorkspaces, saveCurrentWindow, wsSelectedCount };
})();
