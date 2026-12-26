// keybindings.json, the file form of settings.shortcuts. Only what differs from the defaults is
// written, as VS Code does, so a default that changes in a later version still reaches everyone
// who never touched it. Read leniently (comments, shorthands, any combo spelling), written in
// one canonical shape.
//
//   {
//     "leader": "ctrl+b",                        // "" turns the leader off
//     "tab.new-shell": "ctrl+shift+y",           // a shortcut, replacing the defaults
//     "tab.close": ["ctrl+shift+w", "f4"],       // several
//     "tab.files": { "keys": [], "afterLeader": ["e"] }   // no shortcut; leader then e
//   }
import { comboProblem, normalizeCombo } from "$lib/combo";
import type { ShortcutOverride, ShortcutOverrides } from "$lib/state/settings.svelte";

export const LEADER_FILE_KEY = "leader";
/** The one action whose shortcuts the system listens for, whatever app is in front. */
export const PICKER_ID = "app.picker";

/** Strips // and /* *\/ comments outside strings, so the file can carry notes like VS Code's. */
export function stripJsonComments(text: string): string {
  // Windows editors like to save with a byte order mark, which JSON.parse refuses.
  if (text.startsWith("\uFEFF")) text = text.slice(1);
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === "\\") out += text[++i] ?? "";
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      out += c;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
    } else {
      out += c;
    }
  }
  // A trailing comma before } or ] is the other thing hand-edited JSON is full of.
  return stripTrailingCommas(out);
}

/** Drops a comma that only whitespace separates from a closing } or ]; strings stay as they are. */
function stripTrailingCommas(text: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === "\\") out += text[++i] ?? "";
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === ",") {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (text[j] === "}" || text[j] === "]") continue;
    }
    out += c;
  }
  return out;
}

export interface ParsedKeybindings {
  /** null when the file could not be read at all; the previous bindings then stay. */
  overrides: ShortcutOverrides | null;
  /** One line per thing that was ignored, for Settings to show. */
  problems: string[];
}

/**
 * Reads the file against the known action ids. Bad entries are skipped and reported, never
 * fatal: one typo must not take every other binding down with it.
 */
export function parseKeybindings(text: string, actionIds: string[]): ParsedKeybindings {
  const problems: string[] = [];
  if (!text.trim()) return { overrides: {}, problems };
  let raw: unknown;
  try {
    raw = JSON.parse(stripJsonComments(text));
  } catch (e) {
    return { overrides: null, problems: [`Not valid JSON: ${(e as Error).message}`] };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { overrides: null, problems: ["The file must be one JSON object: { \"action.id\": \"ctrl+shift+x\" }"] };
  }

  const known = new Set(actionIds);
  const overrides: ShortcutOverrides = {};

  const combos = (id: string, value: unknown, leader: boolean): string[] | null => {
    const list = typeof value === "string" ? (value.trim() ? [value] : []) : value === null ? [] : value;
    if (!Array.isArray(list) || !list.every((x) => typeof x === "string")) {
      problems.push(`${id}: expected a key like "ctrl+shift+t" or a list of them`);
      return null;
    }
    const out: string[] = [];
    for (const text of list as string[]) {
      const combo = normalizeCombo(text);
      if (!combo) {
        problems.push(`${id}: "${text}" is not a key hui knows`);
        continue;
      }
      const why = comboProblem(combo, { leader, global: id === PICKER_ID });
      if (why) {
        problems.push(`${id}: "${text}": ${why}`);
        continue;
      }
      if (!out.includes(combo)) out.push(combo);
    }
    // Every entry refused: keep the defaults rather than leave the action with no key at all.
    if (out.length === 0 && (list as string[]).length > 0) return null;
    return out;
  };

  const chordKeys = (id: string, value: unknown): string[] | null => {
    const list = typeof value === "string" ? [value] : value;
    if (!Array.isArray(list) || !list.every((x) => typeof x === "string" && [...x].length >= 1)) {
      problems.push(`${id}.afterLeader: expected a key like "n" or a list of them`);
      return null;
    }
    const out = (list as string[]).filter((k) => {
      if (/^[1-9]$/.test(k)) {
        problems.push(`${id}.afterLeader: "${k}" is taken by leader then 1…9 (tab n)`);
        return false;
      }
      return true;
    });
    // As for keys: every entry refused keeps the default chord, only an explicit [] clears it.
    return out.length === 0 && (list as string[]).length > 0 ? null : out;
  };

  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (id.startsWith("$") || id.startsWith("//")) continue; // "$schema", "// note"
    if (id === LEADER_FILE_KEY) {
      const keys = combos(id, value, true);
      if (keys) overrides[id] = { keys: keys.slice(0, 1) };
      continue;
    }
    if (!known.has(id)) {
      problems.push(`${id}: no such action`);
      continue;
    }
    const o: ShortcutOverride = {};
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const v = value as Record<string, unknown>;
      for (const k of Object.keys(v)) {
        if (k !== "keys" && k !== "afterLeader") problems.push(`${id}.${k}: expected "keys" or "afterLeader"`);
      }
      if ("keys" in v) {
        const keys = combos(id, v.keys, false);
        if (keys) o.keys = keys;
      }
      if ("afterLeader" in v) {
        const chord = chordKeys(id, v.afterLeader);
        if (chord) o.chord = chord;
      }
    } else {
      const keys = combos(id, value, false);
      if (keys) o.keys = keys;
    }
    if (o.keys || o.chord) overrides[id] = o;
  }

  // The same combo on two actions: the first in the list wins at runtime, so say which.
  const seen = new Map<string, string>();
  for (const [id, o] of Object.entries(overrides)) {
    for (const k of o.keys ?? []) {
      const prev = seen.get(k);
      if (prev) problems.push(`${id}: "${k}" is also bound to ${prev}`);
      else seen.set(k, id);
    }
  }
  return { overrides, problems };
}

/** The canonical file text for overrides: shortest form per action, stable order. */
export function serializeKeybindings(overrides: ShortcutOverrides, order: string[]): string {
  const out: Record<string, unknown> = {};
  const ids = Object.keys(overrides).sort((a, b) => rank(a, order) - rank(b, order));
  for (const id of ids) {
    const o = overrides[id];
    if (id === LEADER_FILE_KEY) {
      out[id] = o.keys?.[0] ?? "";
    } else if (o.chord) {
      out[id] = { ...(o.keys ? { keys: o.keys } : {}), afterLeader: o.chord };
    } else if (o.keys) {
      out[id] = o.keys.length === 1 ? o.keys[0] : o.keys;
    }
  }
  if (!ids.length) return EMPTY_TEMPLATE;
  return JSON.stringify(out, null, 2) + "\n";
}

/** What an empty file looks like: nothing rebound, and how to start. */
export const EMPTY_TEMPLATE = `{
  // Only what differs from the defaults. Ids: Settings → Keyboard.
  // "leader": "ctrl+b",
  // "tab.new-shell": "ctrl+shift+y",
  // "tab.files": { "keys": [], "afterLeader": ["e"] }
}
`;

function rank(id: string, order: string[]): number {
  if (id === LEADER_FILE_KEY) return -1;
  const i = order.indexOf(id);
  return i < 0 ? order.length : i;
}
