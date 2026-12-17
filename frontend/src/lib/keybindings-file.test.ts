import { describe, expect, it } from "vitest";
import {
  EMPTY_TEMPLATE,
  LEADER_FILE_KEY,
  parseKeybindings,
  serializeKeybindings,
  stripJsonComments,
} from "$lib/keybindings-file";

const ACTIONS = ["tab.new-shell", "tab.close", "tab.files", "split.right"];

describe("stripJsonComments", () => {
  it("removes line comments and keeps the newline that ends them", () => {
    const out = stripJsonComments('{\n  "a": 1 // note\n}');
    expect(out).toBe('{\n  "a": 1 \n}');
    expect(JSON.parse(out)).toEqual({ a: 1 });
  });

  it("removes block comments, including multi-line ones", () => {
    expect(JSON.parse(stripJsonComments('{ /* one\n two */ "a": 1 }'))).toEqual({ a: 1 });
  });

  it("leaves // and /* inside strings alone", () => {
    expect(JSON.parse(stripJsonComments('{"url": "http://x/*y*/"}'))).toEqual({ url: "http://x/*y*/" });
  });

  it("does not end a string early at an escaped quote", () => {
    expect(JSON.parse(stripJsonComments('{"a": "q\\"//x"}'))).toEqual({ a: 'q"//x' });
  });

  it("removes trailing commas before } and ]", () => {
    expect(JSON.parse(stripJsonComments('{"a": [1, 2,], "b": 3,}'))).toEqual({ a: [1, 2], b: 3 });
  });

  it("does not alter string contents that look like a trailing comma", () => {
    // Only a comma outside a string may be dropped; this one is part of the value.
    expect(JSON.parse(stripJsonComments('{"a": "x,}"}'))).toEqual({ a: "x,}" });
  });
});

describe("parseKeybindings: whole-file errors", () => {
  it("treats an empty or blank file as no overrides and no problems", () => {
    expect(parseKeybindings("", ACTIONS)).toEqual({ overrides: {}, problems: [] });
    expect(parseKeybindings("  \n\t ", ACTIONS)).toEqual({ overrides: {}, problems: [] });
  });

  it("reports invalid JSON and reads nothing", () => {
    const r = parseKeybindings('{ "tab.close": "ctrl+shift+y" ', ACTIONS);
    expect(r.overrides).toBeNull();
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toMatch(/^Not valid JSON/);
  });

  it("reports a missing comma as invalid JSON", () => {
    const r = parseKeybindings('{ "tab.close": "ctrl+shift+y" "split.right": "ctrl+shift+u" }', ACTIONS);
    expect(r.overrides).toBeNull();
    expect(r.problems[0]).toMatch(/^Not valid JSON/);
  });

  it.each(["[]", '["ctrl+shift+y"]', '"ctrl+shift+y"', "42", "null", "true"])(
    "rejects a top-level value that is not an object: %s",
    (text) => {
      const r = parseKeybindings(text, ACTIONS);
      expect(r.overrides).toBeNull();
      expect(r.problems).toEqual(['The file must be one JSON object: { "action.id": "ctrl+shift+x" }']);
    },
  );

  it("accepts comments and trailing commas as hand-edited JSON", () => {
    const text = `{
      // a note
      "$schema": "x", /* block */
      "tab.close": "ctrl+shift+y",
    }`;
    const r = parseKeybindings(text, ACTIONS);
    expect(r.problems).toEqual([]);
    expect(r.overrides).toEqual({ "tab.close": { keys: ["ctrl+shift+y"] } });
  });

  it("reads the empty template as nothing rebound", () => {
    expect(parseKeybindings(EMPTY_TEMPLATE, ACTIONS)).toEqual({ overrides: {}, problems: [] });
  });

  it("does not choke on a UTF-8 byte order mark at the start of the file", () => {
    // Windows editors often save with a BOM; the file must still read.
    const r = parseKeybindings('﻿{ "tab.close": "ctrl+shift+y" }', ACTIONS);
    expect(r.overrides).toEqual({ "tab.close": { keys: ["ctrl+shift+y"] } });
  });
});

describe("parseKeybindings: values", () => {
  it("reads a single combo string as one key", () => {
    expect(parseKeybindings('{ "tab.close": "ctrl+shift+y" }', ACTIONS).overrides).toEqual({
      "tab.close": { keys: ["ctrl+shift+y"] },
    });
  });

  it("normalises the spelling of a combo", () => {
    const r = parseKeybindings('{ "tab.close": "Ctrl+Shift+W", "split.right": "Alt+F4" }', ACTIONS);
    expect(r.problems).toEqual([]);
    expect(r.overrides).toEqual({
      "tab.close": { keys: ["ctrl+shift+w"] },
      "split.right": { keys: ["alt+f4"] },
    });
  });

  it("reads a list in order and drops repeats silently", () => {
    const r = parseKeybindings('{ "tab.close": ["ctrl+shift+w", "f4", "ctrl+shift+w"] }', ACTIONS);
    expect(r.problems).toEqual([]);
    expect(r.overrides!["tab.close"]).toEqual({ keys: ["ctrl+shift+w", "f4"] });
  });

  it.each(['""', "null", "[]"])("unbinds an action when the value is %s", (value) => {
    const r = parseKeybindings(`{ "tab.close": ${value} }`, ACTIONS);
    expect(r.problems).toEqual([]);
    expect(r.overrides).toEqual({ "tab.close": { keys: [] } });
  });

  it("keeps the defaults when every entry in a list is refused", () => {
    const r = parseKeybindings('{ "tab.close": ["", "  "] }', ACTIONS);
    expect(r.problems).toHaveLength(2);
    expect(r.overrides).toEqual({});
  });

  it("drops only the refused entries of a list", () => {
    const r = parseKeybindings('{ "tab.close": ["ctrl+a", "ctrl+shift+a"] }', ACTIONS);
    expect(r.overrides).toEqual({ "tab.close": { keys: ["ctrl+shift+a"] } });
    expect(r.problems).toEqual(['tab.close: "ctrl+a": The shell needs Ctrl+A; add Shift']);
  });

  it("refuses a combo the shell needs and keeps the defaults", () => {
    const r = parseKeybindings('{ "tab.close": "ctrl+a" }', ACTIONS);
    expect(r.overrides).toEqual({});
    expect(r.problems).toEqual(['tab.close: "ctrl+a": The shell needs Ctrl+A; add Shift']);
  });

  it("refuses a key name hui does not know", () => {
    const r = parseKeybindings('{ "tab.close": "ctrl+nosuchkey" }', ACTIONS);
    expect(r.overrides).toEqual({});
    expect(r.problems).toEqual(['tab.close: "ctrl+nosuchkey" is not a key hui knows']);
  });

  it("refuses a value that is neither a string nor a list of strings", () => {
    for (const value of ["5", "[1]", "true", '{"keys": 3}']) {
      const r = parseKeybindings(`{ "tab.close": ${value} }`, ACTIONS);
      expect(r.overrides).toEqual({});
      expect(r.problems).toHaveLength(1);
      expect(r.problems[0]).toMatch(/^tab\.close: expected a key like/);
    }
  });
});

describe("parseKeybindings: object form", () => {
  it("reads keys and afterLeader together", () => {
    const r = parseKeybindings('{ "tab.files": { "keys": ["ctrl+shift+e"], "afterLeader": ["e"] } }', ACTIONS);
    expect(r.problems).toEqual([]);
    expect(r.overrides).toEqual({ "tab.files": { keys: ["ctrl+shift+e"], chord: ["e"] } });
  });

  it("reads afterLeader alone, with no keys field", () => {
    const r = parseKeybindings('{ "tab.files": { "afterLeader": "n" } }', ACTIONS);
    expect(r.overrides).toEqual({ "tab.files": { chord: ["n"] } });
  });

  it("reads an empty keys list as no direct shortcut", () => {
    const r = parseKeybindings('{ "tab.files": { "keys": [], "afterLeader": ["e"] } }', ACTIONS);
    expect(r.overrides).toEqual({ "tab.files": { keys: [], chord: ["e"] } });
  });

  it("reports an unknown field and still reads the known ones", () => {
    const r = parseKeybindings('{ "tab.files": { "keys": [], "afterlaeder": ["e"] } }', ACTIONS);
    expect(r.problems).toEqual(['tab.files.afterlaeder: expected "keys" or "afterLeader"']);
    expect(r.overrides).toEqual({ "tab.files": { keys: [] } });
  });

  it("refuses a digit as a chord key, since leader then 1 to 9 is tab n", () => {
    const r = parseKeybindings('{ "tab.files": { "afterLeader": ["1", "e"] } }', ACTIONS);
    expect(r.overrides).toEqual({ "tab.files": { chord: ["e"] } });
    expect(r.problems).toEqual(['tab.files.afterLeader: "1" is taken by leader then 1…9 (tab n)']);
  });

  it("refuses a chord value that is not a string", () => {
    const r = parseKeybindings('{ "tab.files": { "afterLeader": [1] } }', ACTIONS);
    expect(r.overrides).toEqual({});
    expect(r.problems).toEqual(['tab.files.afterLeader: expected a key like "n" or a list of them']);
  });

  it("keeps the default chord when every chord key is refused", () => {
    // Same rule as for direct keys: refusing everything must not leave the action with no chord.
    const r = parseKeybindings('{ "tab.files": { "afterLeader": ["1", "2"] } }', ACTIONS);
    expect(r.problems).toHaveLength(2);
    expect(r.overrides!["tab.files"]?.chord).toBeUndefined();
  });
});

describe("parseKeybindings: actions and the leader", () => {
  it("reports an unknown action and reads the rest of the file", () => {
    const r = parseKeybindings('{ "tab.nope": "ctrl+shift+y", "tab.close": "ctrl+shift+w" }', ACTIONS);
    expect(r.problems).toEqual(["tab.nope: no such action"]);
    expect(r.overrides).toEqual({ "tab.close": { keys: ["ctrl+shift+w"] } });
  });

  it("ignores $schema and // comment keys without a problem", () => {
    const r = parseKeybindings('{ "$schema": "x", "// note": "y", "tab.close": "ctrl+shift+w" }', ACTIONS);
    expect(r.problems).toEqual([]);
    expect(Object.keys(r.overrides!)).toEqual(["tab.close"]);
  });

  it("reads the leader as a single key", () => {
    expect(parseKeybindings('{ "leader": "ctrl+b" }', ACTIONS).overrides).toEqual({
      [LEADER_FILE_KEY]: { keys: ["ctrl+b"] },
    });
  });

  it("reads an empty leader as leader off", () => {
    expect(parseKeybindings('{ "leader": "" }', ACTIONS).overrides).toEqual({ leader: { keys: [] } });
  });

  it("allows a plain Ctrl+letter for the leader, which the shell may not have", () => {
    expect(parseKeybindings('{ "leader": "ctrl+a" }', ACTIONS).problems).toEqual([]);
  });

  it("refuses a leader with no modifier and keeps the default", () => {
    const r = parseKeybindings('{ "leader": "a" }', ACTIONS);
    expect(r.overrides).toEqual({});
    expect(r.problems).toEqual(['leader: "a": Add Ctrl or Alt, or use a function key']);
  });

  it("takes only the first key of a leader list", () => {
    expect(parseKeybindings('{ "leader": ["ctrl+b", "ctrl+x"] }', ACTIONS).overrides).toEqual({
      leader: { keys: ["ctrl+b"] },
    });
  });
});

describe("parseKeybindings: duplicates", () => {
  it("flags the later of two actions that share a combo, and keeps both", () => {
    const r = parseKeybindings('{ "tab.close": "ctrl+shift+y", "split.right": "ctrl+shift+y" }', ACTIONS);
    expect(r.problems).toEqual(['split.right: "ctrl+shift+y" is also bound to tab.close']);
    expect(r.overrides).toEqual({
      "tab.close": { keys: ["ctrl+shift+y"] },
      "split.right": { keys: ["ctrl+shift+y"] },
    });
  });

  it("flags a combo shared with the leader", () => {
    const r = parseKeybindings('{ "leader": "ctrl+shift+y", "tab.close": "ctrl+shift+y" }', ACTIONS);
    expect(r.problems).toEqual(['tab.close: "ctrl+shift+y" is also bound to leader']);
  });

  it("does not flag a combo that only repeats within one action's list", () => {
    expect(parseKeybindings('{ "tab.close": ["ctrl+shift+y", "ctrl+shift+y"] }', ACTIONS).problems).toEqual([]);
  });
});

describe("serializeKeybindings", () => {
  it("writes the empty template when nothing is rebound", () => {
    expect(serializeKeybindings({}, ACTIONS)).toBe(EMPTY_TEMPLATE);
  });

  it("writes one key as a string and several as a list", () => {
    const text = serializeKeybindings(
      { "tab.close": { keys: ["ctrl+shift+w"] }, "split.right": { keys: ["ctrl+shift+y", "f4"] } },
      ACTIONS,
    );
    expect(JSON.parse(text)).toEqual({ "tab.close": "ctrl+shift+w", "split.right": ["ctrl+shift+y", "f4"] });
  });

  it("writes an empty key list as unbound", () => {
    expect(JSON.parse(serializeKeybindings({ "tab.close": { keys: [] } }, ACTIONS))).toEqual({ "tab.close": [] });
  });

  it("writes a chord-only action in object form, and keys plus chord together", () => {
    const text = serializeKeybindings(
      { "tab.files": { chord: ["e"] }, "tab.close": { keys: ["ctrl+shift+w"], chord: ["x"] } },
      ACTIONS,
    );
    expect(JSON.parse(text)).toEqual({
      "tab.files": { afterLeader: ["e"] },
      "tab.close": { keys: ["ctrl+shift+w"], afterLeader: ["x"] },
    });
  });

  it("writes the leader first, as a string, and an empty string for leader off", () => {
    const text = serializeKeybindings({ "tab.close": { keys: ["f4"] }, leader: { keys: ["ctrl+b"] } }, ACTIONS);
    expect(text.indexOf('"leader"')).toBeLessThan(text.indexOf('"tab.close"'));
    expect(JSON.parse(text)).toEqual({ leader: "ctrl+b", "tab.close": "f4" });
    expect(JSON.parse(serializeKeybindings({ leader: { keys: [] } }, ACTIONS))).toEqual({ leader: "" });
  });

  it("orders actions by the given order, and unknown ids last", () => {
    const text = serializeKeybindings(
      {
        "zz.unknown": { keys: ["f5"] },
        "split.right": { keys: ["f6"] },
        "tab.close": { keys: ["f4"] },
      },
      ACTIONS,
    );
    const ids = Object.keys(JSON.parse(text));
    expect(ids).toEqual(["tab.close", "split.right", "zz.unknown"]);
  });

  it("ends with a newline and is plain JSON", () => {
    const text = serializeKeybindings({ "tab.close": { keys: ["f4"] } }, ACTIONS);
    expect(text.endsWith("\n")).toBe(true);
    expect(() => JSON.parse(text)).not.toThrow();
  });
});

describe("round trips", () => {
  it("parse(serialize(x)) gives back x for canonical overrides", () => {
    const overrides = {
      leader: { keys: ["ctrl+b"] },
      "tab.new-shell": { keys: ["ctrl+shift+y"] },
      "tab.close": { keys: ["ctrl+shift+w", "f4"] },
      "tab.files": { keys: [], chord: ["e"] },
      "split.right": { keys: ["alt+f4"], chord: ["n", "→"] },
    };
    const text = serializeKeybindings(overrides, ACTIONS);
    const r = parseKeybindings(text, [LEADER_FILE_KEY, ...ACTIONS]);
    expect(r.problems).toEqual([]);
    expect(r.overrides).toEqual(overrides);
  });

  it("round-trips leader off", () => {
    const text = serializeKeybindings({ leader: { keys: [] } }, ACTIONS);
    expect(parseKeybindings(text, [LEADER_FILE_KEY, ...ACTIONS]).overrides).toEqual({ leader: { keys: [] } });
  });

  it("canonicalises a messy hand-written file, then it reads back the same", () => {
    const messy = `{
      // mine
      "Tab.Close": 0,
      "tab.close": ["Ctrl+Shift+W"], // single item list
      "tab.files": { "afterLeader": "e", },
    }`;
    const first = parseKeybindings(messy, ACTIONS);
    expect(first.problems).toHaveLength(1); // "Tab.Close" is not an action
    const written = serializeKeybindings(first.overrides!, ACTIONS);
    expect(JSON.parse(written)).toEqual({
      "tab.close": "ctrl+shift+w",
      "tab.files": { afterLeader: ["e"] },
    });
    expect(parseKeybindings(written, ACTIONS)).toEqual({ overrides: first.overrides, problems: [] });
  });

  it("drops refused entries from the written file", () => {
    const first = parseKeybindings('{ "tab.close": ["ctrl+a", "f4"], "split.right": "ctrl+nosuch" }', ACTIONS);
    expect(JSON.parse(serializeKeybindings(first.overrides!, ACTIONS))).toEqual({ "tab.close": "f4" });
  });
});
