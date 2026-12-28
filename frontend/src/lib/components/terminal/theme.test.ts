import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cssColor, inactiveCursor, terminalTheme, terminalThemeFor } from "./theme";

// The browser pieces cssColor and terminalThemeFor use: computed CSS custom properties and a 2D
// canvas that parses colours. The fake canvas accepts only the forms the tests use (hex, rgba).
let cssVars: Record<string, string> = {};

function parseColor(v: string): [number, number, number, number] | null {
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return [...[0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)), 255] as [number, number, number, number];
  m = /^#([0-9a-f]{8})$/i.exec(v);
  if (m) return [...[0, 2, 4, 6].map((i) => parseInt(m![1].slice(i, i + 2), 16))] as [number, number, number, number];
  const r = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(v);
  if (r) return [Number(r[1]), Number(r[2]), Number(r[3]), Math.round(Number(r[4] ?? 1) * 255)];
  return null;
}

function fakeCanvasContext() {
  let fill = "#000000";
  return {
    get fillStyle() {
      return fill;
    },
    set fillStyle(v: string) {
      if (parseColor(v)) fill = v; // like a real canvas: an unparsable value is ignored
    },
    clearRect() {},
    fillRect() {},
    getImageData() {
      return { data: parseColor(fill)! };
    },
  };
}

beforeEach(() => {
  cssVars = {};
  vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: (name: string) => cssVars[name] ?? "" }));
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => fakeCanvasContext() }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const el = {} as Element;

describe("cssColor", () => {
  it("returns the fallback when the property is not set", () => {
    expect(cssColor(el, "--missing", "#abcdef")).toBe("#abcdef");
  });

  it("returns the fallback when the value does not parse as a colour", () => {
    cssVars["--c"] = "not-a-colour";
    expect(cssColor(el, "--c", "#abcdef")).toBe("#abcdef");
  });

  it("reads an opaque colour back as #rrggbb", () => {
    cssVars["--c"] = "#202830";
    expect(cssColor(el, "--c", "#000000")).toBe("#202830");
  });

  it("reads an rgb() colour as #rrggbb", () => {
    cssVars["--c"] = "rgb(255, 136, 0)";
    expect(cssColor(el, "--c", "#000000")).toBe("#ff8800");
  });

  it("keeps the alpha byte when the colour is not opaque", () => {
    cssVars["--c"] = "#7aa2ff4d";
    expect(cssColor(el, "--c", "#000000")).toBe("#7aa2ff4d");
  });

  it("trims whitespace around the value", () => {
    cssVars["--c"] = "  #040506  ";
    expect(cssColor(el, "--c", "#000000")).toBe("#040506");
  });

  // Real bug candidate: the sentinel used to detect unparsable values is #010203, so that valid
  // colour is mistaken for an unparsable one and the fallback is returned instead.
  it("reads the colour #010203 rather than treating it as unparsable", () => {
    cssVars["--c"] = "#010203";
    expect(cssColor(el, "--c", "#000000")).toBe("#010203");
  });
});

describe("inactiveCursor", () => {
  it("keeps bar and underline, and turns only the block hollow", () => {
    expect(inactiveCursor("bar")).toBe("bar");
    expect(inactiveCursor("underline")).toBe("underline");
    expect(inactiveCursor("block")).toBe("outline");
  });
});

describe("terminalTheme", () => {
  it("is the graphite dark palette with its background and cursor", () => {
    expect(terminalTheme.background).toBe("#111418");
    expect(terminalTheme.cursor).toBe("#7aa2ff");
    expect(terminalTheme.foreground).toBe("#eceff2");
  });
});

describe("terminalThemeFor", () => {
  it("uses the graphite dark theme for the dark style", () => {
    const { theme, background } = terminalThemeFor("dark", "light", el);
    expect(theme).toEqual(terminalTheme);
    expect(background).toBe("#111418");
  });

  it("does not mutate the shared terminalTheme object when making a clear copy", () => {
    const { theme } = terminalThemeFor("dark", "dark", el, "hui", true);
    expect(theme.background).toBe("#11141800");
    expect(terminalTheme.background).toBe("#111418");
  });

  it("makes the xterm background transparent but keeps its RGB when clear is set", () => {
    const { theme, background } = terminalThemeFor("dark", "dark", el, "hui", true);
    expect(theme.background).toBe("#11141800");
    expect(background).toBe("#111418");
  });

  it("uses a transparent backdrop for the glass style, keeping the RGB at alpha 0", () => {
    const { theme, background } = terminalThemeFor("glass", "dark", el);
    expect(background).toBe("transparent");
    expect(theme.background).toBe("#11141800");
  });

  it("takes the surface and accent colours from the CSS variables for the match style", () => {
    cssVars["--color-paper-3"] = "#202830";
    cssVars["--color-accent"] = "#ff8800";
    const { theme, background } = terminalThemeFor("match", "dark", el);
    expect(background).toBe("#202830");
    expect(theme.background).toBe("#202830");
    expect(theme.cursor).toBe("#ff8800");
    expect(theme.cursorAccent).toBe("#202830");
    expect(theme.selectionBackground).toBe("#ff88004d");
  });

  it("falls back to the dark surface and signal blue for match when the variables are missing", () => {
    const { theme, background } = terminalThemeFor("match", "dark", el);
    expect(background).toBe("#111418");
    expect(theme.cursor).toBe("#7aa2ff");
    expect(theme.selectionBackground).toBe("#7aa2ff4d");
  });

  it("uses the light ANSI palette and a white fallback surface for match in the light app theme", () => {
    const { theme, background } = terminalThemeFor("match", "light", el);
    expect(background).toBe("#ffffff");
    expect(theme.foreground).toBe("#24292f");
    expect(theme.red).toBe("#cf222e");
  });

  it("uses the dark ANSI palette for match in the dark app theme", () => {
    const { theme } = terminalThemeFor("match", "dark", el);
    expect(theme.foreground).toBe("#eceff2");
    expect(theme.red).toBe("#e06c75");
  });

  it("returns an opaque background for match when clear is set, while the theme goes transparent", () => {
    const { theme, background } = terminalThemeFor("match", "dark", el, "hui", true);
    expect(background).toBe("#111418");
    expect(theme.background).toBe("#11141800");
  });

  it("takes the colours of a named scheme over the style and app theme", () => {
    const { theme, background } = terminalThemeFor("match", "light", el, "tokyo-night");
    expect(background).toBe("#1a1b26");
    expect(theme.background).toBe("#1a1b26");
    expect(theme.foreground).toBe("#c0caf5");
    expect(theme.cursorAccent).toBe("#1a1b26");
  });

  it("makes a named scheme's background transparent for the glass style", () => {
    const { theme, background } = terminalThemeFor("glass", "dark", el, "tokyo-night");
    expect(background).toBe("transparent");
    expect(theme.background).toBe("#1a1b2600");
  });

  it("ignores an unknown scheme id and uses the style path", () => {
    const { theme } = terminalThemeFor("dark", "dark", el, "no-such-scheme");
    expect(theme).toEqual(terminalTheme);
  });
});
