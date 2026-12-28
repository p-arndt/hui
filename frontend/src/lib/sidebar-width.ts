// The sidebar's width in CSS pixels, so it stays as narrow or wide as it was set in a window of any
// size. It is kept in localStorage rather than settings.json: it belongs to this screen.

const WIDTH_KEY = "hui.sidebar.width";

/** The narrowest list of names. Dragged further it snaps to the rail. */
export const SIDEBAR_MIN = 120;
/** The list's icons alone, as narrow as it gets; only the button or the shortcut hides it. */
export const SIDEBAR_RAIL = 44;
/** The rail opened over the window. */
export const SIDEBAR_PEEK = 240;
/** Shares of the window: the most it may take, and what it takes until it has been resized. */
const MAX_SHARE = 0.36;
const DEFAULT_SHARE = 0.22;

export function sidebarMax(windowWidth: number): number {
  return Math.max(SIDEBAR_MIN, Math.round(windowWidth * MAX_SHARE));
}

/** The width to show in a window this wide; null is one that was never resized. */
export function sidebarWidth(width: number | null, windowWidth: number): number {
  const wanted = Math.round(width ?? windowWidth * DEFAULT_SHARE);
  if (wanted < (SIDEBAR_RAIL + SIDEBAR_MIN) / 2) return SIDEBAR_RAIL;
  return Math.min(Math.max(wanted, SIDEBAR_MIN), sidebarMax(windowWidth));
}

export function loadSidebarWidth(): number | null {
  const width = Number.parseFloat(localStorage.getItem(WIDTH_KEY) ?? "");
  return Number.isFinite(width) ? width : null;
}

export function saveSidebarWidth(width: number): void {
  localStorage.setItem(WIDTH_KEY, String(width));
}
