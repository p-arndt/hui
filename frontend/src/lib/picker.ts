// What the picker shows: the hosts and open tabs, sent by the main window each time it opens.
import { fuzzyFilter } from "$lib/fuzzy";
import { groupByKind } from "$lib/palette";
import type { TabKind } from "$lib/state/workspace.svelte";

export interface PickerItem {
  kind: "Hosts" | "Open tabs";
  alias: string;
  label: string;
  detail: string;
  /** Hosts: the connection state. */
  status?: string;
  /** Open tabs: the tab's id and kind. */
  tab?: string;
  tabKind?: TabKind;
}

export interface PickerData {
  items: PickerItem[];
  /** The main window's look, so the picker matches it. */
  look: { dark: boolean; os2: boolean; background: string };
}

/** Without a query only the first hosts show, so the open tabs stay in view; typing reaches the rest. */
const EMPTY_HOST_LIMIT = 6;

/** The items matching query, best first within their group. */
export function pickerResults(items: PickerItem[], query: string): PickerItem[] {
  if (query.trim()) return groupByKind(fuzzyFilter(items, query, (i) => `${i.label} ${i.detail}`)).slice(0, 60);
  const hosts = items.filter((i) => i.kind === "Hosts").slice(0, EMPTY_HOST_LIMIT);
  return [...hosts, ...items.filter((i) => i.kind !== "Hosts")];
}
