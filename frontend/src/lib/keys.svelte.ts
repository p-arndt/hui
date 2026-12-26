// The keyboard grammar, after hop's: a leader (Ctrl+O by default, rebindable as "leader") that does nothing on its own and waits
// without a timeout for one more key; a fast double Esc in a terminal hands the keyboard to the
// sidebar (the first Esc still reaches the shell). Everything is handled in the window's
// capture phase, so the terminal never sees a key the app took.
import { toast } from "svelte-sonner";
import { ConnStatus, DesktopService } from "$bindings/hui/services/index";
import { ws } from "$lib/state/workspace.svelte";
import { tunnels } from "$lib/state/tunnels.svelte";
import { settings } from "$lib/state/settings.svelte";
import { activeSearch } from "$lib/state/terminal-search.svelte";
import { chordKeyFromEvent, comboFromEvent, formatCombo } from "$lib/combo";
import { PICKER_ID } from "$lib/keybindings-file";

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
      pane?.querySelector<HTMLElement>(".xterm-helper-textarea") ?? pane?.querySelector<HTMLElement>("[role='tree'], [data-docker-list]");
    target?.focus();
  });
}

const current = () => ws.active?.alias ?? ws.selected;
const isConnected = (a: string | null) => !!a && ws.statuses[a] === ConnStatus.StatusConnected;
const isReconnecting = (a: string | null) => !!a && ws.statuses[a] === "reconnecting";

/**
 * One thing the keyboard can do. keys are direct combos (comboFromEvent's names), chord the keys
 * after the leader; both are defaults the user can rebind in Settings (settings.shortcuts).
 */
export interface Action {
  id: string;
  label: string;
  group: "App" | "Tabs" | "Hosts" | "Layout";
  keys: string[];
  chord: string[];
  run: () => void;
  /** For the leader menu: hidden when it would do nothing right now. */
  when?: () => boolean;
  /** After a chord, put the keyboard into the tab it landed on. */
  focusAfter?: boolean;
}

function needHost(fn: (alias: string) => void): () => void {
  return () => {
    const a = current();
    if (a) fn(a);
    else toast.info("Select a host first");
  };
}

/** The leader is a binding too, with no action of its own: it opens the chord menu. */
export const LEADER_ID = "leader";
export const LEADER_DEFAULT = ["ctrl+o"];

/** Where keystrokes go right now, for the status bar. */
export type Zone = "hosts" | "files" | "docker" | "editor" | "terminal" | "search" | "palette" | null;

function zoneOf(el: Element | null): Zone {
  if (!el || el === document.body) return null;
  if (el.closest("[data-palette-input], .palette")) return "palette";
  if (el.closest("[data-host-list], [data-host-search]")) return "hosts";
  if (el.closest(".cm-editor")) return "editor";
  if (el.closest("[data-docker-list]")) return "docker";
  if (el.closest("[role='tree']")) return "files";
  if (el.closest(".xterm")) return "terminal";
  if (el.closest("[data-terminal-search]")) return "search";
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

  /** Every rebindable action, in the order Settings and the key card list them. */
  readonly actions: Action[] = [
    { id: "app.palette", label: "Command palette", group: "App", keys: ["ctrl+shift+p", "ctrl+shift+k"], chord: ["p"], run: () => (ws.paletteOpen = true) },
    // No default: hui does not take a key from every other app unasked.
    { id: PICKER_ID, label: "Pick a host from any app", group: "App", keys: [], chord: [], run: () => void DesktopService.TogglePicker() },
    { id: "app.settings", label: "Settings", group: "App", keys: ["ctrl+comma"], chord: [","], run: () => (ws.settingsOpen = true) },
    { id: "app.keys", label: "All keys", group: "App", keys: [], chord: ["?"], run: () => (this.cardOpen = true) },
    {
      id: "tab.new-shell",
      label: "New shell",
      group: "Tabs",
      keys: ["ctrl+shift+t"],
      chord: ["n"],
      run: needHost((a) => void ws.openShell(a)),
      when: () => !!current(),
    },
    {
      id: "tab.files",
      label: "Files here",
      group: "Tabs",
      keys: ["ctrl+shift+e"],
      chord: ["f"],
      // From a shell, the browser opens at the directory the shell is standing in.
      run: needHost((a) => void ws.openFiles(a, ws.active?.kind === "shell" ? ws.active.cwd : undefined)),
      when: () => !!current(),
    },
    {
      id: "tab.docker",
      label: "Docker",
      group: "Tabs",
      keys: ["ctrl+shift+d"],
      chord: ["c"],
      run: needHost((a) => void ws.openDocker(a).then(focusContent)),
      when: () => !!current(),
    },
    {
      id: "tab.search",
      label: "Find in terminal",
      group: "Tabs",
      keys: ["ctrl+shift+f"],
      chord: ["/"],
      run: () => activeSearch()?.(),
      when: () => !!activeSearch(),
    },
    {
      id: "tab.close",
      label: "Close tab",
      group: "Tabs",
      keys: ["ctrl+shift+w"],
      chord: ["w", "q"],
      run: () => ws.activeTab && ws.closeTab(ws.activeTab),
      when: () => !!ws.activeTab,
    },
    { id: "tab.next", label: "Next tab", group: "Tabs", keys: ["ctrl+tab"], chord: ["l", "→"], run: () => ws.cycle(1), when: () => ws.tabs.length > 1, focusAfter: true },
    { id: "tab.prev", label: "Previous tab", group: "Tabs", keys: ["ctrl+shift+tab"], chord: ["h", "←"], run: () => ws.cycle(-1), when: () => ws.tabs.length > 1, focusAfter: true },
    {
      id: "tab.last",
      label: "Last tab",
      group: "Tabs",
      keys: [],
      chord: ["Tab"],
      run: () => {
        if (this.lastTab && ws.tabs.some((t) => t.id === this.lastTab)) ws.activate(this.lastTab);
      },
      when: () => !!this.lastTab && ws.tabs.some((t) => t.id === this.lastTab),
      focusAfter: true,
    },
    { id: "host.list", label: "Go to the host list", group: "Hosts", keys: [], chord: ["o"], run: focusSidebar },
    { id: "host.tunnels", label: "Tunnels", group: "Hosts", keys: [], chord: ["t"], run: needHost((a) => tunnels.show(a)), when: () => !!current() },
    {
      id: "host.reconnect",
      label: "Reconnect",
      group: "Hosts",
      keys: ["ctrl+shift+r"],
      chord: ["r"],
      run: needHost((a) => void ws.reconnect(a)),
      when: () => !!current() && (ws.statuses[current()!] === ConnStatus.StatusLost || isReconnecting(current())),
    },
    {
      id: "host.disconnect",
      label: "Disconnect",
      group: "Hosts",
      keys: [],
      chord: ["d"],
      run: needHost((a) => void ws.disconnect(a)),
      when: () => isConnected(current()) || isReconnecting(current()),
    },
    { id: "layout.sidebar", label: "Toggle sidebar", group: "Layout", keys: ["ctrl+shift+b"], chord: ["b"], run: () => (ws.sidebarOpen = !ws.sidebarOpen) },
    { id: "layout.split-right", label: "Split right", group: "Layout", keys: ["ctrl+backslash"], chord: [], run: () => ws.splitFocused("right") },
    { id: "layout.split-down", label: "Split down", group: "Layout", keys: ["ctrl+shift+backslash"], chord: [], run: () => ws.splitFocused("bottom") },
    { id: "layout.group-next", label: "Next group", group: "Layout", keys: ["ctrl+alt+right"], chord: [], run: () => ws.cycleGroup(1) },
    { id: "layout.group-prev", label: "Previous group", group: "Layout", keys: ["ctrl+alt+left"], chord: [], run: () => ws.cycleGroup(-1) },
  ];

  /** Set while Settings records a shortcut, so the keys being recorded do not also fire. */
  recording = $state(false);

  /** The direct combos bound to id right now (the leader's under LEADER_ID). */
  keysOf(id: string): string[] {
    const o = settings.shortcuts[id]?.keys;
    if (o) return o;
    if (id === LEADER_ID) return LEADER_DEFAULT;
    return this.actions.find((a) => a.id === id)?.keys ?? [];
  }

  /** The keys after the leader bound to id right now. */
  chordOf(id: string): string[] {
    return settings.shortcuts[id]?.chord ?? this.actions.find((a) => a.id === id)?.chord ?? [];
  }

  /** "Ctrl+Shift+T" for id's first direct combo, or "" when it has none. */
  label(id: string): string {
    const k = this.keysOf(id)[0];
    return k ? formatCombo(k) : "";
  }

  /** The leader's label, or "" when it is unbound. */
  get leaderLabel(): string {
    return this.label(LEADER_ID);
  }

  /** The leader menu's rows: every action with a chord key, and tabs 1–9. */
  get chords(): Chord[] {
    const rows: Chord[] = [];
    for (const a of this.actions) {
      const k = this.chordOf(a.id);
      if (k.length) rows.push({ keys: k, label: a.label, run: a.run, when: a.when });
    }
    rows.push({ keys: ["1…9"], label: "Tab n", run: () => {}, when: () => ws.tabs.length > 0 });
    return rows;
  }

  /** Window keydown, capture phase. Returns nothing; swallows what it handles. */
  handle = (e: KeyboardEvent): void => {
    if (e.isComposing || this.recording) return;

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

    const combo = comboFromEvent(e);
    if (combo && this.keysOf(LEADER_ID).includes(combo)) {
      if (document.querySelector("[role='dialog'], [role='alertdialog']")) return;
      // In the editor's vim mode Ctrl+O is vim's jump back; the direct shortcuts work there.
      if (settings.vimMode && combo === "ctrl+o" && (e.target as HTMLElement | null)?.closest?.(".cm-editor")) return;
      e.preventDefault();
      e.stopPropagation();
      this.leader = true;
      return;
    }

    // Direct shortcuts. Matched here, in the capture phase, so they work inside a terminal too:
    // xterm never sees a combo the app has taken, whatever the user bound.
    if (combo) {
      const action = this.actions.find((a) => this.keysOf(a.id).includes(combo));
      if (action) {
        e.preventDefault();
        e.stopPropagation();
        action.run();
        return;
      }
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
    const key = chordKeyFromEvent(e);
    if (!key) return;
    const action = this.actions.find((a) => this.chordOf(a.id).includes(key) && (a.when?.() ?? true));
    if (!action) return;
    action.run();
    // Tab switches land in the tab, ready to type.
    if (action.focusAfter) focusContent();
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
