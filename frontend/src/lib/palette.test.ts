import { describe, expect, it } from "vitest";
import { groupByKind } from "./palette";

type Item = { kind: string; id: string };

const ids = (items: Item[]) => items.map((i) => i.id);

describe("groupByKind", () => {
	it("returns an empty list for no items", () => {
		expect(groupByKind([])).toEqual([]);
	});

	it("pulls items of one kind together, kinds in the order of their first item", () => {
		const items: Item[] = [
			{ kind: "file", id: "f1" },
			{ kind: "cmd", id: "c1" },
			{ kind: "file", id: "f2" },
			{ kind: "host", id: "h1" },
			{ kind: "cmd", id: "c2" },
		];
		expect(ids(groupByKind(items))).toEqual(["f1", "f2", "c1", "c2", "h1"]);
	});

	it("keeps each item's order within its kind", () => {
		const items: Item[] = [
			{ kind: "a", id: "a3" },
			{ kind: "a", id: "a1" },
			{ kind: "a", id: "a2" },
		];
		expect(ids(groupByKind(items))).toEqual(["a3", "a1", "a2"]);
	});

	it("lets the best match (first item) lead its group, and its group come first", () => {
		const ranked: Item[] = [
			{ kind: "cmd", id: "best" },
			{ kind: "file", id: "x" },
			{ kind: "cmd", id: "second" },
			{ kind: "file", id: "y" },
		];
		const out = ids(groupByKind(ranked));
		expect(out[0]).toBe("best");
		expect(out).toEqual(["best", "second", "x", "y"]);
	});

	it("keeps every item exactly once and the same object references", () => {
		const items: Item[] = [
			{ kind: "b", id: "1" },
			{ kind: "a", id: "2" },
			{ kind: "b", id: "3" },
		];
		const out = groupByKind(items);
		expect(out).toHaveLength(items.length);
		for (const item of items) {
			expect(out.filter((o) => o === item)).toHaveLength(1);
		}
	});

	it("leaves a list with one kind in its original order", () => {
		const items: Item[] = [
			{ kind: "k", id: "1" },
			{ kind: "k", id: "2" },
		];
		expect(groupByKind(items)).toEqual(items);
	});

	it("does not mutate the input array", () => {
		const items: Item[] = [
			{ kind: "b", id: "1" },
			{ kind: "a", id: "2" },
			{ kind: "b", id: "3" },
		];
		const before = [...items];
		groupByKind(items);
		expect(items).toEqual(before);
	});

	it("treats kind names as plain strings, even ones that look like object keys", () => {
		const items: Item[] = [
			{ kind: "constructor", id: "1" },
			{ kind: "__proto__", id: "2" },
			{ kind: "constructor", id: "3" },
		];
		expect(ids(groupByKind(items))).toEqual(["1", "3", "2"]);
	});
});
