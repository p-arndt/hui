import { describe, expect, it } from "vitest";
import { createSpringSubtle } from "./spring-subtle";
import { BoughBird, type BirdNews } from "./spring-subtle-bird";
import { Visitor, type Seat } from "./spring-subtle-butterfly";
import { BOUQUET, Bough, Stalk } from "./spring-subtle-flowers";
import { STEP, type Point, type Stage } from "./stage";

const CORNER = { w: 278, h: 174, calm: false };
function newStage(size: Partial<Stage> = CORNER): Stage {
	return { w: 278, h: 174, calm: false, dark: true, t: 0, pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false }, ...size };
}
const repeat = (seconds: number, step: () => void) => {
	for (let i = 0; i < seconds / STEP; i++) step();
};
const quiet: BirdNews = { note() {}, snore() {}, peck() {}, kick() {} };
const nowhere: Point = { x: 0, y: 0 };

/** Everything on the stage that answers to a press. */
function reactive(scene: ReturnType<typeof createSpringSubtle>, stage: Stage): Point[] {
	const found: Point[] = [];
	for (let x = 0; x < stage.w; x += 3) for (let y = 0; y < stage.h; y += 3) if (scene.hover?.({ x, y })) found.push({ x, y });
	return found;
}

describe("the bouquet", () => {
	it("closes a clicked flower and opens it again in its next colour", () => {
		const flower = new Stalk("poppy", { ...BOUQUET[0], from: 0 });
		repeat(3, () => flower.step(STEP, 0, null));
		const before = flower.dyes;
		flower.change();
		let narrowest = 1;
		let turns = 0;
		repeat(3, () => {
			if (flower.step(STEP, 0, null)) turns++;
			narrowest = Math.min(narrowest, flower.open.x);
		});
		expect(turns).toBe(1);
		expect(narrowest).toBeLessThan(0.3);
		expect(flower.dyes).not.toBe(before);
		expect(flower.open.x).toBeCloseTo(1, 1);
		expect(flower.busy).toBe(false);
	});

	it("rings every bell once, one after the other", () => {
		const bough = new Bough();
		repeat(2, () => bough.step(STEP, 0, 0, () => {}));
		bough.ring();
		const rung: Point[] = [];
		repeat(2, () => bough.step(STEP, 0, 0, (p) => rung.push(p)));
		expect(rung).toHaveLength(3);
		expect(rung[0].x).toBeGreaterThan(rung[1].x);
		expect(rung[1].x).toBeGreaterThan(rung[2].x);
	});

	it("bends under the bird, and more when the bird sleeps", () => {
		const bird = new BoughBird(quiet);
		expect(bird.weight).toBe(0);
		repeat(2, () => bird.step(STEP, nowhere, nowhere));
		const awake = bird.weight;
		expect(awake).toBeGreaterThan(0);
		bird.doze();
		repeat(4, () => bird.step(STEP, nowhere, nowhere));
		expect(bird.asleep).toBe(true);
		expect(bird.weight).toBeGreaterThan(awake);
		repeat(4, () => bird.step(STEP, nowhere, nowhere));
		expect(bird.asleep).toBe(false);
	});

	it("brings the butterfly back to its bloom after a click", () => {
		const seat: Seat = { perch: { x: 40, y: -40 }, inviting: true, push() {} };
		const butterfly = new Visitor([seat], 0);
		const on = { x: 40, y: -46 };
		repeat(3, () => butterfly.step(STEP, -100));
		expect(butterfly.hit(on)).toBe(true);
		butterfly.press();
		repeat(1, () => butterfly.step(STEP, -100));
		expect(butterfly.hit(on)).toBe(false);
		repeat(1.5, () => butterfly.step(STEP, -100));
		expect(butterfly.hit(on)).toBe(true);
	});
});

describe("the vignette", () => {
	it("keeps its air at the sides and its height, in the corner and in any sidebar", () => {
		const sizes = [CORNER, ...[180, 264, 400].map((w) => ({ w, h: 600, calm: true }))];
		for (const size of sizes) {
			const stage = newStage(size);
			const scene = createSpringSubtle(stage);
			repeat(4, () => {
				stage.t += STEP;
				scene.step(STEP);
			});
			const all = reactive(scene, stage);
			expect(all.length).toBeGreaterThan(50);
			expect(Math.min(...all.map((p) => p.x))).toBeGreaterThanOrEqual(8);
			expect(Math.max(...all.map((p) => p.x))).toBeLessThanOrEqual(stage.w - 8);
			expect(stage.h - Math.min(...all.map((p) => p.y))).toBeLessThanOrEqual(75);
		}
	});

	it("comes to rest: nothing keeps it at full speed while nobody plays", () => {
		const stage = newStage();
		const scene = createSpringSubtle(stage);
		let busy = 0;
		repeat(120, () => {
			stage.t += STEP;
			scene.step(STEP);
			if (scene.busy?.()) busy += STEP;
		});
		expect(busy).toBeLessThan(30);
	});

	it("leaves the empty air to the app", () => {
		const scene = createSpringSubtle(newStage());
		expect(scene.press?.({ x: 40, y: 40 })).toBeUndefined();
		expect(scene.press?.({ x: 100, y: 172 })).toBeUndefined();
	});
});
