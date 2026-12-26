import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Terminal } from "@xterm/xterm";
import { PaneSearch } from "./pane-search.svelte";

// Runs against the real search addon, since the corrections in search-addon.ts reach into parts of
// it that its typings do not promise. Only the terminal is faked: rows of single-width cells.
function fakeTerminal(cols: number, rows: number) {
  type Listener = () => void;
  const listeners: Record<string, Set<Listener>> = {};
  const on = (name: string) => (fn: Listener) => {
    (listeners[name] ??= new Set()).add(fn);
    return { dispose: () => listeners[name].delete(fn) };
  };
  const fire = (name: string) => listeners[name]?.forEach((fn) => fn());

  const lines: { text: string; isWrapped: boolean }[] = [];
  let selection: { row: number; col: number; size: number } | undefined;
  let decorations = 0;
  const active = {
    viewportY: 0,
    cursorY: 0,
    get length() {
      return lines.length;
    },
    get baseY() {
      return Math.max(0, lines.length - rows);
    },
    getLine: (y: number) => {
      const line = lines[y];
      if (!line) return undefined;
      return {
        isWrapped: line.isWrapped,
        length: cols,
        translateToString: (trim: boolean) => (trim ? line.text.trimEnd() : line.text.padEnd(cols)),
        getCell: (x: number) =>
          x < cols
            ? { getChars: () => line.text[x] ?? "", getCode: () => line.text.charCodeAt(x) || 0, getWidth: () => 1 }
            : undefined,
      };
    },
  };
  const term = {
    cols,
    rows,
    buffer: { active },
    loadAddon: (addon: { activate(t: unknown): void }) => addon.activate(term),
    onWriteParsed: on("write"),
    onResize: on("resize"),
    onLineFeed: on("feed"),
    onCursorMove: on("cursor"),
    onSelectionChange: on("selection"),
    registerMarker: () => ({ line: 0, dispose() {} }),
    registerDecoration: () => {
      decorations++;
      return { onRender: () => ({ dispose() {} }), onDispose: () => ({ dispose() {} }), dispose: () => decorations--, marker: { line: 0 } };
    },
    select: (col: number, row: number, size: number) => {
      selection = { col, row, size };
      fire("selection");
    },
    clearSelection: () => {
      selection = undefined;
      fire("selection");
    },
    hasSelection: () => !!selection,
    getSelection: () => (selection ? lines[selection.row].text.slice(selection.col, selection.col + selection.size) : ""),
    getSelectionPosition: () => {
      if (!selection) return undefined;
      const end = selection.col + selection.size;
      return {
        start: { x: selection.col, y: selection.row },
        end: { x: end % cols, y: selection.row + Math.floor(end / cols) },
      };
    },
    scrollLines: (n: number) => (active.viewportY = Math.max(0, Math.min(active.baseY, active.viewportY + n))),
    focus: vi.fn(),
  };
  return {
    term,
    decorations: () => decorations,
    print(text: string) {
      for (let i = 0; i === 0 || i < text.length; i += cols) lines.push({ text: text.slice(i, i + cols), isWrapped: i > 0 });
      fire("feed");
      fire("write");
    },
  };
}

let t: ReturnType<typeof fakeTerminal>;
let search: PaneSearch;

function find(query: string, options: { regex?: boolean; caseSensitive?: boolean } = {}) {
  Object.assign(search, { query, regex: false, caseSensitive: false }, options);
  search.search();
}
const at = () => `${search.index + 1}/${search.count}`;

beforeEach(() => {
  vi.useFakeTimers();
  t = fakeTerminal(20, 5);
  search = new PaneSearch(t.term as unknown as Terminal);
  search.open = true;
});
afterEach(() => vi.useRealTimers());

describe("PaneSearch", () => {
  it("starts at the most recent match and steps both ways, around the ends", () => {
    for (const line of ["error one", "fine", "Error two", "error three"]) t.print(line);
    find("error");
    expect(at()).toBe("3/3");
    search.next();
    expect(at()).toBe("1/3");
    search.next();
    expect(at()).toBe("2/3");
    search.previous();
    search.previous();
    expect(at()).toBe("3/3");
    find("error", { caseSensitive: true });
    expect(at()).toBe("2/2");
  });

  it("counts and steps through whole regex matches", () => {
    t.print("id 1234 or 56");
    t.print("eee 7");
    find("\\d+", { regex: true });
    expect(at()).toBe("3/3");
    search.previous();
    search.previous();
    expect(at()).toBe("1/3");
    expect(t.term.getSelection()).toBe("1234");
    find("^\\w", { regex: true });
    expect(search.count).toBe(2);
  });

  it("finds a match across a wrapped line", () => {
    t.print("0123456789 0123 needle tail");
    find("needle");
    expect(at()).toBe("1/1");
    expect(t.term.getSelectionPosition()).toEqual({ start: { x: 16, y: 0 }, end: { x: 2, y: 1 } });
    find("tail");
    expect(t.term.getSelectionPosition()?.start).toEqual({ x: 3, y: 1 });
  });

  it("scrolls a match out from under the bar", () => {
    for (let i = 0; i < 12; i++) t.print(i === 6 ? "needle" : `line ${i}`);
    t.term.buffer.active.viewportY = 5;
    find("needle");
    expect(t.term.buffer.active.viewportY).toBe(3);
  });

  it("shows a broken expression and drops the results", () => {
    t.print("error");
    find("error");
    find("(err", { regex: true });
    expect(search.error).not.toBe("");
    expect(search.count).toBe(0);
    expect(t.decorations()).toBe(0);
    search.next();
    expect(search.count).toBe(0);
  });

  it("keeps up with output that never pauses, on the match it was on", () => {
    t.print("error 0");
    find("error");
    for (let i = 1; i <= 20; i++) {
      t.print(`error ${i}`);
      vi.advanceTimersByTime(50);
    }
    expect(search.index).toBe(0);
    expect(search.count).toBeGreaterThan(15);
  });

  it("leaves a selection of the user's alone while output comes in", () => {
    t.print("error and more");
    find("error");
    expect(search.holding).toBe(true);
    t.term.select(10, 0, 4);
    expect(search.holding).toBe(false);
    t.print("error again");
    vi.advanceTimersByTime(300);
    expect(t.term.getSelection()).toBe("more");
    expect([search.index, search.count]).toEqual([-1, 2]);
  });

  it("opens with the selected text, not with its own match", () => {
    t.print("alpha beta");
    t.term.select(6, 0, 4);
    search.open = false;
    search.show();
    expect(search.query).toBe("beta");
    expect(at()).toBe("1/1");
    search.query = "a";
    search.search();
    search.show();
    expect(search.query).toBe("a");
  });

  it("clears highlights and selection on close and gives the keyboard back", () => {
    t.print("error");
    find("error");
    expect(t.decorations()).toBeGreaterThan(0);
    search.close();
    expect(t.decorations()).toBe(0);
    expect(t.term.hasSelection()).toBe(false);
    expect(t.term.focus).toHaveBeenCalled();
    t.print("error");
    vi.advanceTimersByTime(300);
    expect(t.decorations()).toBe(0);
  });
});
