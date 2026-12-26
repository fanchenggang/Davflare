import { useState } from "react";
import { Button, Stack, Typography } from "@mui/material";
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";
import { getLang } from "./app/strings";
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
  const zh = getLang() === "zh";
  const [result, setResult] = useState("");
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
      setResult(
        newer(manifest.version, version)
          ? (zh ? "可升级至 " : "Update available ") + version
          : zh
            ? "已是最新版本"
            : "Up to date",
      );
    } catch {
      setResult(zh ? "无法检查，请查看发布记录。" : "Check failed. See releases.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Stack component="footer" spacing={1} pt={2}>
      <Typography variant="subtitle1">Davflare · {manifest.version}</Typography>
      <Stack direction="row" flexWrap="wrap">
        <Button target="_blank" rel="noreferrer" href={repo}>
          ☆ Star on GitHub
        </Button>
        <Button
          target="_blank"
          rel="noreferrer"
          href={sponsorLink(zh)}
          startIcon={<FavoriteBorderIcon />}
        >
          {zh ? "赞助作者" : "Sponsor the author"}
        </Button>
        <Button target="_blank" rel="noreferrer" href={zh ? "https://davflare.com/zh/guides/" : "https://davflare.com/guides/"}>
          {zh ? "教程中心" : "Guides"} ↗
        </Button>
        <Button target="_blank" rel="noreferrer" href={repo + "/releases"}>
          {zh ? "发布记录" : "Releases"} ↗
        </Button>
        <Button disabled={pending} onClick={check}>
          {zh ? "在 GitHub 检查更新" : "Check GitHub for updates"}
        </Button>
      </Stack>
      <Typography role="status" variant="caption">
        {result}
      </Typography>
    </Stack>
  );
}
