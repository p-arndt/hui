import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seeded } from "$lib/backdrop-art";
import { STEP, type Drag, type Point, type Stage } from "./stage";
import { Summer, placesFor } from "./summer";
import { outline } from "./summer-rocket";
import { LEVEL, Shore } from "./summer-shore";

// Waves, gulls and dolphins come at random, and now and then one tosses about what a test watches.
beforeEach(() => void vi.spyOn(Math, "random").mockImplementation(seeded(7)));
afterEach(() => vi.restoreAllMocks());

const WIDE = { w: 580, h: 410, calm: false };

function stageOf(size: { w: number; h: number; calm: boolean } = WIDE, dark = true): Stage {
	return { ...size, dark, t: 0, pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false } };
}
function run(stage: Stage, scene: Summer, seconds: number): void {
	for (let i = 0; i < seconds / STEP; i++) {
		stage.t += STEP;
		scene.step(STEP);
	}
}
/** Moves the pointer in a straight line and tells the drag, as the host does. */
function drag(stage: Stage, scene: Summer, d: Drag, to: Point, seconds: number): void {
	const p = stage.pointer;
	const from = { x: p.x, y: p.y };
	p.vx = (to.x - from.x) / seconds;
	p.vy = (to.y - from.y) / seconds;
	const steps = Math.round(seconds / STEP);
	for (let i = 1; i <= steps; i++) {
		p.x = from.x + ((to.x - from.x) * i) / steps;
		p.y = from.y + ((to.y - from.y) * i) / steps;
		d.move?.({ x: p.x, y: p.y });
		run(stage, scene, STEP);
	}
}
function press(stage: Stage, scene: Summer, at: Point): Drag {
	Object.assign(stage.pointer, at, { vx: 0, vy: 0, inside: true, down: true });
	const hit = scene.press(at);
	expect(hit).toBeTruthy();
	return hit === true ? {} : (hit as Drag);
}
/** Stage coordinates of something in the scene's world. */
const onStage = (stage: Stage, scene: Summer, p: Point): Point => ({ x: p.x * scene.world.scale, y: stage.h + p.y * scene.world.scale });

describe("shore", () => {
	it("comes to rest at sea level after a splash", () => {
		const shore = new Shore(600);
		shore.splash(450, 400, 15);
		for (let i = 0; i < 30; i++) shore.step(STEP, 0);
		expect(shore.energy).toBeGreaterThan(0.5);
		for (let i = 0; i < 60 * 40; i++) shore.step(STEP, 0);
		expect(shore.surface(450)).toBeCloseTo(LEVEL, 0);
		expect(shore.energy).toBeLessThan(0.3);
	});

	it("runs up the beach with a big wave, leaves it wet and lets it dry", () => {
		const shore = new Shore(600);
		const x = shore.edge - 14;
		expect(shore.wet[shore.column(x)]).toBe(0);
		for (let i = 0; i < 60 * 8; i++) shore.step(STEP, i < 90 ? 14 : 0);
		expect(shore.wet[shore.column(x)]).toBeGreaterThan(0);
		for (let i = 0; i < 60 * 40; i++) shore.step(STEP, 0);
		expect(shore.wet[shore.column(x)]).toBe(0);
	});

	it("moves sand instead of making it, and lets steep heaps slide", () => {
		const shore = new Shore(600);
		const total = () => shore.sand.reduce((s, v) => s + v, 0);
		const before = total();
		const dug = shore.dig(100, -shore.ground(100) + 6, 12, 8);
		expect(dug).toBeGreaterThan(20);
		shore.heap(150, dug, 4);
		expect(total()).toBeCloseTo(before, 0);
		const peak = shore.ground(150);
		for (let i = 0; i < 120; i++) shore.step(STEP, 0);
		expect(shore.ground(150)).toBeLessThan(peak);
	});
});

describe("summer scene", () => {
	it("builds a castle under a resting hand and loses it to the sea", () => {
		const stage = stageOf();
		const scene = new Summer(stage);
		run(stage, scene, 3);
		scene.castles.length = 0;
		const x = scene.world.shore.edge - 45;
		const held = press(stage, scene, onStage(stage, scene, { x, y: scene.world.groundY(x) + 8 }));
		run(stage, scene, 3);
		held.end?.(stage.pointer, { x: 0, y: 0 });
		stage.pointer.inside = false;
		const castle = scene.castles[0];
		expect(castle.complete).toBe(true);
		for (let i = 0; i < 60 * 5; i++) {
			scene.world.shore.depth.forEach((_, c, depth) => (depth[c] = Math.max(depth[c], LEVEL + 22 - scene.world.shore.sand[c])));
			run(stage, scene, STEP);
		}
		expect(scene.castles).not.toContain(castle);
	});

	it("lets the ball float when it is thrown into the sea", () => {
		const stage = stageOf();
		const scene = new Summer(stage);
		run(stage, scene, 3);
		const { ball, world } = scene;
		const held = press(stage, scene, onStage(stage, scene, ball));
		drag(stage, scene, held, { x: 420, y: 250 }, 0.4);
		held.end?.(stage.pointer, { x: 120, y: -200 });
		stage.pointer.inside = false;
		run(stage, scene, 6);
		expect(ball.sunk).toBeGreaterThan(0.05);
		expect(ball.sunk).toBeLessThan(0.6);
		expect(ball.x).toBeGreaterThan(world.shore.edge);
	});

	it("has a crab that holds on until it is shaken off", () => {
		const stage = stageOf();
		const scene = new Summer(stage);
		run(stage, scene, 3);
		const { crab } = scene;
		const held = press(stage, scene, onStage(stage, scene, crab));
		drag(stage, scene, held, { x: 300, y: 250 }, 0.6);
		held.end?.(stage.pointer, { x: 0, y: 0 });
		stage.pointer.down = false;
		Object.assign(stage.pointer, { vx: 0, vy: 0 });
		run(stage, scene, 2);
		expect(crab.mood).toBe("cling");
		for (let i = 0; i < 12; i++) drag(stage, scene, {}, { x: i % 2 ? 230 : 370, y: 250 }, 0.12);
		expect(crab.mood).not.toBe("cling");
	});

	it("shows somebody shy when the sea is left alone", () => {
		const stage = stageOf();
		const scene = new Summer(stage);
		let seen = false;
		for (let s = 0; s < 150 && !seen; s++) {
			run(stage, scene, 1);
			seen = scene.monster.visible;
		}
		expect(seen).toBe(true);
	});

	it("fits every width in both modes and keeps castles when it changes", () => {
		const stage = stageOf();
		const scene = new Summer(stage);
		run(stage, scene, 3);
		const castles = scene.castles.length;
		for (const [w, h, calm] of [[120, 600, true], [264, 620, true], [1600, 900, false], [120, 300, false], [400, 600, true], [580, 410, false]] as const) {
			Object.assign(stage, { w, h, calm });
			scene.resize();
			const { world } = scene;
			run(stage, scene, 1);
			for (const t of [scene.crab, ...world.things]) {
				expect(t.x).toBeGreaterThanOrEqual(0);
				expect(t.x).toBeLessThanOrEqual(world.w);
			}
			const places = Object.values(placesFor(world.shore.edge));
			expect(Math.max(...places)).toBeLessThan(1);
		}
		expect(scene.castles.length).toBe(castles);
	});

	it("survives ten minutes of wild play in both themes", () => {
		for (const dark of [true, false]) {
			const stage = stageOf(WIDE, dark);
			const scene = new Summer(stage);
			const { world } = scene;
			for (let i = 0; i < 400; i++) {
				const at = { x: Math.random() * stage.w, y: stage.h - Math.random() * 110 };
				Object.assign(stage.pointer, at, { inside: true });
				scene.hover(at);
				const hit = scene.press(at);
				const to = { x: Math.random() * stage.w, y: stage.h - Math.random() * 300 };
				const d = hit && hit !== true ? hit : {};
				drag(stage, scene, d, to, 0.2 + Math.random() * 0.8);
				d.end?.(to, { x: stage.pointer.vx, y: stage.pointer.vy });
				run(stage, scene, Math.random() * 1.8);
			}
			expect(world.shore.sand.every(Number.isFinite)).toBe(true);
			expect(world.shore.depth.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
			for (const t of [scene.crab, scene.bottle, ...world.things]) expect(Number.isFinite(t.x + t.y + t.angle)).toBe(true);
			expect(world.things.length).toBeLessThanOrEqual(10);
			expect(scene.castles.length).toBeLessThanOrEqual(5);
			expect(world.drops.list.length).toBeLessThanOrEqual(200);
		}
	});
});

describe("fireworks", () => {
	it("knows its pictures", () => {
		for (const shape of ["peony", "ring", "heart", "willow", "hui"] as const) {
			const points = outline(shape);
			expect(points.length).toBeGreaterThan(20);
			expect(points.every((p) => Math.hypot(p.x, p.y) < 1.5)).toBe(true);
		}
	});
});
