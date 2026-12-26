// What makes keybindings.json pleasant to edit in Settings, as VS Code's settings files are:
// completion for action ids, keys and fields, and the parser's complaints underlined in place.
import {
  autocompletion,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { linter, type Diagnostic } from "@codemirror/lint";
import type { Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { comboProblem, formatCombo } from "$lib/combo";
import { parseKeybindings, PICKER_ID } from "$lib/keybindings-file";
import { keys, LEADER_DEFAULT, LEADER_ID } from "$lib/keys.svelte";

/** One open { or [ while scanning, with the key it belongs to. */
interface Frame {
  type: "{" | "[";
  /** For {: the last key read at this level. For [: the key the array is the value of. */
  key: string | null;
  /** For {: whether the next string is a key or a value. */
  expect: "key" | "value";
}

/** Where the cursor is, in terms of the file's shape. */
interface Spot {
  stack: Frame[];
  /** Set when the cursor is inside a string: where its text starts. */
  stringFrom: number | null;
}

/** Scans the text before pos; comments and strings are skipped the way JSONC reads them. */
function scan(text: string): Spot {
  const stack: Frame[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === "/" && text[i + 1] === "/") {
      const nl = text.indexOf("\n", i);
      if (nl < 0) return { stack, stringFrom: null };
      i = nl + 1;
      continue;
    }
    if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) return { stack, stringFrom: null };
      i = end + 2;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let value = "";
      while (j < text.length && text[j] !== '"') {
        if (text[j] === "\\") j++;
        else value += text[j];
        j++;
      }
      if (j >= text.length) return { stack, stringFrom: i + 1 };
      const top = stack.at(-1);
      if (top?.type === "{" && top.expect === "key") top.key = value;
      i = j + 1;
      continue;
    }
    const top = stack.at(-1);
    if (c === "{" || c === "[") {
      const key = top?.type === "{" ? top.key : (top?.key ?? null);
      stack.push({ type: c, key: c === "[" ? key : null, expect: "key" });
      // The key of the object this { is the value of, kept for the inner level.
      if (c === "{") (stack.at(-1) as Frame & { parent?: string | null }).parent = key;
    } else if (c === "}" || c === "]") {
      stack.pop();
    } else if (c === ":" && top?.type === "{") {
      top.expect = "value";
    } else if (c === "," && top?.type === "{") {
      top.expect = "key";
      top.key = null;
    }
    i++;
  }
  return { stack, stringFrom: null };
}

const parentOf = (f: Frame | undefined) => (f as (Frame & { parent?: string | null }) | undefined)?.parent ?? null;

/** What the cursor is asking for. */
type Want =
  | { kind: "id" }
  | { kind: "field"; id: string }
  | { kind: "combo"; id: string }
  | { kind: "chord"; id: string }
  | null;

function want(stack: Frame[]): Want {
  const top = stack.at(-1);
  if (!top) return null;
  if (stack.length === 1 && top.type === "{") {
    if (top.expect === "key") return { kind: "id" };
    return top.key ? { kind: "combo", id: top.key } : null;
  }
  // "id": [ "…" ]
  if (stack.length === 2 && top.type === "[" && top.key) return { kind: "combo", id: top.key };
  // "id": { "…": … }
  if (stack.length === 2 && top.type === "{") {
    const id = parentOf(top);
    if (!id) return null;
    if (top.expect === "key") return { kind: "field", id };
    if (top.key === "keys") return { kind: "combo", id };
    if (top.key === "afterLeader") return { kind: "chord", id };
    return null;
  }
  // "id": { "keys": [ "…" ] }
  if (stack.length === 3 && top.type === "[") {
    const id = parentOf(stack[1]);
    if (!id) return null;
    if (top.key === "keys") return { kind: "combo", id };
    if (top.key === "afterLeader") return { kind: "chord", id };
  }
  return null;
}

const nameOf = (id: string) => (id === LEADER_ID ? "Leader key" : (keys.actions.find((a) => a.id === id)?.label ?? id));

function defaultsText(id: string): string {
  if (id === LEADER_ID) return `Default: ${LEADER_DEFAULT.map(formatCombo).join(", ")}. "" turns it off.`;
  const a = keys.actions.find((x) => x.id === id);
  if (!a) return "";
  const parts = [`Shortcut: ${a.keys.length ? a.keys.map(formatCombo).join(", ") : "none"}`];
  if (a.chord.length) parts.push(`Leader, then: ${a.chord.join(", ")}`);
  return `Default. ${parts.join(" · ")}`;
}

/** Who has combo right now, other than id. */
function holder(combo: string, id: string): string | null {
  for (const other of [LEADER_ID, ...keys.actions.map((a) => a.id)]) {
    if (other !== id && keys.keysOf(other).includes(combo)) return nameOf(other);
  }
  return null;
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const FKEYS = Array.from({ length: 12 }, (_, i) => `f${i + 1}`);

/** Every combo worth offering for id: its defaults first, then the free ones. */
function comboOptions(id: string): Completion[] {
  const leader = id === LEADER_ID;
  const seen = new Set<string>();
  const out: Completion[] = [];
  const add = (combo: string, boost: number, detail?: string) => {
    if (seen.has(combo) || comboProblem(combo, { leader, global: id === PICKER_ID })) return;
    seen.add(combo);
    const taken = holder(combo, id);
    out.push({
      label: combo,
      detail: detail ?? (taken ? `used by ${taken}` : formatCombo(combo)),
      type: "constant",
      boost: taken ? boost - 50 : boost,
    });
  };
  const defaults = leader ? LEADER_DEFAULT : (keys.actions.find((a) => a.id === id)?.keys ?? []);
  for (const d of defaults) add(d, 50, "default");
  if (leader) {
    for (const k of ["o", "b", "a", "space"]) add(`ctrl+${k}`, 10);
    return out;
  }
  if (id === PICKER_ID) add("ctrl+alt+space", 10);
  for (const l of LETTERS) add(`ctrl+shift+${l}`, 0);
  for (const f of FKEYS) add(f, -5);
  for (const f of FKEYS) add(`ctrl+${f}`, -10);
  for (const l of LETTERS) add(`alt+${l}`, -10);
  for (const k of ["tab", "comma", "period", "backslash", "left", "right", "up", "down"]) add(`ctrl+shift+${k}`, -15);
  return out;
}

function chordOptions(id: string): Completion[] {
  const defaults = keys.actions.find((a) => a.id === id)?.chord ?? [];
  const taken = new Map<string, string>();
  for (const a of keys.actions) for (const k of keys.chordOf(a.id)) if (a.id !== id) taken.set(k, a.label);
  return [...new Set([...defaults, ...LETTERS, ",", ".", "?", "/", ";", "Tab"])].map((k) => ({
    label: k,
    detail: defaults.includes(k) ? "default" : taken.has(k) ? `used by ${taken.get(k)}` : undefined,
    type: "constant",
    boost: defaults.includes(k) ? 50 : taken.has(k) ? -50 : 0,
  }));
}

/** Replaces the string the cursor is in (its text and closing quote) with text, cursor at caret. */
function fill(view: EditorView, from: number, to: number, text: string, caret: number, thenComplete = false) {
  const end = view.state.sliceDoc(to, to + 1) === '"' ? to + 1 : to;
  view.dispatch({ changes: { from, to: end, insert: text }, selection: { anchor: from + caret } });
  if (thenComplete) startCompletion(view);
}

function source(ctx: CompletionContext): CompletionResult | null {
  const before = ctx.state.sliceDoc(0, ctx.pos);
  const { stack, stringFrom } = scan(before);
  const w = want(stack);
  if (!w) return null;

  // Outside quotes only an id is worth offering, and only once something is typed.
  if (stringFrom === null) {
    if (w.kind !== "id") return null;
    const word = ctx.matchBefore(/[\w.-]+/);
    if (!word && !ctx.explicit) return null;
    const from = word?.from ?? ctx.pos;
    return {
      from,
      options: idOptions().map((o) => ({
        ...o,
        apply: (view: EditorView, c: Completion, f: number, t: number) => {
          const text = `"${c.label}": ""`;
          view.dispatch({ changes: { from: f, to: t, insert: text }, selection: { anchor: f + text.length - 1 } });
          startCompletion(view);
        },
      })),
      validFor: /^[\w.-]*$/,
    };
  }

  const from = stringFrom;
  if (w.kind === "id") {
    // A key that already has its ": " keeps it; a new one gets one, and the value's completion opens.
    const after = ctx.state.sliceDoc(ctx.pos, ctx.pos + 4);
    const hasColon = /^"?\s*:/.test(after);
    return {
      from,
      options: idOptions().map((o) => ({
        ...o,
        apply: hasColon
          ? o.label
          : (view: EditorView, c: Completion, f: number, t: number) => fill(view, f, t, `${c.label}": ""`, c.label.length + 4, true),
      })),
      validFor: /^[\w.-]*$/,
    };
  }
  if (w.kind === "field") {
    return {
      from,
      options: [
        { label: "keys", detail: "shortcuts, e.g. [\"ctrl+shift+y\"]", type: "property" },
        { label: "afterLeader", detail: "keys after the leader, e.g. [\"n\"]", type: "property" },
      ].map((o) => ({
        ...o,
        apply: (view: EditorView, c: Completion, f: number, t: number) => fill(view, f, t, `${c.label}": [""]`, c.label.length + 5, true),
      })),
      validFor: /^\w*$/,
    };
  }
  if (w.kind === "combo") return { from, options: comboOptions(w.id), validFor: /^[\w+,.\\-]*$/ };
  return { from, options: chordOptions(w.id), validFor: /^\S?$/ };
}

function idOptions(): Completion[] {
  return [LEADER_ID, ...keys.actions.map((a) => a.id)].map((id) => ({
    label: id,
    detail: nameOf(id),
    info: defaultsText(id),
    type: "property",
    boost: settingsHas(id) ? -10 : 0,
  }));
}

/** Ids already set in the file sink in the list; they are still offered, to edit. */
let present = new Set<string>();
const settingsHas = (id: string) => present.has(id);

/** Underlines what the parser skipped, at the entry it came from. */
function lint(view: EditorView): Diagnostic[] {
  const text = view.state.doc.toString();
  const ids = [LEADER_ID, ...keys.actions.map((a) => a.id)];
  const parsed = parseKeybindings(text, ids);
  present = new Set(ids.filter((id) => text.includes(`"${id}"`)));
  const out: Diagnostic[] = [];
  for (const p of parsed.problems) {
    // "tab.files: …", "tab.files.afterLeader: …": the id is everything before the field, if any.
    const m = /^([^\s:]+?)(?:\.(?:afterLeader|keys))?: /.exec(p);
    let from = 0;
    let to = Math.min(text.length, 1);
    if (m) {
      // The offending value if the message quotes one, else the entry's key.
      // "expected a key like "ctrl+shift+t"…" quotes an example, not the value: that text may
      // well stand in another entry.
      const rest = p.slice(m[0].length);
      const quoted = rest.startsWith("expected") ? null : /"([^"]+)"/.exec(rest);
      // An unknown field ("tab.files.foo") points at its action.
      let id = m[1];
      while (!text.includes(`"${id}"`) && id.includes(".")) id = id.slice(0, id.lastIndexOf("."));
      const keyAt = text.indexOf(`"${id}"`);
      if (keyAt >= 0) {
        from = keyAt;
        to = keyAt + id.length + 2;
        if (quoted) {
          const valueAt = text.indexOf(`"${quoted[1]}"`, keyAt + 1);
          if (valueAt >= 0) {
            from = valueAt;
            to = valueAt + quoted[1].length + 2;
          }
        }
      }
    }
    out.push({ from, to, severity: parsed.overrides === null ? "error" : "warning", message: p });
  }
  return out;
}

/** The extensions for the JSON view in Settings. */
export function keybindingsEditing(): Extension[] {
  return [
    autocompletion({ override: [source], activateOnTyping: true, icons: false }),
    linter(lint, { delay: 300 }),
  ];
}
