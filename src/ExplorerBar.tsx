import { usePendingAction } from "./app/usePendingAction";
import { alpha } from "@mui/material/styles";
import { useState } from "react";
import {
  Box,
  Button,
  ButtonGroup,
  Chip,
  Drawer,
  Popover,
  ListItemIcon,
  useMediaQuery,
  FormControlLabel,
  IconButton,
  Menu,
  MenuItem,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  MoreHoriz,
  ArrowBack,
  StarOutline,
  Tune,
  Close,
  ArrowDropDown as ArrowDropDownIcon,
  CloudUpload as CloudUploadIcon,
  ContentPaste as PasteIcon,
  CreateNewFolder as CreateNewFolderIcon,
  GridView as GridViewIcon,
  NoteAdd as NoteAddIcon,
  ContentPasteGo as PasteShareIcon,
  Sort as SortIcon,
  DensityMedium as DensityMediumIcon,
  DensitySmall as DensitySmallIcon,
  History as HistoryIcon,
  Storage as WebDavIcon,
  VpnKey as ApiIcon,
  ViewList as ViewListIcon,
} from "@mui/icons-material";

import QuickAccessMenu from "./QuickAccessMenu";
import { FolderShortcut } from "./app/shortcuts";
import { useFeatures } from "./app/features";
import { Density, FileTypeFilter, SortField, SortPref, ViewMode } from "./app/prefs";
import { RecentEntry } from "./app/recent";
import { strings, translate } from "./app/strings";
import { warmShadow } from "./app/theme";

export type ExplorerSection =
  | "folder"
  | "mounts"
  | "shares"
  | "trash"
  | "sites"
  | "images"
  | "iconSubscriptions"
  | "settings"
  | "setup"
  | "mcp";

// labelKey 延迟到渲染时取 strings，避免模块级快照导致语言切换后标签不变。
const TYPE_FILTERS: Array<{ value: FileTypeFilter; labelKey: string }> = [
  { value: "all", labelKey: "typeAll" },
  { value: "image", labelKey: "typeImage" },
  { value: "video", labelKey: "typeVideo" },
  { value: "doc", labelKey: "typeDoc" },
  { value: "other", labelKey: "typeOther" },
];

function ExplorerBar({
  onLibrary,
  onWorkspace,
  showSections = true,
  onOpenShortcut,
  section,
  onSectionChange,
  onUploadFile,
  onUploadFolder,
  onCreateFolder,
  onOpenTextPad,
  onOpenPasteShare,
  onPaste,
  canPaste,
  clipboardCount,
  clipboardMode,
  view,
  onViewChange,
  sort,
  onSortChange,
  onOpenWebDav,
  onOpenApi,
  days = 0, setDays, sizeBand = "", setSizeBand,
  typeFilter,
  onTypeFilterChange,
  showHidden,
  onShowHiddenChange,
  density,
  onDensityChange,
  recents,
  onClearRecent,
  onOpenRecent,
}: {
  onLibrary?: () => void;
  onWorkspace?: () => void;
  showSections?: boolean;
  onOpenShortcut?: (item: FolderShortcut) => void;
  section: ExplorerSection;
  onSectionChange: (section: ExplorerSection) => void;
  onUploadFile: () => void;
  onUploadFolder: () => void;
  onCreateFolder: () => void;
  onOpenTextPad: () => void;
  onOpenPasteShare: () => void;
  onPaste: () => void | Promise<void>;
  canPaste: boolean;
  clipboardCount: number;
  clipboardMode: "copy" | "cut" | null;
  view: ViewMode;
  onViewChange: (view: ViewMode) => void;
  sort: SortPref;
  onSortChange: (sort: SortPref) => void;
  onOpenWebDav: () => void;
  onOpenApi: () => void;
  days?: number;
  setDays?: (days: number) => void;
  sizeBand?: "" | "small" | "large";
  setSizeBand?: (value: "" | "small" | "large") => void;
  typeFilter: FileTypeFilter;
  onTypeFilterChange: (filter: FileTypeFilter) => void;
  showHidden: boolean;
  onShowHiddenChange: (show: boolean) => void;
  density: Density;
  onDensityChange: (density: Density) => void;
  recents: RecentEntry[];
  onClearRecent?: () => void;
  onOpenRecent: (entry: RecentEntry) => void;
}) {
  const { pending, run } = usePendingAction();
  const [secondaryAnchor, setSecondaryAnchor] = useState<HTMLElement | null>(null);
  const [uploadAnchor, setUploadAnchor] = useState<null | HTMLElement>(null);
  const [sortAnchor, setSortAnchor] = useState<null | HTMLElement>(null);
  const [recentAnchor, setRecentAnchor] = useState<null | HTMLElement>(null);
  const { flags, config } = useFeatures();

  const changeSort = (field: SortField) => {
    onSortChange({
      field,
      order: sort.field === field && sort.order === "asc" ? "desc" : "asc",
    });
    setSortAnchor(null);
  };

  const inFolder = section === "folder";

  const phone = useMediaQuery("(max-width:599.95px)");
  const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null);
  const closeFilters = () => setFilterAnchor(null);
  const sizes = {small: "< 1 MB", large: "≥ 10 MB"};
  const age = (n: number) => translate("filterDays", { count: n });
  const filters = (
    <Box
      sx={{ p: 2, maxWidth: 400, mx: "auto", pb: "max(20px, env(safe-area-inset-bottom))" }}
    >
      <Box
        sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}
      >
        <Typography variant="subtitle1">{strings.fileFilters}</Typography>
        <IconButton aria-label={strings.close} onClick={closeFilters}>
          <Close />
        </IconButton>
      </Box>
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
        {TYPE_FILTERS.map((item) => {
          const active = typeFilter === item.value;
          const filtering = typeFilter !== "all";
          return (
            <Chip
              key={item.value}
              size="small"
              label={strings[item.labelKey]}
              clickable
              aria-pressed={active}
              color={active ? "primary" : "default"}
              variant={active ? "filled" : "outlined"}
              onClick={() => onTypeFilterChange(item.value)}
              sx={{
                borderRadius: "999px",
                height: { xs: 44, sm: 34 },
                fontWeight: 700,
                boxShadow: (t) =>
                  active && filtering
                    ? `0 0 0 2px ${alpha(t.palette.primary.main, 0.45)}`
                    : "none",
                "& .MuiChip-label": { px: 1.25 },
              }}
            />
          );
        })}
        {setDays && setSizeBand && <>
          <Typography variant="caption" color="text.secondary" width="100%">{strings.explorerBarUpdated}</Typography>
          {[1,7,30].map(n => <Chip key={n} label={age(n)} aria-pressed={days === n}
            color={days === n ? "primary" : "default"} onClick={() => setDays(days === n ? 0 : n)} />)}
          <Typography variant="caption" color="text.secondary" width="100%">{strings.explorerBarFileSize}</Typography>
          {(["small","large"] as const).map(key => <Chip key={key} label={sizes[key]} aria-pressed={key === sizeBand}
            color={key === sizeBand ? "primary" : "default"} onClick={() => setSizeBand(key === sizeBand ? "" : key)} />)}
          <Box width="100%"/>
          <Button size="small" onClick={()=>{setDays(0); setSizeBand(""); onTypeFilterChange("all"); onShowHiddenChange(false)}}>
            {strings.resetFileFilter}
          </Button>
        </>}
        <FormControlLabel
          sx={{ marginLeft: 0.5, marginRight: 0, whiteSpace: "nowrap" }}
          control={
            <Switch
              size="small"
              checked={showHidden}
              onChange={(event) => onShowHiddenChange(event.target.checked)}
              slotProps={{ input: { "aria-label": strings.showHidden } }}
            />
          }
          label={<Typography variant="caption">{strings.showHidden}</Typography>}
        />
      </Box>
    </Box>
  );
  const secondaryActions = [
    ...(phone
      ? [
          {
            label: strings.recent,
            icon: <HistoryIcon />,
            run: () => setRecentAnchor(secondaryAnchor),
          },
        ]
      : []),
    ...(inFolder
      ? [
          { label: strings.openTextPad, icon: <NoteAddIcon />, run: onOpenTextPad },
          { label: strings.pasteShareTitle, icon: <PasteShareIcon />, run: onOpenPasteShare },
        ]
      : []),
    ...(flags.webdav
      ? [{ label: strings.webdav, icon: <WebDavIcon />, run: onOpenWebDav }]
      : []),
    ...(flags.apiKey ? [{ label: strings.api, icon: <ApiIcon />, run: onOpenApi }] : []),
  ];

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 1,
        px: 1.5,
        py: { xs: 0, sm: 1 },
      }}
    >
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: { xs: 0, sm: 1 },
          "& .MuiIconButton-root": { width: { xs: 44, sm: 36 }, height: { xs: 44, sm: 36 } },
        }}
      >
        {!showSections && !inFolder && onWorkspace && (
          <Button size="small" startIcon={<ArrowBack />} onClick={onWorkspace}
            sx={{ mr: "auto", minHeight: 40, color: "text.secondary" }}>
            {strings.explorerBarBackToWorkspace}
          </Button>
        )}
        {showSections && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={section}
            onChange={(_, value: ExplorerSection | null) => {
              if (value) onSectionChange(value);
            }}
            aria-label={strings.pageSwitch}
            sx={{
              maxWidth: "100%",
              overflowX: "auto",
              flexShrink: 1,
              backgroundColor: "background.default",
              "& .MuiToggleButton-root": {
                border: "none",
                px: 1.5,
                "&.Mui-selected": {
                  backgroundColor: "background.paper",
                  color: "primary.main",
                  boxShadow: (theme) =>
                    warmShadow(theme.palette.mode === "dark", "0 1px 2px", 0.08),
                },
              },
            }}
          >
            <ToggleButton value="folder" aria-label={strings.files}>
              {strings.files}
            </ToggleButton>
            <ToggleButton value="shares" aria-label={strings.shares}>
              {strings.shares}
            </ToggleButton>
            {config?.mountsEnabled && (
              <ToggleButton value="mounts" aria-label={strings.externalStorage}>
                {strings.externalStorage}
              </ToggleButton>
            )}
            {flags.sites && (
              <ToggleButton value="sites" aria-label={strings.sitesSection}>
                {strings.sitesSection}
              </ToggleButton>
            )}
            {flags.imageHost && (
              <ToggleButton value="images" aria-label={strings.imagesSection}>
                {strings.imagesSection}
              </ToggleButton>
            )}
            {flags.imageHost && (
              <ToggleButton value="iconSubscriptions" aria-label={strings.iconSubscriptionsTitle}>
                {strings.iconSubscriptionsTitle}
              </ToggleButton>
            )}
            <ToggleButton value="trash" aria-label={strings.trash}>
              {strings.trash}
            </ToggleButton>
          </ToggleButtonGroup>
        )}

        {showSections && onOpenShortcut && <QuickAccessMenu onOpen={onOpenShortcut} />}
        <Menu
          anchorEl={recentAnchor}
          open={Boolean(recentAnchor)}
          onClose={() => setRecentAnchor(null)}
          PaperProps={{ sx: { minWidth: 240, maxWidth: 360 } }}
        >
          {recents.length === 0 ? (
            <MenuItem disabled>{strings.noRecent}</MenuItem>
          ) : (
            recents.map((entry) => (
              <MenuItem
                key={entry.key}
                onClick={() => {
                  setRecentAnchor(null);
                  onOpenRecent(entry);
                }}
              >
                <Typography noWrap title={entry.key} sx={{ maxWidth: 320 }}>
                  {entry.name}
                  {entry.isDir ? " /" : ""}
                </Typography>
              </MenuItem>
            ))
          )}
          {recents.length > 0 && onClearRecent && (
            <MenuItem divider={false} sx={{ borderTop: 1, borderColor: "divider", color: "text.secondary" }}
              onClick={() => { setRecentAnchor(null); onClearRecent(); }}>
              {strings.clearRecent}
            </MenuItem>
          )}
        </Menu>
        {inFolder && (
          <Box
            sx={{
              display: { xs: "none", sm: "flex" },
              alignItems: "center",
              gap: 0.75,
              minWidth: 0,
              flexWrap: "wrap",
            }}
          >
            <ButtonGroup variant="contained" size="small">
              <Button
                startIcon={<CloudUploadIcon />}
                onClick={onUploadFile}
                aria-label={strings.uploadFile}
              >
                {strings.upload}
              </Button>
              <Button
                size="small"
                aria-label={strings.moreUploadWays}
                onClick={(event) => setUploadAnchor(event.currentTarget)}
                sx={{ minWidth: 32, paddingX: 0.5 }}
              >
                <ArrowDropDownIcon />
              </Button>
            </ButtonGroup>
            <Menu
              anchorEl={uploadAnchor}
              open={Boolean(uploadAnchor)}
              onClose={() => setUploadAnchor(null)}
            >
              <MenuItem
                onClick={() => {
                  setUploadAnchor(null);
                  onUploadFile();
                }}
              >
                {strings.uploadFile}
              </MenuItem>
              <MenuItem
                onClick={() => {
                  setUploadAnchor(null);
                  onUploadFolder();
                }}
              >
                {strings.uploadFolder}
              </MenuItem>
            </Menu>

            <Button size="small" startIcon={<CreateNewFolderIcon />} onClick={onCreateFolder}>
              {strings.createFolder}
            </Button>
            {canPaste && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<PasteIcon />}
                loading={pending}
                onClick={() => run(onPaste)}
              >
                {strings.paste}
                {clipboardCount > 0 ? translate("itemsSuffix", { count: clipboardCount }) : ""}
              </Button>
            )}
            {clipboardMode && clipboardCount > 0 && !canPaste && (
              <Typography variant="caption" color="text.secondary">
                {translate("pastedItems", {
                  mode:
                    clipboardMode === "cut" ? translate("pastedCut") : translate("pastedCopy"),
                  count: clipboardCount,
                })}
              </Typography>
            )}
          </Box>
        )}

        <Button
          size="small"
          variant="text"
          startIcon={<HistoryIcon />}
          onClick={(event) => setRecentAnchor(event.currentTarget)}
          sx={{ color: "text.secondary", display: { xs: "none", sm: "inline-flex" } }}
        >
          {strings.recent}
        </Button>
        {inFolder && onLibrary && (
          <Tooltip title={strings.library}>
            <IconButton aria-label={strings.library} onClick={onLibrary}>
              <StarOutline />
            </IconButton>
          </Tooltip>
        )}
        {secondaryActions.length > 0 && (
          <Tooltip title={strings.more}>
            <IconButton
              aria-label={strings.more}
              aria-haspopup="menu"
              onClick={(event) => setSecondaryAnchor(event.currentTarget)}
            >
              <MoreHoriz />
            </IconButton>
          </Tooltip>
        )}
        <Menu
          open={Boolean(secondaryAnchor)}
          anchorEl={secondaryAnchor}
          onClose={() => setSecondaryAnchor(null)}
        >
          {secondaryActions.map(({ label, icon, run }) => (
            <MenuItem
              key={label}
              onClick={() => {
                setSecondaryAnchor(null);
                run();
              }}
            >
              <ListItemIcon>{icon}</ListItemIcon>
              {label}
            </MenuItem>
          ))}
        </Menu>
        {inFolder && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              marginLeft: "auto",
              gap: 0.5,
            }}
          >
            <Button
              startIcon={<Tune />}
              size="small"
              aria-label={strings.fileFilters}
              aria-expanded={Boolean(filterAnchor)}
              variant={typeFilter !== "all" || days || sizeBand || showHidden ? "contained" : "text"}
              sx={{
                minHeight: { xs: 44, sm: 36 },
                px: 1,
                minWidth: 0,
                "@media (max-width: 374px)": {
                  width: 44,
                  "& .MuiButton-startIcon": { margin: 0 },
                  "& .filter-name": { display: "none" },
                },
              }}
              onClick={(event) => setFilterAnchor(event.currentTarget)}
            >
              <span className="filter-name">
                {typeFilter === "all"
                  ? strings.fileFilters
                  : strings[
                      TYPE_FILTERS.find((item) => item.value === typeFilter)?.labelKey ??
                        "fileFilters"
                    ]}
                {days ? " · " + age(days) : ""}{sizeBand ? " · " + sizes[sizeBand] : ""}
              </span>
            </Button>
            {phone ? (
              <Drawer
                anchor="bottom"
                open={Boolean(filterAnchor)}
                onClose={closeFilters}
                PaperProps={{ sx: { borderRadius: "18px 18px 0 0" } }}
              >
                {filters}
              </Drawer>
            ) : (
              <Popover
                open={Boolean(filterAnchor)}
                anchorEl={filterAnchor}
                onClose={closeFilters}
                anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
                transformOrigin={{ horizontal: "right", vertical: "top" }}
              >
                {filters}
              </Popover>
            )}
            <Tooltip title={view === "grid" ? strings.switchToList : strings.switchToGrid}>
              <IconButton
                size="small"
                aria-label={strings.switchView}
                onClick={() => onViewChange(view === "grid" ? "list" : "grid")}
              >
                {view === "grid" ? <ViewListIcon /> : <GridViewIcon />}
              </IconButton>
            </Tooltip>
            <Tooltip
              title={density === "compact" ? strings.densityStandard : strings.densityCompact}
            >
              <IconButton
                size="small"
                aria-label={strings.density}
                onClick={() => onDensityChange(density === "compact" ? "standard" : "compact")}
              >
                {density === "compact" ? <DensityMediumIcon /> : <DensitySmallIcon />}
              </IconButton>
            </Tooltip>
            <Tooltip title={strings.sort}>
              <IconButton
                size="small"
                aria-label={strings.sort}
                color={sortAnchor ? "primary" : "default"}
                onClick={(event) => setSortAnchor(event.currentTarget)}
              >
                <SortIcon />
              </IconButton>
            </Tooltip>
            <Menu
              anchorEl={sortAnchor}
              open={Boolean(sortAnchor)}
              onClose={() => setSortAnchor(null)}
            >
              <MenuItem onClick={() => changeSort("name")}>
                {translate("sortByName")}（
                {sort.field === "name" ? (sort.order === "asc" ? "↑" : "↓") : ""}）
              </MenuItem>
              <MenuItem onClick={() => changeSort("size")}>
                {translate("sortBySize")}（
                {sort.field === "size" ? (sort.order === "asc" ? "↑" : "↓") : ""}）
              </MenuItem>
              <MenuItem onClick={() => changeSort("date")}>
                {translate("sortByDate")}（
                {sort.field === "date" ? (sort.order === "asc" ? "↑" : "↓") : ""}）
              </MenuItem>
              <MenuItem
                onClick={() => {
                  onSortChange({
                    ...sort,
                    order: sort.order === "asc" ? "desc" : "asc",
                  });
                  setSortAnchor(null);
                }}
              >
                {strings.toggleAscDesc}
              </MenuItem>
            </Menu>
          </Box>
        )}
      </Box>
    </Box>
  );
}

export default ExplorerBar;
