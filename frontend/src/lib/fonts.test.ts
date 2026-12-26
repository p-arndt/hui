import { describe, expect, it } from "vitest";
import { isMonospaced, isUsable, likelyFont, type Measure } from "./fonts";

/** Widths of "i" and "W" per family; the first known family of the list is used, as in CSS. */
const WIDTHS: Record<string, [number, number]> = {
  monospace: [60, 60],
  serif: [28, 94],
  MonoLisa: [62, 62],
  Arial: [22, 94],
};
const measure: Measure = (text, family) => {
  const known = family.split(",").map((f) => f.trim().replace(/"/g, "")).find((f) => f in WIDTHS)!;
  return [...text].reduce((sum, c) => sum + WIDTHS[known][c === "i" ? 0 : 1], 0);
};

describe("fonts", () => {
  it("knows a font the web view can use from one it replaces", () => {
    expect(isUsable("MonoLisa", measure)).toBe(true);
    expect(isUsable("Arial", measure)).toBe(true);
    expect(isUsable("Mono Lisa", measure)).toBe(false);
  });

  it("offers only fonts with equally wide letters", () => {
    expect(isMonospaced("MonoLisa", measure)).toBe(true);
    expect(isMonospaced("Arial", measure)).toBe(false);
    expect(isMonospaced("Mono Lisa", measure)).toBe(false);
  });

  it("finds the installed font that was meant", () => {
    const installed = ["Consolas", "My MonoLisa", "MonoLisa Variable"];
    expect(likelyFont("MonoLisa", installed)).toBe("MonoLisa Variable");
    expect(likelyFont("mono lisa", installed)).toBe("MonoLisa Variable");
    expect(likelyFont("Fira Code", installed)).toBeUndefined();
    expect(likelyFont("m", installed)).toBeUndefined();
  });
});
