// Terminal and editor preferences, persisted in localStorage. Appearance (backdrop)
// lives in appearance.svelte.ts.

const KEY = "hui.settings";

export type CursorStyle = "block" | "bar" | "underline";

/** One action's rebinding; a missing field keeps that part's default, an empty list unbinds it. */
export interface ShortcutOverride {
  /** Direct combos, e.g. "ctrl+shift+t". */
  keys?: string[];
  /** Keys after the leader, e.g. "n". */
  chord?: string[];
}
export type ShortcutOverrides = Record<string, ShortcutOverride>;

/** activity: open tabs on top of the host list; compact: the host list only. */
export type SidebarStyle = "activity" | "compact";
export const SIDEBAR_STYLES: SidebarStyle[] = ["activity", "compact"];

/** What a host row shows in one of its slots. hostname: the host name, hidden when it equals
 *  the alias; target: user@host:port; none: the slot stays empty. */
export type HostRowField = "none" | "hostname" | "target" | "description" | "tags" | "group";
export const HOST_ROW_FIELDS: HostRowField[] = ["none", "hostname", "target", "description", "tags", "group"];

/** dark: graphite whatever the chrome; match: follows light/dark and the backdrop's tint;
 *  glass: like match, but the backdrop shows through. */
export type TerminalStyle = "dark" | "match" | "glass";
export const TERMINAL_STYLES: TerminalStyle[] = ["dark", "match", "glass"];

export interface Settings {
  /** Terminal font size in px. */
  fontSize: number;
  cursorStyle: CursorStyle;
  cursorBlink: boolean;
  /** Lines of scrollback per terminal. */
  scrollback: number;
  /** Editor run *on the server* when a file is opened from the file browser. */
  editor: string;
  terminalStyle: TerminalStyle;
  /** Light or dark chrome. */
  theme: "dark" | "light";
  /** j/k/h/l, gg/G, Ctrl+D/U in the host list, file tree and palette. */
  vimKeys: boolean;
  /** Vim mode in the built-in editor (:w saves). */
  editorVim: boolean;
  /**
   * Rebound shortcuts by action id (see keys.svelte.ts); only what differs from the defaults.
   * Kept in keybindings.json, not here (see keybindings.svelte.ts); localStorage only ever held
   * them before that file existed, and is read once to carry them over.
   */
  shortcuts: ShortcutOverrides;
  /** Whether the sidebar lists the open tabs above the hosts. */
  sidebarStyle: SidebarStyle;
  /** Dim text right of the alias in a host row. */
  hostRowSide: HostRowField;
  /** A second, smaller line under the alias; the row stays one line when it is empty. */
  hostRowSecond: HostRowField;
  /** Save files in the built-in editor shortly after typing stops. */
  autoSave: boolean;
  /** How much a glass terminal lets the background through, 0 to GLASS_MAX percent. */
  glassTransparency: number;
}

/** Above this the text on a busy background stops being readable. */
export const GLASS_MAX = 90;

export const settingsDefaults: Settings = {
  fontSize: 13,
  cursorStyle: "block",
  cursorBlink: true,
  scrollback: 10000,
  editor: "vim",
  theme: "dark",
  terminalStyle: "dark",
  vimKeys: true,
  editorVim: true,
  shortcuts: {},
  sidebarStyle: "activity",
  hostRowSide: "hostname",
  hostRowSecond: "description",
  autoSave: false,
  glassTransparency: 70,
};

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
    const s = { ...settingsDefaults, ...raw } as Settings;
    s.fontSize = Math.min(24, Math.max(9, Number(s.fontSize) || settingsDefaults.fontSize));
    s.scrollback = Math.min(100000, Math.max(500, Number(s.scrollback) || settingsDefaults.scrollback));
    if (!["block", "bar", "underline"].includes(s.cursorStyle)) s.cursorStyle = "block";
    if (s.theme !== "light") s.theme = "dark";
    if (!TERMINAL_STYLES.includes(s.terminalStyle)) s.terminalStyle = settingsDefaults.terminalStyle;
    s.vimKeys = s.vimKeys !== false;
    s.editorVim = s.editorVim !== false;
    s.autoSave = s.autoSave === true;
    const glass = Number(s.glassTransparency);
    s.glassTransparency = Number.isFinite(glass) ? Math.min(GLASS_MAX, Math.max(0, Math.round(glass))) : settingsDefaults.glassTransparency;
    s.shortcuts = {};
    if (!SIDEBAR_STYLES.includes(s.sidebarStyle)) s.sidebarStyle = settingsDefaults.sidebarStyle;
    if (!HOST_ROW_FIELDS.includes(s.hostRowSide)) s.hostRowSide = settingsDefaults.hostRowSide;
    if (!HOST_ROW_FIELDS.includes(s.hostRowSecond)) s.hostRowSecond = settingsDefaults.hostRowSecond;
    if (typeof s.editor !== "string" || !s.editor.trim()) s.editor = settingsDefaults.editor;
    return s;
  } catch {
    return { ...settingsDefaults };
  }
}

/** Keeps only well-formed overrides: anything else in storage is dropped, not trusted. */
function cleanOverrides(raw: unknown): ShortcutOverrides {
  const out: ShortcutOverrides = {};
  if (!raw || typeof raw !== "object") return out;
  const strings = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? [...(v as string[])] : undefined);
  for (const [id, o] of Object.entries(raw as Record<string, unknown>)) {
    if (!o || typeof o !== "object") continue;
    const keys = strings((o as ShortcutOverride).keys);
    const chord = strings((o as ShortcutOverride).chord);
    if (keys || chord) out[id] = { ...(keys ? { keys } : {}), ...(chord ? { chord } : {}) };
  }
  return out;
}

function storedLegacy(): ShortcutOverrides {
  try {
    return cleanOverrides(JSON.parse(localStorage.getItem(KEY) ?? "{}")?.shortcuts);
  } catch {
    return {};
  }
}

/** Shortcuts as localStorage held them before keybindings.json; read once, for the move. */
export function legacyShortcuts(): ShortcutOverrides {
  const s = storedLegacy();
  // Before shortcuts were rebindable, the leader was a choice of three; carry an old choice over.
  const oldLeader = (() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "{}")?.leaderKey as string | undefined;
    } catch {
      return undefined;
    }
  })();
  if (!s.leader && oldLeader && oldLeader !== "ctrl+o") {
    if (oldLeader === "off") s.leader = { keys: [] };
    else if (oldLeader === "ctrl+space" || oldLeader === "ctrl+b") s.leader = { keys: [oldLeader] };
  }
  return s;
}

/** Drops the old copies once keybindings.json holds them. */
export function clearLegacyShortcuts(): void {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
    delete raw.shortcuts;
    delete raw.leaderKey;
    localStorage.setItem(KEY, JSON.stringify(raw));
  } catch {
    // Nothing stored to clear.
  }
}

class SettingsState implements Settings {
  fontSize = $state(settingsDefaults.fontSize);
  cursorStyle = $state<CursorStyle>(settingsDefaults.cursorStyle);
  cursorBlink = $state(settingsDefaults.cursorBlink);
  scrollback = $state(settingsDefaults.scrollback);
  editor = $state(settingsDefaults.editor);
  theme = $state<"dark" | "light">(settingsDefaults.theme);
  terminalStyle = $state<TerminalStyle>(settingsDefaults.terminalStyle);
  vimKeys = $state(settingsDefaults.vimKeys);
  editorVim = $state(settingsDefaults.editorVim);
  shortcuts = $state<ShortcutOverrides>({});
  sidebarStyle = $state<SidebarStyle>(settingsDefaults.sidebarStyle);
  hostRowSide = $state<HostRowField>(settingsDefaults.hostRowSide);
  hostRowSecond = $state<HostRowField>(settingsDefaults.hostRowSecond);
  autoSave = $state(settingsDefaults.autoSave);
  glassTransparency = $state(settingsDefaults.glassTransparency);

  /** Called with every shortcut change made in the app; keybindings.svelte.ts writes the file. */
  onShortcuts: ((s: ShortcutOverrides) => void) | null = null;

  constructor() {
    // Shortcuts start at the defaults and arrive from keybindings.json a moment later.
    Object.assign(this, { ...load(), shortcuts: {} });
  }

  set(patch: Partial<Settings>): void {
    Object.assign(this, patch);
    if (patch.shortcuts) this.onShortcuts?.($state.snapshot(this.shortcuts));
    const saved: Settings = {
      fontSize: this.fontSize,
      cursorStyle: this.cursorStyle,
      cursorBlink: this.cursorBlink,
      scrollback: this.scrollback,
      editor: this.editor,
      theme: this.theme,
      terminalStyle: this.terminalStyle,
      vimKeys: this.vimKeys,
      editorVim: this.editorVim,
      shortcuts: {},
      sidebarStyle: this.sidebarStyle,
      hostRowSide: this.hostRowSide,
      hostRowSecond: this.hostRowSecond,
      autoSave: this.autoSave,
      glassTransparency: this.glassTransparency,
    };
    // What an older hui stored for shortcuts is left as found, until keybindings.json takes it over.
    let legacy: { shortcuts?: unknown; leaderKey?: unknown } = {};
    try {
      const prev = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
      legacy = { shortcuts: prev.shortcuts, leaderKey: prev.leaderKey };
    } catch {
      // Unreadable: nothing to keep.
    }
    localStorage.setItem(KEY, JSON.stringify({ ...saved, ...legacy }));
  }

  apply(root: HTMLElement): void {
    root.classList.toggle("dark", this.theme === "dark");
    // 0 to 0.9: the stylesheet derives the glass panel's fill, blur and the photo's dimming from
    // it. Only a glass terminal uses the setting; otherwise the photo keeps its default dimming.
    const t = this.terminalStyle === "glass" ? this.glassTransparency : settingsDefaults.glassTransparency;
    root.style.setProperty("--glass-t", String(t / 100));
  }
}

export const settings = new SettingsState();
