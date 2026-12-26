// Key combos as stored strings, e.g. "ctrl+shift+t", "ctrl+backslash", "f5". Recording and
// matching both go through comboFromEvent, so a combo means the same physical keys either way.
// Letters come from e.key (the letter printed on the key, so Y and Z land right on QWERTZ);
// everything else from e.code, because Shift and AltGr change what e.key reports for symbols.

const MODS = ["ctrl", "alt", "shift", "meta"] as const;
const IS_MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);

/** e.code → stored name for the keys that are neither letters nor digits. */
const CODE_NAMES: Record<string, string> = {
  Backslash: "backslash",
  IntlBackslash: "backslash",
  Comma: "comma",
  Period: "period",
  Slash: "slash",
  Semicolon: "semicolon",
  Quote: "quote",
  Backquote: "backquote",
  BracketLeft: "bracketleft",
  BracketRight: "bracketright",
  Minus: "minus",
  Equal: "equal",
  Space: "space",
  Tab: "tab",
  Enter: "enter",
  NumpadEnter: "enter",
  Escape: "escape",
  Backspace: "backspace",
  Delete: "delete",
  Insert: "insert",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/** Stored name → how it is shown. */
const DISPLAY: Record<string, string> = {
  backslash: "\\",
  comma: ",",
  period: ".",
  slash: "/",
  semicolon: ";",
  quote: "'",
  backquote: "`",
  bracketleft: "[",
  bracketright: "]",
  minus: "-",
  equal: "=",
  space: "Space",
  tab: "Tab",
  enter: "Enter",
  escape: "Esc",
  backspace: "Backspace",
  delete: "Del",
  insert: "Ins",
  home: "Home",
  end: "End",
  pageup: "PgUp",
  pagedown: "PgDn",
  left: "←",
  right: "→",
  up: "↑",
  down: "↓",
};

/** The key part of a combo for e, or null for a lone modifier or a key it cannot name. */
function keyName(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock"].includes(e.key)) return null;
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase();
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  if (digit) return digit[1];
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code)) return e.code.toLowerCase();
  const letter = /^Key([A-Z])$/.exec(e.code);
  if (letter) return letter[1].toLowerCase();
  return CODE_NAMES[e.code] ?? null;
}

/** The combo a keydown makes, "ctrl+shift+t", or null while only modifiers are down. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  const key = keyName(e);
  if (!key) return null;
  const mods = MODS.filter((m) => e[`${m}Key` as const]);
  return [...mods, key].join("+");
}

/** "ctrl+shift+t" → "Ctrl+Shift+T". */
export function formatCombo(combo: string): string {
  return combo
    .split("+")
    .map((part) => {
      if (part === "ctrl") return "Ctrl";
      if (part === "alt") return "Alt";
      if (part === "shift") return "Shift";
      if (part === "meta") return IS_MAC ? "Cmd" : "Win";
      if (DISPLAY[part]) return DISPLAY[part];
      return part.toUpperCase();
    })
    .join("+");
}

function parts(combo: string): { mods: Set<string>; key: string } {
  const all = combo.split("+");
  return { mods: new Set(all.slice(0, -1)), key: all.at(-1) ?? "" };
}

const isFunctionKey = (key: string) => /^f[0-9]+$/.test(key);
/** A key that types something; with Ctrl+Alt it is AltGr on Windows, which types @ { [ \ on many layouts. */
const SYMBOLS = new Set(["backslash", "comma", "period", "slash", "semicolon", "quote", "backquote", "bracketleft", "bracketright", "minus", "equal", "space"]);
const isPrintable = (key: string) => key.length === 1 || SYMBOLS.has(key);

/** Combos the app keeps for itself regardless of bindings. */
const RESERVED: Record<string, string> = {
  "ctrl+c": "copy",
  "ctrl+v": "paste",
  "ctrl+shift+c": "copy",
  "ctrl+shift+v": "paste",
};

/**
 * Why combo cannot be a shortcut, or null when it can. A shortcut fires even inside a terminal,
 * so anything the shell needs (plain keys, Ctrl+letter, AltGr) is refused. The leader is the one
 * binding allowed a plain Ctrl+letter: taking one key from the shell is its whole point. A
 * system-wide one may also be Ctrl+Alt+Space, the usual launcher key, which types nothing.
 */
export function comboProblem(combo: string, opts: { leader?: boolean; global?: boolean } = {}): string | null {
  const { mods, key } = parts(combo);
  if (RESERVED[combo]) return `${formatCombo(combo)} is ${RESERVED[combo]}`;
  if (key === "escape") return "Esc stays with the shell and the dialogs";
  if (mods.size === 0 && !isFunctionKey(key)) return "Add Ctrl or Alt, or use a function key";
  if (mods.size === 1 && mods.has("shift") && !isFunctionKey(key)) return "Shift alone types characters; add Ctrl or Alt";
  if (mods.has("ctrl") && mods.has("alt") && isPrintable(key) && !(opts.global && key === "space")) return "Ctrl+Alt is AltGr on Windows and types characters";
  if (mods.has("alt") && !mods.has("ctrl") && /^[0-9]$/.test(key)) return "Alt+1…9 jumps to a tab";
  if (!opts.leader && mods.size === 1 && mods.has("ctrl") && /^[a-z]$/.test(key)) {
    return `The shell needs ${formatCombo(combo)}; add Shift`;
  }
  return null;
}

/** The second key of a leader chord as stored: the key itself, with arrows as → ←. */
export function chordKeyFromEvent(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "Escape"].includes(e.key)) return null;
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.key === "ArrowRight") return "→";
  if (e.key === "ArrowLeft") return "←";
  if (e.key === "ArrowUp") return "↑";
  if (e.key === "ArrowDown") return "↓";
  if (/^[1-9]$/.test(e.key)) return null; // tab n
  if (e.key === " ") return "Space";
  if (e.key.length === 1 || e.key === "Tab" || e.key === "Enter") return e.key;
  return null;
}

const KEY_ALIASES: Record<string, string> = {
  esc: "escape",
  return: "enter",
  del: "delete",
  ins: "insert",
  pgup: "pageup",
  pgdn: "pagedown",
  arrowleft: "left",
  arrowright: "right",
  arrowup: "up",
  arrowdown: "down",
  "←": "left",
  "→": "right",
  "↑": "up",
  "↓": "down",
  "\\": "backslash",
  ",": "comma",
  ".": "period",
  "/": "slash",
  ";": "semicolon",
  "'": "quote",
  "`": "backquote",
  "[": "bracketleft",
  "]": "bracketright",
  "-": "minus",
  "=": "equal",
};
const MOD_ALIASES: Record<string, (typeof MODS)[number]> = {
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  option: "alt",
  opt: "alt",
  shift: "shift",
  meta: "meta",
  cmd: "meta",
  command: "meta",
  win: "meta",
  super: "meta",
};
const KNOWN_KEYS = new Set([...Object.values(CODE_NAMES), ...Object.keys(DISPLAY)]);

/**
 * A combo as a person writes it in keybindings.json ("Ctrl+Shift+T", "cmd+,", "alt+F4") in the
 * stored form comboFromEvent produces, or null when it names no key (the + key itself has no
 * name: "ctrl++" is refused).
 */
export function normalizeCombo(text: string): string | null {
  const parts = text.trim().toLowerCase().split("+").map((p) => p.trim());
  if (parts.length === 0 || parts.some((p) => p === "")) return null;
  const mods = new Set<string>();
  for (const p of parts.slice(0, -1)) {
    const m = MOD_ALIASES[p];
    if (!m || mods.has(m)) return null;
    mods.add(m);
  }
  let key = parts.at(-1)!;
  key = KEY_ALIASES[key] ?? key;
  const ok = /^[a-z0-9]$/.test(key) || /^f([1-9]|1[0-9]|2[0-4])$/.test(key) || KNOWN_KEYS.has(key);
  if (!ok) return null;
  return [...MODS.filter((m) => mods.has(m)), key].join("+");
}
