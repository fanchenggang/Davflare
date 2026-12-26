import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  DialogActions,
  FormControlLabel,
  Checkbox,
  TextField,
  Stack,
  Typography,
} from "@mui/material";
import { strings, getLang } from "./app/strings";
import { ShareInfo } from "./app/types";
import { authFetch } from "./app/auth";

export async function updateShare(token: string, patch: Record<string, unknown>) {
  const response = await authFetch("/api/shares?token=" + encodeURIComponent(token), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!response.ok) throw new Error(strings.shareUpdateFailed);
}

export default function ShareOptions({
  share,
  onClose,
  onSaved,
  onError,
}: {
  share: ShareInfo;
  onClose: () => void;
  onSaved: () => void;
  onError: () => void;
}) {
  const [hidden, setHidden] = useState(!!share.hideAttribution);
  const [brand, setBrand] = useState(share.brand || "");
  const [logo, setLogo] = useState(share.logo || "");
  const [accent, setAccent] = useState(share.accent || "#f38020");
  const [limit, setLimit] = useState(String(share.limit || 0));
  const [track, setTrack] = useState(!!share.track);
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>
        {strings.linkOptions} · {share.name}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} mt={1}>
          <TextField
            label={strings.brandTitle}
            value={brand}
            inputProps={{ maxLength: 80 }}
            onChange={(e) => setBrand(e.target.value)}
          />
          <TextField
            label={strings.brandIcon}
            value={logo}
            inputProps={{ maxLength: 8 }}
            onChange={(e) => setLogo(e.target.value)}
          />
          <TextField
            type="color"
            label={strings.accentColor}
            value={accent}
            onChange={(e) => setAccent(e.target.value)}
          />
          <TextField
            type="number"
            label={strings.limitDownloads}
            value={limit}
            inputProps={{ min: 0, max: 1000000 }}
            onChange={(e) => setLimit(e.target.value)}
          />
          <FormControlLabel
            control={
              <Checkbox
                checked={track || Number(limit) > 0}
                disabled={Number(limit) > 0}
                onChange={(e) => setTrack(e.target.checked)}
              />
            }
            label={strings.trackVisits}
          />
          <FormControlLabel control={<Checkbox checked={!hidden} onChange={e => setHidden(!e.target.checked)} />}
            label={getLang() === "zh" ? "显示 Davflare 项目链接" : "Show Davflare project link"} />
          <Typography variant="caption">{strings.limitHint}</Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{strings.cancel}</Button>
        <Button
          variant="contained"
          disabled={saving || !/^\d+$/.test(limit) || Number(limit) > 1000000}
          onClick={async () => {
            setSaving(true);
            try {
              await updateShare(share.token, {
                hideAttribution: hidden,
                brand,
                logo,
                accent,
                limit: Number(limit),
                track,
              });
              onSaved();
            } catch {
              setSaving(false);
              onError();
            }
          }}
        >
          {strings.save}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
