"use strict";
const $ = (id) => document.getElementById(id);
const t = (en, zh) => (document.documentElement.lang === "en" ? en : zh);
const root = $("demo").dataset.base;
const tabs = [t("Files", "文件"), t("Bookmarks", "书签"), t("Trash", "回收站")];
const files = [
  { name: t("Field notes", "旅行手记"), type: "folder", key: "notes" },
  { name: "Davflare.pdf", url: root + "guide.pdf", type: "pdf" },
  { name: "Orbit.webm", url: root + "orbit.webm", type: "video" },
  { name: "Workspace.png", url: root + "grid-dark.png", type: "image" },
  { name: "Library.png", url: root + "bookmark-library.png", type: "image", parent: "notes" },
  {
    name: "README.md",
    text: t(
      "Explore the drive. Try deleting this file, then restore it from Trash.",
      "试着删除这份文件，再从回收站还原。",
    ),
    parent: "notes",
  },
  { name: "Davflare · GitHub", link: "https://github.com/fanchenggang/Davflare" },
  { name: "Cloudflare R2", link: "https://developers.cloudflare.com/r2/" },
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
  document.querySelector("dialog").showModal();
  return content;
}
async function openItem(item) {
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
    return;
  }
  if (item.text || item.type === "text") {
    const pre = element("pre");
    content.append(pre);
    pre.textContent = item.text ?? (await item.file.slice(0, 65536).text());
    return;
  }
  const tag = { image: "img", video: "video", audio: "audio", pdf: "iframe" }[item.type];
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
  const list = item.key ? files.filter((f) => f.parent === item.key && !f.deleted) : [item];
  for (const file of list)
    content.append(
      button(file.name + " ↗", () => {
        document.querySelector("dialog").close();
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
  for (const item of files) {
    if (
      view === 2
        ? !item.deleted
        : item.deleted || !!item.link !== (view === 1) || (item.parent || "") !== folder
    )
      continue;
    if (!item.name.toLowerCase().includes($("search").value.toLowerCase())) continue;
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
    card.append(b);
    if (view === 2) b.disabled = true;
    const actions = element("div");
    actions.className = "row";
    if (!item.deleted && !item.link) actions.append(button(t("Share", "分享"), () => share(item)));
    actions.append(
      button(item.deleted ? t("Restore", "还原") : t("Trash", "移入回收站"), () => {
        item.deleted = !item.deleted;
        if (!item.deleted && item.parent) files.find((f) => f.key === item.parent).deleted = false;
        render();
      }),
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
document.querySelector("dialog").onclose = () => {
  if (!document.querySelector("dialog").open) $("preview").replaceChildren();
};
render();
