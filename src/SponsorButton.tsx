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
import { getLocale, useLang } from "./app/strings";
import { sponsorText } from "../extension/sponsorCopy.js";
import { basicAuthHeader, getApiBase, subscribeAuth } from "./app/auth";
import { sponsorLink } from "../extension/sponsorStore.js";
import {
  instanceBadge,
  type BadgeState,
} from "../extension/sponsorInstance.js";

export default function SponsorButton({
  trigger,
}: { trigger?: HTMLButtonElement } = {}) {
  useLang();
  const language = getLocale();
  const t = sponsorText(language);
  const [open, show] = useState(false),
    [badge, setBadge] = useState<BadgeState | null>(null),
    [busy, setBusy] = useState(false),
    [key, write] = useState(""),
    [error, report] = useState<"" | "invalidKey" | "connection">("");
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
        t("removeAll"),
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
            ? "invalidKey"
            : "connection",
        );
    } finally {
      if (target === client.current) setBusy(false);
    }
  }
  const label = active ? t("button") + " ✓" : t("button");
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
              aria-label={t("close")}
              onClick={close}
            >
              ×
            </button>
            <span className="sp-medal" aria-hidden="true" />
            <span className="sp-rank">
              {t("sponsor")}
            </span>
            <h2 className="sp-title" id="dfsp-title">
              {t("thanks")}
            </h2>
            <p className="sp-message">
              {t("thankYou")}
            </p>
            <a
              className="sp-support"
              href={sponsorLink(language, true)}
              target="_blank"
              rel="noreferrer"
            >
              {t("support")}{" "}
              <span aria-hidden="true">↗</span>
            </a>
            <Button aria-pressed={dusk} onClick={switchDusk}>
              {dusk
                ? t("restore")
                : t("dusk")}
            </Button>
            {error && <div role="alert">{t(error)}</div>}
            <div className="sp-footer">
              <div className="sp-scope">
                {badge.offline ? (
                  <span role="status">
                    {t("cached")}
                  </span>
                ) : (
                  <>
                    <span className="sp-state">
                      {t("driveActive")}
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
                  ? t("retry")
                  : t("removeDrive")}
              </button>
            </div>
          </Box>
        ) : (
          <>
            <DialogTitle id="dfsp-title">
              {t("button")}
            </DialogTitle>
            <DialogContent>
              <Stack spacing={2}>
                <Typography fontWeight={700}>
                  {t("help")}
                </Typography>
                <Typography variant="body2">
                  {t("driveIntro")}
                </Typography>
                <Box sx={{display:"flex",justifyContent:"space-between",flexWrap:"wrap",gap:1,p:2,borderRadius:3,color:"#f8ecff",background:"linear-gradient(114deg,#30203e,#684087)"}}>
                  <Typography variant="body2" fontWeight={700}>{t("preview")}</Typography>
                  <Typography variant="caption">{t("appearance")}</Typography>
                </Box>
                <Stack direction="row" flexWrap="wrap">
                  <Button
                    variant="contained"
                    href={sponsorLink(language)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("apply")} ↗
                  </Button>
                  <Button
                    href={sponsorLink(language, true)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("support")} ↗
                  </Button>
                </Stack>
                {badge?.offline && (
                  <Typography role="status" color="text.secondary">
                    {t("offline")}
                  </Typography>
                )}
                <details>
                  <summary style={{ cursor: "pointer" }}>
                    {t("already")}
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
                    {t(error)}
                  </Typography>
                )}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={close}>{t("close")}</Button>
              <Button
                variant="outlined"
                disabled={busy || !badge || (!badge.offline && !key.trim())}
                onClick={submit}
              >
                {badge?.offline
                  ? t("retry")
                  : t("activateDrive")}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </>
  );
}
