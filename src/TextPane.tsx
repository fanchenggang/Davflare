/* eslint-disable react-hooks/exhaustive-deps */
import React, { useMemo } from "react";
import { useTheme } from "@mui/material/styles";
import { Box } from "@mui/material";


import { HighlightLang, LineToken, tokenizeForHighlight, tokensToLines } from "./app/highlight";

const LINE_NUMBER_CAP = 2000;
const HIGHLIGHT_MAX_BYTES = 1024 * 1024;
// 亮暗两套 token 配色（对 surface.code 背景均满足可读性）
const TOKEN_COLORS = {
  light: {
    keyword: "#a626a4",
    string: "#50a14f",
    comment: "#9d9d99",
    number: "#986801",
  },
  dark: {
    keyword: "#c678dd",
    string: "#98c379",
    comment: "#7f848e",
    number: "#d19a66",
  },
} as const;

export default function TextPane({
  text,
  highlightLang,
}: {
  text: string;
  highlightLang: HighlightLang | null;
}) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const enabled =
    highlightLang !== null && text.length <= HIGHLIGHT_MAX_BYTES;

  const lines = useMemo(() => {
    if (!enabled) return null;
    try {
      return tokensToLines(text, tokenizeForHighlight(text, highlightLang));
    } catch {
      return null;
    }
  }, [enabled, highlightLang, text]);

  const plainLines = useMemo(() => text.split("\n"), [text]);
  const showGutter = plainLines.length <= LINE_NUMBER_CAP;
  const tokenColor = (kind: LineToken["kind"]) =>
    kind === "plain" ? undefined : TOKEN_COLORS[mode][kind];

  const renderLine = (line: LineToken[], index: number) =>
    line.length === 0 ? (
      <div key={index}>{"\u00a0"}</div>
    ) : (
      <div key={index}>
        {line.map((token, tokenIndex) =>
          token.kind === "plain" ? (
            <React.Fragment key={tokenIndex}>{token.text}</React.Fragment>
          ) : (
            <span key={tokenIndex} style={{ color: tokenColor(token.kind) }}>
              {token.text}
            </span>
          )
        )}
      </div>
    );

  return (
    <Box
      sx={{
        display: "flex",
        flex: 1,
        minHeight: 0,
        overflow: "auto",
        backgroundColor: "surface.code",
        borderTop: "1px solid",
        borderBottom: "1px solid",
        borderColor: "divider",
        fontFamily:
          'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
        fontSize: 13,
        lineHeight: 1.65,
        color: "surface.codeText",
        tabSize: 2,
      }}
    >
      {showGutter && (
        <Box
          aria-hidden
          sx={{
            flexShrink: 0,
            userSelect: "none",
            textAlign: "right",
            px: 1.5,
            py: 1.5,
            color: "text.secondary",
            borderRight: "1px solid",
            borderColor: "divider",
            minWidth: 48,
            backgroundColor: "surface.codeGutter",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {plainLines.map((_, index) => (
            <div key={index}>{index + 1}</div>
          ))}
        </Box>
      )}
      <Box
        component="pre"
        sx={{
          flex: 1,
          m: 0,
          px: 2,
          py: 1.5,
          textAlign: "left",
          whiteSpace: "pre-wrap",
          overflowWrap: "normal",
          wordBreak: "normal",
        }}
      >
        {lines
          ? lines.map(renderLine)
          : plainLines.map((line, index) => (
              <div key={index}>{line || "\u00a0"}</div>
            ))}
      </Box>
    </Box>
  );
}
