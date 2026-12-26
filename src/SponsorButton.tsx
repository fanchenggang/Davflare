import { useState, useEffect } from "react";
import {
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Stack,
  TextField,
} from "@mui/material";
import { getLang } from "./app/strings";
import {
  activeBadge,
  saveBadge,
  removeBadge,
  subscribeBadge,
  sponsorLink,
} from "../extension/sponsorStore.js";
export default function SponsorButton() {
  const zh = getLang() === "zh";
  const t = (cn: string, en: string) => (zh ? cn : en);
  const [open, show] = useState(false),
    [active, set] = useState(false),
    [key, write] = useState(""),
    [error, report] = useState("");
  useEffect(() => {
    let live = true;
    const update = () => {
      void activeBadge().then((v) => {
        if (live) set(v);
      });
    };
    update();
    const unsubscribe = subscribeBadge(update);
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);
  function close() {
    show(false);
    report("");
    write("");
  }
  async function submit() {
    try {
      if (active) await removeBadge();
      else if (!(await saveBadge(key))) {
        report(
          t(
            "密钥无效或当前浏览器不支持验证。",
            "Invalid key or unsupported browser.",
          ),
        );
        return;
      }
      write("");
      report("");
      set(await activeBadge());
    } catch {
      report(t("本地存储不可用。", "Local storage unavailable."));
    }
  }
  return (
    <>
      <Button
        size="small"
        variant={active ? "outlined" : "text"}
        sx={{ alignSelf: "flex-start", mx: 1, my: 0.5, flexShrink: 0 }}
        onClick={() => show(true)}
      >
        {active ? "❤️ Sponsor ✓" : t("❤️ 赞助作者", "❤️ Sponsor")}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        fullWidth
        maxWidth="xs"
        aria-labelledby="dfsp-title"
      >
        <DialogTitle id="dfsp-title">
          {active
            ? t("❤️ 感谢赞助", "❤️ Thank you")
            : t("❤️ 赞助作者", "❤️ Sponsor")}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography variant="body2">
              {t(
                "全部功能永久免费。选择金额和渠道，填写邮箱提交申请。作者会邮件发送收款信息，核实到账后发送永久 Sponsor Key。你可以在此离线激活徽章。",
                "All features stay free. Choose an amount and transfer method, then enter your email for instructions. Once your transfer is confirmed, the author will email a permanent Sponsor Key. Activate it offline here.",
              )}
            </Typography>
            <Stack direction="row" flexWrap="wrap">
              <Button href={sponsorLink(zh)} target="_blank" rel="noreferrer">
                {t("申请赞助", "Sponsor the author")} ↗
              </Button>
              <Button
                href={sponsorLink(zh, true)}
                target="_blank"
                rel="noreferrer"
              >
                {t("赞助者服务", "Sponsor support")} ↗
              </Button>
            </Stack>
            {!active && (
              <TextField
                label="Sponsor Key"
                placeholder="DFSP1.…"
                multiline
                minRows={3}
                spellCheck={false}
                autoComplete="off"
                value={key}
                onChange={(e) => write(e.target.value)}
              />
            )}
            {error && (
              <Typography color="error" role="alert">
                {error}
              </Typography>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>{t("关闭", "Close")}</Button>
          <Button variant="contained" onClick={submit}>
            {active
              ? t("移除本地徽章", "Remove local badge")
              : t("离线激活", "Activate offline")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
