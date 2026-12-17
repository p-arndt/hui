import { describe, expect, it, vi, beforeAll } from "vitest";
import { CompletionContext, type Completion, type CompletionResult, type CompletionSource } from "@codemirror/autocomplete";
import type { Diagnostic } from "@codemirror/lint";
import { EditorState } from "@codemirror/state";
import { keybindingsEditing } from "$lib/keybindings-editor";

// The editor exports only keybindingsEditing(), which hands its completion source and linter to
// CodeMirror. Those two are captured here (the real extensions still get built) so they can be run
// against an EditorState, which needs no DOM. keys.svelte pulls in the app state and Wails
// bindings, so it is replaced with a small fixed set of actions.

const hoisted = vi.hoisted(() => {
  const actions = [
    { id: "tab.new-shell", label: "New shell", keys: ["ctrl+shift+t"], chord: [] as string[] },
    { id: "tab.close", label: "Close tab", keys: ["ctrl+shift+w"], chord: ["x"] },
    { id: "tab.files", label: "Files", keys: [] as string[], chord: ["e"] },
  ];
  return {
    captured: { sources: [] as CompletionSource[], lint: null as null | ((view: unknown) => Diagnostic[]) },
    fakeKeys: {
      actions,
      keysOf: (id: string) => (id === "leader" ? ["ctrl+o"] : (actions.find((a) => a.id === id)?.keys ?? [])),
      chordOf: (id: string) => actions.find((a) => a.id === id)?.chord ?? [],
    },
  };
});

vi.mock("$lib/keys.svelte", () => ({
  LEADER_ID: "leader",
  LEADER_DEFAULT: ["ctrl+o"],
  keys: hoisted.fakeKeys,
}));

vi.mock("@codemirror/autocomplete", async (importOriginal) => {
  const real = await importOriginal<typeof import("@codemirror/autocomplete")>();
  return {
    ...real,
    autocompletion: (cfg: { override?: CompletionSource[] } & Record<string, unknown>) => {
      hoisted.captured.sources = cfg.override ?? [];
      return real.autocompletion(cfg);
    },
  };
});

vi.mock("@codemirror/lint", async (importOriginal) => {
  const real = await importOriginal<typeof import("@codemirror/lint")>();
  return {
    ...real,
    linter: (src: (view: unknown) => Diagnostic[], cfg?: Record<string, unknown>) => {
      hoisted.captured.lint = src;
      return real.linter(src as never, cfg);
    },
  };
});

const { captured } = hoisted;

beforeAll(() => {
  keybindingsEditing();
});

/** A state with the cursor at the end of doc, and the completion source's answer for it. */
function complete(doc: string, explicit = false): CompletionResult | null {
  const state = EditorState.create({ doc });
  const ctx = new CompletionContext(state, doc.length, explicit);
  return captured.sources[0](ctx) as CompletionResult | null;
}

/** Minimal EditorView stand-in: dispatch applies the change to a real state. */
function fakeView(doc: string) {
  const view = {
    state: EditorState.create({ doc }),
    dispatch(spec: { changes?: unknown; selection?: { anchor: number } }) {
      const tr = view.state.update({ changes: spec.changes as never, selection: spec.selection });
      view.state = tr.state;
    },
  };
  return view;
}

function labels(r: CompletionResult | null): string[] {
  return (r?.options ?? []).map((o) => o.label);
}

function option(r: CompletionResult | null, label: string): Completion {
  const o = r?.options.find((x) => x.label === label);
  if (!o) throw new Error(`no completion ${label}`);
  return o;
}

/** Applies a completion the way CodeMirror would, over [from, to). */
function accept(doc: string, r: CompletionResult, label: string, to = doc.length) {
  const view = fakeView(doc);
  const o = option(r, label);
  (o.apply as (v: unknown, c: Completion, f: number, t: number) => void)(view, o, r.from, to);
  return view.state;
}

function lintOf(doc: string): Diagnostic[] {
  return captured.lint!({ state: EditorState.create({ doc }) });
}

describe("keybindingsEditing", () => {
  it("builds a CodeMirror extension list without throwing", () => {
    const ext = keybindingsEditing();
    expect(Array.isArray(ext)).toBe(true);
    expect(ext.length).toBeGreaterThan(0);
    expect(() => EditorState.create({ doc: '{ "tab.close": "ctrl+shift+w" }', extensions: ext })).not.toThrow();
  });
});

describe("completion: action ids", () => {
  it("offers every action and the leader inside a key string", () => {
    const r = complete('{\n  "');
    expect(labels(r)).toEqual(expect.arrayContaining(["leader", "tab.new-shell", "tab.close", "tab.files"]));
    expect(option(r, "tab.close").detail).toBe("Close tab");
  });

  it("gives the leader its default in the info text", () => {
    expect(option(complete('{\n  "'), "leader").info).toBe('Default: Ctrl+O. "" turns it off.');
  });

  it("gives an action its default shortcut and chord in the info text", () => {
    expect(option(complete('{\n  "'), "tab.close").info).toBe("Default. Shortcut: Ctrl+Shift+W · Leader, then: x");
    expect(option(complete('{\n  "'), "tab.files").info).toBe("Default. Shortcut: none · Leader, then: e");
  });

  it("filters by a typed word outside quotes, from the word's start", () => {
    const doc = "{\n  tab";
    const r = complete(doc);
    expect(r).not.toBeNull();
    expect(r!.from).toBe(4);
  });

  it("offers nothing outside quotes until something is typed", () => {
    expect(complete("{\n  ")).toBeNull();
    expect(complete("{\n  ", true)).not.toBeNull();
  });

  it("inserts a full key with its value when accepted", () => {
    const doc = '{\n  "ta"\n}';
    const r = complete('{\n  "ta')!;
    const state = accept(doc, r, "tab.close", 7);
    expect(state.doc.toString()).toBe('{\n  "tab.close": ""\n}');
  });

  it("inserts only the key when a colon already follows the cursor", () => {
    // The text after the cursor already has ": ", so accepting must not add another one.
    const doc = '{\n  "ta": ""\n}';
    const state = EditorState.create({ doc });
    const r = captured.sources[0](new CompletionContext(state, 7, false)) as CompletionResult;
    expect(option(r, "tab.close").apply).toBe("tab.close");
  });

  it("offers nothing inside a line comment", () => {
    expect(complete('{\n  // "')).toBeNull();
  });

  it("offers ids after a block comment closes", () => {
    expect(labels(complete('{ /* "tab.close": " */ "'))).toContain("tab.files");
  });

  it("boosts ids already set in the file once the file has been linted", () => {
    lintOf('{ "tab.close": "ctrl+shift+y" }');
    expect(option(complete('{\n  "'), "tab.close").boost).toBe(-10);
    expect(option(complete('{\n  "'), "tab.files").boost).toBe(0);
    lintOf("{}");
    expect(option(complete('{\n  "'), "tab.close").boost).toBe(0);
  });
});

describe("completion: fields", () => {
  it("offers keys and afterLeader inside an action's object", () => {
    expect(labels(complete('{\n  "tab.files": { "'))).toEqual(["keys", "afterLeader"]);
  });

  it("puts the caret inside the array when a field is accepted", () => {
    const doc = '{\n  "tab.files": { "ke';
    const r = complete(doc)!;
    const state = accept(doc, r, "keys", doc.length);
    expect(state.doc.toString()).toBe('{\n  "tab.files": { "keys": [""]');
    expect(state.selection.main.head).toBe('{\n  "tab.files": { "keys": ["'.length);
  });
});

describe("completion: combos", () => {
  it("offers the action's default combo first, marked default", () => {
    const r = complete('{\n  "tab.close": ["');
    const def = option(r, "ctrl+shift+w");
    expect(def.detail).toBe("default");
    expect(def.boost).toBe(50);
  });

  it("offers combos in a plain list value as well as a direct value", () => {
    expect(labels(complete('{\n  "tab.close": "'))).toContain("ctrl+shift+w");
  });

  it("marks a combo another action uses", () => {
    const r = complete('{\n  "tab.close": "');
    expect(option(r, "ctrl+shift+t").detail).toBe("used by New shell");
    expect(option(r, "ctrl+shift+t").boost).toBe(-50);
  });

  it("does not offer combos the shell keeps, like Ctrl+A", () => {
    const labelsOut = labels(complete('{\n  "tab.close": "'));
    expect(labelsOut).not.toContain("ctrl+a");
    expect(labelsOut).not.toContain("ctrl+c");
    expect(labelsOut).toContain("ctrl+shift+a");
    expect(labelsOut).toContain("f5");
  });

  it("offers the leader's own choices for the leader", () => {
    const r = complete('{\n  "leader": "');
    expect(labels(r)).toEqual(expect.arrayContaining(["ctrl+o", "ctrl+b", "ctrl+a", "ctrl+space"]));
    expect(option(r, "ctrl+o").detail).toBe("default");
  });

  it("offers combos inside the keys array of object form", () => {
    expect(labels(complete('{\n  "tab.close": { "keys": ["'))).toContain("ctrl+shift+w");
  });
});

describe("completion: chords", () => {
  it("offers letters and the action's default chord after afterLeader", () => {
    const r = complete('{\n  "tab.files": { "afterLeader": ["');
    expect(option(r, "e").detail).toBe("default");
    expect(labels(r)).toContain("n");
    expect(labels(r)).toContain("Tab");
  });

  it("marks a chord key another action uses", () => {
    expect(option(complete('{\n  "tab.files": { "afterLeader": "'), "x").detail).toBe("used by Close tab");
  });

  it("offers nothing for a value that is not a combo or chord position", () => {
    expect(complete('{\n  "tab.close": ')).toBeNull();
  });
});

describe("lint", () => {
  it("reports nothing for a valid file", () => {
    expect(lintOf('{\n  "tab.close": "ctrl+shift+y"\n}')).toEqual([]);
  });

  it("reports invalid JSON as an error across the first character", () => {
    const diags = lintOf('{ "tab.close": ');
    expect(diags).toHaveLength(1);
    expect(diags[0].severity).toBe("error");
    expect(diags[0].message).toMatch(/^Not valid JSON/);
    expect(diags[0].from).toBe(0);
  });

  it("underlines an unknown action's key", () => {
    const doc = '{ "tab.nope": "ctrl+shift+y" }';
    const diags = lintOf(doc);
    expect(diags).toEqual([
      {
        from: doc.indexOf('"tab.nope"'),
        to: doc.indexOf('"tab.nope"') + '"tab.nope"'.length,
        severity: "warning",
        message: "tab.nope: no such action",
      },
    ]);
  });

  it("underlines a refused combo value, not the key", () => {
    const doc = '{ "tab.close": "ctrl+a" }';
    const [d] = lintOf(doc);
    expect(d.from).toBe(doc.indexOf('"ctrl+a"'));
    expect(d.to).toBe(doc.indexOf('"ctrl+a"') + '"ctrl+a"'.length);
    expect(d.severity).toBe("warning");
  });

  it("underlines the action's key for an unknown field, not the field", () => {
    const doc = '{ "tab.files": { "afterlaeder": ["e"] } }';
    const [d] = lintOf(doc);
    expect(d.message).toBe('tab.files.afterlaeder: expected "keys" or "afterLeader"');
    expect(d.from).toBe(doc.indexOf('"tab.files"'));
  });

  it("underlines the key of an entry whose value is the wrong type", () => {
    // The message quotes an example combo ("ctrl+shift+t"); that text also sits in another entry.
    const doc = '{ "tab.close": 5, "tab.new-shell": "ctrl+shift+t" }';
    const [d] = lintOf(doc);
    expect(d.message).toMatch(/^tab\.close: expected a key like/);
    expect(d.from).toBe(doc.indexOf('"tab.close"'));
  });

  it("underlines a duplicate at the later action's value", () => {
    const doc = '{ "tab.close": "ctrl+shift+y", "tab.new-shell": "ctrl+shift+y" }';
    const [d] = lintOf(doc);
    expect(d.message).toBe('tab.new-shell: "ctrl+shift+y" is also bound to tab.close');
    expect(d.from).toBe(doc.lastIndexOf('"ctrl+shift+y"'));
  });

  it("reports the file's problems as errors when the file cannot be read at all", () => {
    expect(lintOf("[")[0].severity).toBe("error");
  });
});
