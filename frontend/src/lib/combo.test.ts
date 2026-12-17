import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type ComboModule = typeof import("./combo");

// combo.ts reads navigator.platform once, at import time, so each platform needs a fresh module.
async function load(platform: string): Promise<ComboModule> {
  vi.resetModules();
  vi.stubGlobal("navigator", { platform });
  return import("./combo");
}

function ev(init: {
  key: string;
  code?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
}): KeyboardEvent {
  return {
    key: init.key,
    code: init.code ?? "",
    ctrlKey: !!init.ctrl,
    altKey: !!init.alt,
    shiftKey: !!init.shift,
    metaKey: !!init.meta,
  } as unknown as KeyboardEvent;
}

let combo: ComboModule;

beforeEach(async () => {
  combo = await load("Win32");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("comboFromEvent", () => {
  it("writes modifiers in ctrl, alt, shift, meta order", () => {
    const e = ev({ key: "T", code: "KeyT", meta: true, shift: true, alt: true, ctrl: true });
    expect(combo.comboFromEvent(e)).toBe("ctrl+alt+shift+meta+t");
    expect(combo.comboFromEvent(ev({ key: "t", code: "KeyT", shift: true, ctrl: true }))).toBe("ctrl+shift+t");
  });

  it("takes letters from e.key, so a QWERTZ Y on the Z key reads as y", () => {
    expect(combo.comboFromEvent(ev({ key: "y", code: "KeyZ", ctrl: true }))).toBe("ctrl+y");
    expect(combo.comboFromEvent(ev({ key: "z", code: "KeyY", ctrl: true }))).toBe("ctrl+z");
  });

  it("falls back to the physical key when e.key is not an ASCII letter", () => {
    expect(combo.comboFromEvent(ev({ key: "ä", code: "KeyA", alt: true }))).toBe("alt+a");
  });

  it("names a shifted digit by its code, not the symbol in e.key", () => {
    expect(combo.comboFromEvent(ev({ key: "!", code: "Digit1", shift: true }))).toBe("shift+1");
  });

  it("names top-row and numpad digits", () => {
    expect(combo.comboFromEvent(ev({ key: "5", code: "Digit5", ctrl: true }))).toBe("ctrl+5");
    expect(combo.comboFromEvent(ev({ key: "5", code: "Numpad5" }))).toBe("5");
  });

  it("names function keys F1 to F24 and refuses F25", () => {
    expect(combo.comboFromEvent(ev({ key: "F5", code: "F5" }))).toBe("f5");
    expect(combo.comboFromEvent(ev({ key: "F24", code: "F24", shift: true }))).toBe("shift+f24");
    expect(combo.comboFromEvent(ev({ key: "F25", code: "F25" }))).toBeNull();
  });

  it("names symbol keys from e.code, so Shift+/ is slash", () => {
    expect(combo.comboFromEvent(ev({ key: "?", code: "Slash", shift: true }))).toBe("shift+slash");
    expect(combo.comboFromEvent(ev({ key: "ß", code: "Minus", ctrl: true }))).toBe("ctrl+minus");
  });

  it("names both backslash keys as backslash", () => {
    expect(combo.comboFromEvent(ev({ key: "<", code: "IntlBackslash" }))).toBe("backslash");
    expect(combo.comboFromEvent(ev({ key: "\\", code: "Backslash", ctrl: true }))).toBe("ctrl+backslash");
  });

  it("names navigation and editing keys", () => {
    expect(combo.comboFromEvent(ev({ key: "ArrowLeft", code: "ArrowLeft", alt: true }))).toBe("alt+left");
    expect(combo.comboFromEvent(ev({ key: "Escape", code: "Escape", ctrl: true }))).toBe("ctrl+escape");
    expect(combo.comboFromEvent(ev({ key: "PageUp", code: "PageUp" }))).toBe("pageup");
    expect(combo.comboFromEvent(ev({ key: "Enter", code: "NumpadEnter" }))).toBe("enter");
  });

  it("returns null while only a modifier is down", () => {
    for (const key of ["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock"]) {
      expect(combo.comboFromEvent(ev({ key, code: key }))).toBeNull();
    }
  });

  it("returns null for a key it cannot name", () => {
    expect(combo.comboFromEvent(ev({ key: "Dead", code: "Unidentified" }))).toBeNull();
  });
});

describe("formatCombo", () => {
  it("capitalises plain parts", () => {
    expect(combo.formatCombo("ctrl+shift+t")).toBe("Ctrl+Shift+T");
    expect(combo.formatCombo("alt+f4")).toBe("Alt+F4");
  });

  it("shows special keys with their display names", () => {
    expect(combo.formatCombo("ctrl+backslash")).toBe("Ctrl+\\");
    expect(combo.formatCombo("alt+left")).toBe("Alt+←");
    expect(combo.formatCombo("escape")).toBe("Esc");
    expect(combo.formatCombo("pageup")).toBe("PgUp");
    expect(combo.formatCombo("pagedown")).toBe("PgDn");
    expect(combo.formatCombo("delete")).toBe("Del");
    expect(combo.formatCombo("insert")).toBe("Ins");
    expect(combo.formatCombo("space")).toBe("Space");
    expect(combo.formatCombo("ctrl+backquote")).toBe("Ctrl+`");
    expect(combo.formatCombo("ctrl+equal")).toBe("Ctrl+=");
  });

  it("shows meta as Win off macOS", () => {
    expect(combo.formatCombo("meta+k")).toBe("Win+K");
  });

  it("shows meta as Cmd on macOS", async () => {
    const mac = await load("MacIntel");
    expect(mac.formatCombo("meta+k")).toBe("Cmd+K");
  });
});

describe("comboProblem", () => {
  it("refuses the combos the app keeps for itself, even as a leader", () => {
    expect(combo.comboProblem("ctrl+c")).toBe("Ctrl+C is copy");
    expect(combo.comboProblem("ctrl+shift+v")).toBe("Ctrl+Shift+V is paste");
    expect(combo.comboProblem("ctrl+c", { leader: true })).toBe("Ctrl+C is copy");
  });

  it("refuses Esc", () => {
    expect(combo.comboProblem("escape")).toBe("Esc stays with the shell and the dialogs");
  });

  it("refuses plain keys without a modifier, but allows function keys", () => {
    expect(combo.comboProblem("t")).toBe("Add Ctrl or Alt, or use a function key");
    expect(combo.comboProblem("space")).toBe("Add Ctrl or Alt, or use a function key");
    expect(combo.comboProblem("f5")).toBeNull();
  });

  it("refuses Shift alone, but allows Shift with a function key", () => {
    expect(combo.comboProblem("shift+t")).toBe("Shift alone types characters; add Ctrl or Alt");
    expect(combo.comboProblem("shift+1")).toBe("Shift alone types characters; add Ctrl or Alt");
    expect(combo.comboProblem("shift+f5")).toBeNull();
  });

  it("refuses Ctrl+Alt with a key that types something (AltGr on Windows)", () => {
    const altGr = "Ctrl+Alt is AltGr on Windows and types characters";
    expect(combo.comboProblem("ctrl+alt+a")).toBe(altGr);
    expect(combo.comboProblem("ctrl+alt+minus")).toBe(altGr);
    expect(combo.comboProblem("ctrl+alt+f4")).toBeNull();
  });

  it("refuses Alt with a digit, which jumps to a tab", () => {
    expect(combo.comboProblem("alt+5")).toBe("Alt+1…9 jumps to a tab");
  });

  it("refuses a bare Ctrl+letter that the shell needs, unless it is the leader", () => {
    expect(combo.comboProblem("ctrl+t")).toBe("The shell needs Ctrl+T; add Shift");
    expect(combo.comboProblem("ctrl+t", { leader: true })).toBeNull();
  });

  it("allows the combos a shortcut can use", () => {
    expect(combo.comboProblem("ctrl+shift+t")).toBeNull();
    expect(combo.comboProblem("alt+f4")).toBeNull();
    expect(combo.comboProblem("alt+left")).toBeNull();
    expect(combo.comboProblem("ctrl+backslash")).toBeNull();
    expect(combo.comboProblem("meta+k")).toBeNull();
    expect(combo.comboProblem("f12")).toBeNull();
  });

  it("refuses what comboFromEvent produces for Shift+1 (it types !)", () => {
    const stored = combo.comboFromEvent(ev({ key: "!", code: "Digit1", shift: true }));
    expect(combo.comboProblem(stored!)).not.toBeNull();
  });
});

describe("chordKeyFromEvent", () => {
  it("names arrows with arrow symbols", () => {
    expect(combo.chordKeyFromEvent(ev({ key: "ArrowRight", code: "ArrowRight" }))).toBe("→");
    expect(combo.chordKeyFromEvent(ev({ key: "ArrowLeft", code: "ArrowLeft" }))).toBe("←");
    expect(combo.chordKeyFromEvent(ev({ key: "ArrowUp", code: "ArrowUp" }))).toBe("↑");
    expect(combo.chordKeyFromEvent(ev({ key: "ArrowDown", code: "ArrowDown" }))).toBe("↓");
  });

  it("names space, Tab and Enter, and returns a typed character as itself", () => {
    expect(combo.chordKeyFromEvent(ev({ key: " ", code: "Space" }))).toBe("Space");
    expect(combo.chordKeyFromEvent(ev({ key: "Tab", code: "Tab" }))).toBe("Tab");
    expect(combo.chordKeyFromEvent(ev({ key: "Enter", code: "Enter" }))).toBe("Enter");
    expect(combo.chordKeyFromEvent(ev({ key: "g", code: "KeyG" }))).toBe("g");
    expect(combo.chordKeyFromEvent(ev({ key: ".", code: "Period" }))).toBe(".");
  });

  it("leaves digits 1 to 9 to the tab jump", () => {
    for (const d of ["1", "5", "9"]) {
      expect(combo.chordKeyFromEvent(ev({ key: d, code: `Digit${d}` }))).toBeNull();
    }
  });

  it("returns null while a modifier is held or for a lone modifier", () => {
    expect(combo.chordKeyFromEvent(ev({ key: "g", code: "KeyG", ctrl: true }))).toBeNull();
    expect(combo.chordKeyFromEvent(ev({ key: "g", code: "KeyG", alt: true }))).toBeNull();
    expect(combo.chordKeyFromEvent(ev({ key: "g", code: "KeyG", meta: true }))).toBeNull();
    expect(combo.chordKeyFromEvent(ev({ key: "Shift", code: "ShiftLeft" }))).toBeNull();
  });

  it("returns null for Escape and for keys that are not characters", () => {
    expect(combo.chordKeyFromEvent(ev({ key: "Escape", code: "Escape" }))).toBeNull();
    expect(combo.chordKeyFromEvent(ev({ key: "Backspace", code: "Backspace" }))).toBeNull();
    expect(combo.chordKeyFromEvent(ev({ key: "F5", code: "F5" }))).toBeNull();
  });
});

describe("normalizeCombo", () => {
  it("lowercases and orders the modifiers", () => {
    expect(combo.normalizeCombo("Shift+Ctrl+T")).toBe("ctrl+shift+t");
    expect(combo.normalizeCombo("alt+ctrl+a")).toBe("ctrl+alt+a");
  });

  it("accepts the modifier names people write", () => {
    expect(combo.normalizeCombo("Control+a")).toBe("ctrl+a");
    expect(combo.normalizeCombo("option+x")).toBe("alt+x");
    expect(combo.normalizeCombo("opt+left")).toBe("alt+left");
    expect(combo.normalizeCombo("cmd+,")).toBe("meta+comma");
    expect(combo.normalizeCombo("Command+Shift+p")).toBe("shift+meta+p");
    expect(combo.normalizeCombo("super+space")).toBe("meta+space");
    expect(combo.normalizeCombo("win+k")).toBe("meta+k");
  });

  it("accepts the key names and symbols people write", () => {
    expect(combo.normalizeCombo("esc")).toBe("escape");
    expect(combo.normalizeCombo("return")).toBe("enter");
    expect(combo.normalizeCombo("del")).toBe("delete");
    expect(combo.normalizeCombo("pgdn")).toBe("pagedown");
    expect(combo.normalizeCombo("arrowup")).toBe("up");
    expect(combo.normalizeCombo("←")).toBe("left");
    expect(combo.normalizeCombo("ctrl+→")).toBe("ctrl+right");
    expect(combo.normalizeCombo("ctrl+\\")).toBe("ctrl+backslash");
    expect(combo.normalizeCombo("ctrl+;")).toBe("ctrl+semicolon");
    expect(combo.normalizeCombo("ctrl+[")).toBe("ctrl+bracketleft");
  });

  it("accepts function keys F1 to F24 and refuses F25", () => {
    expect(combo.normalizeCombo("F1")).toBe("f1");
    expect(combo.normalizeCombo("f24")).toBe("f24");
    expect(combo.normalizeCombo("f25")).toBeNull();
  });

  it("trims spaces around the parts", () => {
    expect(combo.normalizeCombo(" Ctrl + Shift + T ")).toBe("ctrl+shift+t");
  });

  it("refuses empty text, a missing key, and an empty part", () => {
    expect(combo.normalizeCombo("")).toBeNull();
    expect(combo.normalizeCombo("ctrl+")).toBeNull();
    expect(combo.normalizeCombo("+a")).toBeNull();
  });

  it("refuses the + key, which has no name", () => {
    expect(combo.normalizeCombo("ctrl++")).toBeNull();
    expect(combo.normalizeCombo("+")).toBeNull();
  });

  it("refuses a repeated modifier", () => {
    expect(combo.normalizeCombo("ctrl+ctrl+a")).toBeNull();
    expect(combo.normalizeCombo("cmd+meta+a")).toBeNull();
  });

  it("refuses a non-modifier before the key", () => {
    expect(combo.normalizeCombo("ctrl+x+a")).toBeNull();
  });

  it("refuses unknown keys and modifiers", () => {
    expect(combo.normalizeCombo("foo")).toBeNull();
    expect(combo.normalizeCombo("ctrl+foo")).toBeNull();
    expect(combo.normalizeCombo("hyper+a")).toBeNull();
    expect(combo.normalizeCombo("ctrl+shift")).toBeNull();
  });
});

describe("round trips", () => {
  const stored = [
    "ctrl+shift+t",
    "ctrl+f5",
    "alt+shift+f12",
    "alt+left",
    "ctrl+backslash",
    "ctrl+space",
    "ctrl+pageup",
    "ctrl+escape",
    "ctrl+delete",
    "ctrl+insert",
    "ctrl+backquote",
    "ctrl+equal",
    "ctrl+bracketleft",
    "ctrl+enter",
    "ctrl+tab",
    "ctrl+period",
    "ctrl+comma",
    "ctrl+home",
    "ctrl+backspace",
    "meta+k",
  ];

  it.each(["Win32", "MacIntel"])("formatCombo then normalizeCombo gives the stored form back (%s)", async (platform) => {
    const m = await load(platform);
    for (const c of stored) {
      expect(m.normalizeCombo(m.formatCombo(c)), c).toBe(c);
    }
  });

  it("a combo from a keydown survives format and normalize", () => {
    const c = combo.comboFromEvent(ev({ key: "T", code: "KeyT", ctrl: true, shift: true }));
    expect(c).toBe("ctrl+shift+t");
    expect(combo.normalizeCombo(combo.formatCombo(c!))).toBe(c);
  });
});
