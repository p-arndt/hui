import { describe, expect, it } from "vitest";
import { STEP, type Drag, type Point, type Stage } from "./stage";
import { createWinter, type Winter } from "./winter";

function build(w = 580, h = 410, calm = false): { stage: Stage; scene: Winter; run: (seconds: number) => void } {
	const stage: Stage = { w, h, calm, dark: true, pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false }, t: 0 };
	const scene = createWinter(stage);
	const run = (seconds: number) => {
		for (let i = 0; i < seconds / STEP; i++) {
			stage.t += STEP;
			scene.step(STEP);
		}
	};
	run(2.5);
	return { stage, scene, run };
}

function grab(scene: Winter, p: Point): Drag {
	const drag = scene.press(p);
	if (!drag || drag === true) throw new Error(`nothing to drag at ${p.x}, ${p.y}`);
	return drag;
}

/** Presses the snow at from and rolls a ball to each x in turn. */
function roll(play: ReturnType<typeof build>, from: number, ...to: number[]) {
	const { scene, stage, run } = play;
	const drag = grab(scene, { x: from, y: stage.h - 3 });
	const ball = scene.world.balls.at(-1)!;
	let x = from;
	for (const goal of to) {
		while (Math.abs(goal - x) > 1) {
			x += Math.sign(goal - x) * Math.min(5, Math.abs(goal - x));
			drag.move?.({ x, y: stage.h - 3 });
			run(STEP);
		}
	}
	return { drag, ball, x };
}

const still = { x: 0, y: 0 };

describe("rolling snow", () => {
	it("grows a ball and leaves a track", () => {
		const play = build();
		play.scene.world.balls = [];
		const before = play.scene.world.snow.at(270);
		const { drag, ball, x } = roll(play, 215, 330);
		drag.end?.({ x, y: 405 }, still);
		play.run(1);
		expect(ball.r).toBeGreaterThan(8);
		expect(play.scene.world.snow.at(270)).toBeLessThan(before * 0.7);
		expect(ball.resting).toBe(true);
	});

	it("bursts a hard-thrown ball into a pile where it lands", () => {
		const { scene, run } = build();
		scene.world.balls = [];
		const ball = scene.world.addBall(300, 200, 8);
		// The whole pile: where exactly its crumbs land, and so its top, is chance.
		const pile = () => Array.from({ length: 31 }, (_, i) => scene.world.snow.at(270 + i * 2)).reduce((a, b) => a + b);
		const before = pile();
		ball.vy = 600;
		run(1.5);
		expect(scene.world.balls).toHaveLength(0);
		expect(pile()).toBeGreaterThan(before + 20);
	});

	it("brings three stacked balls to life", () => {
		const { scene, run } = build();
		scene.world.balls = [];
		const { world } = scene;
		const place = (r: number, y: number) => {
			const ball = world.addBall(260, y, r);
			run(0.7);
			return ball;
		};
		place(14, world.floorAt(260) - 20);
		place(10, world.floorAt(260) - 40);
		expect(world.balls[1].on).toBe(world.balls[0]);
		place(7, world.floorAt(260) - 56);
		run(1);
		expect(world.balls).toHaveLength(0);
		expect(scene.men).toHaveLength(2);
		expect(scene.men[1].dress.hat).toBeDefined();
	});

	it("leaves the biggest ball where the hand puts it", () => {
		const play = build();
		play.scene.world.balls = [];
		const [man] = play.scene.men;
		const { drag, ball, x } = roll(play, 220, 330, 220, 330, 220, 330, 220, 330, 220, 330, 220);
		expect(ball.r).toBeCloseTo(play.scene.world.giant);
		expect(ball.held).not.toBeNull();
		drag.end?.({ x, y: 405 }, still);
		play.run(1);
		const { x: left } = ball;
		play.run(5);
		expect(ball.x).toBeCloseTo(left, 0);
		expect(man.whole).toBe(true);
	});

	it("flattens the snowman with the biggest ball when it is thrown at him", () => {
		const play = build();
		play.scene.world.balls = [];
		const [man] = play.scene.men;
		const { drag, x } = roll(play, 220, 330, 220, 330, 220, 330, 220, 330, 220, 330, 220);
		drag.end?.({ x, y: 400 }, { x: 700 * Math.sign(man.x - x), y: -60 });
		play.run(1);
		expect(man.whole).toBe(false);
	});

	it("puts a flattened snowman back together, clothes and all", () => {
		const { scene, run } = build();
		scene.world.balls = [];
		const [man] = scene.men;
		man.shatter(scene.world, 300);
		expect(man.whole).toBe(false);
		// How long depends on where the pieces land and who picks up the hat.
		for (let s = 0; s < 60 && !(man.whole && Object.keys(man.dress).length === 3); s++) run(1);
		expect(man.whole).toBe(true);
		expect(Object.keys(man.dress).sort()).toEqual(["carrot", "hat", "scarf"]);
	});
});

describe("the snowman", () => {
	it("loses his hat to a snowball and throws one back", () => {
		const { scene, stage, run } = build();
		const [man] = scene.men;
		Object.assign(stage.pointer, { x: 200, y: 150, inside: true });
		const ball = scene.world.addBall(man.head.x - 60, man.head.y, 6);
		ball.vx = 500;
		ball.vy = -40;
		run(0.4);
		expect(man.dress.hat).toBeUndefined();
		expect(man.mood).toBe("cross");
		run(2.6);
		expect(scene.world.splats).toHaveLength(1);
	});

	it("gets a dropped hat back from the hand, or by itself after a while", () => {
		const { scene, run } = build();
		const [man] = scene.men;
		const hat = man.dress.hat!;
		const take = () => {
			const p = { x: hat.x, y: hat.y - 8 };
			const drag = grab(scene, p);
			drag.move?.({ x: p.x - 60, y: p.y - 20 });
			run(0.5);
			return drag;
		};
		let drag = take();
		expect(man.dress.hat).toBeUndefined();
		drag.move?.({ x: man.head.x, y: man.head.y - 12 });
		run(0.5);
		drag.end?.({ x: man.head.x, y: man.head.y - 12 }, still);
		expect(man.dress.hat).toBe(hat);
		drag = take();
		drag.end?.(hat, still);
		run(3);
		expect(man.dress.hat).toBeUndefined();
		run(20);
		expect(man.dress.hat).toBe(hat);
	});
});

describe("the stage", () => {
	it.each([
		[120, 600, true],
		[180, 600, true],
		[264, 600, true],
		[400, 600, true],
		[300, 410, false],
		[580, 410, false],
		[1000, 600, false],
		[1600, 900, false],
	])("rests near the floor and inside at %i x %i (calm %s)", (w, h, calm) => {
		const { scene, run } = build(w, h, calm);
		run(4);
		const limit = calm ? 66 : 98;
		for (const pine of scene.pines) {
			expect(pine.x).toBeGreaterThan(0);
			expect(pine.x).toBeLessThan(w);
			expect(h - pine.top(scene.world).y).toBeLessThan(limit);
		}
		for (const man of scene.men) {
			for (const p of man.parts) {
				expect(p.x - p.r).toBeGreaterThanOrEqual(-1);
				expect(p.x + p.r).toBeLessThanOrEqual(w + 1);
			}
			expect(h - man.head.y).toBeLessThan(limit);
		}
	});

	it("keeps what was built, inside, when tabs open and the stage shrinks", () => {
		const { scene, stage, run } = build();
		scene.world.addBall(560, 300, 12);
		const crew = scene.men.length;
		run(1);
		Object.assign(stage, { w: 200, h: 600, calm: true });
		scene.resize();
		run(2);
		expect(scene.men).toHaveLength(crew);
		expect(scene.world.balls.length).toBeGreaterThan(0);
		for (const b of scene.world.balls) {
			expect(b.x).toBeGreaterThanOrEqual(0);
			expect(b.x).toBeLessThanOrEqual(200);
			expect(b.y).toBeLessThanOrEqual(600);
		}
	});

	it("leaves presses on nothing to the app", () => {
		const { scene } = build();
		expect(scene.press({ x: 290, y: 150 })).toBeUndefined();
		expect(scene.hover({ x: 290, y: 150 })).toBeNull();
	});

	it("survives long, rough play with every list bounded", () => {
		const { scene, stage, run } = build();
		for (let i = 0; i < 700; i++) {
			const p = { x: Math.random() * stage.w, y: stage.h - Math.random() * 100 };
			Object.assign(stage.pointer, { ...p, vx: (Math.random() - 0.5) * 3000, vy: 0, inside: true });
			const drag = scene.press(p);
			if (drag && drag !== true) {
				for (let j = 0; j < 8; j++) {
					drag.move?.({ x: p.x + (Math.random() - 0.5) * 300, y: p.y - Math.random() * 200 });
					run(0.05);
				}
				drag.end?.(p, { x: (Math.random() - 0.5) * 3000, y: (Math.random() - 0.7) * 2000 });
			}
			if (i % 90 === 0) {
				Object.assign(stage, { w: 120 + Math.random() * 1400, calm: i % 180 === 0 });
				scene.resize();
			}
			run(0.4);
			const { world, men } = scene;
			expect(world.balls.length).toBeLessThanOrEqual(22);
			expect(men.length).toBeLessThanOrEqual(4);
			for (const b of [...world.balls, ...men.flatMap((m) => [...m.parts, ...m.items])]) expect(Number.isFinite(b.x + b.y + b.r)).toBe(true);
		}
	});
});
