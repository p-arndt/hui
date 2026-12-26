import { describe, expect, it } from "vitest";
import { fuzzyFilter, fuzzyScore } from "./fuzzy";

describe("fuzzyScore", () => {
	it("returns null when the query is not a subsequence of the text", () => {
		expect(fuzzyScore("xyz", "abc")).toBeNull();
		expect(fuzzyScore("ba", "ab")).toBeNull();
	});

	it("returns null when the query repeats a character the text has fewer times", () => {
		expect(fuzzyScore("aa", "a")).toBeNull();
	});

	it("returns null for a query longer than the text", () => {
		expect(fuzzyScore("usersx", "users")).toBeNull();
	});

	it("matches an empty query with score 0, and whitespace-only queries too", () => {
		expect(fuzzyScore("", "anything")).toBe(0);
		expect(fuzzyScore("", "")).toBe(0);
		expect(fuzzyScore("   ", "anything")).toBe(0);
	});

	it("matches case-insensitively in both directions", () => {
		expect(fuzzyScore("USR", "users")).toBe(fuzzyScore("usr", "users"));
		expect(fuzzyScore("usr", "USERS")).toBe(fuzzyScore("usr", "users"));
		expect(fuzzyScore("Ä", "ä")).not.toBeNull();
	});

	it("ignores whitespace inside the query", () => {
		expect(fuzzyScore("u s r", "users")).toBe(fuzzyScore("usr", "users"));
		expect(fuzzyScore(" u\tsr ", "users")).toBe(fuzzyScore("usr", "users"));
	});

	it("matches literal punctuation in the query", () => {
		expect(fuzzyScore("(", "a(b")).not.toBeNull();
		expect(fuzzyScore("c++", "c++ compiler")).not.toBeNull();
		expect(fuzzyScore(".", "no dot here")).toBeNull();
	});

	it("ranks 'users' above 'audit_user_roles' for 'usr', as the comment promises", () => {
		const users = fuzzyScore("usr", "users");
		const audit = fuzzyScore("usr", "audit_user_roles");
		expect(users).not.toBeNull();
		expect(audit).not.toBeNull();
		expect(users!).toBeGreaterThan(audit!);
	});

	it("prefers consecutive characters over scattered ones", () => {
		const consecutive = fuzzyScore("ab", "xab");
		const scattered = fuzzyScore("ab", "xaxb");
		expect(consecutive!).toBeGreaterThan(scattered!);
	});

	it("gives a bonus to matches at word starts after separators", () => {
		for (const sep of [" ", "_", ".", "-", "/", ":"]) {
			const atWordStart = fuzzyScore("b", `a${sep}b`);
			const midWord = fuzzyScore("b", "ab");
			expect(atWordStart!, `separator ${JSON.stringify(sep)}`).toBeGreaterThan(midWord!);
		}
	});

	it("finds the query as a run even when its letters also occur earlier", () => {
		expect(fuzzyScore("db", "prod-db postgres")!).toBeGreaterThan(fuzzyScore("db", "build-box ci")!);
	});

	it("prefers a word-start match over a mid-word run of the same letters", () => {
		expect(fuzzyScore("bar", "foo bar")!).toBeGreaterThan(fuzzyScore("bar", "foobar")!);
	});

	it("prefers the shorter text among equal matches", () => {
		expect(fuzzyScore("a", "ab")!).toBeGreaterThan(fuzzyScore("a", "abcdef")!);
	});

	it("ranks a match at the very start above the same letter later on", () => {
		expect(fuzzyScore("f", "foo")!).toBeGreaterThan(fuzzyScore("o", "foo")!);
	});
});

describe("fuzzyFilter", () => {
	const text = (s: string) => s;

	it("keeps only matching items", () => {
		expect(fuzzyFilter(["users", "audit", "roles"], "rls", text)).toEqual(["roles"]);
	});

	it("returns nothing when no item matches", () => {
		expect(fuzzyFilter(["users", "audit"], "zzz", text)).toEqual([]);
	});

	it("returns every item in input order for an empty query", () => {
		expect(fuzzyFilter(["c", "a", "b"], "", text)).toEqual(["c", "a", "b"]);
	});

	it("orders the best match first", () => {
		expect(fuzzyFilter(["audit_user_roles", "users"], "usr", text)).toEqual(["users", "audit_user_roles"]);
	});

	it("keeps input order for items with equal scores", () => {
		const items = [
			{ id: "first", name: "xyz" },
			{ id: "second", name: "xyz" },
			{ id: "third", name: "xyz" },
		];
		expect(fuzzyFilter(items, "xyz", (i) => i.name).map((i) => i.id)).toEqual(["first", "second", "third"]);
	});

	it("reads the text through the accessor and returns the original items", () => {
		const a = { id: 1, label: "Open settings" };
		const b = { id: 2, label: "Close tab" };
		const out = fuzzyFilter([a, b], "clt", (i) => i.label);
		expect(out).toHaveLength(1);
		expect(out[0]).toBe(b);
	});

	it("does not mutate the input array", () => {
		const items = ["audit_user_roles", "users", "zzz"];
		const copy = [...items];
		fuzzyFilter(items, "usr", text);
		expect(items).toEqual(copy);
	});
});
