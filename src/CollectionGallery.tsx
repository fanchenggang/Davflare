import { strings } from "./app/strings";
import { useRef } from "react";
import { Box, Dialog, Stack, Typography } from "@mui/material";
import {
  Close,
  ChevronLeft,
  ChevronRight,
  LockOutlined,
} from "@mui/icons-material";
import { sunset } from "../shared/collectionArt.mjs";
import type { Member } from "../shared/collections";
import { Thumbnail, Action } from "./CollectionControls";

export const galleryGrid = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fill,minmax(min(100%, max(150px, 22%)),1fr))",
  gap: { xs: 1.5, md: 2.5 },
};
export function Cover({
  name,
  count,
  detail,
}: {
  name: string;
  count: number;
  detail?: string;
}) {
  return (
    <Box
      sx={{
        isolation: "isolate",
        position: "relative",
        overflow: "hidden",
        borderRadius: "18px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "flex-start",
        gap: 0.75,
        p: { xs: 2.5, sm: 4 },
        minHeight: { xs: 148, sm: 208 },
        backgroundColor: "#412824",
        color: "white",
        "&:before,&:after": {
          content: '""',
          position: "absolute",
          inset: 0,
          zIndex: -1,
        },
        "&:before": {
          background:
            'url("data:image/svg+xml,' +
            encodeURIComponent(sunset) +
            '") 59% 43%/cover',
        },
        "&:after": {
          background:
            "linear-gradient(90deg,#1e1025ed,#2a13286b 59%,#26132412)",
        },
      }}
    >
      <Stack
        direction="row"
        alignItems="center"
        gap={0.75}
        sx={{
          fontSize: 13,
          fontWeight: 600,
          color: "#fff3e5",
          letterSpacing: ".05em",
        }}
      >
        {detail && <LockOutlined sx={{ fontSize: 16 }} />}
        {detail
          ? strings.collectionGalleryPrivateCollection
          : strings.collectionGalleryCOLLECTION}{" "}
        · {count} {strings.folderItems}
      </Stack>
      <Typography
        component="h1"
        sx={{
          fontFamily: '"Songti SC", Georgia, serif',
          fontSize: { xs: 28, sm: 38 },
          fontWeight: 700,
          letterSpacing: ".045em",
          maxWidth: "100%",
          overflowWrap: "anywhere",
          lineHeight: 1.25,
          textShadow: "0 1px 5px #26182790",
        }}
      >
        {name}
      </Typography>
      {detail && (
        <Typography variant="body2" color="#fff3e5">
          {detail}
        </Typography>
      )}
    </Box>
  );
}
export function Viewer({
  images,
  current,
  select,
}: {
  images: Member[];
  current: string;
  select: (v: string) => void;
}) {
  const start = useRef(0);
  const at = images.findIndex((x) => x.id === current);
  if (at < 0) return null;
  const step = (d: number) =>
    select(images[(at + d + images.length) % images.length].id);
  return (
    <Dialog
      open
      fullWidth
      maxWidth="lg"
      aria-label={strings.collectionGalleryPhotoViewer}
      onClose={() => select("")}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") step(-1);
        if (e.key === "ArrowRight") step(1);
      }}
      PaperProps={{
        sx: {
          m: 1,
          width: "100%",
          background: "#171517",
          color: "#fff",
          "& button": { color: "inherit" },
        },
      }}
    >
      <Box
        onTouchStart={(e) => {
          start.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          const d = start.current - e.changedTouches[0].clientX;
          if (Math.abs(d) > 50) step(Math.sign(d));
        }}
      >
        <Thumbnail key={current} item={images[at]} full />
      </Box>
      <Stack direction="row" alignItems="center" p={1} gap={1}>
        <Typography noWrap flex={1} aria-live="polite">
          {images[at].title}
        </Typography>
        {images.length > 1 && (
          <>
            <Action
              label={strings.collectionGalleryPreviousImage}
              icon={<ChevronLeft />}
              click={() => step(-1)}
            />
            {at + 1} / {images.length}
            <Action
              label={strings.collectionGalleryNextImage}
              icon={<ChevronRight />}
              click={() => step(1)}
            />
          </>
        )}
        <Action
          label={strings.siteAlbumClose}
          icon={<Close />}
          click={() => select("")}
        />
      </Stack>
    </Dialog>
  );
}
