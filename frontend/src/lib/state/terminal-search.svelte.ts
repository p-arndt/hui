// The terminals that can be searched right now. Kept apart from the terminal itself, so the
// shortcut and the palette find the one in front without loading xterm.
import { SvelteMap } from "svelte/reactivity";

/** Opens the search bar of a terminal, by the terminal's element. */
const terminals = new SvelteMap<HTMLElement, () => void>();

/** Announces a terminal; returns what takes it back. */
export function offerSearch(el: HTMLElement, open: () => void): () => void {
  terminals.set(el, open);
  return () => terminals.delete(el);
}

/** Opens the search bar of the terminal in the focused pane, or null when there is none. */
export function activeSearch(): (() => void) | null {
  for (const [el, open] of terminals) if (el.closest("[data-tab-active]")) return open;
  return null;
}
