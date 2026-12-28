import type { ITerminalOptions, ITheme } from "@xterm/xterm";
import type { CursorStyle } from "$lib/settings-file";
import type { TerminalStyle, Theme } from "$lib/state/settings.svelte";
import { findScheme } from "./schemes";

type CursorInactiveStyle = NonNullable<ITerminalOptions["cursorInactiveStyle"]>;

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

/** GitHub-light-like palette, its bright half darker: bold prompts use it, on tinted glass. */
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
  brightYellow: "#a87400",
  brightBlue: "#1a74e0",
  brightMagenta: "#9256ee",
  brightCyan: "#23808f",
  brightWhite: "#7c858f",
};

/** The palette of the hui scheme: dark on the dark style, else after the app theme. */
export function huiPalette(style: TerminalStyle, appTheme: Theme): ITheme {
  return style === "dark" || appTheme === "dark" ? darkAnsi : lightAnsi;
}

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
  // An unparsable value leaves fillStyle untouched, so it reads back as the sentinel. Two
  // sentinels, so a value that happens to equal one of them still counts as parsed.
  const unparsable = ["#010203", "#040506"].every((sentinel) => {
    ctx.fillStyle = sentinel;
    ctx.fillStyle = value;
    return ctx.fillStyle === sentinel;
  });
  if (unparsable) return fallback;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}${a < 255 ? hex(a) : ""}`;
}

/**
 * The cursor of a terminal without the keyboard. xterm would outline a block whatever shape is set;
 * bar and underline keep theirs, and only the block turns hollow, which tells the focused split apart.
 */
export function inactiveCursor(style: CursorStyle): CursorInactiveStyle {
  return style === "block" ? "outline" : style;
}

/** The colour a terminal sits on, as CSS: for its frame before the terminal itself is there. */
export function terminalFrame(style: TerminalStyle, schemeId: string): string {
  if (style === "glass") return "transparent";
  return findScheme(schemeId)?.colors.background ?? (style === "dark" ? "#111418" : "var(--color-paper-3)");
}

/**
 * The xterm theme for a terminal style and colour scheme, and the opaque colour behind it.
 * `match` follows the app theme and the surface colour; `glass` shows the backdrop. A named
 * scheme brings its own colours; with it, dark and match both use the scheme's background.
 * `clear` makes xterm's own background transparent, so whatever the wrapper paints (a solid
 * colour, an image, the see-through window) shows: the colour keeps its RGB at alpha 0, since
 * xterm still uses it as the text colour of inverse cells.
 * Colors are resolved from CSS custom properties, so call this after the <html> classes are set.
 */
export function terminalThemeFor(
  style: TerminalStyle,
  appTheme: Theme,
  el: Element,
  schemeId = "hui",
  clear = false,
): { theme: ITheme; background: string } {
  let theme: ITheme;
  const scheme = findScheme(schemeId);
  if (scheme) {
    const c = scheme.colors;
    theme = { ...c, cursorAccent: c.background, selectionBackground: c.selectionBackground };
  } else if (style === "dark") {
    theme = { ...terminalTheme };
  } else {
    const surface = cssColor(el, "--color-paper-3", appTheme === "dark" ? "#111418" : "#ffffff");
    const accent = cssColor(el, "--color-accent", "#7aa2ff");
    theme = {
      ...huiPalette(style, appTheme),
      background: surface,
      cursor: accent,
      cursorAccent: surface,
      // Accent at roughly 30% alpha (0x4d / 255).
      selectionBackground: accent.slice(0, 7) + "4d",
    };
  }
  const background = (theme.background ?? "#111418").slice(0, 7);
  if (style === "glass" || clear) theme.background = background + "00";
  return { theme, background: style === "glass" ? "transparent" : background };
}
