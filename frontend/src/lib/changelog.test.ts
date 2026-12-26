import { describe, expect, it } from "vitest";
import text from "../../../CHANGELOG.md?raw";
import { headline, newerThan, parseChangelog } from "./changelog";

describe("parseChangelog", () => {
  it("reads versions, groups, code and links, with either line ending", () => {
    const md = "# Changelog\n\nIntro.\n\n## 1.1.0 - 2026-01-02\n\n### Added\n\n- Run `hui x` ([#9](https://example.com/9)).\n\n## 1.0.0 - 2026-01-01\n\n### Fixed\n\n- A bug\n";
    const want = [
      {
        version: "1.1.0",
        date: "2026-01-02",
        groups: [
          {
            title: "Added",
            items: [[{ text: "Run " }, { text: "hui x", code: true }, { text: " (" }, { text: "#9", href: "https://example.com/9" }, { text: ")." }]],
          },
        ],
      },
      { version: "1.0.0", date: "2026-01-01", groups: [{ title: "Fixed", items: [[{ text: "A bug" }]] }] },
    ];
    expect(parseChangelog(md)).toEqual(want);
    expect(parseChangelog(md.replaceAll("\n", "\r\n"))).toEqual(want);
  });

  it("finds something in every release of the real file", () => {
    const releases = parseChangelog(text);
    expect(releases.length).toBe(text.match(/^## \d/gm)?.length);
    for (const r of releases) {
      expect(r.date, r.version).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(r.groups.flatMap((g) => g.items).length, r.version).toBeGreaterThan(0);
    }
  });
});

it("headline splits an entry at its first break outside brackets", () => {
  const split = (text: string) => {
    const { title, text: rest } = headline(parseChangelog(`## 1.0.0\n### Added\n- ${text}`)[0].groups[0].items[0]);
    return [title, rest].map((l) => l.map((p) => p.text).join(""));
  };
  expect(split("Split panes: drag a tab (a: b) onto an edge")).toEqual(["Split panes", "Drag a tab (a: b) onto an edge."]);
  expect(split("Pick a colour (menu: Color) for a tab. It stays.")).toEqual(["Pick a colour (menu: Color) for a tab", "It stays."]);
  expect(split("macOS: hui.app for Apple silicon")).toEqual(["macOS", "hui.app for Apple silicon."]);
  expect(split("Run `hui a: b` now: `x` opens")).toEqual(["Run hui a: b now", "x opens."]);
  expect(split("install.sh works.")).toEqual(["install.sh works", ""]);
  expect(split("Open a host ([#9](https://example.com/9)).")).toEqual(["Open a host (#9)", ""]);
});

it("newerThan counts what an update brought", () => {
  const releases = ["1.2.0", "1.1.0", "1.0.0"].map((version) => ({ version, date: "", groups: [] }));
  expect(newerThan(releases, "1.0.0")).toBe(2);
  expect(newerThan(releases, "1.2.0")).toBe(0);
  expect(newerThan(releases, "0.1.0")).toBe(1);
  expect(newerThan(releases, "")).toBe(0);
});
