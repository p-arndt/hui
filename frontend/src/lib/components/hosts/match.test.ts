import { describe, expect, it } from "vitest";
import type { Host } from "$bindings/hui/services/models";
import { matchHost, runs, subsequence, targetOf } from "./match";

function host(over: Partial<Host> = {}): Host {
  return {
    alias: "web",
    hostName: "10.0.0.5",
    user: "deploy",
    port: 22,
    group: "",
    description: "",
    tags: [],
    ...over,
  } as unknown as Host;
}

describe("subsequence", () => {
  it("returns the indices of the matched characters", () => {
    expect(subsequence("production", "pdn")).toEqual([0, 3, 9]);
  });

  it("matches case-insensitively against the text", () => {
    expect(subsequence("Production", "pr")).toEqual([0, 1]);
  });

  // Real bug candidate: the comment promises a case-insensitive match, but an uppercase query
  // never matches, because only the text is lowered.
  it("matches an uppercase query too", () => {
    expect(subsequence("abc", "B")).toEqual([1]);
  });

  it("is greedy, taking the earliest occurrence of each character", () => {
    expect(subsequence("aXa", "aa")).toEqual([0, 2]);
  });

  it("returns null when characters are missing or out of order", () => {
    expect(subsequence("abc", "ca")).toBeNull();
    expect(subsequence("abc", "abcd")).toBeNull();
  });

  it("matches the empty query with no indices", () => {
    expect(subsequence("abc", "")).toEqual([]);
    expect(subsequence("", "")).toEqual([]);
  });

  it("returns null for a non-empty query against an empty text", () => {
    expect(subsequence("", "a")).toBeNull();
  });

  // Real bug candidate: toLowerCase can change the length ("İ" lowers to two code units), so the
  // indices are taken from the lowered string and point past the original text.
  it("returns indices into the original text even when lowercasing changes its length", () => {
    const text = "İa";
    const idx = subsequence(text, "a");
    expect(idx).toEqual([1]);
  });
});

describe("matchHost", () => {
  it("matches everything with rank 0 and no highlight for an empty query", () => {
    expect(matchHost(host(), "")).toEqual({ rank: 0, alias: [] });
  });

  it("ranks an alias prefix as 0 and highlights the prefix", () => {
    expect(matchHost(host({ alias: "web-prod" }), "we")).toEqual({ rank: 0, alias: [0, 1] });
  });

  it("ranks an alias subsequence as 1 and highlights the matched characters", () => {
    expect(matchHost(host({ alias: "web-prod" }), "wp")).toEqual({ rank: 1, alias: [0, 4] });
  });

  it("prefers an alias prefix over a later-matching alias subsequence", () => {
    const m = matchHost(host({ alias: "abc" }), "ab");
    expect(m?.rank).toBe(0);
  });

  it("ranks a match in host name, user, group or tag as 2 with no highlight", () => {
    expect(matchHost(host({ hostName: "db.internal" }), "dbi")).toEqual({ rank: 2, alias: [] });
    expect(matchHost(host({ user: "patrick" }), "pat")).toEqual({ rank: 2, alias: [] });
    expect(matchHost(host({ group: "Production" }), "prod")).toEqual({ rank: 2, alias: [] });
    expect(matchHost(host({ tags: ["eu-central"] }), "ecen")).toEqual({ rank: 2, alias: [] });
  });

  it("tolerates a missing group or tags", () => {
    const h = host({ group: undefined as unknown as string, tags: undefined as unknown as string[] });
    expect(matchHost(h, "zz")).toBeNull();
    expect(matchHost(h, "10")).toEqual({ rank: 2, alias: [] });
  });

  it("ranks a description as 3 only when it contains the query as a substring", () => {
    expect(matchHost(host({ description: "the fast web tier" }), "fast")).toEqual({ rank: 3, alias: [] });
  });

  it("does not match a description that only holds the letters scattered", () => {
    // "fwb" is a subsequence of the description but not a substring: prose must contain the query.
    expect(matchHost(host({ description: "fast web bar" }), "fwb")).toBeNull();
  });

  it("returns null when nothing matches", () => {
    expect(matchHost(host(), "zzz")).toBeNull();
  });

  it("ranks an alias match above a host name match", () => {
    const h = host({ alias: "db-main", hostName: "db-main.example" });
    expect(matchHost(h, "db")?.rank).toBe(0);
  });

  it("ranks other fields above a description match", () => {
    const h = host({ hostName: "a-b-c", description: "abc" });
    expect(matchHost(h, "abc")?.rank).toBe(2);
  });
});

describe("runs", () => {
  it("returns one unhit run when there are no marks", () => {
    expect(runs("abc", [])).toEqual([{ text: "abc", hit: false }]);
  });

  it("splits text into alternating runs around the marked characters", () => {
    expect(runs("abcd", [1, 2])).toEqual([
      { text: "a", hit: false },
      { text: "bc", hit: true },
      { text: "d", hit: false },
    ]);
  });

  it("groups non-adjacent marks separately", () => {
    expect(runs("abcde", [0, 2, 4])).toEqual([
      { text: "a", hit: true },
      { text: "b", hit: false },
      { text: "c", hit: true },
      { text: "d", hit: false },
      { text: "e", hit: true },
    ]);
  });

  it("concatenates back to the original text", () => {
    const text = "web-prod-eu";
    const joined = runs(text, [0, 1, 4, 9]).map((r) => r.text).join("");
    expect(joined).toBe(text);
  });

  it("returns no runs for empty text", () => {
    expect(runs("", [0])).toEqual([]);
  });

  it("ignores marks outside the text", () => {
    expect(runs("ab", [5, -1])).toEqual([{ text: "ab", hit: false }]);
  });

  it("works with the indices subsequence returns", () => {
    const m = matchHost(host({ alias: "web-prod" }), "wp");
    const out = runs("web-prod", m!.alias);
    expect(out.filter((r) => r.hit).map((r) => r.text).join("")).toBe("wp");
  });
});

describe("targetOf", () => {
  it("builds user@host:port", () => {
    expect(targetOf(host({ user: "deploy", hostName: "10.0.0.5", port: 2222 }))).toBe("deploy@10.0.0.5:2222");
  });

  it("omits the user when there is none", () => {
    expect(targetOf(host({ user: "", hostName: "example.com", port: 22 }))).toBe("example.com:22");
  });

  it("defaults the port to 22 when it is 0 or unset", () => {
    expect(targetOf(host({ port: 0 }))).toBe("deploy@10.0.0.5:22");
    expect(targetOf(host({ port: undefined as unknown as number }))).toBe("deploy@10.0.0.5:22");
  });
});
