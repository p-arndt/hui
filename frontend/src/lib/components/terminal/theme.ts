import type { ITheme } from "@xterm/xterm";
import type { TerminalStyle } from "$lib/state/settings.svelte";

/** Graphite ANSI palette: muted, so output stays readable next to the chrome rather than neon. */
const darkAnsi: ITheme = {
  foreground: "#eceff2",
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

/** GitHub-light-like palette, readable on the near-white light surface. */
const lightAnsi: ITheme = {
  foreground: "#24292f",
  black: "#24292f",
  red: "#cf222e",
  green: "#116329",
  yellow: "#9a6700",
  blue: "#0969da",
  magenta: "#8250df",
  cyan: "#1b7c83",
  white: "#6e7781",
  brightBlack: "#57606a",
  brightRed: "#a40e26",
  brightGreen: "#1a7f37",
  brightYellow: "#bf8700",
  brightBlue: "#218bff",
  brightMagenta: "#a475f9",
  brightCyan: "#3192aa",
  brightWhite: "#8c959f",
};

/**
 * Graphite terminal theme (the `dark` terminal style). Background is the dark `--color-paper-3`
 * (oklch 19% 0.009 260), the signal blue is the cursor.
 */
export const terminalTheme: ITheme = {
  ...darkAnsi,
  background: "#111418",
  cursor: "#7aa2ff",
  cursorAccent: "#111418",
  selectionBackground: "#7aa2ff4d",
};

/**
 * Resolves a CSS color (which may be oklch()) to #rrggbb, or #rrggbbaa when it is not opaque.
 * xterm cannot parse oklch, so the value is painted into a 1x1 canvas and read back.
 */
export function cssColor(el: Element, name: string, fallback: string): string {
  const value = getComputedStyle(el).getPropertyValue(name).trim();
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!value || !ctx) return fallback;
  // An unparsable value leaves fillStyle untouched, so it still reads back as the sentinel.
  const sentinel = "#010203";
  ctx.fillStyle = sentinel;
  ctx.fillStyle = value;
  if (ctx.fillStyle === sentinel) return fallback;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}${a < 255 ? hex(a) : ""}`;
}

/**
 * The xterm theme for a terminal style. `match` follows the app theme and the surface color;
 * `glass` is the same, with a fully transparent background so the backdrop shows through.
 * Colors are resolved from CSS custom properties, so call this after the <html> classes are set.
 */
export function terminalThemeFor(style: TerminalStyle, appTheme: "dark" | "light", el: Element): ITheme {
  if (style === "dark") return terminalTheme;
  const ansi = appTheme === "light" ? lightAnsi : darkAnsi;
  const surface = cssColor(el, "--color-paper-3", appTheme === "light" ? "#ffffff" : "#111418");
  const accent = cssColor(el, "--color-accent", "#7aa2ff");
  const theme: ITheme = {
    ...ansi,
    background: surface,
    cursor: accent,
    cursorAccent: surface,
    // Accent at roughly 30% alpha (0x4d / 255).
    selectionBackground: accent.slice(0, 7) + "4d",
  };
  if (style === "glass") theme.background = "#00000000";
  return theme;
}
