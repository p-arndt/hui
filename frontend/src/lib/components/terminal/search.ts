import type { ITheme } from "@xterm/xterm";

/** More matches than this are neither highlighted nor counted, so a one-letter search stays quick. */
export const MATCH_LIMIT = 5000;

export function escapeRegExp(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
}

/** What is wrong with a regular expression, or "" when it is fine. */
export function patternError(source: string): string {
  try {
    new RegExp(source);
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export interface LineMatch {
  index: number;
  text: string;
}

/**
 * The matches in one line of text, left to right and never overlapping. pattern needs the g flag.
 * Empty matches (`x*` between two letters) are left out: there is nothing to highlight.
 */
export function lineMatches(text: string, pattern: RegExp): LineMatch[] {
  const found: LineMatch[] = [];
  for (const m of text.matchAll(pattern)) if (m[0]) found.push({ index: m.index, text: m[0] });
  return found;
}

/** What to search for when the bar opens over a selection: its text if it is one line, else "". */
export function seedFrom(selection: string): string {
  const line = selection.replace(/\r?\n$/, "").trimEnd();
  return /[\r\n]/.test(line) ? "" : line;
}

/** "3 of 17". index is -1 while no match is the current one, e.g. after a click in the terminal. */
export function countLabel(index: number, count: number, limit = MATCH_LIMIT): string {
  if (count === 0) return "No results";
  const total = count >= limit ? `${limit}+` : String(count);
  if (index < 0) return count === 1 ? "1 match" : `${total} matches`;
  return `${index + 1} of ${total}`;
}

export interface SearchColors {
  /** Behind every match. Its text keeps its own colour. */
  match: string;
  /** Behind the current match, with a text colour that reads on it. */
  current: string;
  currentText: string;
}

function rgb(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function mix(a: string, b: string, share: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * share).toString(16).padStart(2, "0")).join("");
}

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((hex) => {
    const [r, g, bl] = rgb(hex).map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  });
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Match colours out of a terminal theme's own yellow, so they belong to every scheme. All opaque:
 * xterm takes only #rrggbb here, and over glass or a photo a solid patch is what stays readable.
 */
export function searchColors(theme: ITheme): SearchColors {
  const background = (theme.background ?? "#000000").slice(0, 7);
  const yellow = (theme.yellow ?? "#e5c07b").slice(0, 7);
  const currentText = contrast(yellow, "#000000") >= contrast(yellow, "#ffffff") ? "#000000" : "#ffffff";
  return { match: mix(background, yellow, 0.3), current: yellow, currentText };
}
