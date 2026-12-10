// The keyboard grammar, after hop's: a leader (Ctrl+O by default, see settings.leaderKey) that does nothing on its own and waits
// without a timeout for one more key; a fast double Esc in a terminal hands the keyboard to the
// sidebar (the first Esc still reaches the shell). Everything is handled in the window's
// capture phase, so the terminal never sees a key the app took.
import { ConnStatus } from "$bindings/hui/services/index";
import { ws } from "$lib/state/workspace.svelte";
import { settings } from "$lib/state/settings.svelte";

function isLeader(e: KeyboardEvent): boolean {
  if (!e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return false;
  switch (settings.leaderKey) {
    case "ctrl+o":
      return e.key.toLowerCase() === "o";
    case "ctrl+b":
      return e.key.toLowerCase() === "b";
    case "ctrl+space":
      return e.code === "Space";
    default:
      return false;
  }
}

export interface Chord {
  keys: string[];
  label: string;
  run: () => void;
  /** Hidden when it would do nothing right now. */
  when?: () => boolean;
}

const DOUBLE_ESC_MS = 400;

/** Moves the keyboard into the host list. */
export function focusSidebar(): void {
  if (!ws.sidebarOpen) ws.sidebarOpen = true;
  requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-host-list]")?.focus());
}

/** Moves the keyboard back into the active tab (terminal or file tree). */
export function focusContent(): void {
  requestAnimationFrame(() => {
    const pane = document.querySelector<HTMLElement>("[data-tab-active]");
    const target =
      pane?.querySelector<HTMLElement>(".xterm-helper-textarea") ?? pane?.querySelector<HTMLElement>("[role='tree']");
    target?.focus();
  });
}

const current = () => ws.active?.alias ?? ws.selected;
const isConnected = (a: string | null) => !!a && ws.statuses[a] === ConnStatus.StatusConnected;

/** Where keystrokes go right now, for the status bar. */
export type Zone = "hosts" | "files" | "editor" | "terminal" | "palette" | null;

function zoneOf(el: Element | null): Zone {
  if (!el || el === document.body) return null;
  if (el.closest("[data-palette-input], .palette")) return "palette";
  if (el.closest("[data-host-list], [data-host-search]")) return "hosts";
  if (el.closest(".cm-editor")) return "editor";
  if (el.closest("[role='tree']")) return "files";
  if (el.closest(".xterm")) return "terminal";
  return null;
}

/** Keys that mean "move around a list": with focus nowhere, they go to the host list. */
const LIST_KEYS = new Set(["j", "k", "g", "G", "h", "l", "/", "Enter", "ArrowUp", "ArrowDown", "Home", "End"]);

class Keys {
  /** True while the leader waits for its second key. */
  leader = $state(false);
  zone = $state<Zone>(null);
  /** The key card (`?`). */
  cardOpen = $state(false);
  private lastEsc = 0;
  private lastTab: string | null = null;
  private prevActive: string | null = null;

  constructor() {
    document.addEventListener("focusin", (e) => (this.zone = zoneOf(e.target as Element)));
    document.addEventListener("focusout", () =>
      requestAnimationFrame(() => (this.zone = zoneOf(document.activeElement))),
    );
    // Remember the previously active tab for Ctrl+O Tab (alt-tab between two places).
    $effect.root(() => {
      $effect(() => {
        const id = ws.activeTab;
        if (id && id !== this.prevActive) {
          this.lastTab = this.prevActive;
          this.prevActive = id;
        }
      });
    });
  }

  readonly chords: Chord[] = [
    { keys: ["o"], label: "Hosts", run: focusSidebar },
    { keys: ["n"], label: "New shell", run: () => void (current() && ws.openShell(current()!)), when: () => !!current() },
    {
      keys: ["f"],
      label: "Files here",
      // From a shell, the browser opens at the directory the shell is standing in.
      run: () => {
        const a = current();
        if (a) void ws.openFiles(a, ws.active?.kind === "shell" ? ws.active.cwd : undefined);
      },
      when: () => !!current(),
    },
    { keys: ["w", "q"], label: "Close tab", run: () => ws.activeTab && ws.closeTab(ws.activeTab), when: () => !!ws.activeTab },
    { keys: ["l", "→"], label: "Next tab", run: () => ws.cycle(1), when: () => ws.tabs.length > 1 },
    { keys: ["h", "←"], label: "Previous tab", run: () => ws.cycle(-1), when: () => ws.tabs.length > 1 },
    {
      keys: ["Tab"],
      label: "Last tab",
      run: () => {
        if (this.lastTab && ws.tabs.some((t) => t.id === this.lastTab)) ws.activate(this.lastTab);
      },
      when: () => !!this.lastTab && ws.tabs.some((t) => t.id === this.lastTab),
    },
    { keys: ["1…9"], label: "Tab n", run: () => {}, when: () => ws.tabs.length > 0 },
    { keys: ["t"], label: "Tunnels", run: () => (ws.tunnelsFor = current()), when: () => !!current() },
    {
      keys: ["r"],
      label: "Reconnect",
      run: () => void (current() && ws.reconnect(current()!)),
      when: () => !!current() && ws.statuses[current()!] === ConnStatus.StatusLost,
    },
    {
      keys: ["d"],
      label: "Disconnect",
      run: () => void (current() && ws.disconnect(current()!)),
      when: () => isConnected(current()),
    },
    { keys: ["b"], label: "Toggle sidebar", run: () => (ws.sidebarOpen = !ws.sidebarOpen) },
    { keys: ["p"], label: "Command palette", run: () => (ws.paletteOpen = true) },
    { keys: [","], label: "Settings", run: () => (ws.settingsOpen = true) },
    { keys: ["?"], label: "All keys", run: () => (this.cardOpen = true) },
  ];

  /** Window keydown, capture phase. Returns nothing; swallows what it handles. */
  handle = (e: KeyboardEvent): void => {
    if (e.isComposing) return;

    // Focus is nowhere (fresh start, last tab closed, a click on empty chrome): list keys are
    // meant for the host list, so take it there instead of dropping them.
    const nowhere = !document.activeElement || document.activeElement === document.body;
    if (nowhere && !this.leader && !e.ctrlKey && !e.altKey && !e.metaKey && LIST_KEYS.has(e.key)) {
      const list = document.querySelector<HTMLElement>("[data-host-list]");
      if (list && !document.querySelector("[role='dialog'], [role='alertdialog']")) {
        e.preventDefault();
        e.stopPropagation();
        if (!ws.sidebarOpen) ws.sidebarOpen = true;
        list.focus();
        list.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, shiftKey: e.shiftKey, bubbles: true, cancelable: true }));
        return;
      }
    }

    if (this.leader) {
      // While the leader is open the app has the keyboard: every key is swallowed, a key that
      // names no chord just closes it (hop: the tail of an abandoned chord must not reach the shell).
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      this.leader = false;
      this.dispatch(e);
      return;
    }

    if (isLeader(e)) {
      if (document.querySelector("[role='dialog'], [role='alertdialog']")) return;
      // In the editor's vim mode Ctrl+O is vim's jump back; the Ctrl+Shift shortcuts work there.
      if (settings.editorVim && settings.leaderKey === "ctrl+o" && (e.target as HTMLElement | null)?.closest?.(".cm-editor")) return;
      e.preventDefault();
      e.stopPropagation();
      this.leader = true;
      return;
    }

    // Double Esc in a terminal: the first goes to the shell, the second (fast) is ours.
    if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) {
      const inTerminal = (e.target as HTMLElement | null)?.closest?.(".xterm");
      if (!inTerminal) return;
      const now = performance.now();
      if (now - this.lastEsc < DOUBLE_ESC_MS) {
        this.lastEsc = 0;
        e.preventDefault();
        e.stopPropagation();
        focusSidebar();
      } else {
        this.lastEsc = now;
      }
      return;
    }
    if (e.key !== "Escape") this.lastEsc = 0;
  };

  private dispatch(e: KeyboardEvent): void {
    if (e.key === "Escape") return;
    if (/^[1-9]$/.test(e.key)) {
      const t = ws.groupTabs(ws.focusedId)[Number(e.key) - 1];
      if (t) ws.activate(t.id);
      focusContent();
      return;
    }
    const key = e.key === "ArrowRight" ? "→" : e.key === "ArrowLeft" ? "←" : e.key;
    const chord = this.chords.find((c) => c.keys.includes(key) && (c.when?.() ?? true));
    if (!chord) return;
    chord.run();
    // Tab switches land in the tab, ready to type.
    if (["l", "h", "→", "←", "Tab"].includes(key)) focusContent();
  }
}

export const keys = new Keys();

/**
 * Vim motions shared by every list (sidebar, file tree, palette). Returns the motion for a key,
 * or null. `pending` holds the first g of gg between calls.
 */
export type Motion = "down" | "up" | "first" | "last" | "halfDown" | "halfUp" | "in" | "out";

export function vimMotion(e: KeyboardEvent, state: { g: boolean }): Motion | null {
  if (e.altKey || e.metaKey) return null;
  if (e.ctrlKey) {
    state.g = false;
    if (e.key === "d") return "halfDown";
    if (e.key === "u") return "halfUp";
    return null;
  }
  if (e.key === "g") {
    if (state.g) {
      state.g = false;
      return "first";
    }
    state.g = true;
    return null;
  }
  state.g = false;
  switch (e.key) {
    case "j":
      return "down";
    case "k":
      return "up";
    case "G":
      return "last";
    case "l":
      return "in";
    case "h":
      return "out";
  }
  return null;
}
