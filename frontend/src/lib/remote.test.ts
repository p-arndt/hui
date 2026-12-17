import { describe, expect, it, vi } from "vitest";

vi.mock("$lib/state/settings.svelte", () => ({ settings: { followCommand: "tail -F" } }));

const { basename, followCommandFor, hasControlChars, shq } = await import("./remote");

describe("shq", () => {
  it("single-quotes and escapes embedded quotes", () => {
    expect(shq("/var/log")).toBe("'/var/log'");
    expect(shq("it's")).toBe(`'it'\\''s'`);
    expect(shq("$(rm -rf ~) `x` \"y\"")).toBe(`'$(rm -rf ~) \`x\` "y"'`);
    expect(shq("")).toBe("''");
  });
});

describe("followCommandFor", () => {
  it("puts the quoted path after the follow command", () => {
    expect(followCommandFor("/var/log/my app.log")).toBe("tail -F '/var/log/my app.log'");
  });
});

describe("hasControlChars", () => {
  it("flags C0, DEL and C1 bytes, not printable text", () => {
    expect(hasControlChars("/home/ü/日本")).toBe(false);
    expect(hasControlChars("a\nb")).toBe(true);
    expect(hasControlChars("a\x1b[31m")).toBe(true);
    expect(hasControlChars("a\x7f")).toBe(true);
    expect(hasControlChars("a\x9b")).toBe(true);
    expect(hasControlChars("")).toBe(false);
  });
});

describe("basename", () => {
  it("returns the last segment, ignoring trailing slashes", () => {
    expect(basename("/var/log/syslog")).toBe("syslog");
    expect(basename("/var/log/")).toBe("log");
    expect(basename("file")).toBe("file");
    expect(basename("/")).toBe("/");
  });
});
