import { beforeEach, describe, expect, it } from "vitest";
import { createSpring, layout } from "./spring";
import { bloomRise, SPECIES } from "./spring-blooms";
import { Egg } from "./spring-egg";
import type { Flower } from "./spring-flower";
import { Garden } from "./spring-garden";
import { Water } from "./spring-water";
import { Effects, Wind, groundAt, type World } from "./spring-world";
import { STEP, type Drag, type Point, type Stage } from "./stage";

function newStage(w = 580, calm = false): Stage {
	return { w, h: calm ? 600 : 410, calm, dark: true, t: 0, pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false } };
}

describe("the garden", () => {
	let stage: Stage;
	let garden: Garden;
	let world: World;

	beforeEach(() => {
		stage = newStage();
		world = {
			stage,
			fx: new Effects(),
			wind: new Wind(stage),
			eaters: [],
			size: 1,
			get garden() {
				return garden;
			},
			get water() {
				return water;
			},
			ground: (x) => groundAt(stage, x),
			brush() {},
			startle() {},
			wormAt: () => null,
			handFree: () => false,
		};
		garden = new Garden(world);
		const water = new Water(world);
	});

	const run = (seconds: number) => {
		for (let i = 0; i < seconds / STEP; i++) {
			stage.t += STEP;
			garden.step(STEP);
		}
	};
	const grown = (x: number, species: Flower["gene"]["species"] = "tulip"): Flower => {
		const f = garden.plant(x, species);
		run(3);
		return f;
	};
	const pull = (f: Flower, to: Point): Drag => {
		const drag = f.press({ ...f.tip });
		drag.move?.(to);
		run(0.3);
		return drag;
	};

	it("grows a flower where a seed falls, open and within the headroom, whatever the species", () => {
		SPECIES.forEach((s, i) => garden.sow({ x: 30 + i * 45, y: 350 }, s));
		run(4);
		expect(garden.flowers.map((f) => f.gene.species).sort()).toEqual([...SPECIES].sort());
		for (const f of garden.flowers) {
			expect(f.open.x).toBeCloseTo(1, 1);
			expect(stage.h - f.tip.y + bloomRise(f.gene)).toBeLessThan(97);
		}
	});

	it("lets a gently pulled flower spring back", () => {
		const f = grown(300);
		const before = { ...f.tip };
		const drag = pull(f, { x: before.x + 8, y: before.y - 6 });
		expect(f.tip.y).toBeLessThan(before.y - 1);
		drag.end?.(before, { x: 0, y: 0 });
		run(3);
		expect(f.rooted).toBe(true);
		expect(f.tip.y).toBeCloseTo(before.y, 0);
	});

	it("tears a flower off that is pulled hard, and lets it take root where it is dropped", () => {
		const f = grown(200);
		const drag = pull(f, { x: 330, y: 200 });
		expect(f.state).toBe("held");
		drag.end?.({ x: 330, y: 200 }, { x: 0, y: 0 });
		run(3);
		expect(f.rooted).toBe(true);
		expect(f.x).toBeGreaterThan(290);
	});

	it("makes room for new flowers by wilting the oldest", () => {
		const oldest = garden.plant(50);
		for (let i = 0; i < garden.room; i++) garden.plant(60 + i * 7);
		expect(oldest.state).toBe("wilting");
		run(5);
		expect(garden.flowers).not.toContain(oldest);
		expect(garden.flowers).toHaveLength(garden.room);
	});

	it("keeps what was planted through a narrow window", () => {
		for (let i = 0; i < 50; i++) garden.plant(10 + i * 11);
		const all = [...garden.flowers];
		stage.w = 200;
		garden.resize(200 / 580);
		run(1);
		expect(garden.flowers.filter((f) => !f.dormant)).toHaveLength(garden.room);
		for (const f of garden.flowers) expect(f.x).toBeLessThanOrEqual(200);
		stage.w = 580;
		garden.resize(580 / 200);
		run(1);
		expect(garden.flowers).toEqual(all);
		expect(garden.flowers.some((f) => f.dormant)).toBe(false);
	});

	it("blows a dandelion's seeds away in a fast sweep, not in a slow one", () => {
		const f = garden.plant(300, "dandelion", true);
		run(3);
		const seeds = f.clock?.left ?? 0;
		Object.assign(stage.pointer, { inside: true, x: f.tip.x, y: f.tip.y, vx: 90 });
		garden.step(STEP);
		expect(f.clock?.left).toBe(seeds);
		stage.pointer.vx = 900;
		garden.step(STEP);
		expect(f.clock?.left).toBeLessThan(seeds);
		expect(garden.fluff.length).toBe(seeds - (f.clock?.left ?? 0));
	});

	it("hatches the egg after four taps", () => {
		const egg = new Egg(300, world);
		const wait = (seconds: number) => {
			for (let i = 0; i < seconds / STEP; i++) egg.step(STEP);
		};
		const tap = () => egg.press({ x: egg.body.x, y: egg.body.y }).end?.(egg.body, { x: 0, y: 0 });
		wait(2);
		for (let i = 0; i < 3; i++) tap();
		wait(3);
		expect(egg.hatched).toBe(false);
		tap();
		wait(2);
		expect(egg.hatched).toBe(true);
	});
});

describe("the scene", () => {
	it("lays its first flowers out inside every width", () => {
		for (let w = 120; w <= 1600; w += 37)
			for (const s of layout(w, w < 420)) {
				expect(s.x).toBeGreaterThanOrEqual(7);
				expect(s.x).toBeLessThanOrEqual(w - 7);
			}
	});

	it("leaves a press in the empty air to the app and takes one on the ground", () => {
		const stage = newStage();
		const scene = createSpring(stage);
		expect(scene.press?.({ x: 290, y: 90 })).toBeUndefined();
		expect(scene.hover?.({ x: 290, y: 90 })).toBeNull();
		expect(scene.press?.({ x: 250, y: 405 })).toBeTruthy();
	});

	it("survives minutes of wild poking, throwing and resizing", () => {
		const stage = newStage();
		const scene = createSpring(stage);
		for (let round = 0; round < 160; round++) {
			if (round % 20 === 19) {
				stage.calm = !stage.calm;
				stage.w = stage.calm ? 120 + Math.random() * 280 : 400 + Math.random() * 1200;
				scene.resize?.();
			}
			const at = () => ({ x: Math.random() * stage.w, y: stage.h - Math.random() ** 2 * 120 });
			const from = at();
			const to = at();
			const got = scene.press?.(from);
			const q = stage.pointer;
			q.inside = Math.random() < 0.9;
			q.down = !!got;
			for (let i = 0; i <= 30; i++) {
				q.vx = (to.x - from.x) * 2;
				q.vy = (to.y - from.y) * 2;
				q.x = from.x + ((to.x - from.x) * i) / 30;
				q.y = from.y + ((to.y - from.y) * i) / 30;
				if (got && got !== true) got.move?.({ x: q.x, y: q.y });
				stage.t += STEP;
				scene.step(STEP);
			}
			q.down = false;
			if (got && got !== true) got.end?.(to, { x: q.vx * 4, y: q.vy * 4 });
			for (let i = 0; i < 60; i++) {
				stage.t += STEP;
				scene.step(STEP);
			}
			expect([null, "grab", "pointer"]).toContain(scene.hover?.(at()));
		}
	});
});
