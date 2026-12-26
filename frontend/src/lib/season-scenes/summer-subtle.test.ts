import { describe, expect, it } from "vitest";
import { STEP, type Point, type Stage } from "./stage";
import { SummerSubtle } from "./summer-subtle";
import { HEAP, sand } from "./summer-subtle-props";

const CORNER = { w: 278, h: 174, calm: false };

function setUp(dark = false, size = CORNER): { stage: Stage; scene: SummerSubtle; run(seconds: number): void } {
	const stage: Stage = { ...size, dark, t: 0, pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false } };
	const scene = new SummerSubtle(stage);
	const run = (seconds: number) => {
		for (let i = 0; i < seconds / STEP; i++) {
			stage.t += STEP;
			scene.step(STEP);
		}
	};
	return { stage, scene, run };
}
/** Finds a spot that belongs to a figure by looking for it as a pointer would. */
function somewhere(stage: Stage, wanted: (p: Point) => boolean): Point {
	for (let y = stage.h - 1; y > 0; y -= 2) for (let x = 1; x < stage.w; x += 2) if (wanted({ x, y })) return { x, y };
	throw new Error("nothing there");
}

describe("subtle summer", () => {
	it("has settled after four seconds and leaves the first moments to come", () => {
		const { scene, run } = setUp();
		run(4);
		expect(scene.busy()).toBe(false);
		expect(scene.crab.act).toBe("rest");
	});

	it("keeps its air at the sides in every size", () => {
		for (const [w, calm] of [[278, false], [180, true], [400, true]] as const) {
			const { stage, scene } = setUp(true, { w, h: calm ? 600 : 174, calm });
			for (const [x, y] of [[4, 8], [w - 4, 8], [w - 4, 40]]) expect(scene.hover({ x, y: stage.h - y })).toBeNull();
			const lantern = somewhere(stage, (p) => scene.hover(p) !== null);
			expect(lantern.x).toBeGreaterThanOrEqual(7);
		}
	});

	it("plays every moment by itself and always comes back to rest at home", () => {
		const { scene, run } = setUp();
		run(2);
		const home = scene.crab.x;
		const seen = new Set<string>();
		for (let s = 0; s < 400; s++) {
			run(1);
			seen.add(scene.crab.act);
		}
		for (const act of ["doze", "stroll", "lick"]) expect(seen).toContain(act);
		for (let s = 0; s < 10 && !scene.crab.resting; s++) run(1);
		expect(scene.crab.x).toBe(home);
		expect(scene.crab.behind).toBe(false);
	});

	it("answers a click on the crab and settles again", () => {
		const { stage, scene, run } = setUp();
		run(3);
		const at = somewhere(stage, (p) => {
			scene.press(p);
			return scene.crab.act === "greet";
		});
		expect(scene.hover(at)).toBe("pointer");
		expect(scene.busy()).toBe(true);
		run(3);
		expect(scene.crab.act).toBe("rest");
	});

	it("lets the heap run out to nothing at both ends", () => {
		expect(sand(HEAP.left)).toBe(0);
		expect(sand(HEAP.right)).toBe(0);
		expect(sand(HEAP.left + 6)).toBeLessThan(1.5);
		expect(sand(0)).toBeGreaterThan(10);
	});
});
