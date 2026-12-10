import type { ITheme } from "@xterm/xterm";

/**
 * Graphite terminal theme. Background is the dark `--color-paper-3` (oklch 19% 0.009 260),
 * the signal blue is the cursor, and the ANSI palette is kept muted so output stays readable
 * next to the chrome rather than neon.
 */
export const terminalTheme: ITheme = {
  background: "#111418",
  foreground: "#eceff2",
  cursor: "#7aa2ff",
  cursorAccent: "#111418",
  selectionBackground: "#7aa2ff4d",
  black: "#2a2e36",
  red: "#e06c75",
  green: "#98c379",
  yellow: "#e5c07b",
  blue: "#61afef",
  magenta: "#c678dd",
  cyan: "#56b6c2",
  white: "#abb2bf",
  brightBlack: "#5c6370",
  brightRed: "#ea8a92",
  brightGreen: "#aad58c",
  brightYellow: "#ecd29a",
  brightBlue: "#7fbff7",
  brightMagenta: "#d590e6",
  brightCyan: "#6ec8d3",
  brightWhite: "#e6e9ef",
};
