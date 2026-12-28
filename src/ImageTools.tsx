import { useState } from "react";
import {
  Box,
  Button,
  TextField,
  MenuItem,
  Typography,
  Stack,
  Checkbox,
  FormControlLabel,
} from "@mui/material";
import { PhotoOptions, inspectPhoto, photoLinks } from "./app/imageTools";
import { HostedImage } from "./app/images";
import { strings } from "./app/strings";
import { NotifyFn } from "./app/notify";

export default function ImageTools({
  images,
  options,
  change,
  notify,
}: {
  images: HostedImage[];
  options: PhotoOptions;
  change: (v: PhotoOptions) => void;
  notify: NotifyFn;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [wall, setWall] = useState(false);
  const [info, setInfo] = useState("");
  const available = images.filter((i) => !!i.url);
  const chosen = available.filter((i) => selected.includes(i.id));
  return (
    <Stack gap={1} mt={1}>
      <Stack direction="row" gap={1} flexWrap="wrap">
        <TextField
          size="small"
          select
          label={strings.photoOutput}
          value={options.format}
          sx={{ minWidth: 140 }}
          onChange={(e) => change({ ...options, format: e.target.value })}
        >
          <MenuItem value="original">{strings.photoOriginal}</MenuItem>
          <MenuItem value="webp">WebP</MenuItem>
          {!import.meta.env.VITE_EXTENSION_BUILD && <MenuItem value="avif">AVIF</MenuItem>}
        </TextField>
        <Button component="label">
          {strings.photoInfo}
          <input
            hidden
            type="file"
            accept="image/*"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                setInfo(await inspectPhoto(file));
              } catch {
                notify(strings.photoUnsupported, "error");
              }
            }}
          />
        </Button>
        {available.length > 0 && (
          <Button variant="outlined" onClick={() => setWall(!wall)}>
            {strings.photoGallery}
          </Button>
        )}
      </Stack>
      {info && <Typography variant="caption">{info}</Typography>}
      {options.format !== "original" && (
        <>
          <Typography variant="caption">{strings.photoHint}</Typography>
          <Stack gap={1} direction="row" flexWrap="wrap">
            <TextField
              size="small"
              type="number"
              label={strings.photoEdge}
              value={options.edge}
              inputProps={{ min: 64, max: 4096 }}
              onChange={(e) => change({ ...options, edge: Number(e.target.value) })}
            />
            <TextField
              size="small"
              label={strings.photoStamp}
              value={options.watermark}
              inputProps={{ maxLength: 100 }}
              onChange={(e) => change({ ...options, watermark: e.target.value })}
            />
            <label>
              {strings.photoQuality} {options.quality}
              <input
                type="range"
                min="1"
                max="100"
                value={options.quality}
                onChange={(e) => change({ ...options, quality: Number(e.target.value) })}
              />
            </label>
          </Stack>
        </>
      )}
      {wall && (
        <>
          <Stack direction="row" flexWrap="wrap" alignItems="center">
            <FormControlLabel
              control={
                <Checkbox
                  checked={!!chosen.length && chosen.length === available.length}
                  onChange={(e) =>
                    setSelected(e.target.checked ? available.map((i) => i.id) : [])
                  }
                />
              }
              label={strings.typeAll}
            />
            {["URL", "Markdown", "HTML"].map((mode) => (
              <Button
                key={mode}
                disabled={!chosen.length}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(photoLinks(chosen, mode));
                    notify(strings.imageUrlCopied, "success");
                  } catch {
                    notify(strings.copyFailed2, "error");
                  }
                }}
              >
                {strings.copy} {mode} ({chosen.length})
              </Button>
            ))}
          </Stack>
          <Box sx={{ columnWidth: "180px", columnGap: 1 }}>
            {available.map((i) => (
              <Box
                key={i.id}
                component="label"
                sx={{
                  display: "block",
                  breakInside: "avoid",
                  mb: 1,
                  cursor: "pointer",
                  overflow: "hidden",
                  borderRadius: 1,
                  bgcolor: "background.paper",
                }}
              >
                <img
                  src={i.url!}
                  loading="lazy"
                  alt={i.name}
                  referrerPolicy="no-referrer"
                  style={{ width: "100%", display: "block" }}
                />
                <Typography noWrap variant="caption" display="block">
                  <Checkbox
                    checked={selected.includes(i.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, i.id]
                          : selected.filter((id) => id !== i.id)
                      )
                    }
                  />
                  {i.name}
                </Typography>
              </Box>
            ))}
          </Box>
        </>
      )}
    </Stack>
  );
}
