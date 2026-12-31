"use strict";

const languages = document.querySelector("header .languages");
if (languages) {
  languages.addEventListener("keydown", event => {
    if (event.key === "Escape" && languages.open) {
      languages.open = false;
      languages.querySelector("summary").focus();
    }
  });
  document.addEventListener("click", event => {
    if (!languages.contains(event.target)) languages.open = false;
  });
  // Only the demo's enumerated state may travel with the locale switch.
  if (document.getElementById("demo")) {
    const updateLinks = () => {
      const view = new URLSearchParams(location.search).get("view");
      for (const link of languages.querySelectorAll("a")) {
        const url = new URL(link.href);
        if (["bookmarks", "share", "collection"].includes(view))
          url.searchParams.set("view", view);
        else url.searchParams.delete("view");
        if (document.documentElement.classList.contains("dark")) url.searchParams.set("theme", "dark");
        else url.searchParams.delete("theme");
        link.href = url.href;
      }
    };
    languages.addEventListener("toggle", updateLinks);
  }
}

const shot = document.getElementById("shot");
const choices = document.querySelectorAll("[data-shot]");
for (const button of choices) {
  button.onclick = () => {
    for (const item of choices)
      item.setAttribute("aria-pressed", String(item === button));
    shot.src = button.dataset.shot;
    const link = new URL(shot.parentElement.href);
    if (shot.src.endsWith("bookmark-library.png")) link.searchParams.set("view", "bookmarks");
    else if (shot.src.endsWith("share.png")) link.searchParams.set("view", "share");
    else link.searchParams.delete("view");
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
  const code = document.querySelector(".code code");
  let reset;
  copy.onclick = async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(code.textContent);
      label.textContent = copy.dataset.copied;
    } catch {
      getSelection()?.selectAllChildren(code);
      label.textContent = copy.dataset.manual;
    }
    reset = setTimeout(() => {
      label.textContent = original;
    }, 3000);
  };
}
