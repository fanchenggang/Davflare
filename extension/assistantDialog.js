"use strict";

var AssistantDialog = (() => {
  const tr = (zh, en) => (lang === "zh" ? zh : (globalThis.DavflareI18n?.text ?? String)(en));
  function add(parent, tag, text, props = {}) {
    const node = Object.assign(document.createElement(tag), props);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }
  function open() {
    const dialog = $("studioDialog"),
      root = $("toolContents");
    root.replaceChildren();
    $("toolsName").textContent = tr("智能整理", "Bookmark assistant");
    const controller = new AbortController();
    const scope = state.scope;
    if (!scope) {
      showBanner(tr("请先连接书签库。", "Connect your library first."));
      return;
    }
    const configKey = "studio." + scope + ".models";
    let config = {};
    try {
      config = JSON.parse(localStorage.getItem(configKey) || "{}") || {};
    } catch {}
    const controls = add(root, "div", null, {
      className: "toolGroup aiControls",
    });
    const field = (title, attr = {}) =>
      add(add(controls, "label", title), "input", null, attr);
    const base = field(
      tr("兼容 OpenAI 的服务地址", "OpenAI-compatible base URL"),
      {
        type: "url",
        placeholder: "https://example.org/v1",
        value: config.base || "",
      },
    );
    const token = field(
      tr("API 密钥（仅本次）", "API key (this dialog only)"),
      { type: "password", autocomplete: "off" },
    );
    const chat = field(tr("分类模型", "Chat model"), {
      value: config.chat || "",
    });
    const embedding = field(tr("向量模型", "Embedding model"), {
      value: config.embedding || "",
    });
    const query = field(tr("查找的内容", "Find by meaning"), {
      placeholder: tr("例如，如何部署静态网站", "e.g. deploying static sites"),
    });
    const selected = selectedExistingIds().length > 0;
    const source = filteredItemsOrdered().filter(
      (i) => Bookmarks.isWebUrl(i.url) && (!selected || state.sel[i.id]),
    );
    const items = source.filter((i) => BookmarkAI.documentText(i));
    add(
      controls,
      "p",
      tr("范围为", "Scope · ") +
        (selected
          ? tr("当前选中", "selection")
          : tr("当前筛选结果", "current results")) +
        " · " +
        items.length +
        " / " +
        source.length +
        tr(
          " 条。仅发送标题和标签，语义搜索还会发送查询词。按服务商规则可能产生费用。",
          " eligible. Sends titles and tags, plus your query for search. Provider fees may apply.",
        ),
    );
    const preview = add(controls, "details");
    add(
      preview,
      "summary",
      tr("检查将发送的书签", "Review outgoing bookmarks"),
    );
    preview.ontoggle = () => {
      if (preview.open && !preview.querySelector("pre"))
        add(preview, "pre", items.map(BookmarkAI.documentText).join("\n"));
    };
    const save = add(controls, "button", tr("保存模型设置", "Save models"), {
      type: "button",
      className: "ghost",
    });
    const search = add(controls, "button", tr("语义搜索", "Semantic search"), {
      type: "button",
    });
    const organize = add(
      controls,
      "button",
      tr("建议分类", "Suggest folders"),
      { type: "button" },
    );
    const status = add(root, "p", "", {
      role: "status",
      className: "aiStatus",
    });
    const output = add(root, "div", null, { className: "aiResults" });
    search.disabled = organize.disabled = !items.length;
    const invalid = tr(
      "请填写 HTTPS 或本机 HTTP 服务地址和对应模型。",
      "Enter an HTTPS or localhost HTTP endpoint and model.",
    );
    save.onclick = () => {
      try {
        localStorage.setItem(
          configKey,
          JSON.stringify({
            base: BookmarkAI.endpoint(base.value),
            chat: chat.value.trim(),
            embedding: embedding.value.trim(),
          }),
        );
        status.textContent = tr(
          "已保存在本机，不含密钥。",
          "Saved on this device without the key.",
        );
      } catch {
        status.textContent = invalid;
      }
    };
    const current = () =>
      dialog.open &&
      controls.isConnected &&
      !controller.signal.aborted &&
      state.scope === scope;
    const stale = tr(
      "书签已变化，请重新打开。",
      "Library changed. Reopen the dialog.",
    );
    async function execute(isSearch) {
      if (!current()) {
        status.textContent = stale;
        return;
      }
      const model = (isSearch ? embedding : chat).value.trim();
      const term = isSearch ? query.value.trim() : undefined;
      if (!model || (isSearch && !term)) {
        status.textContent =
          isSearch && !term ? tr("请填写搜索内容", "Enter a query") : invalid;
        return;
      }
      let target;
      try {
        target = BookmarkAI.endpoint(base.value);
      } catch {
        status.textContent = invalid;
        return;
      }
      const key = token.value.trim();
      const label = tr(
        "将发送以下数量的书签标题和标签",
        "Send this many bookmark titles and tags",
      );
      if (
        !confirm(
          label +
            " · " +
            items.length +
            "\n" +
            target +
            "\n" +
            model +
            (term ? "\n" + term : ""),
        )
      )
        return;
      output.replaceChildren();
      search.disabled = organize.disabled = true;
      const progress = (n) => (status.textContent = n + " / " + items.length);
      progress(0);
      try {
        const u = new URL(target);
        const granted = globalThis.driveLibrary || await chrome.permissions.request({
          origins: [u.protocol + "//" + u.hostname + "/*"],
        });
        if (
          !granted ||
          !current() ||
          LibraryTools.scope(await loadConfig()) !== scope
        )
          throw Error();
        const result = await BookmarkAI.run({
          base: target,
          key,
          model,
          query: term,
          items,
          signal: controller.signal,
          progress,
        });
        if (!current()) {
          status.textContent = stale;
          return;
        }
        if (isSearch) {
          for (const { item, score } of result) {
            if (!Bookmarks.isWebUrl(item.url)) continue;
            const a = add(output, "a", item.title || item.url, {
              href: item.url,
              target: "_blank",
              rel: "noopener noreferrer",
            });
            add(a, "small", score.toFixed(3));
          }
        } else {
          const choices = result
            .filter((r) => r.folder !== r.item.folder)
            .map(({ item, folder }) => {
              const label = add(output, "label");
              const check = add(label, "input", null, { type: "checkbox" });
              add(
                label,
                "span",
                item.title +
                  " · " +
                  (item.folder || tr("未分类", "Unfiled")) +
                  " → " +
                  folder,
              );
              return { item, folder, check };
            });
          if (!choices.length) {
            status.textContent = tr("暂无调整建议", "No changes suggested");
            return;
          }
          const apply = add(
            output,
            "button",
            tr("应用勾选的分类", "Apply checked folders"),
            { type: "button", disabled: true },
          );
          output.onchange = () => {
            const count = choices.filter((c) => c.check.checked).length;
            apply.disabled = !count;
            apply.textContent =
              tr("应用勾选的分类", "Apply checked folders") +
              " (" +
              count +
              "/" +
              choices.length +
              ")";
          };
          apply.onclick = async () => {
            const changes = choices.filter((c) => c.check.checked);
            if (!changes.length || !current()) {
              status.textContent = stale;
              return;
            }
            const byId = new Map(liveBookmarks().map((i) => [i.id, i]));
            if (changes.some((c) => byId.get(c.item.id) !== c.item)) {
              status.textContent = stale;
              return;
            }
            const next = Bookmarks.normalizeModel(state.model);
            const folders = new Map(changes.map((c) => [c.item.id, c.folder]));
            for (const i of next.bookmarks)
              if (!i.deleted && folders.has(i.id)) i.folder = folders.get(i.id);
            dialog.close();
            await Studio.commit(next, tr("已更新分类", "Folders updated"));
          };
        }
      } catch (e) {
        if (current())
          status.textContent =
            tr(
              "请求未完成，请检查权限、模型与响应格式。",
              "Check permission, model and response format.",
            ) + (/^HTTP \d+$/.test(e.message) ? " " + e.message : "");
      } finally {
        search.disabled = organize.disabled = false;
      }
    }
    search.onclick = () => execute(true);
    organize.onclick = () => execute(false);
    base.oninput = () => {
      token.value = "";
    };
    // A previous dialog's close event can arrive after this dialog reopens.
    function dispose() {
      if (dialog.open && controls.isConnected) return;
      dialog.removeEventListener("close", dispose);
      controller.abort();
      token.value = "";
      output.onchange = null;
      if (controls.isConnected) root.replaceChildren();
    }
    dialog.addEventListener("close", dispose);
    dialog.showModal();
  }
  return { open };
})();
