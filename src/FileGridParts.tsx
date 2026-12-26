import React from "react";
import { Box, Grid, Skeleton } from "@mui/material";

import { Density, ViewMode } from "./app/prefs";
import { FileItem } from "./app/types";

function highlightName(name: string, query?: string): React.ReactNode {
  const q = (query || "").trim().toLowerCase();
  if (!q) return name;
  const lower = name.toLowerCase();
  if (!lower.includes(q)) return name;
  const nodes: React.ReactNode[] = [];
  let pos = 0;
  let index = lower.indexOf(q);
  let key = 0;
  while (index >= 0) {
    if (index > pos) nodes.push(name.slice(pos, index));
    nodes.push(
      <Box
        component="mark"
        key={key}
        sx={{
          backgroundColor: "transparent",
          color: "primary.main",
          fontWeight: 800,
          padding: 0,
        }}
      >
        {name.slice(index, index + q.length)}
      </Box>
    );
    key += 1;
    pos = index + q.length;
    index = lower.indexOf(q, pos);
  }
  if (pos < name.length) nodes.push(name.slice(pos));
  return nodes;
}

// Reserve the extension when the basename overflows. Keep one continuous
// highlight for searches that cross the last dot.
export function displayName(file: FileItem, query?: string, wrap = false) {
  const clamp = { whiteSpace: "normal", overflowWrap: "anywhere", display: "-webkit-box",
    WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" };
  const { name } = file;
  const dot = name.lastIndexOf(".");
  if (file.isDir || name.length <= 10 || dot < 1 || name.length - dot > 10 ||
      dot === name.length - 1 || query?.includes(".")) return wrap
    ? <Box component="span" sx={clamp}>{highlightName(name, query)}</Box>
    : highlightName(name, query);
  return (
    <Box component="span" sx={{ display: "flex", justifyContent: "inherit", alignItems: "end", minWidth: 0 }}>
      <Box component="span" sx={wrap ? clamp : { overflow: "hidden", textOverflow: "ellipsis" }}>
        {highlightName(name.slice(0, dot), query)}
      </Box>
      <Box component="span" sx={{ flexShrink: 0 }}>{highlightName(name.slice(dot), query)}</Box>
    </Box>
  );
}

export function FileGridSkeleton({
  view,
  density = "standard",
}: {
  view: ViewMode;
  density?: Density;
}) {
  const compact = density === "compact";
  if (view === "list") {
    return (
      <Box sx={{ px: 1.5, py: 1 }}>
        {Array.from({ length: 10 }).map((_, index) => (
          <Box
            key={index}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              py: compact ? 0.4 : 0.85,
              px: 1,
            }}
          >
            <Skeleton variant="rounded" width={20} height={20} />
            <Skeleton variant="rounded" width={28} height={28} />
            <Skeleton variant="text" sx={{ flex: 1 }} height={22} />
            <Skeleton variant="text" width={72} height={18} />
            <Skeleton variant="text" width={140} height={18} />
          </Box>
        ))}
      </Box>
    );
  }

  return (
    <Grid container spacing={2} sx={{ padding: 1.5 }}>
      {Array.from({ length: 12 }).map((_, index) => (
        <Grid key={index} size={{ xs: compact ? 4 : 6, sm: compact ? 3 : 4, md: compact ? 2 : 3, lg: 2 }}>
          <Box
            sx={{
              height: compact ? 128 : 168,
              borderRadius: 2,
              border: "1px solid",
              borderColor: "divider",
              backgroundColor: "background.paper",
              p: 1.5,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 1,
            }}
          >
            <Skeleton variant="rounded" width={64} height={64} />
            <Skeleton variant="text" width="80%" />
            <Skeleton variant="text" width="50%" />
          </Box>
        </Grid>
      ))}
    </Grid>
  );
}
