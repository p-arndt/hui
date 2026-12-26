import { SearchAddon, type ISearchOptions } from "@xterm/addon-search";
import type { Terminal } from "@xterm/xterm";
import { escapeRegExp, lineMatches, MATCH_LIMIT, type LineMatch } from "./search";

interface Result {
  term: string;
  col: number;
  row: number;
  size: number;
}

interface Position {
  startRow: number;
  startCol: number;
}

/** What PaneSearchAddon needs of the addon beyond its typings. Its version is pinned for this. */
interface Internals {
  _engine: {
    _findInLine(term: string, at: Position, options?: ISearchOptions, reverse?: boolean): Result | undefined;
    _lineCache: {
      getLineFromCache(row: number): [string, number[]] | undefined;
      setLineInCache(row: number, entry: [string, number[]]): void;
      translateBufferLineToStringWithWrap(row: number, trimRight: boolean): [string, number[]];
    };
    _stringLengthToBufferSize(row: number, offset: number): number;
    _bufferColsToStringOffset(row: number, cols: number): number;
  };
  _state: { cachedSearchTerm: string | undefined; lastSearchOptions: ISearchOptions | undefined; clearCachedTerm(): void };
  _resultTracker: { clearSelectedDecoration(): void; fireResultsChanged(decorated: boolean): void };
  _highlightAllMatches(term: string, options: ISearchOptions): void;
  findPrevious(term: string, options?: ISearchOptions, internal?: { noScroll: boolean }): boolean;
}

/** Longest time new output waits to be searched. */
const REFRESH_MS = 250;

/**
 * xterm's search addon with two corrections:
 *
 * - It looks for the next match from one column after the last one's start, in a line cut off
 *   there. `\d+` in "1234" then counts four matches and `^\w` matches every letter. Here a line
 *   is matched as a whole, without overlaps.
 * - It searches new output only once there has been none for 200 ms, which under a busy log is
 *   never, and then makes the nearest match the selection even when the user has selected
 *   something else. Here output is searched at a steady pace, and holding() says whether the
 *   selection is the search's to move.
 */
export class PaneSearchAddon extends SearchAddon {
  /** The selection changes right now because of the search, not because of the user. */
  selecting = false;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private pattern: { key: string; regex: RegExp } | undefined;
  private line: { text: string; regex: RegExp; matches: LineMatch[] } | undefined;

  constructor(private readonly holding: () => boolean) {
    super({ highlightLimit: MATCH_LIMIT });
  }

  private get internals(): Internals {
    return this as unknown as Internals;
  }

  override activate(terminal: Terminal): void {
    super.activate(terminal);
    this.internals._engine._findInLine = (term, at, options, reverse) =>
      this.findInLine(terminal, term, at, options, reverse);
  }

  override dispose(): void {
    clearTimeout(this.refreshTimer);
    super.dispose();
  }

  override findNext(...args: Parameters<SearchAddon["findNext"]>): boolean {
    return this.select(() => super.findNext(...args));
  }

  override findPrevious(...args: Parameters<SearchAddon["findPrevious"]>): boolean {
    return this.select(() => super.findPrevious(...args));
  }

  private select(find: () => boolean): boolean {
    this.selecting = true;
    try {
      return find();
    } finally {
      this.selecting = false;
    }
  }

  /** The addon calls this after every write and resize. */
  protected _updateMatches(): void {
    if (!this.internals._state.cachedSearchTerm) return;
    this.refreshTimer ??= setTimeout(() => this.refresh(), REFRESH_MS);
  }

  /** Searches again if output came in since the last time, so the next step starts from what is there. */
  flush(): void {
    if (this.refreshTimer) this.refresh();
  }

  /** Searches again without moving the view; the current match stays the current one. */
  refresh(changes?: Pick<ISearchOptions, "decorations">): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    const { _state: state, _resultTracker: tracker } = this.internals;
    const term = state.cachedSearchTerm;
    if (!term) return;
    const options = { ...state.lastSearchOptions, ...changes };
    // Without a cached term the addon looks at everything again and expands the selection in place.
    state.clearCachedTerm();
    if (this.holding()) {
      this.internals.findPrevious(term, options, { noScroll: true });
      return;
    }
    tracker.clearSelectedDecoration();
    this.internals._highlightAllMatches(term, options);
    tracker.fireResultsChanged(true);
    state.cachedSearchTerm = term;
  }

  private compile(term: string, options: ISearchOptions): RegExp {
    const key = `${options.regex ? "r" : "t"}${options.caseSensitive ? "c" : "i"}${term}`;
    if (this.pattern?.key !== key) {
      const source = options.regex ? term : escapeRegExp(term);
      this.pattern = { key, regex: new RegExp(source, options.caseSensitive ? "g" : "gi") };
    }
    return this.pattern.regex;
  }

  private matchesOf(text: string, regex: RegExp): LineMatch[] {
    if (this.line?.text !== text || this.line.regex !== regex) {
      this.line = { text, regex, matches: lineMatches(text, regex) };
    }
    return this.line.matches;
  }

  /** Takes the place of the engine's method of the same name and keeps its contract, at included. */
  private findInLine(
    terminal: Terminal,
    term: string,
    at: Position,
    options: ISearchOptions = {},
    reverse = false,
  ): Result | undefined {
    const engine = this.internals._engine;
    // A wrapped line is searched as one, from its first row.
    if (terminal.buffer.active.getLine(at.startRow)?.isWrapped) {
      at.startCol += terminal.cols;
      if (reverse) return undefined;
      at.startRow--;
      return this.findInLine(terminal, term, at, options);
    }
    const row = at.startRow;
    let cached = engine._lineCache.getLineFromCache(row);
    if (!cached) {
      cached = engine._lineCache.translateBufferLineToStringWithWrap(row, true);
      engine._lineCache.setLineInCache(row, cached);
    }
    const [text, rowStarts] = cached;
    const matches = this.matchesOf(text, this.compile(term, options));
    if (!matches.length) return undefined;

    const offset = engine._bufferColsToStringOffset(row, at.startCol);
    const match = reverse
      ? matches.findLast((m) => m.index + m.text.length <= offset)
      : matches.find((m) => m.index >= offset);
    if (!match) return undefined;

    const cellOf = (index: number) => {
      const line = Math.max(0, rowStarts.findLastIndex((start) => start <= index));
      return { line, col: engine._stringLengthToBufferSize(row + line, index - rowStarts[line]) };
    };
    const start = cellOf(match.index);
    const end = cellOf(match.index + match.text.length);
    return {
      term: match.text,
      col: start.col,
      row: row + start.line,
      size: end.col - start.col + terminal.cols * (end.line - start.line),
    };
  }
}
