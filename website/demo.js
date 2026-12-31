"use strict";
const $ = (id) => document.getElementById(id);
const messages = JSON.parse($("demo-copy").textContent);
const t = key => messages[key];
const plurals = new Intl.PluralRules(document.documentElement.lang);
const itemCount = count => messages.items[plurals.select(count)].replace("{count}", count);
const root = $("demo").dataset.base;
const tabs = [t("files"), t("bookmarks"), t("trash")];
const guide = {
  name: t("setup"),
  text: t("setupText"),
};
const r2 = {
  name: "Cloudflare R2",
  link: "https://developers.cloudflare.com/r2/",
  tags: ["Cloudflare"],
  note: t("storage"),
};
const files = [
  guide,
  { name: t("notes"), type: "folder", key: "notes" },
  { name: "Davflare.pdf", url: $("demo").dataset.pdf, type: "pdf" },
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
    text: t("deleteHint"),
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
    content.append(element("p", t("unavailable")));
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
      t("recipient"),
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
      ? t("searchTrash")
      : t("searchAll");
  if (global) $("heading").textContent = t("results");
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
      actions.append(button(t("share"), () => share(item)));
    actions.append(
      button(
        item.deleted ? t("restore") : t("remove"),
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
    ? itemCount(grid.childElementCount)
    : t("empty");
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
    t("collections"),
    t("choose"),
    t("openTrip"),
  ],
  files: [
    t("search"),
    t("find"),
    t("searchR2"),
  ],
  bookmarks: [
    t("organize"),
    t("duplicate"),
    t("review"),
  ],
  share: [
    t("album"),
    t("visible"),
    t("preview"),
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
        if (key === "files") url.searchParams.delete("view");
        else url.searchParams.set("view", key);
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
      $("instruction").textContent = t("openNote");
    } else if (id === "bookmarks") {
      const merged = [...new Set([...r2.tags, "WebDAV"])];
      const content = modal(r2);
      content.append(
        element("p", r2.link),
        element(
          "p",
          t("tags") +
            " · " +
            r2.tags.join(", ") +
            " → " +
            merged.join(", "),
        ),
        element("p", t("keep") + " · " + r2.note),
        button(t("apply"), () => {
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
        name: t("albumTitle"),
      });
      content.append(
        element(
          "p",
          t("sample"),
        ),
      );
      const album = element("div");
      album.className = "sample-album";
      for (const [file, name] of [
        ["workspace", t("workspace")],
        ["bookmark-library", t("library")],
        ["grid-dark", t("night")],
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
        button(t("finishPreview"), () => {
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
  const title=t("trip");
  const content=modal({name:title});
  const samples=Array.from({length:20},(_,i)=>t("arashiyama")+(i+1));
  samples.push(t("walk"),t("food"),t("booking"));
  const selected=new Set([0,1,2,3,4,5,20]);
  function renderSelection(visitor) {
    content.replaceChildren(element("h2",title+" · "+(visitor?selected.size:samples.length)));
    content.querySelector("h2").className="trip-cover";
    const action=button("",()=>{
      if(visitor){renderSelection(false);return}
      renderSelection(true);
    });
    const update=()=>{
      action.textContent=visitor?t("edit"):t("visitor")+" · "+selected.size;
      action.disabled=!selected.size;
    };
    update();
    const controls=element("div");
    controls.className="row";
    controls.append(action);
    if(visitor)controls.append(button(t("finish"),()=>{
      document.querySelector("#demo dialog").close();
      complete();
    }));
    content.append(element("p",visitor?t("selected"):t("private")),controls);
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
