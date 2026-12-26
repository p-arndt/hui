// The open tabs and splits as saved between two runs of hui, and back. Ids are left out: they are
// made per run. Pure: the desktop store decides when to save and when to restore.
import { layoutId, leafIds, pruneNode, type Group, type LayoutNode } from "$lib/state/layout-tree";
import type { Tab, TabKind } from "$lib/state/workspace.svelte";

type SavedTab = Pick<Tab, "kind" | "alias" | "title" | "cwd" | "path" | "command">;
type SavedNode =
  | { tabs: SavedTab[]; active: number; focused?: boolean }
  | { dir: "row" | "column"; children: SavedNode[] };

/** The part of the workspace a session holds. */
export interface Session {
  tabs: Tab[];
  groups: Record<string, Group>;
  layout: LayoutNode;
  focusedId: string;
}

const KINDS: TabKind[] = ["shell", "editor", "files", "docker"];

export function packSession(s: Session): SavedNode {
  const pack = (n: LayoutNode): SavedNode => {
    if (n.kind === "split") return { dir: n.dir, children: n.children.map(pack) };
    const g = s.groups[n.id];
    // A command that changes something on the server must not run again because hui was restarted.
    const tabs = g.tabIds.flatMap((id) => s.tabs.find((t) => t.id === id && !t.once) ?? []);
    return {
      tabs: tabs.map(({ kind, alias, title, cwd, path, command }) => ({ kind, alias, title, cwd, path, command })),
      active: tabs.findIndex((t) => t.id === g.activeId),
      focused: n.id === s.focusedId,
    };
  };
  return pack(s.layout);
}

/**
 * The saved session as tabs that sleep until they are shown, or null when nothing of it is usable.
 * A tab whose host is not in aliases any more is dropped, and a group that leaves empty with it.
 */
export function unpackSession(raw: unknown, aliases: Set<string>, nextId: () => string): Session | null {
  const tabs: Tab[] = [];
  const groups: Record<string, Group> = {};
  let focusedId = "";
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);

  const unpack = (node: unknown): LayoutNode => {
    const n = (node ?? {}) as Record<string, unknown>;
    if (Array.isArray(n.children)) {
      return { kind: "split", id: layoutId("split"), dir: n.dir === "column" ? "column" : "row", children: n.children.map(unpack) };
    }
    const g: Group = { id: layoutId("group"), tabIds: [], activeId: null };
    (Array.isArray(n.tabs) ? n.tabs : []).forEach((saved: unknown, i: number) => {
      const t = (saved ?? {}) as Record<string, unknown>;
      const alias = str(t.alias);
      if (!alias || !aliases.has(alias) || !KINDS.includes(t.kind as TabKind)) return;
      const id = nextId();
      tabs.push({
        id,
        key: id,
        kind: t.kind as TabKind,
        alias,
        title: str(t.title) ?? alias,
        cwd: str(t.cwd),
        path: str(t.path),
        command: str(t.command),
        exited: false,
        asleep: true,
      });
      g.tabIds.push(id);
      if (i === n.active) g.activeId = id;
    });
    g.activeId ??= g.tabIds[0] ?? null;
    groups[g.id] = g;
    if (n.focused === true) focusedId = g.id;
    return { kind: "group", id: g.id };
  };

  const layout = pruneNode(unpack(raw), (id) => groups[id].tabIds.length > 0);
  if (!layout) return null;
  const alive = leafIds(layout);
  for (const id of Object.keys(groups)) if (!alive.includes(id)) delete groups[id];
  return { tabs, groups, layout, focusedId: alive.includes(focusedId) ? focusedId : alive[0] };
}
