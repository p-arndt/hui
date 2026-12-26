/**
 * Spring: a meadow to garden in. A press on the ground plants a flower, a drag plants a row, and
 * everything that lives between the stems can be teased, thrown, watered or fed.
 */
import { between, clamp } from "./kit";
import { Bird } from "./spring-bird";
import type { Species } from "./spring-blooms";
import { Bee, Butterfly, Ladybird, dressFor } from "./spring-bugs";
import { Chick } from "./spring-chick";
import { Egg, Shards } from "./spring-egg";
import { Garden } from "./spring-garden";
import { Meadow } from "./spring-grass";
import { Mole } from "./spring-mole";
import { Snail } from "./spring-snail";
import { Water, WateringCan } from "./spring-water";
import { Worm } from "./spring-worm";
import { Effects, Wind, collide, figureSize, groundAt, type Rollable, type Toy, type World } from "./spring-world";
import type { Cursor, Drag, Point, Scene, Stage } from "./stage";

/** How high above the floor a press still counts as one on the ground. */
const SOWING_REACH = { calm: 44, wide: 62 };
/** Units between two flowers of a drawn row. */
const ROW_GAP = 13;
const NEXT_EGG_S: [number, number] = [50, 90];
/** Narrower than this there is no place for a molehill. */
const MOLE_FROM = 210;

const TALL: readonly Species[] = ["sunflower", "allium", "lupin", "cosmos"];
const MIDDLE: readonly Species[] = ["tulip", "poppy", "daffodil", "bluebell", "cosmos", "tulip"];
const LOW: readonly Species[] = ["crocus", "daisy", "crocus", "daisy"];

interface Spot {
	x: number;
	species: Species;
	clock?: boolean;
	delay: number;
}

/** Clumps with the tallest in the middle, low flowers between them, and a dandelion clock beside each. */
export function layout(w: number, calm: boolean): Spot[] {
	const clumps = Math.max(2, Math.round(w / 300));
	const per = w < 200 ? 3 : calm ? 5 : 8;
	const half = Math.min(calm ? 30 : 62, w * 0.17);
	const spots: Spot[] = [];
	for (let c = 0; c < clumps; c++) {
		const middle = w * (0.1 + (0.8 * c) / (clumps - 1));
		for (let i = 0; i < per; i++) {
			const u = ((i + 0.5) / per) * 2 - 1;
			const list = Math.abs(u) < 0.35 ? TALL : Math.abs(u) < 0.75 ? MIDDLE : LOW;
			spots.push({ x: middle + u * half + between(-3, 3), species: list[(i + c * 3) % list.length], delay: 0.15 + 0.5 * (c / clumps) + i * 0.07 });
		}
		const inwards = c < clumps / 2 ? 1 : -1;
		spots.push({ x: middle + inwards * (half + (calm ? 9 : 20)), species: "dandelion", clock: true, delay: 0.5 + c * 0.1 });
	}
	const loners = Math.floor(w / 130);
	for (let i = 0; i < loners; i++)
		spots.push({ x: w * (0.3 + (0.4 * (i + 0.5)) / loners) + between(-9, 9), species: LOW[i % LOW.length], delay: 0.7 + Math.min(0.5, i * 0.08) });
	return spots.map((s) => ({ ...s, x: clamp(s.x, 7, Math.max(7, w - 7)) }));
}

export function createSpring(stage: Stage): Scene {
	const fx = new Effects();
	const wind = new Wind(stage);
	const meadow = new Meadow(stage, wind);
	let width = stage.w;

	const world: World = {
		stage,
		fx,
		wind,
		eaters: [],
		get size() {
			return figureSize(stage);
		},
		get garden() {
			return garden;
		},
		get water() {
			return water;
		},
		ground: (x) => groundAt(stage, x),
		brush(x, y, r, push) {
			meadow.brush(x, y, r, push);
			garden.brush(x, y, r, push * 0.4);
		},
		startle(p, r) {
			bird.startled(p, r);
			for (const b of butterflies) b.startled(p, r);
		},
		wormAt: () => worm.free,
		handFree: (guest) => (over === null || over === guest) && !onGround(stage.pointer),
	};

	const garden: Garden = new Garden(world);
	const water: Water = new Water(world);
	const can = new WateringCan(stage.w * 0.285, world);
	const snail = new Snail(stage.w * 0.56, world);
	const mole = new Mole(stage.w * 0.43, world);
	const worm = new Worm(world);
	const bird = new Bird(stage.w * (stage.calm ? 0.5 : 0.36), world, worm);
	const bees = Array.from({ length: stage.calm ? 2 : 3 }, () => new Bee(world));
	const butterflies = [new Butterfly(world, dressFor(1), true), new Butterfly(world, dressFor(0), false)];
	const ladybird = new Ladybird(world);
	const shards = new Shards();
	const chicks: Chick[] = [];
	let egg: Egg | null = new Egg(stage.w * 0.67, world);
	let nextEgg = 0;
	let unsown = layout(stage.w, stage.calm);
	let over: Toy | null = null;
	world.eaters.push(bird);

	const digs = () => stage.w >= MOLE_FROM;
	const rollables = (): Rollable[] => [can, snail, ...chicks, ...(egg ? [egg] : [])];

	/** Whatever is touched at p, the smallest and foremost first. */
	function touched(p: Point): Toy | null {
		if (worm.hit(p)) return worm;
		if (ladybird.hit(p)) return ladybird;
		for (const b of bees) if (b.hit(p)) return b;
		for (const b of butterflies) if (b.hit(p)) return b;
		for (const c of chicks) if (c.hit(p)) return c;
		if (egg?.hit(p)) return egg;
		if (bird.hit(p)) return bird;
		if (snail.hit(p)) return snail;
		if (digs() && mole.hit(p)) return mole;
		if (can.hit(p)) return can;
		return garden.hit(p) ? garden : null;
	}
	function onGround(p: Point): boolean {
		return p.y > stage.h - (stage.calm ? SOWING_REACH.calm : SOWING_REACH.wide);
	}

	function sowRow(from: Point): Drag {
		let last = from;
		garden.sow(from);
		return {
			move(p) {
				// A fast hand skips ahead; the row must not have holes.
				const steps = Math.min(8, Math.floor(Math.abs(p.x - last.x) / ROW_GAP));
				for (let i = 1; i <= steps; i++) {
					const x = last.x + Math.sign(p.x - last.x) * ROW_GAP;
					last = { x, y: p.y };
					if (x > 0 && x < stage.w) garden.sow({ x: x + between(-2.5, 2.5), y: Math.max(p.y, stage.h - 60) });
				}
			},
		};
	}

	function hatch(): void {
		if (!egg?.hatched) return;
		const { x, y } = egg.body;
		shards.burst(x, y, egg.shell);
		fx.sparkle(x, y, 16, 120);
		fx.star(x, y - 6, 5);
		const chick = new Chick(x, y, chicks.length, egg.cap, world);
		chicks.push(chick);
		world.eaters.push(chick);
		egg = null;
		nextEgg = between(...NEXT_EGG_S);
	}
	function hideNextEgg(dt: number): void {
		const family = stage.calm ? 2 : 3;
		if (egg || chicks.length >= family) return;
		nextEgg -= dt;
		if (nextEgg < 0) egg = new Egg(between(0.2, 0.8) * stage.w, world);
	}

	/** The meadow fills up one flower after the other in the first seconds. */
	function sowFirst(): void {
		if (!unsown.length) return;
		for (const s of unsown) if (s.delay <= stage.t) garden.plant(s.x, s.species, s.clock);
		unsown = unsown.filter((s) => s.delay > stage.t);
	}
	/** What comes under the pointer notices it, before any press. */
	function greet(): void {
		const q = stage.pointer;
		if (q.down) return;
		const now = q.inside ? touched(q) : null;
		if (now && now !== over) now.greet?.();
		over = now;
	}

	return {
		step(dt) {
			sowFirst();
			wind.step(dt);
			greet();
			meadow.step(dt);
			garden.step(dt);
			can.step(dt);
			water.step(dt);
			snail.step(dt);
			egg?.step(dt);
			for (const c of chicks) c.step(dt);
			collide(rollables());
			hatch();
			hideNextEgg(dt);
			shards.step(dt);
			if (digs()) mole.step(dt);
			worm.step(dt);
			bird.step(dt);
			for (const b of bees) b.step(dt);
			for (const b of butterflies) b.step(dt);
			ladybird.step(dt);
			fx.step(dt);
		},
		draw(g) {
			can.drawRainbow(g);
			meadow.drawBack(g);
			garden.draw(g);
			ladybird.draw(g);
			meadow.drawTurf(g);
			water.drawPuddles(g);
			if (digs()) mole.draw(g);
			can.draw(g);
			snail.draw(g);
			egg?.draw(g);
			worm.draw(g);
			bird.draw(g);
			for (const c of chicks) c.draw(g);
			meadow.drawFront(g);
			water.drawDrops(g);
			garden.drawAloft(g);
			shards.draw(g);
			for (const b of bees) b.draw(g);
			for (const b of butterflies) b.draw(g);
			fx.draw(g);
		},
		press(p) {
			const toy = touched(p);
			if (toy) return toy.press(p);
			const puddle = water.puddleAt(p);
			if (puddle) {
				water.splash(puddle, 1.6);
				world.startle(p, 40);
				return true;
			}
			return onGround(p) ? sowRow(p) : undefined;
		},
		hover(p): Cursor | null {
			const toy = touched(p);
			if (toy) return toy.cursor;
			return water.puddleAt(p) || onGround(p) ? "pointer" : null;
		},
		resize() {
			const wider = stage.w / Math.max(1, width);
			width = stage.w;
			unsown = unsown.map((s) => ({ ...s, x: s.x * wider }));
			meadow.resize();
			for (const one of [garden, water, can, snail, mole, bird, ladybird, ...bees, ...butterflies, ...chicks]) one.resize(wider);
			egg?.resize(wider);
			worm.resize();
		},
		busy() {
			return [garden, can, snail, mole, bird, fx, ...bees, ...chicks, ...(egg ? [egg] : [])].some((one) => one.lively) || water.falling;
		},
	};
}
