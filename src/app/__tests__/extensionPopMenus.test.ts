/// <reference types="node" />
/**
 * 卡片 ⋯ 菜单的开关行为（真实 wirePopMenus/closePopMenus 模块 + jsdom）：
 * 打开时同步 aria-expanded，点击外部/窗口 resize 收起并清理 .flip。
 * wirePopMenus 绑定的是 document 级监听，测试共享一次绑定的 harness；
 * 翻转方向判定（popMenuFlipNeeded）是纯函数，数值组合见
 * extensionBookmarksView.test.ts，jsdom 无布局不在此断言。
 */
import { createRequire } from "module";
const nodeRequire = createRequire(import.meta.url);
const BookmarksView = nodeRequire("../../../extension/bookmarksView.js");
const createMenus = nodeRequire("../../../extension/library/menus.js");
const fns = (() => {
  document.body.innerHTML = `
    <div class="card">
      <div class="cardMenuWrap">
        <button class="cardMore menuToggle" type="button" aria-haspopup="true" aria-expanded="false">⋯</button>
        <div class="popMenu"><button class="menuItem" type="button">编辑</button></div>
      </div>
    </div>
    <div id="outside"></div>`;
  const out = createMenus(document, window, BookmarksView);
  // document/window 级监听只绑一次（与真实初始化一致），避免跨用例累积
  out.wirePopMenus();
  return out;
})();

const menu = () => document.querySelector(".popMenu") as HTMLElement;
const toggle = () => document.querySelector(".menuToggle") as HTMLButtonElement;

beforeEach(() => {
  fns.closePopMenus();
});

describe("card ⋯ menu open/close (real wirePopMenus)", () => {
  test("toggle click opens the menu and expands aria state", () => {
    toggle().click();
    expect(menu().classList.contains("open")).toBe(true);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    fns.closePopMenus();
    expect(menu().classList.contains("open")).toBe(false);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  test("closePopMenus clears the downward flip alongside the open state", () => {
    menu().classList.add("open", "flip");
    toggle().setAttribute("aria-expanded", "true");
    fns.closePopMenus();
    expect(menu().classList.contains("open")).toBe(false);
    expect(menu().classList.contains("flip")).toBe(false);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  test("outside click closes the open menu", () => {
    toggle().click();
    expect(menu().classList.contains("open")).toBe(true);
    (document.getElementById("outside") as HTMLElement).click();
    expect(menu().classList.contains("open")).toBe(false);
    expect(menu().classList.contains("flip")).toBe(false);
  });

  test("window resize collapses the open menu", () => {
    toggle().click();
    expect(menu().classList.contains("open")).toBe(true);
    window.dispatchEvent(new window.Event("resize"));
    expect(menu().classList.contains("open")).toBe(false);
  });
});
