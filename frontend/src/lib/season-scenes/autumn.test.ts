import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutumnWorld } from "./autumn";
import { isGhostSeason } from "./autumn-pumpkins";
import { seeded, type World } from "./autumn-world";
import type { Point, Scene, Stage } from "./stage";
import { STEP } from "./stage";

beforeEach(() => void vi.spyOn(Math, "random").mockImplementation(seeded(1)));
afterEach(() => vi.restoreAllMocks());

function play(w = 578, calm = false) {
	const stage: Stage = { w, h: 412, calm, dark: true, pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false }, t: 0 };
	const { world, scene } = createAutumnWorld(stage);
	const run = (seconds: number) => {
		for (let i = 0; i < seconds / STEP; i++) {
			stage.t += STEP;
			scene.step(STEP);
		}
	};
	return { stage, world, scene, run };
}
/** Runs until something is true; fails when that takes too long. */
function until(run: (s: number) => void, seconds: number, done: () => boolean): void {
	for (let s = 0; s < seconds && !done(); s += 0.1) run(0.1);
	expect(done()).toBe(true);
}
function click(scene: Scene, p: Point): void {
	const taken = scene.press?.(p);
	expect(taken).toBeTruthy();
	if (typeof taken === "object") taken.end?.(p, { x: 0, y: 0 });
}
const steepest = (world: World, w: number): number => {
	let most = 0;
	for (let x = 7; x < w - 5; x += 5) most = Math.max(most, Math.abs(world.leaves.heightAt(x) - world.leaves.heightAt(x - 5)));
	return most;
};

describe("leaves", () => {
	it("come to rest in slopes within the first four seconds", () => {
		const { world, run } = play();
		run(4);
		expect(world.leaves.flying.length).toBeLessThan(6);
		expect(steepest(world, 578)).toBeLessThan(6);
	});

	it("fly up when the pointer sweeps past, and none is lost", () => {
		const { world, stage, run } = play();
		run(4);
		const total = world.leaves.total;
		Object.assign(stage.pointer, { inside: true, x: world.layout.heaps[0].x, y: world.ground - 8, vx: 1200 });
		run(0.1);
		expect(world.leaves.flying.length).toBeGreaterThan(20);
		stage.pointer.inside = false;
		run(9);
		// A few are always in the air: the animals wade through them.
		expect(world.leaves.flying.length).toBeLessThan(20);
		// The tree may have let go of a few more in the meantime.
		expect(world.leaves.total).toBeGreaterThanOrEqual(total);
		expect(world.leaves.total).toBeLessThan(total + 8);
	});

	it("can be raked into a heap the fox dives into", () => {
		const { world, scene, run } = play();
		run(4);
		const { x } = world.layout.heaps[0];
		for (const side of [-1, 1, -1, 1]) {
			const drag = world.leaves.press({ x: x + side * 48, y: world.ground - 1 });
			for (let d = 48; d >= 3; d -= 1.5) {
				drag?.move?.({ x: x + side * d, y: world.ground - 1 });
				run(STEP);
			}
			drag?.end?.({ x, y: world.ground - 1 }, { x: 0, y: 0 });
		}
		until(run, 12, () => world.fox.mood === "buried");
		click(scene, { x: world.fox.x, y: world.ground - 22 });
		expect(world.fox.mood).toBe("out");
		until(run, 12, () => world.fox.mood === "away");
	});
});

describe("pumpkins", () => {
	it("get a face click by click, burst when thrown hard, and grow again", () => {
		const { world, scene, run } = play();
		run(3);
		const first = world.pumpkins.list.find((p) => p.slot === 0)!;
		for (let i = 1; i <= 4; i++) {
			click(scene, first);
			expect(first.cuts.length).toBe(i);
		}
		expect(first.lit).toBe(true);
		first.y = 60;
		first.vy = 700;
		run(1);
		expect(world.pumpkins.list).not.toContain(first);
		expect(world.loose.items.some((i) => i.kind === "chunk")).toBe(true);
		until(run, 12, () => world.pumpkins.list.some((p) => p.slot === 0 && p.grown === 1));
	});

	it("let the ghost out when somebody keeps knocking", () => {
		const { world, scene, run } = play();
		run(3);
		const lantern = world.pumpkins.list.find((p) => p.slot === 0)!;
		for (let i = 0; i < 7; i++) {
			click(scene, lantern);
			run(0.6);
		}
		expect(world.ghost.visible).toBe(true);
		until(run, 40, () => !world.ghost.visible);
	});

	it("are haunted around Halloween only", () => {
		expect(isGhostSeason(new Date(2026, 9, 31))).toBe(true);
		expect(isGhostSeason(new Date(2026, 9, 21))).toBe(false);
		expect(isGhostSeason(new Date(2026, 10, 1))).toBe(false);
	});
});

describe("animals", () => {
	it("the hedgehog curls up when touched and walks on afterwards", () => {
		const { world, scene, run } = play();
		run(3);
		const { body } = world.hedgehog;
		const drag = scene.press?.({ x: body.x, y: body.y });
		expect(world.hedgehog.curled).toBe(true);
		if (typeof drag === "object") drag.end?.({ x: body.x + 30, y: body.y }, { x: 500, y: -300 });
		until(run, 15, () => !world.hedgehog.curled);
		until(run, 10, () => world.hedgehog.mood === "stroll" || world.hedgehog.mood === "sniff");
		expect(body.y).toBeCloseTo(world.ground - body.r, 0);
	});

	it("the hedgehog finds an apple and eats it up", () => {
		const { world, run } = play();
		run(3);
		const apple = world.loose.add("apple", world.hedgehog.body.x - 90, world.ground - 6);
		until(run, 15, () => !world.loose.items.includes(apple));
	});

	it("the squirrel fetches a nut and buries it", () => {
		const { world, run } = play();
		run(3);
		world.loose.add("acorn", 200, world.ground - 5);
		until(run, 25, () => world.squirrel.sprouts.length === 1);
		until(run, 25, () => world.squirrel.mood === "home");
	});
});

describe("the stage", () => {
	it("keeps everything inside and what was made when it changes size", () => {
		const { world, scene, stage, run } = play();
		run(3);
		const carved = world.pumpkins.list.find((p) => p.slot === 2)!;
		click(scene, carved);
		for (const [w, calm] of [
			[264, true],
			[120, true],
			[1600, false],
			[200, false],
			[578, false],
		] as const) {
			Object.assign(stage, { w, calm, h: calm ? 600 : 412 });
			scene.resize?.();
			run(2);
			expect(world.pumpkins.list).toContain(carved);
			for (const thing of [...world.leaves.lying, ...world.pumpkins.list, ...world.loose.items, world.hedgehog.body]) {
				expect(thing.x).toBeGreaterThanOrEqual(0);
				expect(thing.x).toBeLessThanOrEqual(w);
				expect(thing.y).toBeLessThanOrEqual(world.ground + 1);
			}
			expect(steepest(world, w)).toBeLessThan(25);
		}
	});

	it("leaves a press on the empty air to the app", () => {
		const { scene, run } = play();
		run(3);
		expect(scene.press?.({ x: 290, y: 150 })).toBeUndefined();
		expect(scene.hover?.({ x: 290, y: 150 })).toBeNull();
	});
});
