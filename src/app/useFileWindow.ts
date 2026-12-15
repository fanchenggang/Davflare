import { useLayoutEffect, useRef, useState } from "react";
import { FileItem } from "./types";
import { Density, ViewMode } from "./prefs";

// Match FileGrid's 12-column MUI breakpoints. Small folders keep their natural layout.
export function windowRange(
  count: number,
  width: number,
  top: number,
  height: number,
  view: ViewMode,
  density: Density
) {
  const compact = density === "compact";
  const cols =
    view === "list"
      ? 1
      : width >= 1200
        ? 6
        : width >= 900
          ? compact
            ? 6
            : 4
          : width >= 600
            ? compact
              ? 4
              : 3
            : compact
              ? 3
              : 2;
  const pitch = view === "list" ? (compact ? 48 : 56) : compact ? 144 : 180;
  const rows = Math.ceil(count / cols);
  const first = Math.max(0, Math.min(rows - 1, Math.floor(top / pitch)) - 4);
  const end = Math.min(rows, Math.ceil((top + height) / pitch) + 4);
  return {
    start: first * cols,
    end: end * cols,
    before: first * pitch,
    after: (rows - end) * pitch,
    pitch,
    cols,
  };
}

export function useFileWindow(
  files: FileItem[],
  view: ViewMode,
  density: Density,
  focused?: string | null
) {
  const root = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({
    width: window.innerWidth,
    top: 0,
    height: window.innerHeight,
  });
  const pendingFocus = useRef<string | null>();
  const enabled = files.length > 200;
  useLayoutEffect(() => {
    const box = root.current?.parentElement;
    if (!enabled || !box) return;
    const measure = () =>
      setViewport({ width: window.innerWidth, top: box.scrollTop, height: box.clientHeight });
    measure();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resize?.observe(box);
    box.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      box.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      resize?.disconnect();
    };
  }, [enabled, view, density]);
  const range = windowRange(
    files.length,
    viewport.width,
    viewport.top,
    viewport.height,
    view,
    density
  );
  useLayoutEffect(() => {
    const box = root.current?.parentElement;
    pendingFocus.current = focused;
    if (!enabled || !focused || !box) return;
    const index = files.findIndex((f) => f.key === focused);
    if (index < 0) return;
    const offset = Math.floor(index / range.cols) * range.pitch;
    if (offset < box.scrollTop || offset + range.pitch > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, offset - box.clientHeight / 2);
      setViewport((old) => ({ ...old, top: box.scrollTop }));
    }
  }, [enabled, files, focused, range.cols, range.pitch]);
  useLayoutEffect(() => {
    if (enabled && focused && pendingFocus.current === focused) {
      const node = root.current?.querySelector<HTMLElement>('[data-file-key][tabindex="0"]');
      if (node?.dataset.fileKey === focused) {
        pendingFocus.current = null;
        node.focus({ preventScroll: true });
      }
    }
  }, [enabled, focused, range.start]);
  return {
    root,
    enabled,
    range: enabled ? range : { ...range, start: 0, end: files.length, before: 0, after: 0 },
  };
}
