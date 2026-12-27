"use strict";
const $ = (id) => document.getElementById(id);
const t = (en, zh) => (document.documentElement.lang === "en" ? en : zh);
const root = $("demo").dataset.base;
const tabs = [t("Files", "文件"), t("Bookmarks", "书签"), t("Trash", "回收站")];
const guide = {
  name: t("R2 setup.md", "R2 部署手册.md"),
  text: t(
    "Create an R2 bucket and bind it to your Worker as BUCKET.",
    "新建 R2 存储桶，在 Worker 中绑定为 BUCKET。",
  ),
};
const r2 = {
  name: "Cloudflare R2",
  link: "https://developers.cloudflare.com/r2/",
  tags: ["Cloudflare"],
  note: t("Storage", "对象存储"),
};
const files = [
  guide,
  { name: t("Field notes", "旅行手记"), type: "folder", key: "notes" },
  { name: "Davflare.pdf", url: root + "guide.pdf", type: "pdf" },
  { name: "Orbit.webm", url: root + "orbit.webm", type: "video" },
  { name: "Workspace.png", url: root + "grid-dark.png", type: "image" },
  {
    name: "Library.png",
    url: root + "bookmark-library.png",
    type: "image",
    parent: "notes",
  },
  {
    name: "README.md",
    text: t(
      "Explore the drive. Try deleting this file, then restore it from Trash.",
      "试着删除这份文件，再从回收站还原。",
    ),
    parent: "notes",
  },
  {
    name: "Davflare · GitHub",
    link: "https://github.com/fanchenggang/Davflare",
  },
  r2,
];
let view = 0,
  folder = "";
function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}
function button(label, click) {
  const node = element("button", label);
  node.onclick = click;
  return node;
}
function modal(item) {
  const content = $("preview");
  content.replaceChildren(element("h2", item.name));
  document.querySelector("#demo dialog").showModal();
  return content;
}
let lookingForGuide = false;
async function openItem(item) {
  if (item === guide && lookingForGuide) {
    lookingForGuide = false;
    complete();
  }
  if (item.key) {
    folder = item.key;
    $("search").value = "";
    render();
    return;
  }
  const content = modal(item);
  if (item.link) {
    const a = element("a", item.link + " ↗");
    a.href = item.link;
    a.target = "_blank";
    a.rel = "noreferrer";
    content.append(a);
    if (item.tags)
      content.append(element("p", item.tags.join(" · ") + " — " + item.note));
    return;
  }
  if (item.text || item.type === "text") {
    const pre = element("pre");
    content.append(pre);
    pre.textContent = item.text ?? (await item.file.slice(0, 65536).text());
    return;
  }
  const tag = { image: "img", video: "video", audio: "audio", pdf: "iframe" }[
    item.type
  ];
  if (!tag) {
    content.append(element("p", t("Preview unavailable", "此类型暂不能预览")));
    return;
  }
  const media = element(tag);
  media.src = item.url;
  media.alt = media.title = item.name;
  media.controls = true;
  content.append(media);
}
function share(item) {
  const content = modal(item);
  content.append(
    element(
      "p",
      t(
        "Recipient preview · Only this tab can see the file. No link is published.",
        "收件人预览 · 仅当前页面可见，不生成公网链接。",
      ),
    ),
  );
  const list = item.key
    ? files.filter((f) => f.parent === item.key && !f.deleted)
    : [item];
  for (const file of list)
    content.append(
      button(file.name + " ↗", () => {
        document.querySelector("#demo dialog").close();
        openItem(file);
      }),
    );
}
function render() {
  const active = files.find((f) => f.key === folder);
  $("heading").textContent = active?.name || tabs[view];
  $("tabs").replaceChildren(
    ...tabs.map((label, i) => {
      const b = button(label, () => {
        folder = "";
        view = i;
        $("search").value = "";
        render();
      });
      b.setAttribute("aria-pressed", String(i === view));
      return b;
    }),
  );
  $("upload").hidden = view !== 0;
  const grid = $("files");
  grid.replaceChildren();
  const term = $("search").value.trim().toLowerCase();
  const global = term && view !== 2;
  $("search").placeholder =
    view === 2
      ? t("Search trash", "搜索回收站")
      : t("Search files & bookmarks", "搜索文件和书签");
  if (global) $("heading").textContent = t("Search results", "搜索结果");
  for (const item of files) {
    if (
      view === 2
        ? !item.deleted
        : item.deleted ||
          (!global &&
            (!!item.link !== (view === 1) || (item.parent || "") !== folder)) ||
          (item.parent && files.some((f) => f.key === item.parent && f.deleted))
    )
      continue;
    if (
      ![item.name, item.link, item.note, ...(item.tags || [])].some((s) =>
        s?.toLowerCase().includes(term),
      )
    )
      continue;
    const card = element("article"),
      b = button(item.name, () => openItem(item));
    b.className = "file";
    const art =
      item.type === "image"
        ? element("img")
        : element(
            "span",
            item.key
              ? "▰"
              : item.link
                ? "☆"
                : item.type === "video"
                  ? "▷"
                  : item.type === "pdf"
                    ? "PDF"
                    : "Aa",
          );
    if (item.type === "image") {
      art.src = item.url;
      art.alt = "";
    }
    b.prepend(art);
    if (global) card.append(element("small", item.link ? tabs[1] : tabs[0]));
    card.append(b);
    if (view === 2) b.disabled = true;
    const actions = element("div");
    actions.className = "row";
    if (!item.deleted && !item.link)
      actions.append(button(t("Share", "分享"), () => share(item)));
    actions.append(
      button(
        item.deleted ? t("Restore", "还原") : t("Trash", "移入回收站"),
        () => {
          item.deleted = !item.deleted;
          if (!item.deleted && item.parent)
            files.find((f) => f.key === item.parent).deleted = false;
          render();
        },
      ),
    );
    card.append(actions);
    grid.append(card);
  }
  $("status").textContent = grid.childElementCount
    ? t(grid.childElementCount + " items", grid.childElementCount + " 项")
    : t("No items", "暂无内容");
}
$("search").oninput = render;
$("reset").onclick = () => location.reload();
$("theme").onclick = () => document.documentElement.classList.toggle("dark");
$("upload").onclick = () => $("picker").click();
$("picker").onchange = (event) => {
  for (const file of event.target.files) {
    const type = file.type.split("/")[0];
    files.unshift({
      name: file.name,
      file,
      parent: folder,
      url: URL.createObjectURL(file),
      type: ["image", "text", "video", "audio"].includes(type) ? type : "file",
    });
  }
  event.target.value = "";
  $("search").value = "";
  render();
};
document.querySelector("#demo dialog").onclose = () => {
  if (!document.querySelector("#demo dialog").open)
    $("preview").replaceChildren();
};
render();

// The guided examples use only built-in fixtures. User files and input are never counted.
const tasks = {
  collection: [
    t("Collections","主题集合"),
    t("Choose what to share from a private trip collection. Your booking stays private.","从私人旅行集合中挑选公开资料，酒店订单默认保密。"),
    t("Open Kyoto trip","打开京都旅行"),
  ],
  files: [
    t("Search", "全局搜索"),
    t(
      "Find the setup note and the official guide together.",
      "用同一个关键词找到部署手册和官方文档。",
    ),
    t("Search for R2", "搜索 R2"),
  ],
  bookmarks: [
    t("Bookmarks", "整理收藏"),
    t(
      "A duplicate link has a new tag. Check what will change first.",
      "同一网址多了一个标签，先看看合并后的变化。",
    ),
    t("Review import", "预览导入"),
  ],
  share: [
    t("Share", "共享相册"),
    t(
      "Check which files your recipient would see.",
      "确认对方打开分享后能看到哪些文件。",
    ),
    t("Preview as recipient", "预览收件页"),
  ],
};
const params = new URLSearchParams(location.search);
if (params.get("theme") === "dark")
  document.documentElement.classList.add("dark");
function complete() {
  $("complete").hidden = false;
  document.dispatchEvent(new Event("demo_complete"));
}
function selectTask(id) {
  document.dispatchEvent(new Event("demo_reset"));
  const [, description, action] = tasks[id];
  $("tasks").replaceChildren(
    ...Object.entries(tasks).map(([key, [title]]) => {
      const b = button(title, () => {
        const url = new URL(location.href);
        url.searchParams.set("view", key);
        history.replaceState(null, "", url);
        selectTask(key);
      });
      b.setAttribute("aria-pressed", String(key === id));
      return b;
    }),
  );
  $("instruction").textContent = description;
  $("sample").textContent = action;
  lookingForGuide = false;
  $("complete").hidden = true;
  folder = "";
  view = id === "bookmarks" ? 1 : 0;
  $("search").value = "";
  render();
  $("sample").onclick = () => {
    document.dispatchEvent(new Event("demo_start"));
    if(id==="collection"){
      collectionDemo();
    } else if (id === "files") {
      guide.deleted = r2.deleted = false;
      view = 0;
      folder = "";
      $("search").value = "R2";
      render();
      lookingForGuide = true;
      $("instruction").textContent = t(
        "Open R2 setup.md in the results.",
        "在结果中打开 R2 部署手册.md。",
      );
    } else if (id === "bookmarks") {
      const merged = [...new Set([...r2.tags, "WebDAV"])];
      const content = modal(r2);
      content.append(
        element("p", r2.link),
        element(
          "p",
          t("Tags", "标签") +
            " · " +
            r2.tags.join(", ") +
            " → " +
            merged.join(", "),
        ),
        element("p", t("Note kept", "保留原备注") + " · " + r2.note),
        button(t("Apply merge", "确认合并"), () => {
          r2.tags = merged;
          r2.deleted = false;
          view = 1;
          $("search").value = "";
          document.querySelector("#demo dialog").close();
          render();
          complete();
        }),
      );
    } else {
      const content = modal({
        name: t("Davflare · Shared album", "Davflare · 共享相册"),
      });
      content.append(
        element(
          "p",
          t(
            "Recipient preview · Sample only. No public link is created.",
            "收件人视角 · 仅含示例，不会生成公网链接。",
          ),
        ),
      );
      const album = element("div");
      album.className = "sample-album";
      for (const [file, name] of [
        ["workspace", t("Workspace", "个人工作台")],
        ["bookmark-library", t("Library", "书签库")],
        ["grid-dark", t("Night", "夜间网盘")],
      ]) {
        const img = element("img");
        img.src = root + file + ".png";
        img.alt = name;
        const photo = button(name, () => {
          document.querySelector("#demo dialog").close();
          openItem({ name, url: img.src, type: "image" });
        });
        photo.prepend(img);
        album.append(photo);
      }
      content.append(album);
      content.append(
        button(t("Finish preview", "完成预览"), () => {
          document.querySelector("#demo dialog").close();
          complete();
        }),
      );
    }
  };
}
selectTask(
  Object.hasOwn(tasks, params.get("view")) ? params.get("view") : "files",
);

// Temporary fixtures only. No upload, analytics payload, or generated share URL.
function collectionDemo() {
  const title=t("Kyoto trip","京都旅行");
  const content=modal({name:title});
  const samples=Array.from({length:20},(_,i)=>t("Arashiyama ","岚山 ")+(i+1));
  samples.push(t("Walking guide","徒步攻略"),t("Food map","美食地图"),t("Hotel booking.pdf","酒店订单.pdf"));
  const selected=new Set([0,1,2,3,4,5,20]);
  function renderSelection(visitor) {
    content.replaceChildren(element("h2",title+" · "+(visitor?selected.size:samples.length)));
    content.querySelector("h2").className="trip-cover";
    const action=button("",()=>{
      if(visitor){renderSelection(false);return}
      renderSelection(true);
    });
    const update=()=>{
      action.textContent=visitor?t("Edit selection","返回选择"):t("Visitor preview","访客预览")+" · "+selected.size;
      action.disabled=!selected.size;
    };
    update();
    const controls=element("div");
    controls.className="row";
    controls.append(action);
    if(visitor)controls.append(button(t("Finish","完成体验"),()=>{
      document.querySelector("#demo dialog").close();
      complete();
    }));
    content.append(element("p",visitor?t("Only selected items appear. No public link was created.","仅展示选中项。体验不会生成公开链接。"):t("Private collection · choose items to include.","私密集合 · 勾选想要分享的资料。")),controls);
    const grid=element("div");
    grid.className="trip-grid";
    samples.forEach((name,i)=>{
      if(visitor&&!selected.has(i))return;
      const card=element(visitor?"div":"label");
      if(i<20){
        const scene=element("span");
        scene.className="trip-photo";
        scene.style.filter="hue-rotate("+[0,0,-18,32,18,-32][i%6]+"deg)";
        card.append(scene);
      }
      if(!visitor){
        const input=element("input");
        input.type="checkbox";input.checked=selected.has(i);
        input.onchange=()=>{if(input.checked)selected.add(i);else selected.delete(i);update()};
        card.append(input);
      }
      card.append(document.createTextNode(name));
      grid.append(card);
    });
    content.append(grid);
  }
  renderSelection(false);
}
