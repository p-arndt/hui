import { describe, expect, it } from "vitest";
import type { Host } from "$bindings/hui/services/models";
import {
  buildSections,
  byMode,
  orderUpdate,
  previewSections,
  screenOrder,
  slotText,
  withHidden,
  type Section,
  type SectionInput,
} from "./sections";

const host = (alias: string, p: Partial<Host> = {}) =>
  ({ alias, hostName: alias, user: "", port: 22, group: "", pinned: false, order: 0, pinOrder: 0, visits: 0, lastConnect: 0, tags: [], description: "", ...p }) as unknown as Host;

const input = (hosts: Host[], p: Partial<SectionInput> = {}): SectionInput => ({
  hosts,
  folders: [],
  query: "",
  mode: "manual",
  hidden: new Set(),
  dragHost: null,
  ...p,
});

const keys = (ss: Section[]) => ss.map((s) => s.key);
const aliases = (s: Section | undefined) => s?.items.map((i) => i.host.alias);

describe("byMode", () => {
  it("manual uses order (pinOrder in Pinned), then alias", () => {
    const a = host("a", { order: 2, pinOrder: 1 });
    const b = host("b", { order: 1, pinOrder: 2 });
    expect(byMode(a, b, false, "manual")).toBeGreaterThan(0);
    expect(byMode(a, b, true, "manual")).toBeLessThan(0);
    expect(byMode(host("a"), host("b"), false, "manual")).toBeLessThan(0);
  });

  it("recent puts visits first, then last connect", () => {
    expect(byMode(host("a", { visits: 1 }), host("b", { visits: 5 }), false, "recent")).toBeGreaterThan(0);
    expect(byMode(host("a", { lastConnect: 1 }), host("b", { lastConnect: 9 }), false, "recent")).toBeGreaterThan(0);
  });

  it("alpha ignores the manual order", () => {
    expect(byMode(host("a", { order: 9 }), host("b"), false, "alpha")).toBeLessThan(0);
  });
});

describe("buildSections", () => {
  const hosts = [
    host("web", { group: "prod", order: 2 }),
    host("db", { group: " prod ", order: 1 }),
    host("box"),
    host("pin", { pinned: true, group: "prod" }),
  ];

  it("orders Pinned, folders in manual order (empty ones too), then the loose hosts", () => {
    const ss = buildSections(input(hosts, { folders: ["empty", "prod"] }));
    expect(keys(ss)).toEqual(["pinned", "g:empty", "g:prod", "g:"]);
    expect(aliases(ss[2])).toEqual(["db", "web"]);
    expect(aliases(ss[0])).toEqual(["pin"]);
  });

  it("adds folders hosts name but the folder list lacks, and sorts folders by name outside manual", () => {
    const ss = buildSections(input([host("x", { group: "zeta" }), host("y", { group: "alpha" })], { folders: ["mid"], mode: "alpha" }));
    expect(keys(ss)).toEqual(["g:alpha", "g:mid", "g:zeta"]);
  });

  it("filters, drops empty folders while filtering, and ranks an alias prefix first", () => {
    const ss = buildSections(input([host("adb"), host("db-1", { group: "prod" })], { folders: ["prod", "empty"], query: "db" }));
    expect(keys(ss)).toEqual(["g:prod", "g:"]);
    expect(ss[0].items[0].hit).toEqual([0, 1]);
  });

  it("leaves hidden hosts out", () => {
    const ss = buildSections(input(hosts, { hidden: new Set(["pin", "box"]) }));
    expect(keys(ss)).toEqual(["g:prod"]);
  });

  it("shows an empty loose section only while an unpinned host is dragged and folders exist", () => {
    const only = [host("a", { group: "f" })];
    expect(keys(buildSections(input(only)))).toEqual(["g:f"]);
    expect(keys(buildSections(input(only, { dragHost: { alias: "a", pinned: false } })))).toEqual(["g:f", "g:"]);
    expect(keys(buildSections(input(only, { dragHost: { alias: "a", pinned: true } })))).toEqual(["g:f"]);
  });
});

describe("previewSections", () => {
  const base = buildSections(
    input([host("a", { group: "f", order: 1 }), host("b", { group: "f", order: 2 }), host("c")], { folders: ["f", "g"] }),
  );

  it("moves the dragged host to its target, marked as the ghost", () => {
    const out = previewSections(base, "host", "a", { key: "g:", index: 1 });
    expect(aliases(out.find((s) => s.key === "g:f"))).toEqual(["b"]);
    const loose = out.find((s) => s.key === "g:")!;
    expect(aliases(loose)).toEqual(["c", "a"]);
    expect(loose.items[1].ghost).toBe(true);
  });

  it("clamps the index and returns base for an unknown target", () => {
    expect(aliases(previewSections(base, "host", "c", { key: "g:f", index: 99 }).find((s) => s.key === "g:f"))).toEqual(["a", "b", "c"]);
    expect(previewSections(base, "host", "a", { key: "g:nope", index: 0 })).toBe(base);
  });

  it("moves a folder among the folders, keeping Pinned and the loose hosts in place", () => {
    const out = previewSections(base, "folder", "f", { key: "folders", index: 1 });
    expect(keys(out)).toEqual(["g:g", "g:f", "g:"]);
    expect(out[1].ghost).toBe(true);
  });
});

describe("withHidden and screenOrder", () => {
  const hosts = [host("a", { order: 1 }), host("open", { order: 2 }), host("b", { order: 3 })];

  it("puts hidden hosts back in their old places", () => {
    const s = buildSections(input(hosts, { hidden: new Set(["open"]) }))[0];
    expect(withHidden(s, ["b", "a"], hosts, new Set(["open"]), "manual")).toEqual(["b", "open", "a"]);
    expect(withHidden(s, ["b", "a"], hosts, new Set(), "manual")).toEqual(["b", "a"]);
  });

  it("keeps Pinned's order when all its hosts are hidden", () => {
    const pinned = [host("p1", { pinned: true, pinOrder: 2 }), host("p2", { pinned: true, pinOrder: 1 }), host("x", { group: "f" })];
    const hidden = new Set(["p1", "p2"]);
    const ss = buildSections(input(pinned, { hidden, folders: ["f"] }));
    expect(screenOrder(ss, pinned, hidden, "manual")).toEqual({ folders: ["f"], pinned: ["p2", "p1"], groups: { f: ["x"] } });
  });
});

describe("orderUpdate", () => {
  it("in manual mode sends only the change", () => {
    expect(orderUpdate({ pinned: ["a"] }, null)).toEqual({ pinned: ["a"] });
  });

  it("outside manual starts from the screen order and takes a moved host out of its old folder", () => {
    const screen = { folders: ["f", "g"], pinned: [], groups: { f: ["a", "b"], g: ["c"] } };
    expect(orderUpdate({ group: ["g", ["c", "a"]] }, screen)).toEqual({
      folders: ["f", "g"],
      pinned: [],
      groups: { f: ["b"], g: ["c", "a"] },
    });
    expect(screen.groups.f).toEqual(["a", "b"]);
  });
});

describe("slotText", () => {
  it("leaves out a hostname equal to the alias and joins tags", () => {
    expect(slotText(host("web"), "hostname")).toBe("");
    expect(slotText(host("web", { hostName: "10.0.0.1" }), "hostname")).toBe("10.0.0.1");
    expect(slotText(host("web", { tags: ["a", "b"] }), "tags")).toBe("a · b");
    expect(slotText(host("web", { group: " prod " }), "group")).toBe("prod");
    expect(slotText(host("web"), "none")).toBe("");
  });
});
