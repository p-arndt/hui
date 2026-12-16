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
/** How the host list orders hosts and folders; "manual" is the order kept in hop's config. */
export type HostSort = "manual" | "recent" | "alpha";
export const HOST_SORTS: HostSort[] = ["manual", "recent", "alpha"];

/** dark: graphite whatever the chrome; match: follows light/dark and the backdrop's tint;
 *  glass: like match, but the backdrop shows through. */
export type TerminalStyle = "dark" | "match" | "glass";
export const TERMINAL_STYLES: TerminalStyle[] = ["dark", "match", "glass"];

/** How a terminal background image fills the terminal (Ghostty's background-image-fit). */
export type ImageFit = "cover" | "contain" | "stretch" | "tile";
export const IMAGE_FITS: ImageFit[] = ["cover", "contain", "stretch", "tile"];
/** Where the image sits when it does not fill the terminal. */
export type ImagePosition = "center" | "top" | "bottom" | "left" | "right";
export const IMAGE_POSITIONS: ImagePosition[] = ["center", "top", "bottom", "left", "right"];

export interface Settings {
  /** Terminal font size in px. */
  fontSize: number;
  cursorStyle: CursorStyle;
  cursorBlink: boolean;
  /** Lines of scrollback per terminal. */
  scrollback: number;
  /** Editor run *on the server* when a file is opened from the file browser. */
  editor: string;
  /** Command run on the server to follow a file (the path is appended), e.g. `tail -n 200 -F`. */
  followCommand: string;
  terminalStyle: TerminalStyle;
  /** Light or dark chrome. */
  theme: "dark" | "light";
  /**
   * Vim everywhere it applies: j/k/h/l, gg/G and Ctrl+D/U in the host list and file tree, and vim
   * mode in the built-in editor (:w saves). Off, lists use the arrow keys and the editor edits like
   * any other.
   */
  vimMode: boolean;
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
  /** Order of hosts and folders in the sidebar. */
  hostSort: HostSort;
  /** Save files in the built-in editor shortly after typing stops. */
  autoSave: boolean;
  /** How much a glass terminal lets the background through, 0 to GLASS_MAX percent. */
  glassTransparency: number;
  /** A font installed on this machine; empty for the bundled Atkinson Hyperlegible Mono. */
  fontFamily: string;
  /** Row height as a multiple of the font size, 1 to 2. */
  lineHeight: number;
  /** Extra px between characters, 0 to 4. */
  letterSpacing: number;
  /** Space between the panel edge and the text, in px. */
  paddingX: number;
  paddingY: number;
  /** A colour scheme id from terminal/schemes.ts; "hui" follows the terminal style. */
  colorScheme: string;
  /** Opacity of the terminal background image (kept in terminal-image.svelte.ts), 0 to 100. */
  imageOpacity: number;
  imageFit: ImageFit;
  imagePosition: ImagePosition;
  /** Selecting text copies it. */
  copyOnSelect: boolean;
  /** The mouse pointer hides over the terminal while typing, until the mouse moves. */
  hideMouseWhileTyping: boolean;
  /** Ask before pasting several lines into a shell that would run each one. */
  pasteProtection: boolean;
  /** Mouse wheel speed, 0.25 to 5 (1 is xterm's default). */
  scrollSpeed: number;
}

/** Above this the text on a busy background stops being readable. */
export const GLASS_MAX = 90;

export const settingsDefaults: Settings = {
  fontSize: 13,
  cursorStyle: "block",
  cursorBlink: true,
  scrollback: 10000,
  editor: "vim",
  followCommand: "tail -n 200 -F",
  theme: "dark",
  terminalStyle: "dark",
  vimMode: false,
  shortcuts: {},
  sidebarStyle: "activity",
  hostRowSide: "hostname",
  hostRowSecond: "description",
  hostSort: "alpha",
  autoSave: false,
  glassTransparency: 70,
  fontFamily: "",
  lineHeight: 1,
  letterSpacing: 0,
  paddingX: 12,
  paddingY: 8,
  colorScheme: "hui",
  imageOpacity: 25,
  imageFit: "cover",
  imagePosition: "center",
  copyOnSelect: false,
  hideMouseWhileTyping: true,
  pasteProtection: true,
  scrollSpeed: 1,
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
    const s = { ...settingsDefaults, ...raw } as Settings;
    s.fontSize = Math.min(24, Math.max(9, Number(s.fontSize) || settingsDefaults.fontSize));
    s.scrollback = Math.min(100000, Math.max(500, Number(s.scrollback) || settingsDefaults.scrollback));
    if (!["block", "bar", "underline"].includes(s.cursorStyle)) s.cursorStyle = "block";
    if (s.theme !== "light") s.theme = "dark";
    if (!TERMINAL_STYLES.includes(s.terminalStyle)) s.terminalStyle = settingsDefaults.terminalStyle;
    // Before vimMode there were two switches, both on by default; a hui that stored them keeps vim
    // unless one of them was turned off.
    const old = raw as { vimKeys?: unknown; editorVim?: unknown };
    if (typeof raw.vimMode !== "boolean" && ("vimKeys" in old || "editorVim" in old)) {
      s.vimMode = old.vimKeys !== false && old.editorVim !== false;
    }
    s.vimMode = s.vimMode === true;
    delete (s as Partial<typeof old>).vimKeys;
    delete (s as Partial<typeof old>).editorVim;
    s.autoSave = s.autoSave === true;
    const glass = Number(s.glassTransparency);
    s.glassTransparency = Number.isFinite(glass) ? Math.min(GLASS_MAX, Math.max(0, Math.round(glass))) : settingsDefaults.glassTransparency;
    s.shortcuts = {};
    if (!SIDEBAR_STYLES.includes(s.sidebarStyle)) s.sidebarStyle = settingsDefaults.sidebarStyle;
    if (!HOST_ROW_FIELDS.includes(s.hostRowSide)) s.hostRowSide = settingsDefaults.hostRowSide;
    if (!HOST_ROW_FIELDS.includes(s.hostRowSecond)) s.hostRowSecond = settingsDefaults.hostRowSecond;
    if (!HOST_SORTS.includes(s.hostSort)) s.hostSort = settingsDefaults.hostSort;
    if (typeof s.editor !== "string" || !s.editor.trim()) s.editor = settingsDefaults.editor;
    if (typeof s.followCommand !== "string" || !s.followCommand.trim()) s.followCommand = settingsDefaults.followCommand;
    s.fontFamily = typeof s.fontFamily === "string" ? cleanFontName(s.fontFamily) : "";
    s.lineHeight = clampNum(s.lineHeight, 1, 2, settingsDefaults.lineHeight);
    s.letterSpacing = clampNum(s.letterSpacing, 0, 4, settingsDefaults.letterSpacing);
    s.paddingX = Math.round(clampNum(s.paddingX, 0, 48, settingsDefaults.paddingX));
    s.paddingY = Math.round(clampNum(s.paddingY, 0, 48, settingsDefaults.paddingY));
    if (typeof s.colorScheme !== "string" || !s.colorScheme) s.colorScheme = settingsDefaults.colorScheme;
    s.imageOpacity = Math.round(clampNum(s.imageOpacity, 0, 100, settingsDefaults.imageOpacity));
    if (!IMAGE_FITS.includes(s.imageFit)) s.imageFit = settingsDefaults.imageFit;
    if (!IMAGE_POSITIONS.includes(s.imagePosition)) s.imagePosition = settingsDefaults.imagePosition;
    s.copyOnSelect = s.copyOnSelect === true;
    s.hideMouseWhileTyping = s.hideMouseWhileTyping !== false;
    s.pasteProtection = s.pasteProtection !== false;
    s.scrollSpeed = clampNum(s.scrollSpeed, 0.25, 5, settingsDefaults.scrollSpeed);
    return s;
  } catch {
    return { ...settingsDefaults };
  }
}

/** A font family name as typed: no quotes or CSS list syntax, which would break the font stack. */
export function cleanFontName(name: string): string {
  return name.replace(/["';,{}<>]/g, "").trim().slice(0, 64);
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
  followCommand = $state(settingsDefaults.followCommand);
  theme = $state<"dark" | "light">(settingsDefaults.theme);
  terminalStyle = $state<TerminalStyle>(settingsDefaults.terminalStyle);
  vimMode = $state(settingsDefaults.vimMode);
  shortcuts = $state<ShortcutOverrides>({});
  sidebarStyle = $state<SidebarStyle>(settingsDefaults.sidebarStyle);
  hostRowSide = $state<HostRowField>(settingsDefaults.hostRowSide);
  hostRowSecond = $state<HostRowField>(settingsDefaults.hostRowSecond);
  hostSort = $state<HostSort>(settingsDefaults.hostSort);
  autoSave = $state(settingsDefaults.autoSave);
  glassTransparency = $state(settingsDefaults.glassTransparency);
  fontFamily = $state(settingsDefaults.fontFamily);
  lineHeight = $state(settingsDefaults.lineHeight);
  letterSpacing = $state(settingsDefaults.letterSpacing);
  paddingX = $state(settingsDefaults.paddingX);
  paddingY = $state(settingsDefaults.paddingY);
  colorScheme = $state(settingsDefaults.colorScheme);
  imageOpacity = $state(settingsDefaults.imageOpacity);
  imageFit = $state<ImageFit>(settingsDefaults.imageFit);
  imagePosition = $state<ImagePosition>(settingsDefaults.imagePosition);
  copyOnSelect = $state(settingsDefaults.copyOnSelect);
  hideMouseWhileTyping = $state(settingsDefaults.hideMouseWhileTyping);
  pasteProtection = $state(settingsDefaults.pasteProtection);
  scrollSpeed = $state(settingsDefaults.scrollSpeed);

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
      followCommand: this.followCommand,
      theme: this.theme,
      terminalStyle: this.terminalStyle,
      vimMode: this.vimMode,
      shortcuts: {},
      sidebarStyle: this.sidebarStyle,
      hostRowSide: this.hostRowSide,
      hostRowSecond: this.hostRowSecond,
      hostSort: this.hostSort,
      autoSave: this.autoSave,
      glassTransparency: this.glassTransparency,
      fontFamily: this.fontFamily,
      lineHeight: this.lineHeight,
      letterSpacing: this.letterSpacing,
      paddingX: this.paddingX,
      paddingY: this.paddingY,
      colorScheme: this.colorScheme,
      imageOpacity: this.imageOpacity,
      imageFit: this.imageFit,
      imagePosition: this.imagePosition,
      copyOnSelect: this.copyOnSelect,
      hideMouseWhileTyping: this.hideMouseWhileTyping,
      pasteProtection: this.pasteProtection,
      scrollSpeed: this.scrollSpeed,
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
