import { describe, expect, it } from "vitest";
import { packSession, unpackSession, type Session } from "./session";
import type { Tab } from "$lib/state/workspace.svelte";

const tab = (id: string, alias: string, more: Partial<Tab> = {}): Tab => ({ id, kind: "shell", alias, title: alias, exited: false, ...more });

/** web and db side by side, the files of web under db; db's shell is the focused one. */
const session: Session = {
  tabs: [tab("1", "web", { cwd: "/srv" }), tab("2", "web", { title: "web (2)" }), tab("3", "db"), tab("4", "web", { kind: "files", path: "/etc" })],
  groups: {
    a: { id: "a", tabIds: ["1", "2"], activeId: "2" },
    b: { id: "b", tabIds: ["3"], activeId: "3" },
    c: { id: "c", tabIds: ["4"], activeId: "4" },
  },
  layout: {
    kind: "split",
    id: "s",
    dir: "row",
    children: [
      { kind: "group", id: "a" },
      { kind: "split", id: "t", dir: "column", children: [{ kind: "group", id: "b" }, { kind: "group", id: "c" }] },
    ],
  },
  focusedId: "b",
};

/** Through JSON, as it is stored. */
function restore(aliases: string[], raw: unknown = JSON.parse(JSON.stringify(packSession(session)))) {
  let n = 0;
  return unpackSession(raw, new Set(aliases), () => `new-${++n}`);
}

describe("session", () => {
  it("brings back tabs, splits, active tabs and focus, all asleep", () => {
    const s = restore(["web", "db"])!;
    expect(s.tabs.map((t) => [t.kind, t.alias, t.title, t.cwd, t.path])).toEqual([
      ["shell", "web", "web", "/srv", undefined],
      ["shell", "web", "web (2)", undefined, undefined],
      ["shell", "db", "db", undefined, undefined],
      ["files", "web", "web", undefined, "/etc"],
    ]);
    expect(s.tabs.every((t) => t.asleep && !t.exited)).toBe(true);
    expect(packSession(s)).toEqual(packSession(session));
  });

  it("drops the tabs of a host that is gone and the split they leave empty", () => {
    const s = restore(["web"])!;
    expect(s.tabs.map((t) => t.alias)).toEqual(["web", "web", "web"]);
    expect(Object.keys(s.groups)).toHaveLength(2);
    expect(s.layout).toMatchObject({ kind: "split", dir: "row", children: [{ kind: "group" }, { kind: "group" }] });
    expect(Object.keys(s.groups)).toContain(s.focusedId);
  });

  it("leaves out a command that must not run twice, and keeps the active tab active", () => {
    const s: Session = {
      tabs: [
        tab("1", "web", { kind: "editor", title: "shop · update", command: "docker compose up -d", once: true }),
        tab("2", "web", { kind: "editor", title: "api · logs", command: "docker logs -f api" }),
        tab("3", "web", { kind: "docker" }),
      ],
      groups: { a: { id: "a", tabIds: ["1", "2", "3"], activeId: "3" } },
      layout: { kind: "group", id: "a" },
      focusedId: "a",
    };
    const back = restore(["web"], JSON.parse(JSON.stringify(packSession(s))))!;
    expect(back.tabs.map((t) => [t.kind, t.command])).toEqual([
      ["editor", "docker logs -f api"],
      ["docker", undefined],
    ]);
    expect(back.groups[back.focusedId].activeId).toBe(back.tabs[1].id);
  });

  it("is null when nothing usable is left", () => {
    expect(restore([])).toBeNull();
    for (const raw of [null, 3, "x", {}, { tabs: "x" }, { children: [] }, { tabs: [null, { alias: "web", kind: "nope" }] }]) {
      expect(restore(["web"], raw)).toBeNull();
    }
  });
});
