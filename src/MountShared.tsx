import { getApiBase } from "./app/auth";
import { useEffect, useState } from "react";
import { Alert, Button, CircularProgress } from "@mui/material";
import { mountJson, mountMessage } from "./app/mountApi";
import { getLang } from "./app/strings";
import type { Route } from "./app/route";

export type Navigate = (route: Route) => void;

export const tr = (zh: string, en: string) => (getLang() === "zh" ? zh : en);
export const join = (path: string, name: string) => (path ? path + "/" + name : name);
export const linkUrl = (token: string) => getApiBase() + "/share/" + token;
export const message = (e: unknown) => (e instanceof Error ? e.message : mountMessage("UPSTREAM_ERROR"));

export function useData<T>(path: string) {
  const [reload, setReload] = useState(0);
  const [state, set] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    const abort = new AbortController();
    set({});
    mountJson<T>(path, undefined, abort.signal).then(
      (data) => {
        if (!abort.signal.aborted) set({ data });
      },
      (e) => {
        if (!abort.signal.aborted) set({ error: message(e) });
      },
    );
    return () => abort.abort();
  }, [path, reload]);
  return {
    ...state,
    refresh: () => {
      set({});
      setReload((value) => value + 1);
    },
  };
}

export function Load({ error, refresh }: { error?: string; refresh: () => void }) {
  return error ? (
    <Alert severity="error" action={<Button onClick={refresh}>{tr("重试", "Retry")}</Button>}>
      {error}
    </Alert>
  ) : (
    <CircularProgress size={24} />
  );
}
