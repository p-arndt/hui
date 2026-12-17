// The tab colours: a host's (or its folder's) mark on every tab, so you always see which box a
// shell is on. One mid-light, mid-chroma shade per hue reads on graphite and on paper alike.
import { TAB_COLORS, type TabColor } from "$lib/settings-file";

const HUE: Record<TabColor, number> = {
  red: 25,
  orange: 55,
  yellow: 90,
  green: 150,
  teal: 190,
  blue: 250,
  purple: 300,
  pink: 350,
};

/** The CSS colour of c. */
export function tabColorValue(c: TabColor): string {
  return `oklch(68% 0.16 ${HUE[c]})`;
}

/** How c reads in a menu: "Red". */
export function tabColorLabel(c: TabColor): string {
  return c[0].toUpperCase() + c.slice(1);
}

export { TAB_COLORS, type TabColor };
