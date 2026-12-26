"use strict";

(() => {
  if (navigator.language.toLowerCase().startsWith("zh")) {
    document.documentElement.lang = "zh-CN";
    const copy = {
      heading: "选择新标签页布局",
      intro: "Davflare 会替换 Chrome 的新标签页。你可以随时在「设置」中切换布局。",
      full: "完整书签库",
      fullText: "浏览文件夹，整理标签，直接编辑书签。",
      light: "轻量首页",
      lightText: "搜索全库，快速打开置顶、待读和最近访问的书签。",
      note: "下一步，优先连接 Davflare，也可使用独立 WebDAV。没有服务器？可选择本地体验。",
      privacy: "隐私政策",
      next: "继续设置",
    };
    for (const [id, text] of Object.entries(copy)) document.getElementById(id).textContent = text;
  }
  const form = document.querySelector("form");
  const key = "davflare.newTabLayout";
  form.elements.layout.value = localStorage.getItem(key) === "light" ? "light" : "full";
  form.onsubmit = event => {
    event.preventDefault();
    localStorage.setItem(key, form.elements.layout.value);
    location.replace("bookmarks.html?view=settings");
  };
})();
