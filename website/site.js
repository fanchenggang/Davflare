"use strict";

const shot = document.getElementById("shot");
const choices = document.querySelectorAll("[data-shot]");
for (const button of choices) {
  button.onclick = () => {
    for (const item of choices)
      item.setAttribute("aria-pressed", String(item === button));
    shot.src = button.dataset.shot;
    const link = new URL(shot.parentElement.href);
    link.searchParams.set(
      "view",
      shot.src.endsWith("bookmark-library.png")
        ? "bookmarks"
        : shot.src.endsWith("share.png")
          ? "share"
          : "files",
    );
    if (shot.src.endsWith("grid-dark.png"))
      link.searchParams.set("theme", "dark");
    else link.searchParams.delete("theme");
    shot.parentElement.href = link.href;
    const demo = document.querySelector('.copy .primary[href*="/demo/"]');
    if (demo) demo.href = link.href;
    shot.alt = "Davflare · " + button.textContent;
  };
}
const copy = document.getElementById("copy");
if (copy && navigator.clipboard?.writeText) {
  copy.hidden = false;
  const label = copy.querySelector("span");
  const original = label.textContent;
  const english = document.documentElement.lang === "en";
  const code = document.querySelector(".code code");
  let reset;
  copy.onclick = async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(code.textContent);
      label.textContent = english ? "Copied" : "已复制";
    } catch {
      getSelection()?.selectAllChildren(code);
      label.textContent = english ? "Copy manually" : "请手动复制";
    }
    reset = setTimeout(() => {
      label.textContent = original;
    }, 3000);
  };
}
