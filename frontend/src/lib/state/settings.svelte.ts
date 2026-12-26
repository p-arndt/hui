// Terminal and editor preferences as reactive state. The values are kept in settings.json (rules in
// settings-file.ts, reading and writing in settings-file.svelte.ts); this module holds them in
// memory and tells the file state when one changes. Appearance and the images have their own states.

import {
  SETTING_KEYS,
  settingsDefaults,
  type CursorStyle,
  type HostRowField,
  type HostSort,
  type ImageFit,
  type ImagePosition,
  type OpenWith,
  type TunnelMeta,
  type TunnelMetaMap,
  type Settings,
  type SettingValues,
  type ShortcutOverrides,
  type SidebarStyle,
  type TabColor,
  type TerminalStyle,
  type Theme,
} from "$lib/settings-file";
import type { SeasonalStyle, SeasonChoice } from "$lib/season";
import { WindowService } from "$bindings/hui/services";

export * from "$lib/settings-file";

// The old localStorage copy of the settings. Shortcuts were kept there until keybindings.json took
// them over; these helpers read them once and then clear them.
const KEY = "hui.settings";

/** Keeps only well-formed overrides: anything else in storage is dropped, not trusted. */
function cleanOverrides(raw: unknown): ShortcutOverrides {
  const out: ShortcutOverrides = {};
  if (!raw || typeof raw !== "object") return out;
  const strings = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? [...(v as string[])] : undefined);
  for (const [id, o] of Object.entries(raw as Record<string, unknown>)) {
    if (!o || typeof o !== "object") continue;
    const keys = strings((o as { keys?: unknown }).keys);
    const chord = strings((o as { chord?: unknown }).chord);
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
  theme = $state<Theme>(settingsDefaults.theme);
  seasonal = $state<SeasonalStyle>(settingsDefaults.seasonal);
  season = $state<SeasonChoice>(settingsDefaults.season);
  terminalStyle = $state<TerminalStyle>(settingsDefaults.terminalStyle);
  vimMode = $state(settingsDefaults.vimMode);
  shortcuts = $state<ShortcutOverrides>({});
  sidebarStyle = $state<SidebarStyle>(settingsDefaults.sidebarStyle);
  hostRowSide = $state<HostRowField>(settingsDefaults.hostRowSide);
  hostRowSecond = $state<HostRowField>(settingsDefaults.hostRowSecond);
  hostSort = $state<HostSort>(settingsDefaults.hostSort);
  openWith = $state<OpenWith>(settingsDefaults.openWith);
  hostOpenWith = $state<Record<string, OpenWith>>({});
  hostColor = $state<Record<string, TabColor>>({});
  folderColor = $state<Record<string, TabColor>>({});
  tunnelMeta = $state<TunnelMetaMap>({});
  autoSave = $state(settingsDefaults.autoSave);
  wrapLogs = $state(settingsDefaults.wrapLogs);
  restoreTabs = $state(settingsDefaults.restoreTabs);
  autoReconnect = $state(settingsDefaults.autoReconnect);
  serverPulse = $state(settingsDefaults.serverPulse);
  showWhatsNew = $state(settingsDefaults.showWhatsNew);
  keepRunning = $state(settingsDefaults.keepRunning);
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
  /** Called after a change to a setting settings.json holds; settings-file.svelte.ts writes the file. */
  onChange: (() => void) | null = null;

  set(patch: Partial<Settings>): void {
    Object.assign(this, patch);
    if (patch.shortcuts) this.onShortcuts?.($state.snapshot(this.shortcuts));
    if (Object.keys(patch).some((k) => k !== "shortcuts")) this.onChange?.();
  }

  /** Sets one setting back to its default and applies it at once. */
  reset(key: keyof SettingValues): void {
    this.set({ [key]: structuredClone($state.snapshot(settingsDefaults[key])) } as Partial<Settings>);
  }

  /** Takes the values of settings.json as they are; nothing is written back. */
  adopt(values: SettingValues): void {
    for (const key of SETTING_KEYS) Object.assign(this, { [key]: values[key] });
  }

  /** The values settings.json holds, as they are now. */
  fileValues(): SettingValues {
    const out: Record<string, unknown> = {};
    for (const key of SETTING_KEYS) out[key] = $state.snapshot(this[key]);
    return out as SettingValues;
  }

  /** What opening alias shows first: its own choice, else the global one. */
  openWithFor(alias: string): OpenWith {
    return this.hostOpenWith[alias] ?? this.openWith;
  }

  /**
   * Sets alias's own choice; undefined makes it follow the global setting again. from is the
   * alias it had before a rename (its entry moves); a deleted host passes value undefined.
   */
  setHostOpenWith(alias: string, value: OpenWith | undefined, from = alias): void {
    if (from === alias && this.hostOpenWith[alias] === value) return; // unchanged: nothing to write
    const next = { ...this.hostOpenWith };
    delete next[from];
    if (value) next[alias] = value;
    this.set({ hostOpenWith: next });
  }

  /**
   * Drops the choices of hosts that no longer exist (renamed or deleted outside hui), so a new
   * host that reuses an alias does not inherit an old one. Writes only when something went.
   */
  pruneHostOpenWith(aliases: Iterable<string>): void {
    const live = new Set(aliases);
    const stale = Object.keys(this.hostOpenWith).filter((a) => !live.has(a));
    if (!stale.length) return;
    const next = { ...this.hostOpenWith };
    for (const a of stale) delete next[a];
    this.set({ hostOpenWith: next });
  }

  /** The colour of alias's tabs: its own, else its folder's (group), else none. */
  colorFor(alias: string, group?: string): TabColor | undefined {
    return this.hostColor[alias] ?? (group?.trim() ? this.folderColor[group.trim()] : undefined);
  }

  /**
   * Sets an entry of hostColor or folderColor; undefined clears it. from is the name before a
   * rename (the entry moves with it), so a rename passes the current colour and the old name.
   */
  setColor(map: "hostColor" | "folderColor", name: string, value: TabColor | undefined, from = name): void {
    if (from === name && this[map][name] === value) return; // unchanged: nothing to write
    const next = { ...this[map] };
    delete next[from];
    if (value) next[name] = value;
    this.set({ [map]: next });
  }

  /** Drops the colours of hosts or folders that no longer exist; writes only when something went. */
  pruneColors(map: "hostColor" | "folderColor", names: Iterable<string>): void {
    const live = new Set(names);
    const stale = Object.keys(this[map]).filter((n) => !live.has(n));
    if (!stale.length) return;
    const next = { ...this[map] };
    for (const n of stale) delete next[n];
    this.set({ [map]: next });
  }

  /** alias's extras for the forward with listener key (see tunnelKey); empty when it has none. */
  tunnelMetaFor(alias: string, key: string): TunnelMeta {
    return this.tunnelMeta[alias]?.[key] ?? {};
  }

  /**
   * Sets the extras of one forward. fromKey is its listener before an edit (the entry moves);
   * empty meta drops the entry.
   */
  setTunnelMeta(alias: string, key: string, meta: TunnelMeta, fromKey = key): void {
    const clean: TunnelMeta = {};
    if (meta.name?.trim()) clean.name = meta.name.trim();
    if (meta.autoStart) clean.autoStart = true;
    const cur = this.tunnelMeta[alias] ?? {};
    const old = cur[key];
    if (fromKey === key && (old?.name ?? "") === (clean.name ?? "") && !!old?.autoStart === !!clean.autoStart) return;
    const forHost = { ...cur };
    delete forHost[fromKey];
    if (clean.name || clean.autoStart) forHost[key] = clean;
    const next = { ...this.tunnelMeta };
    if (Object.keys(forHost).length) next[alias] = forHost;
    else delete next[alias];
    this.set({ tunnelMeta: next });
  }

  /** Moves a host's tunnel extras to its new alias, or drops them (to undefined) when it is deleted. */
  moveTunnelMeta(from: string, to: string | undefined): void {
    const own = this.tunnelMeta[from];
    if (!own || from === to) return;
    const next = { ...this.tunnelMeta };
    delete next[from];
    if (to) next[to] = own;
    this.set({ tunnelMeta: next });
  }

  /** Drops the extras of hosts that no longer exist, like pruneHostOpenWith. */
  pruneTunnelMeta(aliases: Iterable<string>): void {
    const live = new Set(aliases);
    const stale = Object.keys(this.tunnelMeta).filter((a) => !live.has(a));
    if (!stale.length) return;
    const next = { ...this.tunnelMeta };
    for (const a of stale) delete next[a];
    this.set({ tunnelMeta: next });
  }

  /** The theme last sent to the window, so apply() only calls out when it changes. */
  #sentDark: boolean | null = null;

  apply(root: HTMLElement): void {
    const dark = this.theme === "dark";
    root.classList.toggle("dark", dark);
    if (dark !== this.#sentDark) {
      this.#sentDark = dark;
      WindowService.SetDark(dark).catch(() => {});
    }
    // OS/2 is a light chrome with its own look on top (styles/os2.css).
    root.toggleAttribute("data-os2", this.theme === "os2");
    // 0 to 0.9: the stylesheet derives the glass panel's fill, blur and the photo's dimming from
    // it. Only a glass terminal uses the setting; otherwise the photo keeps its default dimming.
    const t = this.terminalStyle === "glass" ? this.glassTransparency : settingsDefaults.glassTransparency;
    root.style.setProperty("--glass-t", String(t / 100));
  }
}

export const settings = new SettingsState();
