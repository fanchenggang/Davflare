"use strict";
var StudioTools = (() => {
  const tr = (zh, en) => (lang === "zh" ? zh : (globalThis.DavflareI18n?.text ?? String)(en));
  function el(parent, type, text, props = {}) {
    const node = Object.assign(document.createElement(type), props);
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }
  function open(prefs, save, commit, rulesKey) {
    $("toolsName").textContent = tr("整理与偏好", "Library tools");
    const root = $("toolContents");
    root.replaceChildren();
    const section = () =>
      el(root, "fieldset", null, { className: "toolGroup" });
    function group(zh, en) {
      const box = section();
      el(box, "legend", tr(zh, en));
      return box;
    }
    function control(box, title, type, props) {
      const label = el(box, "label", title);
      return el(label, type, null, props);
    }
    function options(box, title, list, value) {
      const input = control(box, title, "select");
      list.forEach(([v, label]) => input.add(new Option(label, v)));
      input.value = value || "";
      return input;
    }
    function action(box, label, fn) {
      return el(box, "button", label, {
        className: "ghost",
        type: "button",
        onclick: fn,
      });
    }
    function done() {
      save();
      renderAll();
      $("studioDialog").close();
    }
    const appearance = group("本机外观", "Local appearance");
    for (const [key, title, list] of [
      [
        "accent",
        tr("强调色", "Accent"),
        [
          ["", tr("橙", "Orange")],
          ["teal", tr("青绿", "Teal")],
          ["blue", tr("蓝", "Blue")],
          ["iris", tr("鸢尾紫", "Iris")],
        ],
      ],
      [
        "canvas",
        tr("背景", "Canvas"),
        [
          ["", tr("中性", "Neutral")],
          ["warm", tr("暖纸", "Warm")],
          ["cool", tr("冷灰", "Cool")],
        ],
      ],
      [
        "density",
        tr("密度", "Density"),
        [
          ["", tr("舒适", "Comfortable")],
          ["compact", tr("紧凑", "Compact")],
        ],
      ],
    ])
      options(appearance, title, list, prefs[key]).onchange = (e) => {
        prefs[key] = e.target.value;
        save();
        if (key === "density") renderItems();
      };
    const items = liveBookmarks(),
      paths = Bookmarks.folderPaths(state.model),
      tags = BookmarksView.tagList(state.model);
    const box = group("标签管理", "Manage tags");
    const tag = options(
      box,
      tr("源标签", "Tag"),
      tags.map((x) => [x.name, x.name + " · " + x.count]),
      tags[0]?.name,
    );
    const dest = control(
      box,
      tr("新名称或已有标签", "Rename or merge into"),
      "input",
      { maxLength: 64 },
    );
    const color = control(box, tr("标签颜色", "Tag color"), "input", {
      type: "color",
      value: "#c55a15",
    });
    tag.onchange = () => {
      color.value = prefs.colors?.[tag.value] || "#c55a15";
    };
    tag.onchange();
    action(box, tr("应用颜色", "Apply color"), () => {
      if (tag.value) {
        prefs.colors = { ...prefs.colors, [tag.value]: color.value };
        done();
      }
    });
    function alter(remove) {
      const src = tag.value,
        next = dest.value.trim();
      if (!src || (!remove && (!next || next === src || /[,，]/.test(next))))
        return;
      const ids = items.filter((i) => i.tags.includes(src)).map((i) => i.id);
      if (
        !confirm(
          (remove ? tr("批量移除标签", "Remove tag") : src + " → " + next) +
            " · " +
            ids.length +
            "?",
        )
      )
        return;
      $("studioDialog").close();
      resetFilters();
      commit(
        Bookmarks.adjustTags(state.model, ids, remove ? [] : [next], [src]),
        tr("标签已更新", "Tags updated"),
      );
    }
    action(box, tr("重命名 / 合并", "Rename / merge"), () => alter(false));
    action(box, tr("批量移除", "Remove tag"), () => alter(true));
    const dirs = group("文件夹", "Folders");
    const dir = options(
      dirs,
      tr("文件夹", "Folder"),
      paths.filter(Boolean).map((x) => [x, x]),
      paths.find(Boolean),
    );
    const icon = control(dirs, tr("自定义标记", "Custom symbol"), "input", {
      maxLength: 4,
      placeholder: "★",
    });
    action(dirs, tr("设置标记", "Set symbol"), () => {
      if (dir.value) {
        prefs.icons = { ...prefs.icons, [dir.value]: icon.value.trim() };
        done();
      }
    });
    action(dirs, tr("移动或重命名", "Move or rename"), () => {
      if (dir.value) {
        $("studioDialog").close();
        openFolderDialog("rename", dir.value);
      }
    });
    // Quick-save rules and offline queue belong to the extension background worker.
    if (globalThis.driveLibrary) return $("studioDialog").showModal();
    const rule = group("收藏建议 · 本机", "Save suggestions · local");
    const defaultFolder = control(
      rule,
      tr("快捷收藏默认目录", "Quick save folder"),
      "input",
    );
    defaultFolder.setAttribute("list", "folderOptionsList");
    fillFolderDatalist();
    const rules = control(
      rule,
      tr(
        "每行填写 域名或 #关键词 | 目录 | 标签",
        "One per line: domain or #keyword | folder | tags",
      ),
      "textarea",
      {
        rows: 3,
        placeholder: "github.com | Dev | Git,Code\n#CSS | Design | CSS",
      },
    );
    const enableAI = control(
      rule,
      tr(
        "在弹窗启用浏览器本地 AI 摘要（需浏览器支持）",
        "Enable on-device AI summaries in popup (requires browser support)",
      ),
      "input",
      { type: "checkbox" },
    );
    const apply = action(rule, t.save || tr("保存", "Save"), async () => {
      const entries = rules.value
        .split("\n")
        .filter((s) => s.trim())
        .map((s) => {
          const [match, folder = "", tags = ""] = s
            .split("|")
            .map((x) => x.trim());
          return { match, folder, tags: LibraryTools.split(tags) };
        });
      if (entries.some((r) => !r.match || (!r.folder && !r.tags.length)))
        return rules.focus();
      await chrome.storage.local.set({
        [rulesKey]: {
          entries,
          folder: defaultFolder.value.trim(),
          ai: enableAI.checked,
        },
      });
      done();
    });
    apply.disabled = true;
    if (rulesKey)
      chrome.storage.local.get(rulesKey).then((obj) => {
        const saved = obj[rulesKey] || {};
        defaultFolder.value = saved.folder || "";
        enableAI.checked = !!saved.ai;
        rules.value = (saved.entries || [])
          .map((r) => [r.match, r.folder, r.tags.join(",")].join(" | "))
          .join("\n");
        apply.disabled = false;
      });
    const queue = group("离线收藏", "Pending saves");
    const info = el(queue, "div");
    async function listQueue() {
      info.replaceChildren();
      const keys = (await LibraryTools.localKeys()).filter((k) =>
        k.startsWith("davflare.pending."),
      );
      const values = await chrome.storage.local.get(keys);
      for (const [key, pending] of Object.entries(values)) {
        if ("studio." + pending.scope + ".rules" !== rulesKey) continue;
        const row = el(info, "div");
        el(
          row,
          "p",
          (pending.partial ? tr("需核对", "Review") : tr("待同步", "Pending")) +
            " · " +
            pending.entry.title +
            " · " +
            pending.entry.url,
        );
        action(row, tr("复制详情", "Copy details"), () =>
          navigator.clipboard.writeText(JSON.stringify(pending.entry, null, 2)),
        );
        action(row, tr("丢弃本地草稿", "Discard"), async () => {
          if (confirm(tr("丢弃这条本地收藏？", "Discard this local save?"))) {
            await chrome.storage.local.remove(key);
            listQueue();
          }
        });
      }
      if (!info.childElementCount)
        info.textContent = tr("没有待同步书签", "All caught up");
    }
    listQueue();
    action(queue, tr("重试同步", "Retry sync"), async (e) => {
      e.target.disabled = true;
      try {
        await chrome.runtime.sendMessage({ type: "flush-bookmarks" });
        await listQueue();
      } finally {
        e.target.disabled = false;
      }
    });
    $("studioDialog").showModal();
  }
  function health(visits) {
    const root = $("toolContents");
    root.replaceChildren();
    $("toolsName").textContent = tr("书签体检", "Library health");
    const items = liveBookmarks();
    const paths = Bookmarks.folderPaths(state.model);
    const overview = el(root, "div", null, { className: "healthGrid" });
    const now = Date.now();
    for (const [key, label] of [
      ["duplicates", tr("重复组", "Duplicate groups")],
      ["untitled", tr("缺少标题", "Missing titles")],
      ["unfiled", tr("未分类", "Unfiled")],
      ["untagged", tr("无标签", "Untagged")],
      ["stale", tr("90 天未打开", "Inactive 90 days")],
      ["all", tr("所有书签", "All bookmarks")],
    ]) {
      const n =
        key === "duplicates"
          ? Bookmarks.duplicateGroups(state.model).length
          : items.filter((i) =>
              LibraryTools.matches(i, { group: key, visits, now }),
            ).length;
      const jump = el(overview, "button", null, {
        type: "button",
        className: "ghost",
      });
      el(jump, "strong", String(n));
      el(jump, "span", label);
      jump.onclick = () => {
        $("studioDialog").close();
        resetFilters();
        if (key === "duplicates") switchView("duplicates");
        else if (key !== "all") Studio.selectGroup(key);
      };
    }
    const health = el(root, "fieldset", null, { className: "toolGroup" });
    el(health, "legend", tr("目录与链接", "Folders and links"));
    const occupied = new Set();
    for (const item of items) {
      let path = item.folder;
      while (path) {
        occupied.add(path);
        path = path.split("/").slice(0, -1).join("/");
      }
    }
    const empty = paths.filter((path) => path && !occupied.has(path));
    el(health, "p", tr("空文件夹", "Empty folders") + " · " + empty.length);
    if (empty.length) el(health, "p", empty.join(" · "));
    if (globalThis.driveLibrary) return $("studioDialog").showModal();
    const checks = items.filter(
      (x) => state.sel[x.id] && Bookmarks.isWebUrl(x.url),
    );
    el(
      health,
      "p",
      tr(
        "仅对选中网址发起 HEAD 请求，不带登录信息。仅检测已授权的站点，不跟随跳转。",
        "Check selected URLs on permitted origins only, using signed-out HEAD requests without redirects.",
      ),
    );
    const results = el(health, "div", null, { role: "status" });
    const check = el(
      health,
      "button",
      tr("检测选中链接", "Check selected links") + " · " + checks.length,
      { type: "button", className: "ghost" },
    );
    check.onclick = async () => {
      check.disabled = true;
      results.replaceChildren();
      for (const item of checks) {
        if (!$("studioDialog").open || !results.isConnected) break;
        let status = tr("未授权", "No permission");
        try {
          const u = new URL(item.url);
          if (
            await chrome.permissions.contains({ origins: [u.origin + "/*"] })
          ) {
            const res = await fetch(u.href, {
              method: "HEAD",
              credentials: "omit",
              referrerPolicy: "no-referrer",
              redirect: "manual",
              signal: AbortSignal.timeout(6000),
            });
            status = res.ok
              ? "OK"
              : [404, 410].includes(res.status)
                ? tr("失效", "Missing")
                : [401, 403].includes(res.status)
                  ? tr("受限", "Restricted")
                  : res.status
                    ? "HTTP " + res.status
                    : tr("重定向", "Redirect");
          }
        } catch (e) {
          status =
            e.name === "TimeoutError"
              ? tr("超时", "Timeout")
              : tr("不可确认", "Unknown");
        }
        el(results, "p", status + " · " + item.title);
      }
      check.disabled = false;
    };
    check.disabled = !checks.length;
    $("studioDialog").showModal();
  }
  return { open, health };
})();
