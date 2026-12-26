import {
  useLayoutEffect,
  useState,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Entry } from "./useBookmarkSync";

type Props = {
  compact?: boolean;
  items: Entry[];
  panel: RefObject<HTMLDivElement>;
  restore?: { id: string; scroll: number };
  children: (entry: Entry) => ReactNode;
};

export default function BookmarkGrid(props: Props) {
  if (props.items.length <= 100)
    return (
      <div
        style={{
          display: "grid",
          gap: props.compact ? 6 : 12,
          gridTemplateColumns: props.compact
            ? "1fr"
            : "repeat(auto-fill,minmax(min(100%,280px),1fr))",
        }}
      >
        {props.items.map(props.children)}
      </div>
    );
  return <WindowedGrid key={String(props.compact)} {...props} />;
}

// Measure whole rows so wrapped notes and tags never overlap the next row.
function WindowedGrid({ items, panel, children, restore, compact }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ cols: 1, margin: 0 });
  const { cols, margin } = layout;
  useLayoutEffect(() => {
    const grid = root.current!,
      container = panel.current!;
    const measure = () => {
      const width = grid.clientWidth;
      const cols = compact ? 1 : Math.max(1, Math.floor((width + 12) / 292));
      const margin = Math.round(
        grid.getBoundingClientRect().top -
          container.getBoundingClientRect().top +
          container.scrollTop,
      );
      setLayout((old) => (old.cols === cols && old.margin === margin ? old : { cols, margin }));
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(grid);
    observer?.observe(grid.parentElement!);
    return () => observer?.disconnect();
  }, [panel, compact]);
  const rows = useVirtualizer({
    count: Math.ceil(items.length / cols),
    getScrollElement: () => panel.current,
    getItemKey: (index) => items[index * cols].id,
    estimateSize: () => (compact ? 94 : 160),
    initialOffset: restore?.scroll || 0,
    initialRect: { width: window.innerWidth, height: window.innerHeight },
    scrollMargin: margin,
    gap: 12,
    overscan: 4,
  });
  useLayoutEffect(() => {
    rows.measure();
  }, [rows, cols, items]);
  useLayoutEffect(() => {
    if (!restore?.id || !margin) return;
    const index = items.findIndex((item) => item.id === restore.id);
    if (index >= 0) rows.scrollToIndex(Math.floor(index / cols), { align: "auto" });
  }, [rows, restore, items, cols, margin]);
  return (
    <div
      ref={root}
      style={{
        position: "relative",
        height: rows.getTotalSize(),
        flexShrink: 0,
      }}
    >
      {rows.getVirtualItems().map((row) => (
        <div
          key={String(row.key)}
          data-index={row.index}
          ref={rows.measureElement}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            display: "grid",
            gap: 12,
            gridTemplateColumns: "repeat(" + cols + ",minmax(0,1fr))",
            transform: "translateY(" + (row.start - margin) + "px)",
          }}
        >
          {items.slice(row.index * cols, (row.index + 1) * cols).map(children)}
        </div>
      ))}
    </div>
  );
}
