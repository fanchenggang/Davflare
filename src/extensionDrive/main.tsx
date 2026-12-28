import { useEffect, useMemo, useState } from "react";
import { createRoot, Root } from "react-dom/client";
import { type LocaleId } from "../../shared/i18n/resolve.mjs";
import { getLocale, setLang, subscribeLang, useLang } from "../app/strings";
import {
  Box,
  Button,
  CssBaseline,
  ThemeProvider,
  Typography,
  useMediaQuery,
} from "@mui/material";
import App from "../App";
import { createAppTheme } from "../app/theme";
import { ThemeModePreference } from "../app/prefs";
import {
  clearCredentials,
  getCredentials,
  setApiBase,
  setCredentials,
  subscribeAuth,
} from "../app/auth";
import { credentialsToExtRecord, extRecordToCredentials, type ExtCredentialRecord } from "./credentials";

// 扩展网盘视图:把 Web 端 App 直接挂进 bookmarks.html 的 #driveRoot,
// 取代原先的 iframe(实例 _headers 下发 X-Frame-Options: DENY,无法内嵌)。
// 挂载前完成三件事:API base 指向实例、chrome.storage 凭据播种进 App、
// 检查实例 origin 的可选 host 权限(/api/* 没有 CORS,必须授权后才能调用)。

const COPY = {
  en: {
    grantTitle: "Grant access to your instance",
    grantBody:
      "The drive view calls your instance's API directly, so Chrome needs permission to reach it.",
    grantButton: "Grant access",
    invalidInstance: "Invalid instance URL",
  },
  zh: {
    grantTitle: "授权访问你的网盘实例",
    grantBody: "网盘视图需要直接调用实例 API,请允许 Chrome 访问该地址。",
    grantButton: "授权访问",
    invalidInstance: "实例地址无效",
  },
  "zh-TW": {
    grantTitle: "允許存取您的雲端硬碟",
    grantBody: "雲端硬碟需直接呼叫執行個體的 API，請允許 Chrome 連線。",
    grantButton: "允許存取", invalidInstance: "執行個體網址無效",
  },
  ja: {
    grantTitle: "ドライブへのアクセスを許可",
    grantBody: "ドライブから API を呼び出すため、Chrome に接続を許可してください。",
    grantButton: "アクセスを許可", invalidInstance: "インスタンス URL が無効です",
  },
  ko: {
    grantTitle: "인스턴스 접근 허용",
    grantBody: "드라이브에서 API를 직접 호출하려면 Chrome의 서버 접근을 허용하세요.",
    grantButton: "접근 허용", invalidInstance: "인스턴스 URL이 잘못되었습니다",
  },
  de: {
    grantTitle: "Zugriff auf deine Instanz erlauben",
    grantBody: "Der Cloud-Speicher ruft die API direkt auf. Erlaube Chrome den Zugriff auf deine Instanz.",
    grantButton: "Zugriff erlauben", invalidInstance: "Ungültige Instanz-URL",
  },
  ru: {
    grantTitle: "Разрешите доступ к серверу",
    grantBody: "Диск обращается к API напрямую. Разрешите Chrome подключаться к серверу.",
    grantButton: "Разрешить доступ", invalidInstance: "Неверный URL сервера",
  },
} as const;

declare const DavflareI18n: {
  ready: Promise<void>;
  language(): LocaleId;
  subscribe(listener: (id: LocaleId) => void): () => void;
  setPreference(id: LocaleId): Promise<void>;
};

let linked = false;
async function linkLocale() {
  if (typeof DavflareI18n === "undefined") return;
  await DavflareI18n.ready;
  if (!linked) {
    linked = true;
    DavflareI18n.subscribe(id => { void setLang(id, false); });
    subscribeLang(() => {
      const id = getLocale();
      if (id !== DavflareI18n.language()) void DavflareI18n.setPreference(id);
    });
  }
  await setLang(DavflareI18n.language(), false);
}

function instanceOrigin(instanceUrl: string): string | null {
  try {
    return new URL(instanceUrl).origin;
  } catch {
    return null;
  }
}

function DriveGate({ origin }: { origin: string }) {
  useLang();
  const lang = getLocale();
  const [themeMode, setThemeMode] = useState<ThemeModePreference>(
    () => window.DavflareTheme?.getPreference() ?? "system",
  );
  useEffect(
    () =>
      window.DavflareTheme?.subscribe((preference) => setThemeMode(preference)),
    [],
  );
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const effectiveMode =
    themeMode === "system" ? (prefersDark ? "dark" : "light") : themeMode;
  const theme = useMemo(() => createAppTheme(effectiveMode), [effectiveMode]);
  const [state, setState] = useState<"checking" | "need" | "ready">("checking");
  const pattern = `${origin}/*`;

  useEffect(() => {
    let alive = true;
    chrome.permissions
      .contains({ origins: [pattern] })
      .then((granted) => {
        if (alive) setState(granted ? "ready" : "need");
      })
      .catch(() => {
        if (alive) setState("need");
      });
    return () => {
      alive = false;
    };
  }, [pattern]);

  if (state === "ready")
    return (
      <App
        layout="embedded"
        themeMode={themeMode}
        onThemeModeChange={(mode) => {
          void window.DavflareTheme?.setPreference(mode);
        }}
      />
    );
  const copy = COPY[lang];
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box
        sx={{
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          p: 3,
        }}
      >
        <Box sx={{ maxWidth: 420, textAlign: "center" }}>
          <Typography variant="h6" gutterBottom>
            {state === "checking" ? "…" : copy.grantTitle}
          </Typography>
          {state === "need" && (
            <>
              <Typography variant="body2" color="text.secondary" paragraph>
                {copy.grantBody}
              </Typography>
              <Button
                variant="contained"
                onClick={() => {
                  // chrome.permissions.request 必须由用户手势触发,只能放在点击里
                  chrome.permissions
                    .request({ origins: [pattern] })
                    .then((granted) => setState(granted ? "ready" : "need"))
                    .catch(() => {});
                }}
              >
                {copy.grantButton}
              </Button>
            </>
          )}
        </Box>
      </Box>
    </ThemeProvider>
  );
}

declare const DavflareCredentials: {
  read(endpoint: string): Promise<ExtCredentialRecord>;
  save(endpoint: string, account: ExtCredentialRecord): Promise<void>;
};

let unsubscribeMirror: (() => void) | undefined;
async function seedCredentials(endpoint: string) {
  unsubscribeMirror?.();
  const record = await DavflareCredentials.read(endpoint);
  if (endpoint !== lastInstanceUrl) return;
  const creds = extRecordToCredentials(record);
  if (creds) setCredentials(creds);
  else clearCredentials();
  unsubscribeMirror = subscribeAuth(() => {
    void DavflareCredentials.save(endpoint, credentialsToExtRecord(getCredentials()));
  });
}

let root: Root | null = null;
let rootContainer: HTMLElement | null = null;
let lastTarget: HTMLElement | null = null;
let lastInstanceUrl = "";
let lastOrigin = "";

function mount(target: HTMLElement, instanceUrl: string) {
  lastTarget = target;
  lastInstanceUrl = instanceUrl;
  setApiBase(instanceUrl);
  const origin = instanceOrigin(instanceUrl);
  if (!origin) {
    target.textContent = COPY[getLocale()].invalidInstance;
    void linkLocale().then(() => {
      if (lastInstanceUrl === instanceUrl) target.textContent = COPY[getLocale()].invalidInstance;
    });
    return;
  }
  if (origin !== lastOrigin) {
    // 换实例必须重挂:App 里残留的目录路由/列表属于旧实例
    lastOrigin = origin;
    if (root) {
      root.unmount();
      root = null;
      rootContainer = null;
    }
  }
  void Promise.all([seedCredentials(instanceUrl), linkLocale()]).then(() => {
    if (instanceUrl !== lastInstanceUrl) return;
    if (!root || rootContainer !== target) {
      if (root) root.unmount();
      root = createRoot(target);
      rootContainer = target;
    }
    root.render(<DriveGate origin={origin} />);
  });
}

/** 刷新 = 整树重挂,App 状态归零后重新拉取列表 */
function reload() {
  if (!lastTarget || !lastInstanceUrl) return;
  if (root) {
    root.unmount();
    root = null;
    rootContainer = null;
  }
  mount(lastTarget, lastInstanceUrl);
}

declare global {
  interface Window {
    DavflareTheme?: {
      getPreference(): ThemeModePreference;
      setPreference(mode: ThemeModePreference): Promise<void>;
      subscribe(callback: (mode: ThemeModePreference) => void): () => void;
    };
    DavflareDrive?: {
      mount(target: HTMLElement, instanceUrl: string): void;
      reload(): void;
    };
  }
}

window.DavflareDrive = { mount, reload };
