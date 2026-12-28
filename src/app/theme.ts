import { createTheme, Theme } from "@mui/material/styles";

export const ORANGE = "#f38020";

// 全局层叠顺序（替代散落的魔法数字）：文件卡片内浮层 < 底部导航 < 多选工具栏 < 全屏拖拽遮罩
export const Z_INDEX = {
  cardOverlay: 3,
  listHeader: 1,
  mobileNav: 90,
  multiSelectToolbar: 100,
  dragOverlay: 1400,
  previewPager: 2,
} as const;

// 动效 token：时长 ms / 缓动曲线统一管理，替代散落各组件的字面量。
// prefers-reduced-motion 下由 CssBaseline 的全局兜底统一禁用。
export const MOTION = {
  fast: 150,
  base: 180,
  enter: 220,
  /** 弹性缓动（底部导航、气泡等「弹出」感） */
  spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
} as const;

export type ThemeMode = "light" | "dark";

/**
 * 暖色调阴影：亮色模式用暖黑低 alpha（与纸面协调，沿用既有视觉）；
 * 暗色模式下暖黑在深底上不可见，改用纯黑并按比例加深补偿。
 * geometry 为阴影的长度部分，如 "0 6px 16px"（底部工具栏可为负 y）。
 */
export function warmShadow(
  dark: boolean,
  geometry: string,
  alpha: number
): string {
  const color = dark
    ? `rgba(0, 0, 0, ${Math.min(0.6, alpha * 3)})`
    : `rgba(32, 36, 44, ${alpha})`;
  return `${geometry} ${color}`;
}

declare module "@mui/material/styles" {
  interface Palette {
    surface: {
      /** 代码/文本预览内嵌面板背景 */
      code: string;
      /** 代码面板行号栏背景 */
      codeGutter: string;
      /** 代码面板文字颜色 */
      codeText: string;
      /** 全屏遮罩的半透明底色 */
      overlay: string;
    };
  }
  interface PaletteOptions {
    surface?: {
      code?: string;
      codeGutter?: string;
      codeText?: string;
      overlay?: string;
    };
  }
}

const palettes: Record<
  ThemeMode,
  {
    backgroundDefault: string;
    backgroundPaper: string;
    divider: string;
    textPrimary: string;
    textSecondary: string;
    textCaption: string;
    hover: string;
    selected: string;
    focusRing: string;
    secondary: string;
    linkColor: string;
    code: string;
    codeGutter: string;
    codeText: string;
    overlay: string;
  }
> = {
  light: {
    backgroundDefault: "#f7f8fa",
    backgroundPaper: "#ffffff",
    divider: "rgba(32, 36, 44, 0.115)",
    textPrimary: "#0f172a",
    textSecondary: "rgba(32, 36, 44, 0.64)",
    textCaption: "rgba(32, 36, 44, 0.62)",
    hover: "rgba(243, 128, 32, 0.06)",
    selected: "rgba(243, 128, 32, 0.12)",
    focusRing: "rgba(243, 128, 32, 0.16)",
    secondary: "#626c7a",
    linkColor: "#ad4c00",
    code: "#f5f6f8",
    codeGutter: "#e9ecf0",
    codeText: "#1f2328",
    overlay: "rgba(245, 246, 248, 0.88)",
  },
  dark: {
    backgroundDefault: "#171b21",
    backgroundPaper: "#1c2027",
    divider: "rgba(255, 255, 255, 0.13)",
    textPrimary: "#edf0f5",
    textSecondary: "rgba(237, 240, 245, 0.66)",
    textCaption: "rgba(237, 240, 245, 0.6)",
    hover: "rgba(243, 128, 32, 0.12)",
    selected: "rgba(243, 128, 32, 0.22)",
    focusRing: "rgba(243, 128, 32, 0.28)",
    secondary: "#a6b0bf",
    linkColor: "#ff9a45",
    code: "#171b21",
    codeGutter: "#111419",
    codeText: "#e1e6ed",
    overlay: "rgba(19, 22, 27, 0.82)",
  },
};

export function createAppTheme(mode: ThemeMode = "light", dusk = false, locale?: object): Theme {
  const p = palettes[mode];
  return createTheme({
    palette: {
      mode,
      primary: {
        main: dusk
          ? mode === "dark"
            ? "#efb8ff"
            : "#78409f"
          : mode === "dark"
            ? "#ff9a45"
            : "#bf510d",
        dark: dusk
          ? mode === "dark"
            ? "#f2ccff"
            : "#673280"
          : mode === "dark"
            ? "#ffb57a"
            : "#a94408",
        light: dusk ? "#c690de" : "#ff9a45",
        contrastText: mode === "dark" ? "#13161b" : "#ffffff",
      },
      secondary: { main: p.secondary },
      success: { main: mode === "dark" ? "#71ce9a" : "#247348" },
      error: { main: mode === "dark" ? "#ff9b89" : "#b6382a" },
      warning: { main: "#c47b1a" },
      info: { main: "#3d6b99" },
      background: {
        default: dusk ? (mode === "dark" ? "#1b1724" : "#faf6ff") : p.backgroundDefault,
        paper: p.backgroundPaper,
      },
      divider: p.divider,
      text: {
        primary: p.textPrimary,
        secondary: p.textSecondary,
      },
      action: {
        hover: p.hover,
        selected: p.selected,
        focus: p.focusRing,
      },
      surface: {
        code: p.code,
        codeGutter: p.codeGutter,
        codeText: p.codeText,
        overlay: p.overlay,
      },
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: [
        '"Noto Sans SC"',
        '"PingFang SC"',
        '"Hiragino Sans GB"',
        '"Microsoft YaHei"',
        "system-ui",
        "-apple-system",
        "Segoe UI",
        "sans-serif",
      ].join(","),
      h5: {fontWeight:750,letterSpacing:"-0.035em",lineHeight:1.35},
      h6: {
        fontWeight: 700,
        letterSpacing: "-0.02em",
        fontSize: "1.125rem",
      },
      subtitle1: { fontWeight: 600, fontSize: "1rem" },
      subtitle2: { fontWeight: 600, fontSize: "0.875rem" },
      body2: { lineHeight: 1.5 },
      caption: {
        fontSize: "0.75rem",
        lineHeight: 1.4,
        color: p.textCaption,
      },
      button: { textTransform: "none", fontWeight: 600 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          ":root": { colorScheme: mode },
          "html, body, #root": { height: "100%" },
          body: {
            backgroundColor: p.backgroundDefault,
            color: p.textPrimary,
          },
          ":focus-visible": {
            outline: `2px solid ${mode === "dark" ? "#ffae6b" : "#ad4c00"}`,
            outlineOffset: 3,
          },
          "::selection": {
            backgroundColor: "rgba(243, 128, 32, 0.28)",
          },
          // 细滚动条（亮暗双套），Firefox 走 scrollbar-width/-color
          "*": {
            scrollbarWidth: "thin",
            scrollbarColor: `${mode === "dark" ? "rgba(255, 255, 255, 0.16)" : "rgba(32, 36, 44, 0.18)"} transparent`,
          },
          "::-webkit-scrollbar": { width: 8, height: 8 },
          "::-webkit-scrollbar-track": { background: "transparent" },
          "::-webkit-scrollbar-thumb": {
            borderRadius: 8,
            backgroundColor:
              mode === "dark" ? "rgba(255, 255, 255, 0.16)" : "rgba(32, 36, 44, 0.18)",
          },
          "::-webkit-scrollbar-thumb:hover": {
            backgroundColor:
              mode === "dark" ? "rgba(255, 255, 255, 0.26)" : "rgba(32, 36, 44, 0.28)",
          },
          // 全局减弱动态兜底：逐组件的 @media 覆盖之外的动画/过渡统一禁用
          "@media (prefers-reduced-motion: reduce)": {
            "*, *::before, *::after": {
              animationDuration: "0.01ms !important",
              animationIterationCount: "1 !important",
              transitionDuration: "0.01ms !important",
              scrollBehavior: "auto !important",
            },
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 10, minHeight: 36, fontWeight: 600, letterSpacing:"0.005em", "&.Mui-focusVisible":{outline:"2px solid "+p.linkColor,outlineOffset:2} },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: "none",
            fontWeight: 600,
            padding: "5px 12px",
            borderRadius: 8,
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: { borderRadius: 8 },
        },
      },
      MuiOutlinedInput: { styleOverrides: {root: {borderRadius: 11,backgroundColor:p.backgroundPaper},notchedOutline:{borderColor:p.divider}} },
      MuiCard: { styleOverrides: {root:{borderRadius:16,border:"1px solid "+p.divider,boxShadow:warmShadow(mode==="dark","0 3px 12px",0.035)}} },
      MuiAlert: { styleOverrides: {root:{borderRadius:12,alignItems:"center"}} },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: "none" },
          rounded: { borderRadius: 12 },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 20,
            border: `1px solid ${p.divider}`,
            boxShadow: warmShadow(mode === "dark", "0 24px 80px", 0.16),
          },
        },
      },
      MuiDialogTitle: { styleOverrides: { root: { padding: "24px 24px 16px", fontWeight: 700 } } },
      MuiDialogActions: {
        styleOverrides: {
          root: {
            padding: "16px 24px",
            gap: 8,
            flexWrap: "wrap",
            borderTop: `1px solid ${p.divider}`,
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            padding: 4,
            border: `1px solid ${p.divider}`,
            boxShadow: warmShadow(mode === "dark", "0 12px 40px", 0.12),
          },
        },
      },
      MuiMenuItem: { styleOverrides: { root: { borderRadius: 6, minHeight: 36 } } },
      MuiTooltip: {
        defaultProps: { arrow: true },
      },
      MuiChip: {
        styleOverrides: {
          root: { fontWeight: 600 },
        },
      },
      MuiLink: {
        styleOverrides: {
          root: { color: p.linkColor },
        },
      },
    },
  }, locale ?? {});
}

export const appTheme = createAppTheme();
