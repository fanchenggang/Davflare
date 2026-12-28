import React, { useState } from "react";
import { Box, Menu, MenuItem, Paper, Typography } from "@mui/material";
import { CircularProgress } from "@mui/material";
import {
  LayersOutlined, BookmarksOutlined,
  HomeOutlined,
  Add as AddIcon,
  CloudUpload as CloudUploadIcon,
  CreateNewFolder as CreateNewFolderIcon,
  Folder as FolderIcon,
  NoteAdd as NoteAddIcon,
  ContentPasteGo as PasteShareIcon,
} from "@mui/icons-material";

import { useTransferQueue } from "./app/transferQueue";
import { strings } from "./app/strings";
import { MOTION, Z_INDEX } from "./app/theme";

function NavButton({
  icon,
  label,
  onClick,
  active = false,
  primary = false,
  badge,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  primary?: boolean;
  badge?: React.ReactNode;
}) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      sx={{
        // Give longer labels a share of the free space before wrapping.
        flex: "1 1 auto",
        minWidth: 44,
        px: 0.25,
        border: "none",
        background: "transparent",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 0.25,
        py: 1,
        minHeight: 56,
        cursor: "pointer",
        color: active ? "primary.main" : "text.primary",
        "&:active": { backgroundColor: "action.hover" },
        // 点按时图标弹性放大
        "&:active .nav-icon": {
          transform: "scale(1.18)",
        },
        "& .nav-icon": {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          ...(primary && {
            bgcolor: "primary.main", color: "primary.contrastText",
            borderRadius: "18px", px: 2, py: 0.25,
          }),
          transition: `transform ${MOTION.base}ms ${MOTION.spring}`,
        },
        "@media (prefers-reduced-motion: reduce)": {
          "&:active .nav-icon": { transform: "none" },
          "& .nav-icon": { transition: "none" },
        },
      }}
    >
      <Box className="nav-icon">{badge ?? icon}</Box>
      <Typography variant="caption" sx={{
        fontWeight: 700, lineHeight: 1.2, maxWidth: "100%", overflowWrap: "anywhere",
        fontSize: "clamp(0.6875rem, 2.95vw, 0.75rem)",
      }}>
        {label}
      </Typography>
    </Box>
  );
}

function MobileNav({
  visible,
  homeActive,
  onBookmarks,onCollections,collectionsActive,
  onHome,
  filesActive = false,
  onGoFiles,
  onUploadFile,
  onUploadFolder,
  onCreateFolder,
  onOpenTextPad,
  onOpenPasteShare,
}: {
  visible: boolean;
  onBookmarks?:()=>void; onCollections?:()=>void; collectionsActive?:boolean;
  homeActive?: boolean;
  onHome?: () => void;
  filesActive?: boolean;
  onGoFiles: () => void;
  onUploadFile: () => void;
  onUploadFolder: () => void;
  onCreateFolder: () => void;
  onOpenTextPad: () => void;
  onOpenPasteShare: () => void;
}) {
  const [uploadAnchor, setUploadAnchor] = useState<null | HTMLElement>(null);
  const [createAnchor, setCreateAnchor] = useState<null | HTMLElement>(null);
  const transferQueue = useTransferQueue();

  if (!visible) return null;

  const uploads = transferQueue.filter((task) => task.type === "upload");
  const activeUploads = uploads.filter((task) =>
    ["pending", "in-progress", "paused"].includes(task.status),
  ).length;
  const total = uploads.reduce((sum, task) => sum + task.total, 0);
  const loaded = uploads.reduce((sum, task) => sum + task.loaded, 0);
  const overallPercent = activeUploads > 0 && total > 0 ? Math.round((loaded / total) * 100) : 0;

  // 有任务进行中时，上传 tab 图标换成分进度环
  const uploadIcon =
    activeUploads > 0 ? (
      <Box sx={{ position: "relative", width: 24, height: 24 }}>
        <CircularProgress
          variant="determinate"
          value={overallPercent}
          color="inherit"
          size={30}
          thickness={3.5}
          sx={{ position: "absolute", left: -3, top: -3 }}
        />
        <CloudUploadIcon sx={{ fontSize: 20, position: "absolute", left: 2, top: 2 }} />
      </Box>
    ) : (
      <CloudUploadIcon />
    );

  return (
    <>
      <Paper
        elevation={8}
        sx={{
          display: { xs: "block", sm: "none" },
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: Z_INDEX.mobileNav,
          borderTopLeftRadius: 12,
          borderTopRightRadius: 12,
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "stretch" }}>
          {onHome && (
            <NavButton
              icon={<HomeOutlined />}
              label={strings.mobileNavWorkspace}
              active={homeActive}
              onClick={onHome}
            />
          )}
          <NavButton
            icon={<FolderIcon />}
            label={strings.files}
            active={filesActive}
            onClick={onGoFiles}
          />
          <NavButton
            icon={<CloudUploadIcon />}
            label={strings.upload}
            primary
            badge={onBookmarks&&!activeUploads?<AddIcon/>:uploadIcon}
            onClick={(event) => setUploadAnchor(event.currentTarget)}
          />
          {onBookmarks && <NavButton icon={<BookmarksOutlined/>} label={strings.collectionsBookmarks2} onClick={onBookmarks}/>}
          {onCollections && <NavButton icon={<LayersOutlined/>} active={collectionsActive} label={strings.mobileNavCollections} onClick={onCollections}/>}
          {!onBookmarks&&<NavButton
            icon={<AddIcon />}
            label={strings.create}
            onClick={(event) => setCreateAnchor(event.currentTarget)}
          />}
        </Box>
      </Paper>
      <Menu
        anchorEl={uploadAnchor}
        open={Boolean(uploadAnchor)}
        onClose={() => setUploadAnchor(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        transformOrigin={{ vertical: "bottom", horizontal: "center" }}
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
        {onBookmarks&&<MenuItem onClick={()=>{setCreateAnchor(uploadAnchor);setUploadAnchor(null)}}>{strings.create}…</MenuItem>}
      </Menu>
      <Menu
        anchorEl={createAnchor}
        open={Boolean(createAnchor)}
        onClose={() => setCreateAnchor(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        transformOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <MenuItem
          onClick={() => {
            setCreateAnchor(null);
            onCreateFolder();
          }}
        >
          <CreateNewFolderIcon fontSize="small" sx={{ mr: 1 }} />
          {strings.createFolder}
        </MenuItem>
        <MenuItem
          onClick={() => {
            setCreateAnchor(null);
            onOpenTextPad();
          }}
        >
          <NoteAddIcon fontSize="small" sx={{ mr: 1 }} />
          {strings.openTextPad}
        </MenuItem>
        <MenuItem
          onClick={() => {
            setCreateAnchor(null);
            onOpenPasteShare();
          }}
          data-testid="paste-share-open-mobile"
        >
          <PasteShareIcon fontSize="small" sx={{ mr: 1 }} />
          {strings.pasteShareTitle}
        </MenuItem>
      </Menu>
    </>
  );
}

export default MobileNav;
