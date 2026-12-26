import { describe, expect, it } from "vitest";
import { STEP, type Drag, type Point, type Stage } from "./stage";
import { createWinterSubtle, type WinterSubtle } from "./winter-subtle";
import { MOUND, moundAt } from "./winter-subtle-props";

function build(w = 278, h = 174, calm = false) {
	const stage: Stage = { w, h, calm, dark: true, pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false }, t: 0 };
	const scene = createWinterSubtle(stage);
	const run = (seconds: number, each?: () => void) => {
		for (let i = 0; i < seconds / STEP; i++) {
			stage.t += STEP;
			scene.step(STEP);
			each?.();
		}
	};
	return { stage, scene, run };
}

/** Finds a place on the stage where a press reaches who, by asking the scene everywhere. */
function find(scene: WinterSubtle, stage: Stage, cursor: string, near: (p: Point) => boolean): Point {
	for (let y = 0; y < stage.h; y += 2) {
		for (let x = 0; x < stage.w; x += 2) if (near({ x, y }) && scene.hover({ x, y }) === cursor) return { x, y };
	}
	throw new Error("nothing there");
}

describe("the quiet winter corner", () => {
	it("is complete after four seconds: hat on, robin on his arm, nothing going on", () => {
		const { scene, run } = build();
		run(4);
		expect(scene.robin.perch).toBe("arm");
		expect(scene.snowman.hatOff).toBe(false);
		expect(scene.snowman.act).toBeNull();
		expect(scene.busy()).toBe(false);
	});

	it.each([
		[278, 174, false],
		[180, 600, true],
		[264, 600, true],
		[400, 600, true],
		[120, 600, true],
	])("stands clear of the sides at %i x %i (calm %s)", (w, h, calm) => {
		const { scene, stage, run } = build(w, h, calm);
		run(4);
		for (let y = 0; y < h; y += 3) {
			for (const x of [0, 3, 6, w - 6, w - 3, w - 1]) expect(scene.hover({ x, y })).toBeNull();
			if (y < h - 78) for (let x = 0; x < w; x += 4) expect(scene.hover({ x, y })).toBeNull();
		}
		expect(find(scene, stage, "pointer", () => true)).toBeDefined();
	});

	it("tapers its mound to nothing", () => {
		expect(moundAt(MOUND.left)).toBe(0);
		expect(moundAt(MOUND.right)).toBe(0);
		expect(moundAt(MOUND.left + 3)).toBeLessThan(1);
		expect(moundAt(0)).toBeGreaterThan(6);
	});

	it("tips the hat on a click, and the bird comes back to his arm", () => {
		const { scene, stage, run } = build();
		run(4);
		const middle = find(scene, stage, "pointer", (p) => p.y > stage.h - 30 && p.y < stage.h - 14 && p.x > stage.w - 70);
		expect(scene.press(middle)).toBe(true);
		expect(scene.snowman.act?.kind).toBe("tip");
		expect(scene.busy()).toBe(true);
		run(3.2);
		expect(scene.snowman.act).toBeNull();
		expect(scene.robin.perch).toBe("arm");
	});

	it("puts a dragged hat back on by itself", () => {
		const { scene, stage, run } = build();
		run(4);
		const top = find(scene, stage, "grab", (p) => p.y < stage.h - 58);
		const drag = scene.press({ x: top.x, y: top.y + 6 }) as Drag;
		drag.move?.({ x: top.x - 60, y: top.y - 10 });
		run(0.4);
		expect(scene.snowman.hatOff).toBe(true);
		drag.end?.({ x: top.x - 60, y: top.y - 10 }, { x: 0, y: 0 });
		run(1);
		expect(scene.snowman.hatOff).toBe(false);
	});

	it("goes on for ten minutes with small moments and long rests in between", () => {
		const { scene, run } = build();
		let moments = 0;
		let busy = 0;
		let steps = 0;
		let acting = false;
		run(600, () => {
			steps++;
			if (scene.busy()) busy++;
			if (scene.snowman.act && !acting) moments++;
			acting = !!scene.snowman.act;
		});
		expect(moments).toBeGreaterThan(10);
		expect(moments).toBeLessThan(60);
		expect(busy / steps).toBeLessThan(0.3);
	});

	it("survives a change of stage in the middle of things", () => {
		const { scene, stage, run } = build();
		run(4);
		scene.play("sneeze");
		run(1);
		Object.assign(stage, { w: 200, h: 640, calm: true });
		scene.resize();
		run(6);
		expect(scene.snowman.hatOff).toBe(false);
		expect(scene.hover({ x: 100, y: 100 })).toBeNull();
	});
});
