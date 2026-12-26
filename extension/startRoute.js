"use strict";

// New tabs stay in the library unless the user chose quick access.
(() => {
  if (
    globalThis.chrome?.runtime?.getManifest?.().chrome_url_overrides?.newtab !==
    "bookmarks.html"
  )
    return;
  const params = new URLSearchParams(location.search);
  const key = "davflare.newTabLayout";
  const layout = localStorage.getItem(key) === "light" ? "light" : "full";
  if (layout === "light" && !params.has("view") && !params.has("q")) {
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
    field.value = layout;
    field.onchange = () => localStorage.setItem(key, field.value);
  });
})();
