import { useState, useEffect, useRef } from "react";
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
import { basicAuthHeader, getApiBase, subscribeAuth } from "./app/auth";
import { sponsorLink } from "../extension/sponsorStore.js";
import { instanceBadge, type BadgeState } from "../extension/sponsorInstance.js";

export default function SponsorButton() {
  const zh = getLang() === "zh";
  const t = (cn: string, en: string) => (zh ? cn : en);
  const [open, show] = useState(false),
    [badge, setBadge] = useState<BadgeState | null>(null),
    [busy, setBusy] = useState(false),
    [key, write] = useState(""),
    [error, report] = useState("");
  const active = badge?.active;
  const client = useRef<ReturnType<typeof instanceBadge> | null>(null);
  useEffect(() => {
    const connect = () => {
      client.current?.stop();
      close();
      setBusy(false);
      setBadge(null);
      const auth = basicAuthHeader();
      client.current = auth ? instanceBadge(getApiBase(), auth, setBadge) : null;
    };
    connect();
    const unsubscribe = subscribeAuth(connect);
    return () => {
      client.current?.stop();
      client.current = null;
      unsubscribe();
    };
  }, []);
  function close() {
    show(false);
    report("");
    write("");
  }
  async function submit() {
    const target = client.current;
    if (!target || !badge || busy) return;
    if (badge.offline) return target.refresh();
    if (
      active &&
      !window.confirm(
        t(
          "从此网盘移除徽章？所有连接的客户端都会失去徽章。",
          "Remove this badge for all clients connected to this drive?",
        ),
      )
    )
      return;
    setBusy(true);
    report("");
    try {
      await target.change(active ? null : key);
      if (target === client.current) write("");
    } catch (e) {
      if (target === client.current)
        report(
          e instanceof Error && e.message === "400"
            ? t("密钥无效，请检查后重试。", "Invalid Sponsor Key. Check it and try again.")
            : t(
                "网盘未能保存更改，请检查连接和登录状态。",
                "Could not save changes. Check your connection and sign-in.",
              ),
        );
    } finally {
      if (target === client.current) setBusy(false);
    }
  }
  return (
    <>
      <Button
        size="small"
        variant={active ? "outlined" : "text"}
        sx={{ alignSelf: "flex-start", mx: 1, my: 0.5, flexShrink: 0 }}
        onClick={() => {
          show(true);
          void client.current?.refresh();
        }}
      >
        {active ? "❤️ Sponsor ✓" : t("❤️ 赞助作者", "❤️ Sponsor")}
      </Button>
      <Dialog open={open} onClose={close} fullWidth maxWidth="xs" aria-labelledby="dfsp-title">
        <DialogTitle id="dfsp-title">
          {active ? t("❤️ 感谢赞助", "❤️ Thank you") : t("❤️ 赞助作者", "❤️ Sponsor")}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography variant="body2">
              {t(
                "全部功能永久免费。选择金额和渠道，填写邮箱提交申请。作者会邮件发送收款信息，核实到账后发送永久 Sponsor Key。仅在信任的网盘激活。密钥将保存到此网盘，连接它的所有客户端共享徽章。",
                "All features stay free. Choose an amount and transfer method, then enter your email for instructions. Once your transfer is confirmed, the author will email a permanent Sponsor Key. Activate only on a trusted drive. It stores the key and shares the badge with all connected clients.",
              )}
            </Typography>
            <Stack direction="row" flexWrap="wrap">
              <Button href={sponsorLink(zh)} target="_blank" rel="noreferrer">
                {t("申请赞助", "Sponsor the author")} ↗
              </Button>
              <Button href={sponsorLink(zh, true)} target="_blank" rel="noreferrer">
                {t("赞助者服务", "Sponsor support")} ↗
              </Button>
            </Stack>
            {badge?.offline && (
              <Typography role="status" color="text.secondary">
                {t(
                  "暂时无法同步。请检查网络、登录状态和网盘版本，离线时只显示缓存。",
                  "Sync unavailable. Check your connection, sign-in and drive version. Offline badges use cached status.",
                )}
              </Typography>
            )}
            {!active && (
              <TextField
                label="Sponsor Key"
                disabled={busy || !badge || badge.offline}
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
          <Button
            variant="contained"
            disabled={busy || !badge || (!badge.offline && !active && !key.trim())}
            onClick={submit}
          >
            {badge?.offline
              ? t("重试同步", "Retry sync")
              : active
                ? t("移除网盘徽章", "Remove drive badge")
                : t("激活网盘徽章", "Activate drive badge")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
