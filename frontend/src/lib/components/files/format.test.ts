import { describe, expect, it } from "vitest";
import { absTime, crumbsOf, fileKind, humanSize, joinPath, parentPath, relTime } from "./format";

describe("fileKind", () => {
  it("is dir for any directory, whatever its name", () => {
    expect(fileKind("src", true)).toBe("dir");
    expect(fileKind("main.go", true)).toBe("dir");
  });

  it("classifies code by extension, case-insensitively", () => {
    expect(fileKind("main.go", false)).toBe("code");
    expect(fileKind("App.SVELTE", false)).toBe("code");
    expect(fileKind("index.tsx", false)).toBe("code");
  });

  it("classifies well-known code file names without extension", () => {
    expect(fileKind("Dockerfile", false)).toBe("code");
    expect(fileKind("Makefile", false)).toBe("code");
  });

  it("treats dotfiles as text, by their name after the dot", () => {
    expect(fileKind(".bashrc", false)).toBe("text");
    expect(fileKind(".gitignore", false)).toBe("text");
    expect(fileKind(".env", false)).toBe("text");
  });

  it("uses the last extension only", () => {
    expect(fileKind("backup.tar.gz", false)).toBe("archive");
    expect(fileKind("notes.md.zip", false)).toBe("archive");
  });

  it("classifies text, archives and images", () => {
    expect(fileKind("README.md", false)).toBe("text");
    expect(fileKind("app.log", false)).toBe("text");
    expect(fileKind("release.ZIP", false)).toBe("archive");
    expect(fileKind("logo.PNG", false)).toBe("image");
  });

  it("falls back to file for unknown names and trailing dots", () => {
    expect(fileKind("video.mp4", false)).toBe("file");
    expect(fileKind("noext", false)).toBe("file");
    expect(fileKind("weird.", false)).toBe("file");
  });
});

describe("humanSize", () => {
  it("prints bytes below 1 KB without decimals", () => {
    expect(humanSize(0)).toBe("0 B");
    expect(humanSize(1023)).toBe("1023 B");
  });

  it("switches to KB at exactly 1024", () => {
    expect(humanSize(1024)).toBe("1.0 KB");
  });

  it("shows one decimal below 10 and whole numbers from 10 up", () => {
    expect(humanSize(1536)).toBe("1.5 KB");
    expect(humanSize(10 * 1024)).toBe("10 KB");
    expect(humanSize(340 * 1024 * 1024)).toBe("340 MB");
  });

  it("walks up through GB, TB and PB", () => {
    expect(humanSize(3 * 1024 ** 3)).toBe("3.0 GB");
    expect(humanSize(2 * 1024 ** 4)).toBe("2.0 TB");
    expect(humanSize(5 * 1024 ** 5)).toBe("5.0 PB");
  });

  it("stops at PB instead of inventing a bigger unit", () => {
    expect(humanSize(2048 * 1024 ** 5)).toBe("2048 PB");
  });
});

describe("relTime", () => {
  const now = 1_700_000_000_000;
  const ago = (s: number) => now / 1000 - s;

  it("shows a dash for a missing or zero time", () => {
    expect(relTime(0, now)).toBe("—");
    expect(relTime(-5, now)).toBe("—");
  });

  it("says just now under 45 seconds, and treats future times as just now", () => {
    expect(relTime(ago(0), now)).toBe("just now");
    expect(relTime(ago(44), now)).toBe("just now");
    expect(relTime(now / 1000 + 600, now)).toBe("just now");
  });

  it("switches to minutes at 45 seconds", () => {
    expect(relTime(ago(45), now)).toBe("1 min ago");
    expect(relTime(ago(12 * 60), now)).toBe("12 min ago");
  });

  it("switches to hours at one hour", () => {
    expect(relTime(ago(3600), now)).toBe("1 h ago");
    expect(relTime(ago(3 * 3600), now)).toBe("3 h ago");
  });

  it("switches to days at one day, up to 30 days", () => {
    expect(relTime(ago(86400), now)).toBe("1 d ago");
    expect(relTime(ago(5 * 86400), now)).toBe("5 d ago");
  });

  it("prints a date from 30 days on", () => {
    const sec = ago(30 * 86400);
    expect(relTime(sec, now)).toBe(
      new Date(sec * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }),
    );
  });
});

describe("absTime", () => {
  it("is empty for a missing time", () => {
    expect(absTime(0)).toBe("");
    expect(absTime(-1)).toBe("");
  });

  it("formats a Unix-seconds time with the locale", () => {
    expect(absTime(1_700_000_000)).toBe(new Date(1_700_000_000_000).toLocaleString());
  });
});

describe("joinPath", () => {
  it("returns the name alone when there is no directory", () => {
    expect(joinPath("", "a.txt")).toBe("a.txt");
  });

  it("joins without doubling the slash at the root", () => {
    expect(joinPath("/", "etc")).toBe("/etc");
  });

  it("joins a normal directory", () => {
    expect(joinPath("/home/p", "x.go")).toBe("/home/p/x.go");
  });

  it("does not add a second slash when the directory ends with one", () => {
    expect(joinPath("/home/p/", "x.go")).toBe("/home/p/x.go");
  });
});

describe("parentPath", () => {
  it("goes up one segment", () => {
    expect(parentPath("/home/p/x")).toBe("/home/p");
  });

  it("returns root for a top-level entry and for root itself", () => {
    expect(parentPath("/home")).toBe("/");
    expect(parentPath("/")).toBe("/");
  });

  it("ignores trailing slashes", () => {
    expect(parentPath("/home/p/")).toBe("/home");
    expect(parentPath("/home/p///")).toBe("/home");
  });

  it("returns root for a bare relative name", () => {
    expect(parentPath("home")).toBe("/");
  });
});

describe("crumbsOf", () => {
  it("is just the root for /", () => {
    expect(crumbsOf("/")).toEqual([{ label: "/", path: "/" }]);
  });

  it("gives the root plus one crumb per segment with absolute paths", () => {
    expect(crumbsOf("/home/p/src")).toEqual([
      { label: "/", path: "/" },
      { label: "home", path: "/home" },
      { label: "p", path: "/home/p" },
      { label: "src", path: "/home/p/src" },
    ]);
  });

  it("skips empty segments from repeated or trailing slashes", () => {
    expect(crumbsOf("//home//p/")).toEqual([
      { label: "/", path: "/" },
      { label: "home", path: "/home" },
      { label: "p", path: "/home/p" },
    ]);
  });
});
