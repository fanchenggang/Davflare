import { useState, useEffect, useRef } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Stack,
  TextField,
} from "@mui/material";
import "../extension/sponsorThanks.css";
import { getLang } from "./app/strings";
import { basicAuthHeader, getApiBase, subscribeAuth } from "./app/auth";
import { sponsorLink } from "../extension/sponsorStore.js";
import {
  instanceBadge,
  type BadgeState,
} from "../extension/sponsorInstance.js";

export default function SponsorButton({
  trigger,
}: { trigger?: HTMLButtonElement } = {}) {
  const zh = getLang() === "zh";
  const t = (cn: string, en: string) => (zh ? cn : en);
  const [open, show] = useState(false),
    [badge, setBadge] = useState<BadgeState | null>(null),
    [busy, setBusy] = useState(false),
    [key, write] = useState(""),
    [error, report] = useState("");
  const active = badge?.active;
  const [dusk, toggle] = useState(false);
  const appearance = () => "davflare.dusk:" + getApiBase();
  function applyDusk(enabled: boolean) {
    toggle(enabled);
    window.dispatchEvent(
      new CustomEvent("davflare:appearance", { detail: enabled }),
    );
  }
  function updateAppearance(state: BadgeState | null) {
    setBadge(state);
    try {
      applyDusk(!!state?.active && localStorage.getItem(appearance()) === "1");
    } catch {
      applyDusk(false);
    }
  }
  function switchDusk() {
    try {
      localStorage.setItem(appearance(), dusk ? "0" : "1");
    } catch {
      /* Apply in this tab. */
    }
    applyDusk(!dusk);
  }
  const client = useRef<ReturnType<typeof instanceBadge> | null>(null);
  useEffect(() => {
    const connect = () => {
      client.current?.stop();
      close();
      setBusy(false);
      updateAppearance(null);
      const auth = basicAuthHeader();
      client.current = auth
        ? instanceBadge(getApiBase(), auth, updateAppearance)
        : null;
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
            ? t(
                "密钥无效，请检查后重试。",
                "Invalid Sponsor Key. Check it and try again.",
              )
            : t(
                "网盘未能保存更改，请检查连接和登录状态。",
                "Could not save changes. Check your connection and sign-in.",
              ),
        );
    } finally {
      if (target === client.current) setBusy(false);
    }
  }
  const label = active ? "❤️ Sponsor ✓" : t("❤️ 赞助作者", "❤️ Sponsor");
  useEffect(() => {
    if (!trigger) return;
    trigger.textContent = label;
    trigger.classList.toggle("is-sponsor", !!active);
    const openDialog = () => {
      show(true);
      void client.current?.refresh();
    };
    trigger.addEventListener("click", openDialog);
    return () => trigger.removeEventListener("click", openDialog);
  }, [trigger, label, active]);
  return (
    <>
      {!trigger && (
        <Button
          size="small"
          variant={active ? "outlined" : "text"}
          sx={{ alignSelf: "flex-start", mx: 1, my: 0.5, flexShrink: 0 }}
          onClick={() => {
            show(true);
            void client.current?.refresh();
          }}
        >
          {label}
        </Button>
      )}
      <Dialog
        open={open}
        onClose={close}
        fullWidth
        maxWidth="xs"
        aria-labelledby="dfsp-title"
      >
        {active ? (
          <Box
            className="sp-thanks"
            sx={({ palette }) => ({
              "--orange": palette.primary.main,
              "--orange-dark": palette.primary.dark,
              "--on-orange": palette.primary.contrastText,
              "--line": palette.divider,
              "--muted": palette.text.secondary,
              "--ok": palette.success.main,
              "--err": palette.error.main,
            })}
          >
            <button
              type="button"
              className="sp-close"
              aria-label={t("关闭", "Close")}
              onClick={close}
            >
              ×
            </button>
            <span className="sp-medal" aria-hidden="true" />
            <span className="sp-rank">
              {t("Davflare 赞助者", "Davflare Sponsor")}
            </span>
            <h2 className="sp-title" id="dfsp-title">
              {t("感谢你的支持", "Thank you for your support")}
            </h2>
            <p className="sp-message">
              {t(
                "你的赞助让我能继续用心打磨 Davflare。",
                "Your sponsorship gives me more time to improve Davflare.",
              )}
            </p>
            <a
              className="sp-support"
              href={sponsorLink(zh, true)}
              target="_blank"
              rel="noreferrer"
            >
              {t("赞助者服务", "Sponsor support")}{" "}
              <span aria-hidden="true">↗</span>
            </a>
            <Button aria-pressed={dusk} onClick={switchDusk}>
              {dusk
                ? t("恢复默认配色", "Restore default colors")
                : t("✦ 在本机使用暮光配色", "✦ Use Dusk on this device")}
            </Button>
            {error && <div role="alert">{error}</div>}
            <div className="sp-footer">
              <div className="sp-scope">
                {badge.offline ? (
                  <span role="status">
                    {t(
                      "暂时无法同步，显示缓存状态。",
                      "Sync unavailable. Showing cached status.",
                    )}
                  </span>
                ) : (
                  <>
                    <span className="sp-state">
                      {t("网盘徽章已激活", "Active on this drive")}
                    </span>
                    <span className="sp-origin" title={getApiBase()}>
                      {new URL(getApiBase()).host}
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                className={badge.offline ? "sp-submit retry" : "sp-submit"}
                disabled={busy}
                onClick={submit}
              >
                {badge.offline
                  ? t("重试同步", "Retry sync")
                  : t("移除网盘徽章", "Remove drive badge")}
              </button>
            </div>
          </Box>
        ) : (
          <>
            <DialogTitle id="dfsp-title">
              {t("❤️ 赞助作者", "❤️ Sponsor")}
            </DialogTitle>
            <DialogContent>
              <Stack spacing={2}>
                <Typography fontWeight={700}>
                  {t(
                    "支持文件同步、书签和备份恢复的持续维护",
                    "Help maintain file sync, bookmarks and recovery",
                  )}
                </Typography>
                <Typography variant="body2">
                  {t(
                    "全部功能永久免费。选择金额和渠道，填写邮箱提交申请。作者会邮件发送收款信息，核实到账后发送永久 Sponsor Key。仅在信任的网盘激活。密钥将保存到此网盘，连接它的所有客户端共享徽章。",
                    "All features stay free. Choose an amount and transfer method, then enter your email for instructions. Once your transfer is confirmed, the author will email a permanent Sponsor Key. Activate only on a trusted drive. It stores the key and shares the badge with all connected clients.",
                  )}
                </Typography>
                <Box sx={{display:"flex",justifyContent:"space-between",flexWrap:"wrap",gap:1,p:2,borderRadius:3,color:"#f8ecff",background:"linear-gradient(114deg,#30203e,#684087)"}}>
                  <Typography variant="body2" fontWeight={700}>{t("✦ 暮光配色预览","✦ Dusk preview")}</Typography>
                  <Typography variant="caption">{t("赞助专属外观","Sponsor appearance")}</Typography>
                </Box>
                <Stack direction="row" flexWrap="wrap">
                  <Button
                    variant="contained"
                    href={sponsorLink(zh)}
                    target="_blank"
                    rel="noreferrer"
                  >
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
                {badge?.offline && (
                  <Typography role="status" color="text.secondary">
                    {t(
                      "暂时无法同步。请检查网络、登录状态和网盘版本，离线时只显示缓存。",
                      "Sync unavailable. Check your connection, sign-in and drive version. Offline badges use cached status.",
                    )}
                  </Typography>
                )}
                <details>
                  <summary style={{ cursor: "pointer" }}>
                    {t("已有 Sponsor Key？", "Already have a Sponsor Key?")}
                  </summary>
                  <TextField
                    fullWidth
                    margin="normal"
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
                </details>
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
                variant="outlined"
                disabled={busy || !badge || (!badge.offline && !key.trim())}
                onClick={submit}
              >
                {badge?.offline
                  ? t("重试同步", "Retry sync")
                  : t("激活网盘徽章", "Activate drive badge")}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </>
  );
}
