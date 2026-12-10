// Terminal and editor preferences, persisted in localStorage. Appearance (backdrop, glass)
// lives in appearance.svelte.ts.

const KEY = "hui.settings";

export type CursorStyle = "block" | "bar" | "underline";
export type LeaderKey = "ctrl+o" | "ctrl+space" | "ctrl+b" | "off";
export const LEADER_LABEL: Record<LeaderKey, string> = {
  "ctrl+o": "Ctrl+O",
  "ctrl+space": "Ctrl+Space",
  "ctrl+b": "Ctrl+B",
  off: "Off",
};

/** activity: open tabs on top of the host list; compact: the host list only. */
export type SidebarStyle = "activity" | "compact";
export const SIDEBAR_STYLES: SidebarStyle[] = ["activity", "compact"];

export interface Settings {
  /** Terminal font size in px. */
  fontSize: number;
  cursorStyle: CursorStyle;
  cursorBlink: boolean;
  /** Lines of scrollback per terminal. */
  scrollback: number;
  /** Editor run *on the server* when a file is opened from the file browser. */
  editor: string;
  /** Light or dark chrome. The terminal itself is always dark. */
  theme: "dark" | "light";
  /** j/k/h/l, gg/G, Ctrl+D/U in the host list, file tree and palette. */
  vimKeys: boolean;
  /** Vim mode in the built-in editor (:w saves). */
  editorVim: boolean;
  /** The leader chord; "off" leaves only the Ctrl+Shift shortcuts. */
  leaderKey: LeaderKey;
  /** Whether the sidebar lists the open tabs above the hosts. */
  sidebarStyle: SidebarStyle;
  /** Save files in the built-in editor shortly after typing stops. */
  autoSave: boolean;
}

export const settingsDefaults: Settings = {
  fontSize: 13,
  cursorStyle: "block",
  cursorBlink: true,
  scrollback: 10000,
  editor: "vim",
  theme: "dark",
  vimKeys: true,
  editorVim: true,
  leaderKey: "ctrl+o",
  sidebarStyle: "activity",
  autoSave: false,
};

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
    const s = { ...settingsDefaults, ...raw } as Settings;
    s.fontSize = Math.min(24, Math.max(9, Number(s.fontSize) || settingsDefaults.fontSize));
    s.scrollback = Math.min(100000, Math.max(500, Number(s.scrollback) || settingsDefaults.scrollback));
    if (!["block", "bar", "underline"].includes(s.cursorStyle)) s.cursorStyle = "block";
    if (s.theme !== "light") s.theme = "dark";
    s.vimKeys = s.vimKeys !== false;
    s.editorVim = s.editorVim !== false;
    s.autoSave = s.autoSave === true;
    if (!(s.leaderKey in LEADER_LABEL)) s.leaderKey = "ctrl+o";
    if (!SIDEBAR_STYLES.includes(s.sidebarStyle)) s.sidebarStyle = settingsDefaults.sidebarStyle;
    if (typeof s.editor !== "string" || !s.editor.trim()) s.editor = settingsDefaults.editor;
    return s;
  } catch {
    return { ...settingsDefaults };
  }
}

class SettingsState implements Settings {
  fontSize = $state(settingsDefaults.fontSize);
  cursorStyle = $state<CursorStyle>(settingsDefaults.cursorStyle);
  cursorBlink = $state(settingsDefaults.cursorBlink);
  scrollback = $state(settingsDefaults.scrollback);
  editor = $state(settingsDefaults.editor);
  theme = $state<"dark" | "light">(settingsDefaults.theme);
  vimKeys = $state(settingsDefaults.vimKeys);
  editorVim = $state(settingsDefaults.editorVim);
  leaderKey = $state<LeaderKey>(settingsDefaults.leaderKey);
  sidebarStyle = $state<SidebarStyle>(settingsDefaults.sidebarStyle);
  autoSave = $state(settingsDefaults.autoSave);

  constructor() {
    Object.assign(this, load());
  }

  set(patch: Partial<Settings>): void {
    Object.assign(this, patch);
    const saved: Settings = {
      fontSize: this.fontSize,
      cursorStyle: this.cursorStyle,
      cursorBlink: this.cursorBlink,
      scrollback: this.scrollback,
      editor: this.editor,
      theme: this.theme,
      vimKeys: this.vimKeys,
      editorVim: this.editorVim,
      leaderKey: this.leaderKey,
      sidebarStyle: this.sidebarStyle,
      autoSave: this.autoSave,
    };
    localStorage.setItem(KEY, JSON.stringify(saved));
  }

  apply(root: HTMLElement): void {
    root.classList.toggle("dark", this.theme === "dark");
  }
}

export const settings = new SettingsState();
