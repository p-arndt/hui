import type { ITheme } from "@xterm/xterm";

/** A terminal colour scheme: the 16 ANSI colours plus foreground, background, cursor, selection. */
export interface Scheme {
  id: string;
  label: string;
  light?: boolean;
  colors: Required<
    Pick<
      ITheme,
      | "background"
      | "foreground"
      | "cursor"
      | "selectionBackground"
      | "black"
      | "red"
      | "green"
      | "yellow"
      | "blue"
      | "magenta"
      | "cyan"
      | "white"
      | "brightBlack"
      | "brightRed"
      | "brightGreen"
      | "brightYellow"
      | "brightBlue"
      | "brightMagenta"
      | "brightCyan"
      | "brightWhite"
    >
  >;
}

/** ANSI order: black red green yellow blue magenta cyan white, then the bright eight. */
function scheme(
  id: string,
  label: string,
  [background, foreground, cursor, selectionBackground]: string[],
  ansi: string[],
  light = false,
): Scheme {
  const [black, red, green, yellow, blue, magenta, cyan, white] = ansi.slice(0, 8);
  const [brightBlack, brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite] =
    ansi.length > 8 ? ansi.slice(8) : [ansi[0], ...ansi.slice(1, 8)];
  return {
    id,
    label,
    light,
    colors: {
      background, foreground, cursor, selectionBackground,
      black, red, green, yellow, blue, magenta, cyan, white,
      brightBlack, brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite,
    },
  };
}

const solarizedAnsi = [
  "#073642", "#dc322f", "#859900", "#b58900", "#268bd2", "#d33682", "#2aa198", "#eee8d5",
  "#586e75", "#cb4b16", "#586e75", "#657b83", "#839496", "#6c71c4", "#93a1a1", "#fdf6e3",
];

/** Well-known schemes, as their authors publish them. "hui" (the app's own look) is not listed. */
export const SCHEMES: Scheme[] = [
  scheme("catppuccin-mocha", "Catppuccin Mocha", ["#1e1e2e", "#cdd6f4", "#f5e0dc", "#585b70"], [
    "#45475a", "#f38ba8", "#a6e3a1", "#f9e2af", "#89b4fa", "#f5c2e7", "#94e2d5", "#bac2de",
    "#585b70", "#f38ba8", "#a6e3a1", "#f9e2af", "#89b4fa", "#f5c2e7", "#94e2d5", "#a6adc8",
  ]),
  scheme("catppuccin-latte", "Catppuccin Latte", ["#eff1f5", "#4c4f69", "#dc8a78", "#acb0be"], [
    "#5c5f77", "#d20f39", "#40a02b", "#df8e1d", "#1e66f5", "#ea76cb", "#179299", "#acb0be",
    "#6c6f85", "#d20f39", "#40a02b", "#df8e1d", "#1e66f5", "#ea76cb", "#179299", "#bcc0cc",
  ], true),
  scheme("tokyo-night", "Tokyo Night", ["#1a1b26", "#c0caf5", "#c0caf5", "#33467c"], [
    "#15161e", "#f7768e", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#a9b1d6",
    "#414868", "#f7768e", "#9ece6a", "#e0af68", "#7aa2f7", "#bb9af7", "#7dcfff", "#c0caf5",
  ]),
  scheme("rose-pine", "Rosé Pine", ["#191724", "#e0def4", "#524f67", "#403d52"], [
    "#26233a", "#eb6f92", "#31748f", "#f6c177", "#9ccfd8", "#c4a7e7", "#ebbcba", "#e0def4",
    "#6e6a86", "#eb6f92", "#31748f", "#f6c177", "#9ccfd8", "#c4a7e7", "#ebbcba", "#e0def4",
  ]),
  scheme("kanagawa", "Kanagawa", ["#1f1f28", "#dcd7ba", "#c8c093", "#2d4f67"], [
    "#16161d", "#c34043", "#76946a", "#c0a36e", "#7e9cd8", "#957fb8", "#6a9589", "#c8c093",
    "#727169", "#e82424", "#98bb6c", "#e6c384", "#7fb4ca", "#938aa9", "#7aa89f", "#dcd7ba",
  ]),
  scheme("gruvbox-dark", "Gruvbox Dark", ["#282828", "#ebdbb2", "#ebdbb2", "#504945"], [
    "#282828", "#cc241d", "#98971a", "#d79921", "#458588", "#b16286", "#689d6a", "#a89984",
    "#928374", "#fb4934", "#b8bb26", "#fabd2f", "#83a598", "#d3869b", "#8ec07c", "#ebdbb2",
  ]),
  scheme("everforest-dark", "Everforest Dark", ["#2d353b", "#d3c6aa", "#d3c6aa", "#475258"], [
    "#475258", "#e67e80", "#a7c080", "#dbbc7f", "#7fbbb3", "#d699b6", "#83c092", "#d3c6aa",
    "#859289", "#e67e80", "#a7c080", "#dbbc7f", "#7fbbb3", "#d699b6", "#83c092", "#d3c6aa",
  ]),
  scheme("nord", "Nord", ["#2e3440", "#d8dee9", "#d8dee9", "#434c5e"], [
    "#3b4252", "#bf616a", "#a3be8c", "#ebcb8b", "#81a1c1", "#b48ead", "#88c0d0", "#e5e9f0",
    "#4c566a", "#bf616a", "#a3be8c", "#ebcb8b", "#81a1c1", "#b48ead", "#8fbcbb", "#eceff4",
  ]),
  scheme("dracula", "Dracula", ["#282a36", "#f8f8f2", "#f8f8f2", "#44475a"], [
    "#21222c", "#ff5555", "#50fa7b", "#f1fa8c", "#bd93f9", "#ff79c6", "#8be9fd", "#f8f8f2",
    "#6272a4", "#ff6e6e", "#69ff94", "#ffffa5", "#d6acff", "#ff92df", "#a4ffff", "#ffffff",
  ]),
  scheme("one-dark", "One Dark", ["#282c34", "#abb2bf", "#528bff", "#3e4451"], [
    "#282c34", "#e06c75", "#98c379", "#e5c07b", "#61afef", "#c678dd", "#56b6c2", "#abb2bf",
    "#5c6370", "#e06c75", "#98c379", "#e5c07b", "#61afef", "#c678dd", "#56b6c2", "#ffffff",
  ]),
  scheme("github-dark", "GitHub Dark", ["#0d1117", "#e6edf3", "#2f81f7", "#264f78"], [
    "#484f58", "#ff7b72", "#3fb950", "#d29922", "#58a6ff", "#bc8cff", "#39c5cf", "#b1bac4",
    "#6e7681", "#ffa198", "#56d364", "#e3b341", "#79c0ff", "#d2a8ff", "#56d4dd", "#ffffff",
  ]),
  // The 16 VGA text mode colours, as in an OS/2 or DOS window and on the Linux console.
  scheme("os2", "OS/2", ["#000000", "#aaaaaa", "#aaaaaa", "#0000aa"], [
    "#000000", "#aa0000", "#00aa00", "#aa5500", "#0000aa", "#aa00aa", "#00aaaa", "#aaaaaa",
    "#555555", "#ff5555", "#55ff55", "#ffff55", "#5555ff", "#ff55ff", "#55ffff", "#ffffff",
  ]),
  scheme("solarized-dark", "Solarized Dark", ["#002b36", "#839496", "#93a1a1", "#073642"], solarizedAnsi),
  scheme("solarized-light", "Solarized Light", ["#fdf6e3", "#657b83", "#586e75", "#eee8d5"], solarizedAnsi, true),
];

export function findScheme(id: string): Scheme | undefined {
  return SCHEMES.find((s) => s.id === id);
}
