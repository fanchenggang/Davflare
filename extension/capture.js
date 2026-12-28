"use strict";
// Runs only in the extension popup, after a user gesture.
const Capture = (() => {
  const tr = (zh, en) => (state.lang === "zh" ? zh : (globalThis.DavflareI18n?.text ?? String)(en));
  let settings = {},
    dirty = false;
  function folderPicker(model) {
    const input = $("saveFolder"),
      menu = $("folderMenu");
    const paths = Bookmarks.folderPaths(model).filter(Boolean);
    const toggle = $("folderToggle");
    toggle.title = toggle.ariaLabel = globalThis.DavflarePreview ? state.t.folderPlaceholder : tr(
      "选择分类或输入新路径",
      "Select or type a new folder",
    );
    const setOpen = (open) => {
      menu.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
    };
    setOpen(false);
    const render = (filter) => {
      const nodes = [];
      for (const path of ["", ...paths]) {
        if (path && !path.toLowerCase().includes(filter.toLowerCase()))
          continue;
        const option = document.createElement("button");
        option.type = "button";
        option.className = "ghost";
        option.textContent = path
          ? path.split("/").pop()
          : tr("未分类", "Unfiled");
        option.title = path;
        option.style.paddingLeft =
          10 + Math.min(8, path.split("/").length - 1) * 14 + "px";
        if (filter && path) option.textContent = path;
        option.onclick = () => {
          input.value = path;
          setOpen(false);
          dirty = true;
          input.focus();
        };
        nodes.push(option);
      }
      menu.replaceChildren(...nodes);
    };
    toggle.onclick = () => {
      render("");
      setOpen(menu.hidden);
    };
    input.oninput = () => {
      render(input.value);
      setOpen(true);
    };
    input.removeAttribute("list");
    $("saveForm").onkeydown = (e) => {
      if (!menu.hidden && e.key === "Escape" && !e.isComposing) {
        if (menu.contains(e.target)) toggle.focus();
        setOpen(false);
        e.preventDefault();
      }
    };
    $("saveForm").onfocusin = (e) => {
      if (!menu.contains(e.target) && e.target !== toggle && e.target !== input)
        setOpen(false);
    };
  }
  const chips = () => {
    const values = LibraryTools.split($("saveTags").value);
    $("tagChips").replaceChildren(
      ...values.map((value) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "ghost";
        chip.textContent = value + " ×";
        chip.onclick = () => {
          dirty = true;
          $("saveTags").value = values.filter((v) => v !== value).join(", ");
          chips();
          $("tagEntry").focus();
        };
        return chip;
      }),
    );
  };
  function paint(model) {
    const tags = new Map();
    for (const item of model.bookmarks)
      if (!item.deleted)
        for (const tag of item.tags) tags.set(tag, (tags.get(tag) || 0) + 1);
    const input = $("tagEntry");
    input.value = "";
    $("tagOptions").replaceChildren(
      ...[...tags.keys()]
        .sort((a, b) => tags.get(b) - tags.get(a))
        .slice(0, 250)
        .map((x) => new Option(x, x)),
    );
    function commitTags() {
      if (!input.value.trim()) return;
      $("saveTags").value = currentTags().join(", ");
      input.value = "";
      dirty = true;
      chips();
    }
    input.onkeydown = (event) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Enter" || event.key === "," || event.key === "，") {
        event.preventDefault();
        commitTags();
      }
    };
    input.oninput = (event) => {
      if (!event.isComposing && /[,，]$/.test(input.value)) commitTags();
    };
    input.onchange = () => {
      // Keep the existing buttons mounted while a chip is being clicked.
      if (document.activeElement === input) commitTags();
    };
    chips();
  }
  function currentTags() {
    return LibraryTools.split($("saveTags").value + "," + $("tagEntry").value);
  }
  async function extract(ai) {
    const trigger = $(ai ? "summarize" : "extract");
    if ($("saveNote").value && !confirm(tr("替换现有备注？", "Replace note?")))
      return;
    const before = $("saveNote").value;
    trigger.disabled = true;
    try {
      let engine;
      if (ai) {
        if (
          !settings.ai ||
          !globalThis.Summarizer ||
          (await Summarizer.availability()) !== "available"
        )
          throw Error();
        engine = await Summarizer.create({
          type: "tldr",
          format: "plain-text",
          length: "short",
        });
      }
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: state.tab.id },
        args: [ai],
        func: (ai) => ({
          url: location.href,
          title: document.title,
          text: ai
            ? (
                document.querySelector("article,main") || document.body
              ).innerText.slice(0, 5000)
            : (
                document.querySelector(
                  'meta[name="description"],meta[property="og:description"]',
                )?.content ||
                getSelection()?.toString() ||
                ""
              ).slice(0, 500),
        }),
      });
      if (frame.result.url !== state.url) throw Error();
      const result = frame.result;
      try {
        const note =
          ai && result.text ? await engine.summarize(result.text) : result.text;
        if (before !== $("saveNote").value) return;
        if (!ai && result.title) $("saveTitle").value = result.title;
        if (note) { $("saveNote").value = note; $("annotations").open=true; }
        dirty = true;
        setStatus(
          note
            ? tr("已填入备注", "Note filled")
            : tr("未找到描述", "No description"),
        );
        if (ai && note) {
          const labels =
            note.match(/[A-Za-z][A-Za-z0-9.-]{3,}|[\u4e00-\u9fa5]{2,6}/g) || [];
          $("aiLabels").replaceChildren(
            ...[...new Set(labels)].slice(0, 4).map((value) => {
              const chip = document.createElement("button");
              chip.type = "button";
              chip.textContent = "+ " + value;
              chip.className = "ghost";
              chip.onclick = () => {
                $("saveTags").value = LibraryTools.split(
                  $("saveTags").value + "," + value,
                ).join(", ");
                chips();
                chip.remove();
              };
              return chip;
            }),
          );
        }
      } finally {
        engine?.destroy();
      }
    } catch {
      setStatus(
        ai
          ? tr(
              "此浏览器未提供可用的本地摘要模型",
              "On-device summarizer unavailable",
            )
          : tr("无法读取当前页面", "Cannot read this page"),
        "err",
      );
    } finally {
      trigger.disabled = false;
    }
  }
  async function cover() {
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (tab.id !== state.tab.id || tab.url !== state.url) return;
      const src = await chrome.tabs.captureVisibleTab(tab.windowId, {
        format: "jpeg",
        quality: 70,
      });
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 280;
      canvas.height = 138;
      const ratio = Math.max(
        canvas.width / img.width,
        canvas.height / img.height,
      );
      canvas
        .getContext("2d")
        .drawImage(img, 0, 0, img.width * ratio, img.height * ratio);
      const current = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (current[0]?.id !== tab.id || current[0]?.url !== tab.url)
        throw Error();
      const data = canvas.toDataURL("image/jpeg", 0.62);
      if (data.length > 48000) throw Error();
      state.cover = data;
      dirty = true;
      preview();
    } catch {
      setStatus(tr("无法截取此页面", "Capture unavailable"), "err");
    }
  }
  function preview() {
    $("coverImage").hidden = !state.cover;
    if (state.cover) $("coverImage").src = state.cover;
    $("cover").hidden = !!state.clip && !state.cover;
    $("captureExtras").hidden = !!state.clip && !state.cover;
    if (state.cover) $("captureExtras").open = true;
    $("cover").textContent = state.cover
      ? tr("移除封面", "Remove cover")
      : tr("截屏作封面", "Capture cover");
  }
  async function init(cfg) {
    state.scope = LibraryTools.scope(cfg);
    const prefKey = "studio." + state.scope;
    const key = prefKey + ".rules";
    try {
      const prefs = JSON.parse(localStorage.getItem(prefKey) || "{}");
      document.body.dataset.accent = prefs.accent || "";
      document.body.dataset.canvas = prefs.canvas || "";
    } catch {}
    for (const [id, path] of [
      ["titleLabel", "M4 6V4h16v2M12 4v16M9 20h6"],
      ["folderLabel", "M3 4h7l2 3h9v13H3Z"],
      ["tagsLabel", "M3 3h9l9 9-9 9-9-9zM8 8h.2"],
      ["noteLabel", "M4 4h16v12l-4 4H4zM8 9h8M8 13h5"],
    ]) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      const stroke = document.createElementNS(svg.namespaceURI, "path");
      stroke.setAttribute("d", path);
      svg.append(stroke);
      $(id).prepend(svg);
    }
    settings = (await chrome.storage.local.get(key))[key] || {};
    $("saveForm").oninput = () => {
      dirty = true;
    };
    $("removeSave").textContent = tr("移至回收站", "Move to trash");
    $("removeSave").onclick = (e) => {
      if (confirm(tr("将该书签移至回收站？", "Move this bookmark to trash?")))
        saveCurrent(e, true);
    };
    $("extrasLabel").textContent = tr("网页工具与封面", "Page tools & cover");
    $("laterLabel").textContent = tr("稍后阅读", "Read later");
    $("extract").textContent = tr("提取标题和描述", "Get page info");
    $("extract").onclick = () => extract(false);
    $("summarize").hidden = !settings.ai || !!state.clip;
    $("extract").hidden = !!state.clip;
    $("summarize").onclick = () => extract(true);
    $("cover").onclick = () => {
      if (state.cover) {
        state.cover = "";
        dirty = true;
        preview();
      } else cover();
    };
    $("cover").title = tr(
      "截取当前可见区域，保存后同步到 WebDAV",
      "Visible area will sync to WebDAV when saved",
    );
    $("undoSave").textContent = tr("撤销", "Undo");
    $("edgeLabel").textContent = tr("页面边缘面板", "Edge panel");
    $("saveFolder").onfocus = (e) => e.target.select();
  }
  function populate(model, existing, trashed) {
    const item = existing || trashed;
    if (item) {
      $("saveTitle").value = item.title;
      $("saveFolder").value = item.folder;
      $("saveTags").value = item.tags.join(", ");
      $("saveNote").value = item.note;
    } else {
      const rec = LibraryTools.suggest(state.tab, settings.entries);
      if (rec?.folder || settings.folder)
        $("saveFolder").value = rec?.folder || settings.folder;
      if (rec?.tags.length) $("saveTags").value = rec.tags.join(", ");
    }
    state.cover = item?.cover || "";
    if (state.clip) {
      const clip = state.clip;
      const note = clip.image
        ? tr("来源：", "Source ") + clip.source
        : clip.text;
      $("saveNote").value = Clips.append(item?.note || "", note);
      if (clip.cover && !state.cover) state.cover = clip.cover;
      const tag = clip.image
        ? tr("图片剪藏", "Image clip")
        : tr("文字剪藏", "Text clip");
      $("saveTags").value = [
        ...new Set([...LibraryTools.split($("saveTags").value), tag]),
      ].join(", ");
    }
    $("later").checked = item?.reading === "later";
    $("removeSave").hidden = !existing;
    folderPicker(model);
    paint(model);
    preview();
  }
  return {
    init,
    populate,
    dirty: () => dirty,
    tags: currentTags,
    update: () => state.t?.update ?? tr("更新书签", "Update bookmark"),
  };
})();
