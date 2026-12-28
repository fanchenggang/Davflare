import { useState } from "react";
import { Button, Stack, Typography } from "@mui/material";
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";
import { getLocale, useLang } from "./app/strings";
import { sitePath } from "../shared/i18n/resolve.mjs";
import { sponsorText } from "../extension/sponsorCopy.js";
import { sponsorLink } from "../extension/sponsorStore.js";
import manifest from "../extension/manifest.json";

const repo = "https://github.com/fanchenggang/Davflare";
export function newer(current: string, next: string) {
  const a = current.split(".").map(Number);
  const b = next.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i] > a[i];
  return false;
}
export default function ProjectLinks() {
  useLang();
  const id = getLocale();
  const t = sponsorText(id);
  const [result, setResult] = useState<{ key: "failed" | "latest" | "update"; version?: string }>();
  const [pending, setPending] = useState(false);
  async function check() {
    setPending(true);
    try {
      const response = await fetch(
        "https://api.github.com/repos/fanchenggang/Davflare/releases/latest",
        {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok) throw Error();
      const { tag_name } = (await response.json()) as { tag_name: string };
      const version = /^(?:extension-)?v(\d+\.\d+\.\d+)$/.exec(tag_name)?.[1];
      if (!version) throw Error();
      setResult({ key: newer(manifest.version, version) ? "update" : "latest", version });
    } catch {
      setResult({ key: "failed" });
    } finally {
      setPending(false);
    }
  }
  return (
    <Stack component="footer" spacing={1} pt={2}>
      <Typography variant="subtitle1">Davflare · {manifest.version}</Typography>
      <Stack direction="row" flexWrap="wrap">
        <Button target="_blank" rel="noreferrer" href={repo}>
          ☆ {t("star")}
        </Button>
        <Button
          target="_blank"
          rel="noreferrer"
          href={sponsorLink(id)}
          startIcon={<FavoriteBorderIcon />}
        >
          {t("authorLink")}
        </Button>
        <Button target="_blank" rel="noreferrer" href={"https://davflare.com" + sitePath(id, "guides/")}>
          {t("guides")} ↗
        </Button>
        <Button target="_blank" rel="noreferrer" href={repo + "/releases"}>
          {t("releases")} ↗
        </Button>
        <Button disabled={pending} onClick={check}>
          {t("check")}
        </Button>
      </Stack>
      <Typography role="status" variant="caption">
        {result && t(result.key).replace("{version}", result.version ?? "")}
      </Typography>
    </Stack>
  );
}
