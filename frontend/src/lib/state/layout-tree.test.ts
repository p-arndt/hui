import { describe, expect, it } from "vitest";
import { insertBeside, layoutId, leafIds, nextActive, pruneNode, type LayoutNode } from "./layout-tree";

const g = (id: string): LayoutNode => ({ kind: "group", id });
const split = (dir: "row" | "column", ...children: LayoutNode[]): LayoutNode => ({ kind: "split", id: "s", dir, children });

describe("layoutId", () => {
  it("never repeats, across prefixes", () => {
    const ids = [layoutId("group"), layoutId("split"), layoutId("group")];
    expect(new Set(ids.map((x) => x.split("-")[1])).size).toBe(3);
  });
});

describe("leafIds", () => {
  it("lists groups in layout order", () => {
    expect(leafIds(split("row", g("a"), split("column", g("b"), g("c")), g("d")))).toEqual(["a", "b", "c", "d"]);
  });
});

describe("pruneNode", () => {
  it("drops groups that fail keep and collapses a split left with one child", () => {
    expect(pruneNode(split("row", g("a"), g("b")), (id) => id === "a")).toEqual(g("a"));
  });

  it("returns null when nothing is kept", () => {
    expect(pruneNode(split("row", g("a"), g("b")), () => false)).toBeNull();
  });

  it("flattens a same-direction split into its parent", () => {
    const tree = split("row", g("a"), split("column", g("x"), split("row", g("b"), g("c"))));
    const out = pruneNode(tree, (id) => id !== "x");
    expect(out).toEqual({ ...tree, children: [g("a"), g("b"), g("c")] });
  });

  it("keeps a different-direction split nested", () => {
    const tree = split("row", g("a"), split("column", g("b"), g("c")));
    expect(pruneNode(tree, () => true)).toEqual(tree);
  });
});

describe("insertBeside", () => {
  it("splits a lone group in the side's direction and order", () => {
    const r = insertBeside(g("a"), "a", "b", "right");
    expect(r.kind === "split" && r.dir).toBe("row");
    expect(leafIds(r)).toEqual(["a", "b"]);
    const t = insertBeside(g("a"), "a", "b", "top");
    expect(t.kind === "split" && t.dir).toBe("column");
    expect(leafIds(t)).toEqual(["b", "a"]);
  });

  it("joins siblings of the same direction instead of nesting", () => {
    const r = insertBeside(split("row", g("a"), g("c")), "a", "b", "right");
    expect(r).toEqual(split("row", g("a"), g("b"), g("c")));
    const l = insertBeside(split("row", g("a"), g("c")), "c", "b", "left");
    expect(leafIds(l)).toEqual(["a", "b", "c"]);
  });

  it("nests a split when the direction differs", () => {
    const r = insertBeside(split("row", g("a"), g("c")), "c", "b", "bottom");
    expect(r.kind === "split" && r.children[1].kind).toBe("split");
    expect(leafIds(r)).toEqual(["a", "c", "b"]);
  });

  it("leaves the tree alone when the target is missing", () => {
    const tree = split("row", g("a"), g("c"));
    expect(insertBeside(tree, "zz", "b", "left")).toEqual(tree);
  });
});

describe("nextActive", () => {
  it("takes the tab now at the index, else the last one, else null", () => {
    expect(nextActive(["a", "b", "c"], 1)).toBe("b");
    expect(nextActive(["a", "b"], 2)).toBe("b");
    expect(nextActive([], 0)).toBeNull();
  });
});
