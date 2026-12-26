// The search of one terminal: what the bar shows and the addon that does the work. It lives as
// long as the terminal, so the query and its options are still there when the bar opens again.
import type { Terminal } from "@xterm/xterm";
import { escapeRegExp, patternError, seedFrom, type SearchColors } from "./search";
import { PaneSearchAddon } from "./search-addon";

/** Rows at the top of the view the bar may cover. */
const BAR_ROWS = 3;

export class PaneSearch {
  open = $state(false);
  query = $state("");
  caseSensitive = $state(false);
  regex = $state(false);
  /** Why the query is not a regular expression, or "". */
  error = $state("");
  /** The current match, counted from 0; -1 for none. */
  index = $state(-1);
  count = $state(0);
  /** Goes up each time the bar is asked for, also while it is open: it then takes the keyboard. */
  summons = $state(0);
  /** The terminal's selection is the current match, not something the user selected. */
  holding = $state(false);

  private readonly addon: PaneSearchAddon;
  private colors: SearchColors | undefined;

  constructor(private readonly term: Terminal) {
    this.addon = new PaneSearchAddon(() => this.holding);
    term.loadAddon(this.addon);
    this.addon.onDidChangeResults((r) => {
      if (this.addon.selecting) this.holding = term.hasSelection();
      this.index = r.resultIndex;
      this.count = r.resultCount;
    });
    term.onSelectionChange(() => {
      if (!this.addon.selecting) this.holding = false;
    });
  }

  /** The selection changes right now because of the search, so it is not one to copy. */
  get selecting(): boolean {
    return this.addon.selecting;
  }

  show(): void {
    const seed = this.holding ? "" : seedFrom(this.term.getSelection());
    if (seed) this.query = this.regex ? escapeRegExp(seed) : seed;
    const running = this.open && !seed;
    this.open = true;
    this.summons++;
    if (!running) this.search();
  }

  close(): void {
    this.open = false;
    this.clear();
    this.term.focus();
  }

  /**
   * Searches for the query as it is now. It stays on the match under the selection if that still
   * fits and otherwise takes the most recent one: in a terminal, the news is at the bottom.
   */
  search(): void {
    this.clear(false);
    this.error = this.regex ? patternError(this.query) : "";
    if (this.query && !this.error) this.move(() => this.addon.findPrevious(this.query, this.options()));
    else this.clear();
  }

  next(): void {
    this.step(() =>
      this.term.hasSelection()
        ? this.addon.findNext(this.query, this.options())
        : this.addon.findPrevious(this.query, this.options()),
    );
  }

  previous(): void {
    this.step(() => this.addon.findPrevious(this.query, this.options()));
  }

  /** The user pressed the pointer in the terminal: from here on the selection is theirs. */
  release = (): void => {
    this.holding = false;
  };

  setColors(colors: SearchColors): void {
    const changed = JSON.stringify(colors) !== JSON.stringify(this.colors);
    this.colors = colors;
    if (changed && this.open) this.addon.refresh({ decorations: this.decorations() });
  }

  private options() {
    return { regex: this.regex, caseSensitive: this.caseSensitive, decorations: this.decorations() };
  }

  private decorations() {
    const c = this.colors;
    return {
      matchBackground: c?.match,
      activeMatchBackground: c?.current,
      matchOverviewRuler: c?.match ?? "",
      activeMatchColorOverviewRuler: c?.current ?? "",
    };
  }

  private step(find: () => boolean): void {
    if (!this.query || this.error) return;
    this.addon.flush();
    this.move(find);
  }

  private move(find: () => boolean): void {
    const at = find() ? this.term.getSelectionPosition() : undefined;
    if (!at) return;
    const row = at.start.y - this.term.buffer.active.viewportY;
    if (row < BAR_ROWS) this.term.scrollLines(row - BAR_ROWS);
  }

  private clear(selection = true): void {
    this.addon.clearDecorations();
    this.index = -1;
    this.count = 0;
    if (selection && this.holding) this.term.clearSelection();
  }
}
