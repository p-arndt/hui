import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSubtleAutumn } from "./autumn-subtle";
import { seeded } from "./autumn-world";
import { STEP, type Point, type Stage } from "./stage";

beforeEach(() => void vi.spyOn(Math, "random").mockImplementation(seeded(3)));
afterEach(() => vi.restoreAllMocks());

/** The group's right end is 11 units off the edge; figures are found from there. */
function play(w = 278, h = 174, calm = false) {
	const stage: Stage = { w, h, calm, dark: true, pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false }, t: 0 };
	const parts = createSubtleAutumn(stage);
	const run = (seconds: number) => {
		for (let i = 0; i < seconds / STEP; i++) {
			stage.t += STEP;
			parts.scene.step(STEP);
		}
	};
	const at = (x: number, y: number): Point => ({ x: w - 11 + x, y: h + y });
	return { ...parts, stage, run, at };
}

describe("the autumn vignette", () => {
	it("lets the hedgehog curl up and sit up again", () => {
		const { scene, hedgehog, run, at } = play();
		run(2);
		expect(scene.press?.(at(hedgehog.x, -30))).toBe(true);
		run(0.5);
		expect(hedgehog.curled).toBe(true);
		run(5);
		expect(hedgehog.curled).toBe(false);
		expect(hedgehog.act).toBe("sit");
		expect(scene.busy?.()).toBe(false);
	});

	it("lights the lantern with one click and puts it out with the next", () => {
		const { scene, lantern, run, at } = play();
		run(2);
		scene.press?.(at(lantern.x + 10, -25));
		expect(lantern.lit).toBe(true);
		run(1);
		scene.press?.(at(lantern.x + 10, -25));
		expect(lantern.lit).toBe(false);
	});

	it("comes back to rest after a sneeze", () => {
		const { hedgehog, run } = play();
		run(2);
		hedgehog.moment(0);
		expect(hedgehog.act).toBe("sneeze");
		run(9);
		expect(hedgehog.act).toBe("sit");
	});

	it("fits the narrow sidebar and has a cursor for every figure", () => {
		for (const w of [180, 264, 400]) {
			const { scene, run } = play(w, 600, true);
			run(2);
			const cursors: number[] = [];
			for (let x = 0; x < w; x++) if (scene.hover?.({ x, y: 590 })) cursors.push(x);
			expect(cursors[0]).toBeGreaterThanOrEqual(5);
			expect(cursors[cursors.length - 1]).toBeLessThanOrEqual(w - 8);
		}
	});

	it("leaves the empty space to the app", () => {
		const { scene, run, at } = play();
		run(2);
		expect(scene.press?.(at(-88, -120))).toBeUndefined();
		expect(scene.hover?.(at(-88, -120))).toBeNull();
	});
});
