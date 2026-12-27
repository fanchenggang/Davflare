"use strict";
// Fixed-height window only for long lists. Retain real anchors, keyboard
// order and drag targets; the selection model always contains library ids.
function createVirtualRows({ $, rowNode, finish, canScroll }) {
  let items = null,
    first = -1,
    scheduled = false;
  const height = () => (document.body.dataset.density === "compact" ? 62 : 80);
  const count = () => Math.ceil(innerHeight / height()) + 32;
  function windowStart() {
    return Math.max(
      0,
      Math.min(
        items.length - count(),
        Math.floor(-$("rows").getBoundingClientRect().top / height()) - 16,
      ),
    );
  }
  function draw(start) {
    const host = $("rows"),
      end = Math.min(items.length, start + count());
    const focus = document.activeElement?.closest(".row");
    const focused = focus instanceof HTMLElement && host.contains(focus) ? focus.dataset.idx : null;
    const nodes = document.createDocumentFragment();
    for (let i = start; i < end; i++) {
      const row = rowNode(items[i]);
      row.dataset.idx = String(i);
      row.setAttribute("aria-posinset", String(i + 1));
      row.setAttribute("aria-setsize", String(items.length));
      row.setAttribute("role", "listitem");
      nodes.append(row);
    }
    first = start;
    host.style.paddingBlockStart = start * height() + "px";
    host.style.paddingBlockEnd = (items.length - end) * height() + "px";
    host.replaceChildren(nodes);
    finish();
    if (focused !== null)
      host
        .querySelector('[data-idx="' + focused + '"] a')
        ?.focus({ preventScroll: true });
  }
  function render(list) {
    items = list;
    first = -1;
    const host = $("rows");
    host.classList.toggle("virtualRows", !!items);
    if (!items) {
      host.style.paddingBlockStart = "";
      host.style.paddingBlockEnd = "";
      host.removeAttribute("role");
      return;
    }
    host.setAttribute("role", "list");
    draw(windowStart());
  }
  function schedule() {
    if (!items || scheduled || !canScroll())
      return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (!items || !canScroll()) return;
      const next = windowStart();
      if (Math.abs(next - first) >= 8 || first < 0) draw(next);
    });
  }
  function reveal(index) {
    if (items && (index < first || index >= first + $("rows").children.length))
      draw(Math.max(0, index - 12));
  }
  function move(node, dir, home, end) {
    if (!items || !$("rows").contains(node)) return false;
    const index = home
      ? 0
      : end
        ? items.length - 1
        : Number(node.dataset.idx) + dir;
    if (index < 0 || index >= items.length) return true;
    reveal(index);
    const link = $("rows").querySelector('[data-idx="' + index + '"] a');
    link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: "nearest" });
    return true;
  }
  function resize() {
    first = -1;
    schedule();
  }
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", resize);
  return { render, move, reveal, size: () => items?.length || 0, dispose() {
    items = null;
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", resize);
  }};
}
if (typeof module !== "undefined") module.exports = createVirtualRows;
