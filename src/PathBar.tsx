import React, { useState } from "react";
import {
  Box,
  Button,
  useMediaQuery,
  Breadcrumbs,
  IconButton,
  Link,
  Menu,
  MenuItem,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  MoreHoriz,
  ArrowBack as ArrowBackIcon,
  ContentCopy as ContentCopyIcon,
  ExpandMore as ExpandMoreIcon,
  Folder as FolderIcon,
  PushPinOutlined,
  PushPin,
} from "@mui/icons-material";

import { normalizeFolderPath, useFolderShortcuts } from "./app/shortcuts";
import { NotifyFn } from "./app/notify";
import { warmShadow } from "./app/theme";
import { strings, translate } from "./app/strings";
import { fetchPath } from "./app/transfer";
import { FileItem } from "./app/types";

export type SearchScope = "folder" | "global";

function PathBar({
  cwd,
  onNavigate,
  stats,
  itemCount,
  searchScope,
  onSearchScopeChange,
  searchQuery,
  onNotify,
}: {
  cwd: string;
  onNavigate: (path: string) => void;
  stats: string;
  itemCount: number;
  searchScope: SearchScope;
  onSearchScopeChange: (scope: SearchScope) => void;
  searchQuery: string;
  onNotify: NotifyFn;
}) {
  const phone = useMediaQuery("(max-width:599.95px)");
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [showStats, setShowStats] = useState(false);
  const shortcuts = useFolderShortcuts();
  const pinned = shortcuts.items.some((item) => item.path === normalizeFolderPath(cwd));
  const togglePin = () =>
    shortcuts.toggle(cwd, cwd.split("/").filter(Boolean).pop() || strings.allFiles);
  const parts = cwd.replace(/\/$/, "").split("/").filter(Boolean);
  const atRoot = parts.length === 0;
  const pathText = atRoot ? "/" : `/${parts.join("/")}/`;
  const parentPath = atRoot || parts.length === 1 ? "" : `${parts.slice(0, -1).join("/")}/`;
  const [siblingsAnchor, setSiblingsAnchor] = useState<null | HTMLElement>(null);
  const [siblings, setSiblings] = useState<FileItem[] | null>(null);
  const openSiblings = async (event: React.MouseEvent<HTMLButtonElement>) => {
    setSiblingsAnchor(event.currentTarget);
    setSiblings(null);
    try {
      const items = await fetchPath(parentPath);
      setSiblings(items.filter((item) => item.isDir));
    } catch {
      setSiblings([]);
    }
  };
  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(pathText);
      onNotify(translate("pathCopied"), "success");
    } catch {
      onNotify(translate("copyFailed"), "error");
    }
  };

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        columnGap: 1,
        px: 1.5,
        pt: { xs: 0, sm: 1 },
      }}
    >
      <Box
        sx={{
          display: "flex",
          flex: "1 1 340px",
          minWidth: 0,
          alignItems: "center",
          gap: 0.5,
          "& .MuiIconButton-root": { width: { xs: 44, sm: 32 }, height: { xs: 44, sm: 32 } },
        }}
      >
        <IconButton
          size="small"
          aria-label={strings.goUp}
          disabled={atRoot}
          onClick={() =>
            onNavigate(parts.slice(0, -1).join("/") + (parts.length > 1 ? "/" : ""))
          }
          sx={{
            display: atRoot ? "none" : "inline-flex",
          }}
        >
          <ArrowBackIcon fontSize="small" />
        </IconButton>
        <Breadcrumbs
          separator="›"
          maxItems={phone ? 2 : 4}
          sx={{
            minWidth: 0,
            "& .MuiBreadcrumbs-ol": { flexWrap: { xs: "nowrap", sm: "wrap" } },
            "& .MuiBreadcrumbs-li:last-child": { minWidth: 0, flexShrink: 1 },
            "& .MuiBreadcrumbs-li:not(:last-child)": {
              flexShrink: { xs: 2, sm: 1 },
              minWidth: 0,
            },
            "& .MuiBreadcrumbs-li > *": {
              display: "block",
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            },
            "& .MuiBreadcrumbs-li": { maxWidth: "100%" },
            "& .MuiTypography-root": { fontWeight: 700, fontSize: "1rem" },
            "& .MuiLink-root": { fontWeight: 500, fontSize: "0.9rem" },
          }}
        >
          {parts.length === 0 ? (
            <Typography color="text.primary">{strings.allFiles}</Typography>
          ) : (
            <Link component="button" onClick={() => onNavigate("")}>
              {strings.allFiles}
            </Link>
          )}
          {parts.map((part, index) =>
            index === parts.length - 1 ? (
              <Typography key={index} title={part} color="text.primary">
                {part}
              </Typography>
            ) : (
              <Link
                key={index}
                component="button"
                onClick={() => onNavigate(parts.slice(0, index + 1).join("/") + "/")}
              >
                {part}
              </Link>
            )
          )}
        </Breadcrumbs>
        {phone ? (
          <>
            <Button size="small" color="inherit" aria-expanded={showStats}
              onClick={() => setShowStats(!showStats)}
              sx={{ minWidth: "auto", px: 1, flexShrink: 0, bgcolor: "background.default",
                color: "text.secondary", fontSize: 12, borderRadius: 2 }}>
              {translate("pathCount", { n: itemCount })}
              <ExpandMoreIcon sx={{ fontSize: 16, transform: showStats ? "rotate(180deg)" : undefined }} />
            </Button>
            <IconButton sx={{ ml: "auto" }} aria-label={strings.pathActions}
              aria-haspopup="menu" aria-expanded={!!menu} onClick={(e) => setMenu(e.currentTarget)}>
              <MoreHoriz />
            </IconButton>
            <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
              <MenuItem onClick={() => { setMenu(null); togglePin(); }}>
                {pinned ? strings.removeShortcut : strings.addShortcut}
              </MenuItem>
              <MenuItem onClick={() => { setMenu(null); void copyPath(); }}>{strings.copyPath}</MenuItem>
            </Menu>
          </>
        ) : (
        <>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{
            display: { xs: atRoot ? "block" : "none", md: "block" },
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            px: 1,
            py: 0.25,
            borderRadius: "999px",
            backgroundColor: "background.default",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {stats}
        </Typography>
        <Tooltip title={pinned ? strings.removeShortcut : strings.addShortcut}>
          <IconButton
            size="small"
            aria-label={pinned ? strings.removeShortcut : strings.addShortcut}
            onClick={togglePin}
            color={pinned ? "primary" : "default"}
          >
            {pinned ? <PushPin fontSize="small" /> : <PushPinOutlined fontSize="small" />}
          </IconButton>
        </Tooltip>
        <IconButton
          size="small"
          aria-label={strings.copyPath}
          onClick={copyPath}
          sx={{ flexShrink: 0 }}
        >
          <ContentCopyIcon fontSize="small" />
        </IconButton>
        </>
        )}
        {!atRoot && (
          <Tooltip title={strings.siblingFolders}>
            <IconButton
              size="small"
              aria-label={strings.siblingFolders}
              onClick={openSiblings}
              sx={{ flexShrink: 0, mr: -0.5 }}
            >
              <ExpandMoreIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        <Menu
          anchorEl={siblingsAnchor}
          open={Boolean(siblingsAnchor)}
          onClose={() => setSiblingsAnchor(null)}
        >
          {siblings === null && <MenuItem disabled>{strings.loading}</MenuItem>}
          {siblings !== null && siblings.length === 0 && (
            <MenuItem disabled>{strings.noSiblingFolder}</MenuItem>
          )}
          {siblings !== null &&
            siblings.map((item) => (
              <MenuItem
                key={item.key}
                selected={item.key === cwd.replace(/\/$/, "")}
                onClick={() => {
                  setSiblingsAnchor(null);
                  onNavigate(item.key);
                }}
              >
                <FolderIcon fontSize="small" sx={{ mr: 1, color: "primary.main" }} />
                {item.name}
              </MenuItem>
            ))}
        </Menu>
        {!phone && <Box sx={{ flexGrow: 1 }} />}
      </Box>
      {phone && showStats && <Typography variant="caption" color="text.secondary" sx={{ width: "100%", pb: 1 }}>{stats}</Typography>}
      <ToggleButtonGroup
        exclusive
        size="small"
        value={searchScope}
        onChange={(_, value: SearchScope | null) => {
          if (value) onSearchScopeChange(value);
        }}
        aria-label={strings.searchScope}
        sx={{
          display: searchQuery ? "inline-flex" : { xs: "none", md: "inline-flex" },
          backgroundColor: "background.default",
          "& .MuiToggleButton-root": {
            border: "none",
            px: 1.25,
            py: 0.25,
            fontSize: "0.75rem",
            "&.Mui-selected": {
              backgroundColor: "background.paper",
              color: "primary.main",
              boxShadow: (theme) =>
                warmShadow(theme.palette.mode === "dark", "0 1px 2px", 0.08),
            },
          },
        }}
      >
        <ToggleButton value="folder">{strings.searchHere}</ToggleButton>
        <ToggleButton value="global">{strings.searchAll}</ToggleButton>
      </ToggleButtonGroup>
      {searchQuery && !phone ? (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ width: "100%", overflowWrap: "anywhere", paddingTop: 0.5 }}
        >
          {searchScope === "global" ? strings.searchAll : strings.searchHere}：{searchQuery}
        </Typography>
      ) : null}
    </Box>
  );
}

export default PathBar;
