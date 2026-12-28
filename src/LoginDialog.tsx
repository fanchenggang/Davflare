import React, { useState } from "react";
import { strings, translate, seven, getLocale, setLang, useLang } from "./app/strings";
import { ids, locales, type LocaleId } from "../shared/i18n/resolve.mjs";
import {
  Alert,
  Checkbox,
  FormControlLabel,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { authFetch, useAuth, utf8ToBase64 } from "./app/auth";

function LoginDialog() {
  useLang();
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const supportsSession =
    window.location.protocol === "https:" ||
    ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const [temporary, setTemporary] = useState(supportsSession);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!username || !password) return;
    setSubmitting(true);
    setError(null);

    try {
      const response = await authFetch(temporary ? "/api/session" : "/api/config", {
        method: temporary ? "POST" : "GET",
        headers: {
          Authorization: `Basic ${utf8ToBase64(`${username}:${password}`)}`,
        },
      });
      if (!response.ok) {
        setError("wrongCredentials");
      } else if (temporary) {
        const { nonce } = (await response.json()) as { nonce: string };
        if (!nonce) throw new Error();
        login({ username, password: "", session: nonce });
      } else {
        login({ username, password });
      }
    } catch {
      setError("networkError");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open fullWidth maxWidth="xs" aria-label={strings.loginTitle}>
      <form onSubmit={handleSubmit}>
        <DialogContent sx={{ pt: { xs: 4, sm: 5 } }}>
          <Box
            sx={{
              display: "grid",
              justifyItems: "center",
              gap: 0.75,
              mb: 3,
              textAlign: "center",
            }}
          >
            <Box
              component="img"
              src="/favicon.png"
              alt=""
              sx={{ width: 46, height: 46, mb: 1 }}
            />
            <Typography
              variant="h6"
              component="div"
              sx={{ fontWeight: 700, letterSpacing: "-0.03em", color: "primary.main" }}
            >
              Davflare
            </Typography>
            <DialogContentText sx={{ maxWidth: 300 }}>{strings.loginHint}</DialogContentText>
            {seven && (
              <select aria-label={strings.language} value={getLocale()}
                onChange={event => setLang(event.target.value as LocaleId)}
                style={{font: "inherit", padding: "6px 10px", borderRadius: 8}}>
                {ids.map(id => <option key={id} value={id}>{locales[id].name}</option>)}
              </select>
            )}
          </Box>
          <TextField
            autoFocus
            fullWidth
            label={strings.username}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            margin="dense"
          />
          <TextField
            fullWidth
            label={strings.password}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            margin="dense"
          />
          {supportsSession && (
            <FormControlLabel
              control={
                <Checkbox
                  checked={temporary}
                  onChange={(e) => setTemporary(e.target.checked)}
                />
              }
              label={strings.sessionOnly}
            />
          )}
          {!temporary && <Alert severity="warning">{strings.rememberWarning}</Alert>}
          {error && (
            <Alert severity="error" variant="outlined" sx={{ marginTop: 2 }}>
              {translate(error)}
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: { xs: 3, sm: 4 }, pt: 0 }}>
          <Button
            type="submit"
            variant="contained"
            size="large"
            fullWidth
            disableElevation
            disabled={submitting}
          >
            {submitting ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <CircularProgress size={16} color="inherit" />
                <span>{strings.loading}</span>
              </Stack>
            ) : (
              strings.login
            )}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default LoginDialog;
