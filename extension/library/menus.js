"use strict";

function createLibraryMenus(document, window, BookmarksView) {
  /* ---------- pop menus（侧栏「更多」与卡片 ⋯ 共用） ---------- */

  function closePopMenus() {
    var open = document.querySelectorAll(".popMenu.open");
    for (var i = 0; i < open.length; i++) {
      var toggle = open[i].parentElement.querySelector(".menuToggle");
      if (toggle && open[i].contains(document.activeElement)) toggle.focus({ preventScroll: true });
      open[i].classList.remove("open", "flip");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    }
  }

  function wirePopMenus() {
    document.addEventListener("click", function (event) {
      var target = event.target instanceof Element ? event.target : null;
      if (!target || !target.closest) return;
      var toggle = target.closest(".menuToggle");
      if (toggle) {
        var menu = toggle.parentElement.querySelector(".popMenu");
        if (!menu) return;
        var wasOpen = menu.classList.contains("open");
        closePopMenus();
        if (!wasOpen) {
          menu.classList.add("open");
          toggle.setAttribute("aria-expanded", "true");
          // 首行卡片上方放不下菜单时向下弹出（.flip），避免被视口顶部裁掉
          if (
            BookmarksView.popMenuFlipNeeded(
              toggle.getBoundingClientRect().top,
              // The entrance animation scales the bounding rect. Measure the final layout.
              menu.offsetHeight || menu.getBoundingClientRect().height,
              window.innerHeight,
              18
            )
          ) {
            menu.classList.add("flip");
          }
          // Keyboard activation (detail 0) lands focus on the first item;
          // mouse clicks keep the current focus. Esc hands focus back.
          var first = menu.querySelector("button");
          if (first && event.detail === 0) first.focus();
        }
        return;
      }
      if (!target.closest(".popMenu")) closePopMenus();
    });
    // 窗口尺寸变化后弹层定位失效，直接收起最稳妥
    window.addEventListener("resize", closePopMenus);
  }
  return { closePopMenus, wirePopMenus };
}
if (typeof module !== "undefined") module.exports = createLibraryMenus;
else Object.assign(window, createLibraryMenus(document, window, BookmarksView));
