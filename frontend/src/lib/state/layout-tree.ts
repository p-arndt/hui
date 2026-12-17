// The editor area's split tree: groups are the leaves, splits divide their area among children.
// Pure functions over the tree; the workspace store owns the tree itself.

/** An editor group: its tab ids in bar order, and the one its bar shows active. */
export interface Group {
  id: string;
  tabIds: string[];
  activeId: string | null;
}

export type Side = "left" | "right" | "top" | "bottom";

/** Leaves are groups (id = group id); splits divide their area among children, row = side by side. */
export type LayoutNode =
  | { kind: "group"; id: string }
  | { kind: "split"; id: string; dir: "row" | "column"; children: LayoutNode[] };

let layoutSeq = 0;
/** A fresh group or split id. One counter for both, so ids never collide. */
export const layoutId = (prefix: "group" | "split") => `${prefix}-${++layoutSeq}`;

/** The group ids in layout order: left to right, top to bottom. */
export function leafIds(n: LayoutNode): string[] {
  return n.kind === "group" ? [n.id] : n.children.flatMap(leafIds);
}

/** Drops groups that fail `keep`, collapses splits left with one child and flattens same-direction nesting. */
export function pruneNode(n: LayoutNode, keep: (id: string) => boolean): LayoutNode | null {
  if (n.kind === "group") return keep(n.id) ? n : null;
  const kids = n.children.map((c) => pruneNode(c, keep)).filter((c): c is LayoutNode => c !== null);
  const flat = kids.flatMap((c) => (c.kind === "split" && c.dir === n.dir ? c.children : [c]));
  if (flat.length === 0) return null;
  if (flat.length === 1) return flat[0];
  return { ...n, children: flat };
}

/** Puts `added` next to the leaf `target` on `side`, in a new split or among siblings of the same direction. */
export function insertBeside(n: LayoutNode, target: string, added: string, side: Side): LayoutNode {
  const dir = side === "left" || side === "right" ? "row" : "column";
  const before = side === "left" || side === "top";
  if (n.kind === "group") {
    if (n.id !== target) return n;
    const leaf: LayoutNode = { kind: "group", id: added };
    return { kind: "split", id: layoutId("split"), dir, children: before ? [leaf, n] : [n, leaf] };
  }
  const at = n.children.findIndex((c) => c.kind === "group" && c.id === target);
  if (n.dir === dir && at >= 0) {
    const children = [...n.children];
    children.splice(before ? at : at + 1, 0, { kind: "group", id: added });
    return { ...n, children };
  }
  return { ...n, children: n.children.map((c) => insertBeside(c, target, added, side)) };
}

/** The tab that takes over the bar when the one at `index` leaves: its neighbour. */
export function nextActive(ids: string[], index: number): string | null {
  return ids[Math.min(index, ids.length - 1)] ?? null;
}
