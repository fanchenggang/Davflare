import React from "react";
import { Button, Slide, Toolbar, Typography } from "@mui/material";

import { getLang, strings, translate } from "./app/strings";
import { Z_INDEX, warmShadow } from "./app/theme";
import {
  LayersOutlined,
  Close as CloseIcon,
  ContentCopy as CopyIcon,
  ContentCut as CutIcon,
  Delete as DeleteIcon,
  Download as DownloadIcon,
  DriveFileMove as MoveIcon,
  Edit as RenameIcon,
  SelectAll as SelectAllIcon,
  Share as ShareIcon,
  Language as PublishIcon,
  PhotoLibrary as AlbumIcon,
  FolderShared as PublishDirIcon,
  MenuBook as PublishDocsIcon,
  Podcasts as PublishPodcastIcon,
  Inventory2 as PublishDownloadsIcon,
  AutoStories as PublishBookshelfIcon,
} from "@mui/icons-material";

function ActionButton({
  icon,
  label,
  onClick,
  disabled = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      color="inherit"
      size="small"
      disabled={disabled}
      onClick={onClick}
      sx={{ minWidth: 0, flexDirection: "column", gap: 0.25 }}
    >
      {icon}
      <Typography variant="caption" sx={{ textTransform: "none" }}>
        {label}
      </Typography>
    </Button>
  );
}

function MultiSelectToolbar({
  selectedKeys,
  onClose,
  onSelectAll,
  onOrganize,
  onCollect,
  onDownload,
  onRename,
  onDelete,
  onShare,
  onCopy,
  onCut,
  onMove,
  onPublish,
  canPublish = false,
  onPublishDir,
  onPublishDocs,
  canPublishDocs = false,
  onPublishAlbum,
  canPublishAlbum = false,
  onPublishPodcast,
  canPublishPodcast = false,
  onPublishDownloads,
  canPublishDownloads = false,
  onPublishBookshelf,
  canPublishBookshelf = false,
}: {
  selectedKeys: string[];
  onClose: () => void;
  onSelectAll: () => void;
  onCollect?: () => void;
  onOrganize?: () => void;
  onDownload: () => void;
  onRename: () => void;
  onDelete: () => void;
  onShare: () => void;
  onCopy: () => void;
  onCut: () => void;
  onMove: () => void;
  onPublish?: () => void;
  canPublish?: boolean;
  /** 发布为公开目录：与「发布为静态站」同样只在单选文件夹时可用（共用 canPublish）。 */
  onPublishDir?: () => void;
  /** 发布为文档站：多选里有 .md，或单选了一个文件夹（取当前层 .md）。 */
  onPublishDocs?: () => void;
  canPublishDocs?: boolean;
  onPublishAlbum?: () => void;
  canPublishAlbum?: boolean;
  /** 发布为播客：单选文件夹且当前层有音视频时可用。 */
  onPublishPodcast?: () => void;
  canPublishPodcast?: boolean;
  /** 发布为软件下载页：单选文件夹。 */
  onPublishDownloads?: () => void;
  canPublishDownloads?: boolean;
  /** 发布为 PDF 资料库：单选文件夹。 */
  onPublishBookshelf?: () => void;
  canPublishBookshelf?: boolean;
}) {
  const count = selectedKeys.length;

  return (
    <Slide direction="up" in={count > 0}>
      <Toolbar
        sx={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: Z_INDEX.multiSelectToolbar,
          backgroundColor: (theme) => theme.palette.background.paper,
          borderTop: "1px solid",
          borderColor: "divider",
          borderTopLeftRadius: 12,
          borderTopRightRadius: 12,
          boxShadow: (theme) =>
            warmShadow(theme.palette.mode === "dark", "0 -8px 24px", 0.08),
          justifyContent: "space-evenly",
          overflowX: "auto",
          gap: 0.5,
        }}
      >
        <ActionButton icon={<CloseIcon />} label={strings.close} onClick={onClose} />
        <ActionButton
          icon={<SelectAllIcon />}
          label={translate("itemsSuffix", { count })}
          onClick={onSelectAll}
        />
        <ActionButton
          icon={<CopyIcon />}
          label={strings.copy}
          disabled={count === 0}
          onClick={onCopy}
        />
        <ActionButton
          icon={<CutIcon />}
          label={strings.cut}
          disabled={count === 0}
          onClick={onCut}
        />
        <ActionButton
          icon={<MoveIcon />}
          label={strings.move}
          disabled={count === 0}
          onClick={onMove}
        />
        {onCollect && <ActionButton icon={<LayersOutlined/>} label={getLang()==="zh"?"加入集合":"Add to collection"} onClick={onCollect}/>}
        {onOrganize && <Button color="inherit" size="small" onClick={onOrganize}>{strings.aiOrganize}</Button>}
        <ActionButton
          icon={<DownloadIcon />}
          label={strings.download}
          disabled={count === 0}
          onClick={onDownload}
        />
        <ActionButton
          icon={<RenameIcon />}
          label={strings.rename}
          disabled={count !== 1}
          onClick={onRename}
        />
        <ActionButton
          icon={<ShareIcon />}
          label={strings.share}
          disabled={count !== 1}
          onClick={onShare}
        />
        {onPublish ? (
          <ActionButton
            icon={<PublishIcon />}
            label={strings.publishAsSite}
            disabled={!canPublish}
            onClick={onPublish}
          />
        ) : null}
        {onPublishDir ? (
          <ActionButton
            icon={<PublishDirIcon />}
            label={strings.publishAsDir}
            disabled={!canPublish}
            onClick={onPublishDir}
          />
        ) : null}
        {onPublishDocs ? (
          <ActionButton
            icon={<PublishDocsIcon />}
            label={strings.publishAsDocs}
            disabled={!canPublishDocs}
            onClick={onPublishDocs}
          />
        ) : null}
        {onPublishAlbum ? (
          <ActionButton
            icon={<AlbumIcon />}
            label={strings.publishAsAlbum}
            disabled={!canPublishAlbum}
            onClick={onPublishAlbum}
          />
        ) : null}
        {onPublishPodcast ? (
          <ActionButton
            icon={<PublishPodcastIcon />}
            label={strings.publishAsPodcast}
            disabled={!canPublishPodcast}
            onClick={onPublishPodcast}
          />
        ) : null}
        {onPublishDownloads ? (
          <ActionButton
            icon={<PublishDownloadsIcon />}
            label={strings.publishAsDownloads}
            disabled={!canPublishDownloads}
            onClick={onPublishDownloads}
          />
        ) : null}
        {onPublishBookshelf ? (
          <ActionButton
            icon={<PublishBookshelfIcon />}
            label={strings.publishAsBookshelf}
            disabled={!canPublishBookshelf}
            onClick={onPublishBookshelf}
          />
        ) : null}
        <ActionButton
          icon={<DeleteIcon />}
          label={strings.delete}
          disabled={count === 0}
          onClick={onDelete}
        />
      </Toolbar>
    </Slide>
  );
}

export default MultiSelectToolbar;
