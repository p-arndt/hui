// settings.json: every setting the Settings dialog changes except the shortcuts (keybindings.json),
// the window's appearance, and the file names of the two images (their files sit in the images
// folder). Pure: no Svelte, no storage, so the rules can be read and used on their own.
//
// Only what differs from the defaults is written. A value that cannot be used (unknown, wrong type,
// out of range) falls back to its default and is reported; the rest of the file still applies.
import { stripJsonComments } from "$lib/keybindings-file";
import {
  backdrops,
  backgrounds,
  canSeeDesktop,
  defaults as appearanceDefaults,
  type Backdrop,
  type Background,
} from "$lib/appearance";
import { seasonalStyles, seasonChoices, type SeasonalStyle, type SeasonChoice } from "$lib/season";

export type CursorStyle = "block" | "bar" | "underline";
export const CURSOR_STYLES: CursorStyle[] = ["block", "bar", "underline"];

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

/** What opening a host shows first: a terminal or its files. */
export type OpenWith = "shell" | "files";
export const OPEN_WITHS: OpenWith[] = ["shell", "files"];

/** A colour that marks a host's tabs, so prod never looks like staging. Names, not values: the
 *  stylesheet picks a shade that reads on both themes (see tab-colors.ts). */
export type TabColor = "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink";
export const TAB_COLORS: TabColor[] = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"];

/** hui's own extras for one saved port forward: hop's store keeps only the forward itself. */
export interface TunnelMeta {
  /** Shown instead of the ports, e.g. "Postgres". */
  name?: string;
  /** Start this forward whenever the host's connection comes up. */
  autoStart?: boolean;
}
/**
 * Identifies a saved forward across restarts: hop numbers forwards per process, but a host never
 * has two forwards of one kind on the same listener.
 */
export function tunnelKey(f: { kind: string; bindHost: string; bindPort: number }): string {
  return `${f.kind}:${f.bindHost}:${f.bindPort}`;
}

/** Per host alias, per listener key (tunnelKey: "local:127.0.0.1:5433"). */
export type TunnelMetaMap = Record<string, Record<string, TunnelMeta>>;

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

/** os2 is a light, flat, beveled chrome in the look of OS/2 Warp. */
export type Theme = "dark" | "light" | "os2";
export const THEMES: Theme[] = ["dark", "light", "os2"];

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
  /** Light, dark or OS/2 chrome. */
  theme: Theme;
  /** Snow, flowers and the like in the window, by season. */
  seasonal: SeasonalStyle;
  /** The season shown; auto follows the calendar of the northern hemisphere. */
  season: SeasonChoice;
  /**
   * Vim everywhere it applies: j/k/h/l, gg/G and Ctrl+D/U in the host list and file tree, and vim
   * mode in the built-in editor (:w saves). Off, lists use the arrow keys and the editor edits like
   * any other.
   */
  vimMode: boolean;
  /**
   * Rebound shortcuts by action id (see keys.svelte.ts); only what differs from the defaults.
   * Kept in keybindings.json, never in settings.json.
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
  /** What opening a host (Enter, double-click) shows first, unless the host says otherwise. */
  openWith: OpenWith;
  /** Per-host overrides of openWith, by alias; a host missing here follows openWith. */
  hostOpenWith: Record<string, OpenWith>;
  /** A host's own tab colour, by alias; it wins over its folder's. */
  hostColor: Record<string, TabColor>;
  /** The tab colour of every host in a folder that has none of its own, by folder name. */
  folderColor: Record<string, TabColor>;
  /** Names and start-on-connect of saved tunnels, by alias and listener. */
  tunnelMeta: TunnelMetaMap;
  /** Save files in the built-in editor shortly after typing stops. */
  autoSave: boolean;
  /** Long lines of a container's logs wrap in the Docker tab; off, they scroll sideways. */
  wrapLogs: boolean;
  /** Bring back the tabs and splits of the last run when hui starts. */
  restoreTabs: boolean;
  /** A lost connection is brought back without asking (state/reconnect.ts). */
  autoReconnect: boolean;
  /** The status bar shows the CPU and memory of the host in front, read every few seconds. */
  serverPulse: boolean;
  /** The changelog opens by itself once after an update. */
  showWhatsNew: boolean;
  /** Closing the window leaves hui running behind a tray icon. */
  keepRunning: boolean;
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
  /** Opacity of the terminal background image, 0 to 100. */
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
  seasonal: "subtle",
  season: "auto",
  terminalStyle: "match",
  vimMode: false,
  shortcuts: {},
  sidebarStyle: "activity",
  hostRowSide: "hostname",
  hostRowSecond: "description",
  hostSort: "alpha",
  openWith: "shell",
  hostOpenWith: {},
  hostColor: {},
  folderColor: {},
  tunnelMeta: {},
  autoSave: false,
  wrapLogs: true,
  restoreTabs: false,
  autoReconnect: true,
  serverPulse: true,
  showWhatsNew: true,
  keepRunning: false,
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

/** The settings settings.json holds: all of them but the shortcuts. */
export type SettingValues = Omit<Settings, "shortcuts">;

/** The whole of settings.json. */
export interface FileSettings extends SettingValues {
  /** The window background; "custom" shows the photo. */
  background: Background;
  /** The desktop shows through the window, under the background; only where canSeeDesktop. */
  seeThrough: boolean;
  /** How far the desktop leads when seeThrough is on, 0 to 100. */
  seeThroughAmount: number;
  /** How Windows draws the desktop behind the window. */
  backdrop: Backdrop;
  /** File name of the window photo in the images folder; "" for none. */
  backgroundImage: string;
  /** File name of the terminal image in the images folder; "" for none. */
  terminalImage: string;
}

const { shortcuts: _shortcuts, ...settingDefaults } = settingsDefaults;

export const fileDefaults: FileSettings = {
  ...settingDefaults,
  background: appearanceDefaults.background,
  seeThrough: appearanceDefaults.seeThrough,
  seeThroughAmount: appearanceDefaults.seeThroughAmount,
  backdrop: appearanceDefaults.backdrop,
  backgroundImage: "",
  terminalImage: "",
};

/** The keys of the settings the Settings state holds, in file order. */
export const SETTING_KEYS = Object.keys(settingDefaults) as (keyof SettingValues)[];
const FILE_KEYS = Object.keys(fileDefaults) as (keyof FileSettings)[];

/** A data: URL of a PNG, JPEG or WebP: the form the window photo and the terminal image arrive in. */
export const IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]*={0,2}$/i;
/** The file name SaveImage returns, e.g. 3f2a….webp: a bare name, never a path. */
const IMAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

/** A font family name as typed: no quotes or CSS list syntax, which would break the font stack. */
export function cleanFontName(name: string): string {
  return name.replace(/["';,{}<>]/g, "").trim().slice(0, 64);
}

export interface ParsedSettingsFile {
  /** The valid values present in the file; null when the text cannot be parsed at all. */
  values: Partial<FileSettings> | null;
  /** One line per thing that was skipped, for the dialog to show. */
  problems: string[];
}

type Warn = (message: string) => void;
/** Returns the usable value, or throws with the reason the value cannot be used. */
type Rule<K extends keyof FileSettings> = (v: unknown, warn: Warn) => FileSettings[K];

const num =
  (min: number, max: number, whole = false) =>
  (v: unknown): number => {
    if (typeof v !== "number" || !Number.isFinite(v)) throw new Error("expected a number");
    const n = whole ? Math.round(v) : v;
    if (n < min || n > max) throw new Error(`${v} is out of range, use ${min} to ${max}`);
    return n;
  };
const bool = (v: unknown): boolean => {
  if (typeof v !== "boolean") throw new Error("expected true or false");
  return v;
};
const text = (v: unknown): string => {
  if (typeof v !== "string" || !v.trim()) throw new Error("expected some text");
  return v;
};
const oneOf =
  <T extends string>(list: readonly T[]) =>
  (v: unknown): T => {
    if (typeof v !== "string" || !list.includes(v as T)) {
      throw new Error(`expected one of ${list.map((x) => `"${x}"`).join(", ")}`);
    }
    return v as T;
  };
const imageName = (v: unknown): string => {
  if (v === "") return "";
  if (typeof v !== "string" || !IMAGE_NAME.test(v)) throw new Error("expected the file name of an image");
  return v;
};

/** Keeps the known alias -> OpenWith entries; each one that is not is reported and dropped. */
const hostOpenWithRule: Rule<"hostOpenWith"> = (v, warn) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error('expected an object like { "alias": "files" }');
  const out: Record<string, OpenWith> = {};
  for (const [alias, o] of Object.entries(v as Record<string, unknown>)) {
    if (OPEN_WITHS.includes(o as OpenWith)) out[alias] = o as OpenWith;
    else warn(`hostOpenWith.${alias}: expected "shell" or "files"`);
  }
  return out;
};

/** Keeps the name -> TabColor entries of key (hostColor or folderColor); the rest is reported and dropped. */
const colorMapRule =
  (key: "hostColor" | "folderColor") =>
  (v: unknown, warn: Warn): Record<string, TabColor> => {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error('expected an object like { "prod": "red" }');
    const out: Record<string, TabColor> = {};
    for (const [name, c] of Object.entries(v as Record<string, unknown>)) {
      if (TAB_COLORS.includes(c as TabColor)) out[name] = c as TabColor;
      else warn(`${key}.${name}: expected one of ${TAB_COLORS.map((x) => `"${x}"`).join(", ")}`);
    }
    return out;
  };

/** Keeps alias -> listener -> { name, autoStart } entries; anything else is reported and dropped. */
const tunnelMetaRule: Rule<"tunnelMeta"> = (v, warn) => {
  const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  if (!isObj(v)) throw new Error('expected an object like { "alias": { "local:127.0.0.1:5433": { "name": "Postgres" } } }');
  const out: TunnelMetaMap = {};
  for (const [alias, byKey] of Object.entries(v)) {
    if (!isObj(byKey)) {
      warn(`tunnelMeta.${alias}: expected an object`);
      continue;
    }
    for (const [key, m] of Object.entries(byKey)) {
      if (!isObj(m)) {
        warn(`tunnelMeta.${alias}.${key}: expected an object`);
        continue;
      }
      const meta: TunnelMeta = {};
      if (typeof m.name === "string" && m.name.trim()) meta.name = m.name.trim();
      else if (m.name !== undefined && m.name !== "") warn(`tunnelMeta.${alias}.${key}.name: expected text`);
      if (m.autoStart === true) meta.autoStart = true;
      else if (m.autoStart !== undefined && m.autoStart !== false) warn(`tunnelMeta.${alias}.${key}.autoStart: expected true or false`);
      if (meta.name || meta.autoStart) (out[alias] ??= {})[key] = meta;
    }
  }
  return out;
};

const rules: { [K in keyof FileSettings]-?: Rule<K> } = {
  fontSize: num(9, 24),
  cursorStyle: oneOf(CURSOR_STYLES),
  cursorBlink: bool,
  scrollback: num(500, 100000, true),
  editor: text,
  followCommand: text,
  theme: oneOf(THEMES),
  seasonal: oneOf(seasonalStyles),
  season: oneOf(seasonChoices),
  terminalStyle: oneOf(TERMINAL_STYLES),
  vimMode: bool,
  sidebarStyle: oneOf(SIDEBAR_STYLES),
  hostRowSide: oneOf(HOST_ROW_FIELDS),
  hostRowSecond: oneOf(HOST_ROW_FIELDS),
  hostSort: oneOf(HOST_SORTS),
  openWith: oneOf(OPEN_WITHS),
  hostOpenWith: hostOpenWithRule,
  hostColor: colorMapRule("hostColor"),
  folderColor: colorMapRule("folderColor"),
  tunnelMeta: tunnelMetaRule,
  autoSave: bool,
  wrapLogs: bool,
  restoreTabs: bool,
  autoReconnect: bool,
  serverPulse: bool,
  showWhatsNew: bool,
  keepRunning: bool,
  glassTransparency: num(0, GLASS_MAX, true),
  fontFamily: (v) => {
    if (typeof v !== "string") throw new Error("expected text");
    return cleanFontName(v);
  },
  lineHeight: num(1, 2),
  letterSpacing: num(0, 4),
  paddingX: num(0, 48, true),
  paddingY: num(0, 48, true),
  colorScheme: text,
  imageOpacity: num(0, 100, true),
  imageFit: oneOf(IMAGE_FITS),
  imagePosition: oneOf(IMAGE_POSITIONS),
  copyOnSelect: bool,
  hideMouseWhileTyping: bool,
  pasteProtection: bool,
  scrollSpeed: num(0.25, 5),
  background: oneOf(backgrounds),
  seeThrough: (v) => bool(v) && canSeeDesktop,
  seeThroughAmount: num(0, 100, true),
  backdrop: oneOf(backdrops),
  backgroundImage: imageName,
  terminalImage: imageName,
};

/**
 * Checks an object read from settings.json (or from an older hui's local storage) key by key.
 * Unknown keys, wrong types and out-of-range values are reported and left out, so their defaults apply.
 */
export function validateFileValues(raw: Record<string, unknown>): ParsedSettingsFile {
  const problems: string[] = [];
  const values: Partial<FileSettings> = {};
  const out = values as Record<string, unknown>;
  for (const [key, value] of Object.entries(raw)) {
    if (key.startsWith("$") || key.startsWith("//")) continue; // "$schema", "// note"
    if (key === "shortcuts") {
      problems.push("shortcuts: these belong in keybindings.json");
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(rules, key)) {
      problems.push(`${key}: no such setting`);
      continue;
    }
    const rule = rules[key as keyof FileSettings] as unknown as (v: unknown, warn: Warn) => unknown;
    try {
      out[key] = rule(value, (m) => problems.push(m));
    } catch (e) {
      problems.push(`${key}: ${(e as Error).message}`);
    }
  }
  if (values.background === "custom" && !values.backgroundImage) {
    problems.push('background: "custom" needs a backgroundImage, so the default is used');
    delete values.background;
  }
  return { values, problems };
}

/** Reads settings.json: JSONC-style comments and trailing commas are allowed, as in keybindings.json. */
export function parseSettingsFile(text: string): ParsedSettingsFile {
  if (!text.trim()) return { values: {}, problems: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(stripJsonComments(text));
  } catch (e) {
    return { values: null, problems: [`Not valid JSON: ${(e as Error).message}`] };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { values: null, problems: ['The file must be one JSON object: { "fontSize": 14 }'] };
  }
  return validateFileValues(raw as Record<string, unknown>);
}

/** The canonical text for settings.json: only what differs from the defaults, in a stable order. */
export function serializeSettingsFile(values: FileSettings): string {
  const out: Record<string, unknown> = {};
  for (const key of FILE_KEYS) {
    if (JSON.stringify(values[key]) !== JSON.stringify(fileDefaults[key])) out[key] = values[key];
  }
  return JSON.stringify(out, null, 2) + "\n";
}

const LEGACY_DROPPED = ["shortcuts", "leaderKey", "vimKeys", "editorVim"];
const LEGACY_APPEARANCE = ["background", "seeThrough", "seeThroughAmount", "backdrop"];

/**
 * The values an older hui kept in localStorage (hui.settings and hui.appearance), under the names
 * settings.json uses. Shortcuts are left out (keybindings.json takes them), the images are the
 * caller's to store, and the two old vim switches become vimMode. Feed the result to validateFileValues.
 */
export function legacyRaw(settingsRaw: Record<string, unknown>, appearanceRaw: Record<string, unknown>): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settingsRaw)) {
    if (!LEGACY_DROPPED.includes(key)) raw[key] = value;
  }
  // Before vimMode there were two switches, both on by default; a hui that stored them keeps vim
  // unless one of them was turned off.
  if (typeof settingsRaw.vimMode !== "boolean" && ("vimKeys" in settingsRaw || "editorVim" in settingsRaw)) {
    raw.vimMode = settingsRaw.vimKeys !== false && settingsRaw.editorVim !== false;
  }
  for (const key of LEGACY_APPEARANCE) {
    if (key in appearanceRaw) raw[key] = appearanceRaw[key];
  }
  // 'desktop' was briefly a background of its own; it is the switch now, over the default art.
  if (appearanceRaw.background === "desktop") {
    delete raw.background;
    raw.seeThrough = true;
  }
  return raw;
}
