import { describe, expect, it } from "vitest";
import { SCHEMES } from "./schemes";
import { contrast, countLabel, escapeRegExp, lineMatches, patternError, searchColors, seedFrom } from "./search";
import { terminalTheme } from "./theme";

describe("lineMatches", () => {
  const texts = (text: string, pattern: RegExp) => lineMatches(text, pattern).map((m) => m.text);

  it("takes each match whole, without overlaps", () => {
    expect(lineMatches("id 1234 or 56", /\d+/g)).toEqual([
      { index: 3, text: "1234" },
      { index: 11, text: "56" },
    ]);
    expect(texts("aaaa", /aa/g)).toEqual(["aa", "aa"]);
  });

  it("anchors to the line and looks behind", () => {
    expect(texts("eee", /^e/g)).toEqual(["e"]);
    expect(texts("id=1 no=2", /(?<=id=)\d/g)).toEqual(["1"]);
  });

  it("leaves out empty matches and comes to an end", () => {
    expect(texts("axxb", /x*/g)).toEqual(["xx"]);
  });
});

describe("the query", () => {
  it("reports a broken expression instead of throwing", () => {
    expect(patternError("(foo")).toContain("(foo");
    expect(patternError("fo+")).toBe("");
  });

  it("escapes plain text for use in an expression", () => {
    const text = "a.b*[c] (d) \\ $1 ^|{}?+";
    expect(new RegExp(`^${escapeRegExp(text)}$`).test(text)).toBe(true);
  });

  it("starts with a selection of one line only", () => {
    expect(seedFrom("prod-web-1")).toBe("prod-web-1");
    expect(seedFrom("whole line  \n")).toBe("whole line");
    expect(seedFrom("two\nlines")).toBe("");
    expect(seedFrom("   ")).toBe("");
  });
});

describe("countLabel", () => {
  it("counts from one, and says so when there is no current match or no end", () => {
    expect(countLabel(2, 17)).toBe("3 of 17");
    expect(countLabel(-1, 0)).toBe("No results");
    expect(countLabel(-1, 1)).toBe("1 match");
    expect(countLabel(-1, 17)).toBe("17 matches");
    expect(countLabel(-1, 50, 50)).toBe("50+ matches");
    expect(countLabel(4, 50, 50)).toBe("5 of 50+");
  });
});

describe("searchColors", () => {
  const themes = [{ id: "hui", colors: terminalTheme }, ...SCHEMES];

  it.each(themes)("reads in $id, and tells the current match apart", ({ colors }) => {
    const c = searchColors(colors);
    for (const hex of Object.values(c)) expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrast(c.current, c.currentText)).toBeGreaterThan(4.5);
    expect(contrast(c.current, c.match)).toBeGreaterThan(1.5);
    expect(contrast(c.match, colors.background!)).toBeGreaterThan(1.15);
    // Never below what the scheme itself leaves its text by much.
    expect(contrast(colors.foreground!, c.match)).toBeGreaterThan(2.5);
  });

  it("ignores the alpha of a see-through background", () => {
    expect(searchColors({ background: "#11141800", yellow: "#e5c07b" })).toEqual(
      searchColors({ background: "#111418", yellow: "#e5c07b" }),
    );
  });
});
