// The host sidebar's sections (Pinned, the folders, the hosts without one) and the manual order
// they save: pure functions of the hosts and the view state, so HostList only wires them up.
import type { Host, TunnelInfo } from "$bindings/hui/services/models";
import type { HostRowField, HostSort } from "$lib/settings-file";
import { matchHost, targetOf, type Match } from "./match";

/** ghost: the dragged host's place in the drag preview. */
export type Item = { host: Host; hit: number[]; ghost?: boolean };

/** folder: the folder name, "" for the hosts without one, null for Pinned. ghost: the dragged
 *  folder's place in the drag preview. */
export type Section = { key: string; title: string; pinned: boolean; folder: string | null; items: Item[]; ghost?: boolean };

/** A manual order to save; fields left out stay as they are. */
export type OrderUpdate = { folders?: string[]; pinned?: string[]; groups?: Record<string, string[]> };

/** One change from the sidebar: the new folder order, Pinned's order, or one folder's hosts. */
export type OrderChange = { folders?: string[]; pinned?: string[]; group?: [string, string[]] };

/** Where a drag would drop: a section key and an index among its other hosts, or key "folders"
 *  and an index among the other folders. */
export type DropTarget = { key: string; index: number };

const folderOf = (h: Host) => (h.group ?? "").trim();

/** Host order inside a section for a sort setting. */
export function byMode(a: Host, b: Host, pinned: boolean, mode: HostSort): number {
  if (mode === "manual") return (pinned ? a.pinOrder - b.pinOrder : a.order - b.order) || a.alias.localeCompare(b.alias);
  if (mode === "recent") return b.visits - a.visits || b.lastConnect - a.lastConnect || a.alias.localeCompare(b.alias);
  return a.alias.localeCompare(b.alias);
}

export interface SectionInput {
  hosts: Host[];
  /** Folder names in manual order, empty ones included. */
  folders: string[];
  /** The lowercased, trimmed filter; "" for none. */
  query: string;
  mode: HostSort;
  /** Hosts left out (the activity style shows them in the Open block instead). */
  hidden: Set<string>;
  /** A host being dragged, if any: the hosts-without-a-folder section then shows even when empty. */
  dragHost: { alias: string; pinned: boolean } | null;
}

/** The sections as stored: Pinned, the folders (empty ones too unless filtering), then the
 *  hosts without a folder. Within each, filter rank first, then the sort setting. */
export function buildSections({ hosts, folders, query, mode, hidden, dragHost }: SectionInput): Section[] {
  const filtering = query.length > 0;
  const ranked: { host: Host; m: Match }[] = [];
  for (const host of hosts) {
    if (hidden.has(host.alias)) continue;
    const m = matchHost(host, query);
    if (m) ranked.push({ host, m });
  }
  const sortIn = (list: { host: Host; m: Match }[], pinned: boolean) =>
    list.sort((a, b) => a.m.rank - b.m.rank || byMode(a.host, b.host, pinned, mode));
  const items = (list: { host: Host; m: Match }[]) => list.map((r) => ({ host: r.host, hit: r.m.alias }));

  const out: Section[] = [];
  const pinned = sortIn(
    ranked.filter((r) => r.host.pinned),
    true,
  );
  if (pinned.length) out.push({ key: "pinned", title: "Pinned", pinned: true, folder: null, items: items(pinned) });

  const groups = new Map<string, { host: Host; m: Match }[]>();
  for (const r of ranked) {
    if (r.host.pinned) continue;
    const g = folderOf(r.host);
    const list = groups.get(g);
    if (list) list.push(r);
    else groups.set(g, [r]);
  }
  // Folders in manual order, or by name; empty folders stay (FOLD-03) unless filtering.
  const extra = [...groups.keys()].filter((g) => g && !folders.includes(g)).sort((a, b) => a.localeCompare(b));
  const names = mode === "manual" ? [...folders, ...extra] : [...folders, ...extra].sort((a, b) => a.localeCompare(b));
  for (const name of names) {
    const list = groups.get(name) ?? [];
    if (filtering && !list.length) continue;
    out.push({ key: `g:${name}`, title: name, pinned: false, folder: name, items: items(sortIn(list, false)) });
  }
  // The hosts without a folder come last; while a host is dragged the section shows even
  // when empty, so a host can be taken out of its folder.
  const loose = groups.get("") ?? [];
  if (loose.length || (dragHost && !dragHost.pinned && names.length)) {
    out.push({ key: "g:", title: "Hosts", pinned: false, folder: "", items: items(sortIn(loose, false)) });
  }
  return out;
}

/** The sections as shown while dragging: the dragged host or folder already at its target,
 *  marked as the ghost (the gap the overlay lands in). */
export function previewSections(base: Section[], kind: "host" | "folder", id: string, target: DropTarget): Section[] {
  if (kind === "host") {
    let item: Item | undefined;
    const out = base.map((s) => {
      const i = s.items.findIndex((x) => x.host.alias === id);
      if (i < 0) return s;
      item = s.items[i];
      return { ...s, items: s.items.filter((_, j) => j !== i) };
    });
    const at = out.findIndex((s) => s.key === target.key);
    if (!item || at < 0) return base;
    const items = [...out[at].items];
    items.splice(Math.min(target.index, items.length), 0, { ...item, ghost: true });
    out[at] = { ...out[at], items };
    return out;
  }
  const folders = base.filter((s) => s.folder);
  const dragged = folders.find((s) => s.folder === id);
  if (!dragged) return base;
  const others = folders.filter((s) => s !== dragged);
  others.splice(Math.min(target.index, others.length), 0, { ...dragged, ghost: true });
  return [...base.filter((s) => s.pinned), ...others, ...base.filter((s) => s.folder === "")];
}

/** list (the shown hosts of s, in their new order) with the hidden hosts put back in their old
 *  places, so saving an order never drops or moves an open host. */
export function withHidden(s: Section, list: string[], hosts: Host[], hidden: Set<string>, mode: HostSort): string[] {
  const all = hosts
    .filter((h) => (s.pinned ? h.pinned : !h.pinned && folderOf(h) === s.folder))
    .sort((a, b) => byMode(a, b, s.pinned, mode))
    .map((h) => h.alias);
  if (!all.some((a) => hidden.has(a))) return list;
  const rest = [...list];
  const out: string[] = [];
  for (const a of all) {
    if (hidden.has(a)) out.push(a);
    else if (rest.length) out.push(rest.shift()!);
  }
  return [...out, ...rest];
}

/** The whole list as shown, to keep as the manual order when leaving another sort (FOLD-34). */
export function screenOrder(sections: Section[], hosts: Host[], hidden: Set<string>, mode: HostSort): Required<OrderUpdate> {
  const groups: Record<string, string[]> = {};
  // Pinned is gone from sections when all its hosts are open; it still keeps their order.
  const pinnedSection: Section = { key: "pinned", title: "Pinned", pinned: true, folder: null, items: [] };
  let pinned = withHidden(pinnedSection, [], hosts, hidden, mode);
  for (const s of sections) {
    const aliases = withHidden(s, s.items.map((i) => i.host.alias), hosts, hidden, mode);
    if (s.pinned) pinned = aliases;
    else if (s.folder !== null) groups[s.folder] = aliases;
  }
  return { folders: sections.flatMap((s) => (s.folder ? [s.folder] : [])), pinned, groups };
}

/** The update that saves change: on top of the screen order when the sort is not manual yet. */
export function orderUpdate(change: OrderChange, screen: OrderUpdate | null): OrderUpdate {
  const u: OrderUpdate = screen ? { ...screen } : {};
  if (change.folders) u.folders = change.folders;
  if (change.pinned) u.pinned = change.pinned;
  if (change.group) {
    const [folder, aliases] = change.group;
    const groups = { ...(u.groups ?? {}) };
    // A moved host must not be pulled back by its old folder's list.
    for (const k of Object.keys(groups)) groups[k] = groups[k].filter((a) => !aliases.includes(a));
    groups[folder] = aliases;
    u.groups = groups;
  }
  return u;
}

/** Text for one optional slot of a host row (settings.hostRowSide / hostRowSecond). The hostname
 *  is left out when it is the alias already. The full user@host:port is the tooltip. */
export function slotText(h: Host, f: HostRowField): string {
  switch (f) {
    case "hostname":
      return h.hostName && h.hostName !== h.alias ? h.hostName : "";
    case "target":
      return targetOf(h);
    case "description":
      return (h.description ?? "").trim();
    case "tags":
      return (h.tags ?? []).join(" · ");
    case "group":
      return folderOf(h);
    default:
      return "";
  }
}

/** The port a running tunnel listens on. */
export function tunnelPort(t: TunnelInfo): string {
  return t.listen.slice(t.listen.lastIndexOf(":") + 1) || String(t.forward.bindPort);
}
