"use strict";

(() => {
  const client = globalThis.DavflareCollections;
  const text = (zh, en) => globalThis.DavflareI18n?.text(en) ?? (lang === "zh" ? zh : en);
  const batch = $("batchCollection"),
    filter = $("collectionFilter"),
    picker = $("collectionPicker");
  const dialog = $("collectionDialog"),
    name = $("collectionName"),
    error = $("collectionMessage"),
    save = $("collectionConfirm");
  let add, create, all, failed, upgrade;
  function languageChanged() {
    add = text("加入集合", "Add to collection");
    create = text("新建集合", "New collection");
    all = text("全部集合", "All collections");
    failed = text("请检查连接、授权和服务版本后重试。",
      "Check connection, permissions and server version.");
    upgrade = text("升级 Davflare 服务后可使用集合，当前仍可同步书签。",
      "Update Davflare to use collections. Bookmark sync remains available.");
    batch.textContent = $("collectionHeading").textContent = add;
    filter.ariaLabel = all;
    picker.ariaLabel = add;
    name.placeholder = name.ariaLabel = create;
    $("collectionCancel").textContent = text("取消", "Cancel");
    if (filter.options.length) filter.options[0].text = all;
    if (picker.options.length) picker.options[0].text = create;
    if (dialog.open) save.textContent = add + " · " + pending.length;
    capability(!!refresh.title);
  }
  let rows = [],
    scope,
    pending = [];
  function options(el, label, value) {
    el.replaceChildren(
      new Option(label, ""),
      ...rows.map((row) => new Option(row.title, row.id)),
    );
    el.value = rows.some((row) => row.id === value) ? value : "";
  }
  function apply() {
    const hit = rows.find((r) => r.id === filter.value);
    state.collectionFilter = hit
      ? {
          scope,
          refs: new Set(hit.refs),
          path: decodeURIComponent(JSON.parse(scope)[1] || "bookmarks"),
        }
      : null;
    clearSelection();
    renderAll();
  }
  const refresh = $("collectionRefresh");
  function capability(legacy) {
    batch.hidden = legacy;
    refresh.textContent = legacy
      ? text("集合需要升级", "Update for collections")
      : text("主题集合", "Collections");
    refresh.title = legacy ? upgrade : "";
    if (legacy) filter.hidden = true;
  }
  async function load() {
    const cfg = await loadConfig();
    if (!client.supported(cfg) || LibraryTools.scope(cfg) !== state.scope)
      throw Error("scope");
    const next = await client.list(cfg).catch((err) => {
      if (LibraryTools.scope(cfg) === state.scope && err.message === "upgrade")
        capability(true);
      throw err;
    });
    if (LibraryTools.scope(cfg) !== state.scope) throw Error("scope");
    capability(false);
    rows = next;
    scope = state.scope;
    options(filter, all, filter.value);
    options(picker, create, picker.value);
    name.hidden = !!picker.value;
    if (state.collectionFilter) apply();
    return cfg;
  }
  languageChanged();
  globalThis.DavflareI18n?.subscribe(languageChanged);
  $("collectionCancel").onclick = () => dialog.close();
  $("collectionRefresh").onclick = async () => {
    try {
      await load();
      filter.hidden = false;
      filter.focus();
    } catch (err) {
      showBanner(err.message === "upgrade" ? upgrade : failed);
    }
  };
  filter.onchange = apply;
  picker.onchange = () => {
    name.hidden = !!picker.value;
  };
  batch.onclick = async () => {
    if (state.readOnly || state.pending)
      return showBanner(text("请先同步书签", "Sync bookmarks first"));
    pending = selectedExistingIds();
    if (!pending.length) return;
    name.value = "";
    picker.value = "";
    error.textContent = "";
    save.disabled = true;
    save.textContent = add + " · " + pending.length;
    dialog.showModal();
    try {
      const cfg = await loadConfig();
      if (
        !cfg.fetchImpl &&
        !(await ensureOriginPermission(cfg.instanceUrl)).granted
      )
        throw Error("permission");
      await load();
      save.disabled = false;
    } catch (err) {
      error.textContent = err.message === "upgrade" ? upgrade : failed;
    }
  };
  $("collectionForm").onsubmit = async (e) => {
    e.preventDefault();
    let target = rows.find((row) => row.id === picker.value);
    if (!target && !name.value.trim()) {
      name.focus();
      return;
    }
    if (save.disabled || !pending.length) return;
    const retry = [];
    save.disabled = true;
    error.textContent = "";
    try {
      const cfg = await loadConfig();
      if (
        scope !== LibraryTools.scope(cfg) ||
        scope !== state.scope ||
        state.pending ||
        state.readOnly
      )
        throw Error("scope");
      while (pending.length) {
        const ids = pending.slice(0, 100);
        target = await client.add(
          cfg,
          target,
          ids,
          target ? undefined : name.value.trim(),
        );
        retry.push(...target.failures.map((i) => ids[i]));
        pending = pending.slice(ids.length);
      }
      if (retry.length) throw Error("unsynced");
      await load().catch(() => {
        filter.hidden = true;
      });
      dialog.close();
      clearSelection();
      renderAll();
      filter.hidden = !rows.length;
      showBanner(text("已加入集合 · ", "Added to ") + target.title);
    } catch (err) {
      pending = [...retry, ...pending];
      await load().catch(() => {});
      if (target) {
        picker.value = target.id;
        name.hidden = !!picker.value;
        if (!picker.value) name.value = "";
      }
      error.textContent = text(
        "未完成，请核对同步状态和集合。",
        "Review sync and collection before retrying.",
      );
      save.textContent = text("重试", "Retry") + " · " + pending.length;
    } finally {
      save.disabled = false;
    }
  };
  globalThis.updateCollectionScope = async function () {
    const cfg = await loadConfig();
    if (LibraryTools.scope(cfg) !== state.scope) return;
    capability(false);
    batch.hidden = $("collectionNav").hidden = !client.supported(cfg);
    if (scope !== state.scope) {
      rows = [];
      state.collectionFilter = null;
      filter.hidden = true;
      filter.replaceChildren();
      if (dialog.open) dialog.close();
    }
    // Do not open permission prompts when starting or switching accounts.
    if (
      client.supported(cfg) &&
      !cfg.fetchImpl &&
      (await chrome.permissions.contains({
        origins: [new URL(cfg.instanceUrl).origin + "/*"],
      }))
    ) {
      if (
        !(await client.available(cfg)) &&
        LibraryTools.scope(cfg) === state.scope
      )
        capability(true);
    }
  };
  globalThis.updateCollectionScope().catch(() => {});
})();
