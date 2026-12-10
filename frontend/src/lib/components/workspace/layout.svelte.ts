// View state of the editor groups: where each group's content rectangle sits, so the tab bodies
// (one flat layer, never re-parented) can be placed over it, and what is being dragged. Only the
// group views read this; the workspace store knows nothing about rectangles.
import type { Side } from "$lib/state/workspace.svelte";

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type Zone = { groupId: string; side: Side | "center" };

/** Content rectangles of the groups, relative to the group area (the element with data-body-origin). */
export const rects = $state<Record<string, Rect>>({});

/** Live drag of a tab: the tab, the bar insertion point, or the content zone under the pointer. */
export const drag = $state<{
  tabId: string | null;
  bar: { groupId: string; index: number } | null;
  zone: Zone | null;
}>({ tabId: null, bar: null, zone: null });

const measurers = new Map<string, () => void>();

/** Pointer share of an edge that means "split that way"; the middle is "join the group". */
const EDGE = 0.25;

/** Measures a group's content area now and on every resize. Returns the cleanup. */
export function trackGroup(groupId: string, el: HTMLElement): () => void {
  const measure = () => {
    const area = el.closest<HTMLElement>("[data-body-origin]");
    if (!area) return;
    const a = area.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const next = { left: r.left - a.left, top: r.top - a.top, width: r.width, height: r.height };
    const prev = rects[groupId];
    // Same numbers, no re-render of every body.
    if (prev && prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.height === next.height) return;
    rects[groupId] = next;
  };
  measurers.set(groupId, measure);
  const ro = new ResizeObserver(measure);
  ro.observe(el);
  measure();
  return () => {
    ro.disconnect();
    measurers.delete(groupId);
    delete rects[groupId];
  };
}

/** Re-measures every group. Needed when the tree moves a group without resizing it. */
export function measureGroups(): void {
  for (const m of measurers.values()) m();
}

/** The group whose content area holds the point, and the zone of it under the point. */
export function zoneAt(x: number, y: number): Zone | null {
  for (const [groupId, r] of Object.entries(rects)) {
    if (r.width <= 0 || r.height <= 0) continue;
    if (x < r.left || y < r.top || x > r.left + r.width || y > r.top + r.height) continue;
    const fx = (x - r.left) / r.width;
    const fy = (y - r.top) / r.height;
    const [dist, side] = ([
      [fx, "left"],
      [1 - fx, "right"],
      [fy, "top"],
      [1 - fy, "bottom"],
    ] as const).reduce((a, b) => (b[0] < a[0] ? b : a));
    return { groupId, side: dist < EDGE ? side : "center" };
  }
  return null;
}

/** The highlighted part of a group for a zone: the half the drop would take, or all of it. */
export function zoneRect(zone: Zone): Rect | null {
  const r = rects[zone.groupId];
  if (!r) return null;
  const hw = r.width / 2;
  const hh = r.height / 2;
  switch (zone.side) {
    case "left":
      return { left: r.left, top: r.top, width: hw, height: r.height };
    case "right":
      return { left: r.left + hw, top: r.top, width: hw, height: r.height };
    case "top":
      return { left: r.left, top: r.top, width: r.width, height: hh };
    case "bottom":
      return { left: r.left, top: r.top + hh, width: r.width, height: hh };
    default:
      return r;
  }
}

export function clearDrag(): void {
  drag.tabId = null;
  drag.bar = null;
  drag.zone = null;
}
