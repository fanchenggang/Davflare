"use strict";

// Both packages share bookmarks.html. Only the opt-in override without an
// explicit view or omnibox query should open the lightweight page.
(() => {
  if (
    globalThis.chrome?.runtime?.getManifest?.().chrome_url_overrides?.newtab !==
    "bookmarks.html"
  )
    return;
  const params = new URLSearchParams(location.search);
  const key = "davflare.newTabLayout";
  if (
    !params.has("view") &&
    !params.has("q") &&
    localStorage.getItem(key) !== "full"
  ) {
    location.replace("start.html");
    return;
  }
  document.addEventListener("DOMContentLoaded", () => {
    const field = document.getElementById("startMode");
    const zh = navigator.language.toLowerCase().startsWith("zh");
    document.getElementById("startChoice").hidden = false;
    if (zh) {
      document.getElementById("startLabel").textContent = "新标签页";
      field.options[0].text = "轻量首页";
      field.options[1].text = "完整书签库";
    }
    field.value = localStorage.getItem(key) === "full" ? "full" : "light";
    field.onchange = () => localStorage.setItem(key, field.value);
  });
})();
