import { describe, expect, it } from "vitest";
import { TAB_COLORS as SETTINGS_TAB_COLORS } from "$lib/settings-file";
import { TAB_COLORS, tabColorLabel, tabColorValue, type TabColor } from "./tab-colors";

describe("TAB_COLORS", () => {
  it("re-exports the settings list, in the same order", () => {
    expect(TAB_COLORS).toBe(SETTINGS_TAB_COLORS);
    expect(TAB_COLORS).toEqual(["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"]);
  });
});

describe("tabColorValue", () => {
  it.each([
    ["red", 25],
    ["orange", 55],
    ["yellow", 90],
    ["green", 150],
    ["teal", 190],
    ["blue", 250],
    ["purple", 300],
    ["pink", 350],
  ] as const)("gives %s the hue %i at one shared lightness and chroma", (color, hue) => {
    expect(tabColorValue(color as TabColor)).toBe(`oklch(68% 0.16 ${hue})`);
  });

  it("gives every colour a distinct value", () => {
    const values = TAB_COLORS.map(tabColorValue);
    expect(new Set(values).size).toBe(TAB_COLORS.length);
  });

  it("produces a valid oklch() value for every colour", () => {
    for (const c of TAB_COLORS) {
      expect(tabColorValue(c)).toMatch(/^oklch\(68% 0\.16 \d{1,3}\)$/);
    }
  });
});

describe("tabColorLabel", () => {
  it("capitalises the first letter", () => {
    expect(tabColorLabel("red")).toBe("Red");
    expect(tabColorLabel("teal")).toBe("Teal");
    expect(tabColorLabel("pink")).toBe("Pink");
  });

  it("gives a non-empty label for every colour, starting with a capital", () => {
    for (const c of TAB_COLORS) {
      expect(tabColorLabel(c)).toMatch(/^[A-Z][a-z]+$/);
      expect(tabColorLabel(c).toLowerCase()).toBe(c);
    }
  });
});
