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

const availability = document.querySelector("[data-availability]");
if (availability) {
  const english = document.documentElement.lang === "en";
  const action = document.querySelector(".trial-action").firstChild;
  let loading = false;
  async function refreshTrial() {
    if (loading || document.hidden) return;
    loading = true;
    try {
      const response = await fetch("https://cloud.davflare.com/api/cloud/availability", {
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error();
      const { available, slots } = await response.json();
      if (!Number.isInteger(slots) || !Number.isInteger(available) || available < 0 || available > slots)
        throw new Error();
      const count = available + "/" + slots;
      availability.textContent = english ? " · " + count + " available" : " · 剩余 " + count;
      action.textContent = available ? (english ? "Try free " : "免费试用 ") : (english ? "Sign in " : "登录 ");
    } catch {
      availability.textContent = "";
      action.textContent = english ? "Visit Cloud " : "进入 Cloud ";
    } finally {
      loading = false;
    }
  }
  window.addEventListener("pageshow", refreshTrial);
  document.addEventListener("visibilitychange", refreshTrial);
}
