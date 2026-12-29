import {
  Box,
  Divider,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
} from "@mui/material";
import {
  LayersOutlined,
  HomeOutlined,
  BookmarksOutlined,
  Close,
  FolderOutlined,
  ShareOutlined,
  Language,
  ImageOutlined,
  CollectionsBookmarkOutlined,
  DeleteOutline,
  SettingsOutlined,
  PushPinOutlined,
  AutoAwesomeOutlined,
} from "@mui/icons-material";
import SponsorButton from "./SponsorButton";
import StorageSummary from "./StorageSummary";
import { useFeatures } from "./app/features";
import { Route } from "./app/route";
import { FolderShortcut, useFolderShortcuts } from "./app/shortcuts";
import { getLocale, preview, strings } from "./app/strings";
import { sponsorPath } from "../shared/i18n/resolve.mjs";

export default function WorkspaceNavigation({
  route,
  navigate,
  onOpenShortcut,
  onBookmarks,
  storageUser,
  uploads = 0,
}: {
  onBookmarks?:()=>void;
  storageUser?: string | null;
  uploads?: number;
  route: Route;
  navigate: (route: Route) => void;
  onOpenShortcut: (item: FolderShortcut) => void;
}) {
  const { flags, config } = useFeatures();
  const { items, remove } = useFolderShortcuts();
  type Link = {
    kind: "home" | "bookmarks" | "collections" | "folder" | "shares" | "trash" | "sites" | "images" | "iconSubscriptions" | "mounts";
    label: string;
    icon: JSX.Element;
  };
  const workspace: Link[] = [
    { kind: "home", label: preview ? strings.driveHome : strings.workspaceNavigationHome, icon: <HomeOutlined /> },
    { kind: "folder", label: strings.files, icon: <FolderOutlined /> },
    { kind: "shares", label: strings.shares, icon: <ShareOutlined /> },
    { kind: "trash", label: strings.trash, icon: <DeleteOutline /> },
  ];
  workspace.splice(2, 0, { kind: "collections", label: preview ? strings.driveCollections : strings.collectionControlsCollections, icon: <LayersOutlined/> });
  if (onBookmarks) workspace.splice(2, 0, { kind: "bookmarks", label: preview ? strings.driveBookmarks : strings.settingsViewBookmarks, icon: <BookmarksOutlined/> });
  if (config?.mountsEnabled) workspace.push({ kind: "mounts", label: strings.externalStorage, icon: <Language /> });
  const apps: Link[] = [];
  if (flags.sites)
    apps.push({ kind: "sites", label: strings.sitesSection, icon: <Language /> });
  if (flags.imageHost) {
    apps.push({ kind: "images", label: strings.imagesSection, icon: <ImageOutlined /> });
    apps.push({ kind: "iconSubscriptions", label: strings.iconSubscriptionsTitle, icon: <CollectionsBookmarkOutlined /> });
  }
  return (
    <Box
      component="nav"
      aria-label={strings.navigation}
      sx={{
        width: 232,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        px: 1.5,
        py: 1.5,
        gap: 1,
        bgcolor: "background.paper",
        borderRight: "1px solid",
        borderColor: "divider",
        overflowY: "auto",
      }}
    >
      {[
        { title: strings.workspace, links: workspace },
        { title: strings.workspaceApps, links: apps },
      ].map(
        ({ title, links }) =>
          links.length > 0 && (
            <Box key={title}>
              <Typography
                variant="overline"
                color="text.secondary"
                sx={{ px: 1.5, letterSpacing: 1.5 }}
              >
                {title}
              </Typography>
              <List disablePadding>
                {links.map((link) => (
                  <ListItemButton
                    key={link.kind}
                    selected={route.kind === link.kind}
                    onClick={() =>
                      link.kind==="bookmarks" ? onBookmarks?.() : navigate(
                        link.kind === "folder"
                          ? { kind: "folder", path: "" }
                          : { kind: link.kind }
                      )
                    }
                    sx={{
                      borderRadius: "10px",
                      mb: 0.5,
                      minHeight: 44,
                      "&.Mui-selected": {
                        color: "primary.main",
                        "& .MuiListItemIcon-root": { color: "primary.main" },
                      },
                    }}
                  >
                    <ListItemIcon sx={{ minWidth: 36 }}>{link.icon}</ListItemIcon>
                    <ListItemText
                      primary={link.label}
                      primaryTypographyProps={{
                        fontSize: 14,
                        fontWeight: route.kind === link.kind ? 700 : 500,
                      }}
                    />
                  </ListItemButton>
                ))}
              </List>
            </Box>
          )
      )}
      <Divider sx={{ my: 1 }} />
      <Typography
        variant="overline"
        color="text.secondary"
        sx={{ px: 1.5, letterSpacing: 1.5 }}
      >
        {strings.shortcuts}
      </Typography>
      {!items.length && (
        <Typography variant="caption" sx={{ px: 1.5, lineHeight: 1.8 }}>
          {strings.shortcutsHint}
        </Typography>
      )}
      <List disablePadding sx={{ flexGrow: 1 }}>
        {items.map((item) => (
          <Box key={item.path} sx={{ display: "flex", alignItems: "center", minWidth: 0 }}>
            <ListItemButton
              onClick={() => onOpenShortcut(item)}
              title={item.path || "/"}
              sx={{ minWidth: 0, borderRadius: 2 }}
            >
              <ListItemIcon sx={{ minWidth: 30 }}>
                <PushPinOutlined sx={{ fontSize: 17 }} />
              </ListItemIcon>
              <ListItemText
                primary={item.name}
                primaryTypographyProps={{ noWrap: true, fontSize: 13 }}
              />
            </ListItemButton>
            <IconButton
              size="small"
              aria-label={`${strings.removeShortcut}: ${item.name}`}
              onClick={() => remove(item.path)}
            >
              <Close sx={{ fontSize: 15 }} />
            </IconButton>
          </Box>
        ))}
      </List>
      <Divider />
      {flags.mcp && flags.apiKey && (
        <ListItemButton
          sx={{ borderRadius: 2, flex: "0 0 auto" }}
          selected={route.kind === "mcp"}
          onClick={() => navigate({ kind: "mcp" })}
        >
          <ListItemIcon sx={{ minWidth: 36 }}>
            <AutoAwesomeOutlined />
          </ListItemIcon>
          <ListItemText
            primary={strings.mcpPlayTitle}
            primaryTypographyProps={{ fontSize: 13 }}
          />
        </ListItemButton>
      )}
      <ListItemButton
        sx={{ borderRadius: 2, flex: "0 0 auto" }}
        selected={route.kind === "settings"}
        onClick={() => navigate({ kind: "settings" })}
      >
        <ListItemIcon sx={{ minWidth: 36 }}>
          <SettingsOutlined />
        </ListItemIcon>
        <ListItemText primary={strings.settings} primaryTypographyProps={{ fontSize: 14 }} />
      </ListItemButton>
      {preview ? <ListItemButton component="a" href={sponsorPath(getLocale())}>{strings.sponsor}</ListItemButton> : <SponsorButton />}
      {storageUser && route.kind !== "settings" && (
        <StorageSummary
          key={storageUser}
          uploads={uploads}
          onSettings={() => navigate({ kind: "settings" })}
        />
      )}
    </Box>
  );
}
