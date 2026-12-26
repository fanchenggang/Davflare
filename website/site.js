"use strict";

const shot = document.getElementById("shot");
const choices = document.querySelectorAll("[data-shot]");
for (const button of choices) {
  button.onclick = () => {
    for (const item of choices) item.setAttribute("aria-pressed", String(item === button));
    shot.src = button.dataset.shot;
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
