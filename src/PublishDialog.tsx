import PublishSiteDialog from "./PublishSiteDialog";
import PublishAlbumDialog from "./PublishAlbumDialog";
import PublishPodcastDialog from "./PublishPodcastDialog";
import PublishDownloadsDialog from "./PublishDownloadsDialog";
import PublishBookshelfDialog from "./PublishBookshelfDialog";
import PublishDirDialog from "./PublishDirDialog";
import PublishDocsDialog, { DocsPublishSource } from "./PublishDocsDialog";
import type { FileItem } from "./app/types";
import type { NotifyFn } from "./app/notify";

const folders = {
  site: PublishSiteDialog,
  dir: PublishDirDialog,
  podcast: PublishPodcastDialog,
  downloads: PublishDownloadsDialog,
  bookshelf: PublishBookshelfDialog,
};
export type PublishRequest =
  | { kind: keyof typeof folders; folder: FileItem }
  | { kind: "docs"; source: DocsPublishSource }
  | { kind: "album"; images: FileItem[]; ignored: number };

export default function PublishDialog({
  request,
  ...props
}: {
  request: PublishRequest;
  onClose: () => void;
  onNotify: NotifyFn;
}) {
  if (request.kind === "docs")
    return <PublishDocsDialog open source={request.source} {...props} />;
  if (request.kind === "album")
    return (
      <PublishAlbumDialog
        open
        images={request.images}
        ignoredCount={request.ignored}
        {...props}
      />
    );
  const Dialog = folders[request.kind];
  return <Dialog open folder={request.folder} {...props} />;
}
