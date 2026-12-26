/**
 * Summer: a beach to dig in and a sea to splash in. This file sets the stage, routes presses and
 * keeps the order in which things are drawn; the things themselves live in the summer-* modules.
 */
import { Bits, between, clamp, distance } from "./kit";
import type { Cursor, Drag, Point, Scene, Stage } from "./stage";
import { linear, oval, tone, type G } from "./summer-art";
import { Campfire, Pinwheel } from "./summer-camp";
import { Castle, buildable } from "./summer-castle";
import { Crab } from "./summer-crab";
import { Palm } from "./summer-plants";
import { IceCream, Parasol } from "./summer-props";
import { Fireworks, Rocket } from "./summer-rocket";
import { Dolphin, Monster, Shoal } from "./summer-sealife";
import { LEVEL } from "./summer-shore";
import { drawBits, drawDune, drawFarSea, drawSand, drawWater, groundShadow } from "./summer-shore-art";
import { Fireflies, Gull, Orb } from "./summer-sky";
import { Ball, Boat, Bottle, Coconut, Driftwood } from "./summer-things";
import { Treasure } from "./summer-treasure";
import { Thing, World, collide, type Toy } from "./summer-world";

/** Where things stand on the beach, as shares of its width; what has no place is left out. */
interface Places {
	palm?: number;
	treasure?: number;
	rocket?: number;
	parasol: number;
	ice?: number;
	castle?: number;
	fire: number;
	crab: number;
}
export function placesFor(beach: number): Places {
	if (beach >= 235) return { palm: 0.07, treasure: 0.16, rocket: 0.25, parasol: 0.385, ice: 0.505, castle: 0.645, fire: 0.835, crab: 0.95 };
	if (beach >= 160) return { rocket: 0.07, treasure: 0.42, parasol: 0.24, ice: 0.385, castle: 0.58, fire: 0.83, crab: 0.72 };
	if (beach >= 115) return { rocket: 0.09, parasol: 0.3, castle: 0.6, fire: 0.87, crab: 0.75 };
	return { parasol: 0.34, fire: 0.78, crab: 0.6 };
}

const INTRO_SECONDS = 0.8;
/** How long a hand rests on the sand before it starts to build. */
const BUILD_AFTER = 0.3;
const MOVED = 5;
const HANDFUL = 170;
/** Sand that one falling grain carries. */
const GRAIN = 2.6;
const HAND = 11;
const EMPTY_SECONDS = 25;
const MOST_CASTLES = 4;
const MOST_COCONUTS = 4;

/** A press on bare sand: rest to build, move to dig, lift to carry a handful away. */
interface Digging {
	at: Point;
	start: Point;
	since: number;
	mode: "wait" | "build" | "dig";
	castle: Castle | null;
	/** Sand in the hand. */
	load: number;
}

export class Summer implements Scene {
	readonly world: World;
	readonly crab: Crab;
	readonly ball: Ball;
	readonly boat: Boat;
	readonly bottle: Bottle;
	readonly orb: Orb;
	readonly gull: Gull;
	readonly dolphin: Dolphin;
	readonly monster: Monster;
	readonly shoal: Shoal;
	readonly fireflies: Fireflies;
	readonly fireworks: Fireworks;
	readonly castles: Castle[] = [];
	private palm: Palm | null = null;
	private treasure: Treasure | null = null;
	private rocket: Rocket | null = null;
	private ice: IceCream | null = null;
	private parasol: Parasol;
	private fire: Campfire;
	private pinwheel: Pinwheel;
	private coconuts: Coconut[] = [];
	private wood: Driftwood[] = [];
	private nextWood = 14;
	private digging: Digging | null = null;
	/** Grains on their way down that will lie where they land. */
	private pour = new Bits({ gravity: 640, drag: 0.4, max: 150 });
	private feathers = new Bits({ gravity: 60, drag: 2.4, max: 16 });
	private hovered: Toy | null = null;
	/** The castle that rises while the scene opens. */
	private first: Castle | null = null;
	/** Seconds the beach has been without a castle, and the one the crab works on. */
	private empty = 0;
	private site: Castle | null = null;
	private bigWave = 6;
	private surge = 0;

	constructor(private stage: Stage) {
		const world = (this.world = new World(stage));
		world.dark = stage.dark;
		const beach = world.shore.edge;
		const at = placesFor(beach);
		this.crab = new Crab(world, beach * at.crab);
		this.ball = new Ball(world, beach + Math.min(44, (world.w - beach) * 0.24), 0.9);
		this.boat = new Boat(world, beach + (world.w - beach) * 0.45);
		this.bottle = new Bottle(world);
		this.orb = new Orb(world);
		this.fireworks = new Fireworks(world);
		this.shoal = new Shoal(world, world.w - beach > 170 ? 6 : 3);
		this.dolphin = new Dolphin(world, this.ball);
		this.monster = new Monster(world, this.orb);
		this.fireflies = new Fireflies(world, world.calm ? 6 : 9);
		this.parasol = new Parasol(world, beach * at.parasol);
		this.fire = new Campfire(world, beach * at.fire);
		this.pinwheel = new Pinwheel(world, beach * at.fire);
		this.furnish(at, beach);
		this.gull = new Gull(world, this.ice, (p) => this.feathers.add({ ...p, vx: between(-50, 50), vy: between(-60, 0), size: between(2.4, 3.6), spin: between(-4, 4), turn: between(0, 6), life: between(1.4, 2.4), color: "#ffffff" }));
		if (at.castle) this.castles.push((this.first = new Castle(world, beach * at.castle)));
		if (world.dark) {
			const x = beach * at.parasol - 17;
			this.wood.push(new Driftwood(world, x, world.groundY(x) - 5));
		}
		this.gather();
	}
	/** What only a wide enough beach has room for. */
	private furnish(at: Places, beach: number): void {
		const { world } = this;
		if (at.palm) this.palm ??= new Palm(world, beach * at.palm, (nut) => this.coconuts.push(nut));
		if (at.treasure) this.treasure ??= new Treasure(world, beach * at.treasure, this.crab);
		if (at.rocket) this.rocket ??= new Rocket(world, beach * at.rocket, this.fireworks, (p) => this.bang(p));
		if (at.ice) this.ice ??= new IceCream(world, beach * at.ice);
	}
	private bang(at: Point): void {
		this.crab.startle(at);
		for (const c of this.castles) if (distance(at, { x: c.x, y: this.world.groundY(c.x) }) < 34) c.strike(at.x, 900);
		for (const t of this.world.things) {
			const d = distance(at, t);
			if (d > 80 || t === this.rocket) continue;
			t.vx += ((t.x - at.x) / (d || 1)) * (80 - d) * 6;
			t.vy -= (80 - d) * 5;
		}
	}

	/** Everything loose, for collisions and for the fire. */
	private gather(): void {
		const { things } = this.world;
		things.length = 0;
		things.push(this.ball, this.boat, ...this.coconuts, ...this.wood);
	}

	// ---- time ----

	step(dt: number): void {
		const { world } = this;
		world.step(dt);
		world.shore.step(dt, this.swell(dt));
		if (this.hovered && !world.pointer.inside) this.hovered = null;
		if (this.digging) this.stepDigging(this.digging, dt);
		this.stepPour(dt);
		if (this.feathers.list.length) this.feathers.step(dt);
		this.stepWood(dt);
		for (const toy of this.toys()) toy.step(dt);
		this.fireworks.step(dt);
		this.meet();
		this.rebuild(dt);
		if (this.first && world.t > 0.4) {
			this.first.build(dt * 2.2);
			if (this.first.complete) this.first = null;
		}
		for (let i = this.castles.length - 1; i >= 0; i--) if (this.castles[i].gone) this.castles.splice(i, 1);
	}
	private *toys(): Generator<Toy> {
		yield this.orb;
		yield this.shoal;
		yield this.monster;
		yield this.dolphin;
		if (this.palm) yield this.palm;
		if (this.treasure) yield this.treasure;
		if (this.rocket) yield this.rocket;
		yield this.parasol;
		if (this.ice) yield this.ice;
		yield* this.castles;
		yield this.world.dark ? this.fire : this.pinwheel;
		yield* this.wood;
		yield* this.coconuts;
		yield this.boat;
		yield this.bottle;
		yield this.ball;
		yield this.crab;
		yield this.gull;
		yield this.fireflies;
	}
	/** The open sea breathes, and every now and then sends a wave that runs up the beach. */
	private swell(dt: number): number {
		const { t, shore, w } = this.world;
		this.bigWave -= dt;
		if (this.bigWave < 0) {
			this.bigWave = between(15, 34);
			this.surge = 1;
		}
		this.surge = Math.max(0, this.surge - dt / 1.7);
		// A short sea leaves a wave no room to flatten, so it starts out smaller.
		const room = clamp((w - shore.edge) / 320, 0.45, 1.1);
		return (Math.sin(t * 1.55) * 1.3 + Math.sin(t * 0.93 + 1) * 0.9 + Math.sin(this.surge * Math.PI) * 9.5) * room;
	}

	private stepWood(dt: number): void {
		const { world } = this;
		if (!world.dark) {
			this.wood.length = 0;
			world.fire.power = 0;
		} else {
			this.nextWood -= dt;
			if (this.nextWood < 0) {
				this.nextWood = between(16, 34);
				if (this.wood.length < 3) {
					const log = new Driftwood(world, world.w - 12, -LEVEL + 12);
					log.vx = -30;
					this.wood.push(log);
				}
			}
			for (const l of this.wood) if (l.sunk && !l.held) l.vx -= 26 * dt;
		}
		this.wood = this.wood.filter((l) => !l.gone);
		while (this.coconuts.length > MOST_COCONUTS) this.coconuts.shift();
		this.gather();
	}
	/** When the last castle is gone, the crab puts up a new one after a while. */
	private rebuild(dt: number): void {
		const { castles, crab, world } = this;
		const place = placesFor(world.shore.edge).castle;
		if (castles.length || !place) this.empty = 0;
		else this.empty += dt;
		if (this.empty > EMPTY_SECONDS && !this.site) this.site = new Castle(world, world.shore.edge * place!);
		if (!this.site) return;
		if (castles.length > 1 || (castles.length && castles[0] !== this.site)) this.site = null;
		else if (crab.workAt(this.site.x + 20)) {
			if (!castles.length) castles.push(this.site);
			this.site.build(dt * 0.45);
			if (!this.site.complete) return;
			this.site = null;
			crab.celebrate();
		}
	}
	private meet(): void {
		const { things } = this.world;
		for (let i = 0; i < things.length; i++) {
			for (let j = i + 1; j < things.length; j++) collide(things[i], things[j]);
			for (const c of this.castles) c.block(things[i]);
			const { crab } = this;
			if (crab.mood !== "cling" && crab.mood !== "buried" && collide(things[i], crab) > 90) crab.startle(things[i]);
		}
	}

	// ---- sand ----

	private stepDigging(d: Digging, dt: number): void {
		const { world } = this;
		const { shore, pointer } = world;
		d.since += dt;
		if (d.mode === "wait" && d.since > BUILD_AFTER) this.startBuilding(d);
		if (d.mode === "build") {
			d.castle?.build(dt);
			return;
		}
		if (d.mode !== "dig") return;
		const ground = world.groundY(d.at.x);
		if (d.at.y > ground - 3) {
			const dug = shore.dig(d.at.x, d.at.y, HAND, 46 * dt);
			const kept = Math.min(dug, HANDFUL - d.load);
			d.load += kept;
			// What does not fit into the hand is pushed ahead of it.
			const way = Math.sign(pointer.vx) || (Math.random() < 0.5 ? -1 : 1);
			if (dug > kept) shore.heap(d.at.x + way * (HAND + 7), dug - kept, 7);
			if (dug > 0.5 && Math.random() < 0.35) world.dust(d.at.x + between(-8, 8), ground, 1, 70, pointer.vx * 0.2);
		} else if (d.load > 0 && Math.random() < 40 * dt) this.drop(d, between(-1.5, 1.5), 10);
	}
	private startBuilding(d: Digging): void {
		const { castles, world } = this;
		if (!buildable(world, d.start.x)) {
			d.mode = "dig";
			return;
		}
		d.mode = "build";
		d.castle = castles.find((c) => Math.abs(c.x - d.start.x) < Math.max(14, c.half) && c.worn < 0.3) ?? null;
		if (d.castle) return;
		d.castle = new Castle(world, d.start.x);
		castles.push(d.castle);
		// The oldest one makes room.
		if (castles.length > MOST_CASTLES) castles.splice(0, 1);
	}
	private drop(d: Digging, vx: number, vy: number): void {
		d.load = Math.max(0, d.load - GRAIN);
		this.pour.add({ x: d.at.x + between(-5, 5), y: d.at.y + 3, vx, vy, size: between(0.9, 1.7), life: 3, color: Math.random() < 0.5 ? this.world.pal.sandTop : this.world.pal.sandLit });
	}
	private stepPour(dt: number): void {
		if (!this.pour.list.length) return;
		const { world, crab } = this;
		this.pour.step(dt);
		for (const b of this.pour.list) {
			if (b.vy < 0 || b.y < world.surfaceY(b.x)) continue;
			b.life = 0;
			if (world.shore.water(b.x) > 1) world.shore.ripple(b.x, 0.3);
			world.shore.heap(b.x, GRAIN, 5);
			if (crab.mood === "idle" && Math.abs(b.x - crab.x) < 9) crab.greet();
		}
	}
	private dig(p: Point): Drag {
		const d: Digging = { at: p, start: p, since: 0, mode: "wait", castle: null, load: 0 };
		this.digging = d;
		return {
			move: (q) => {
				d.at = q;
				if (d.mode !== "dig" && distance(q, d.start) > (d.mode === "build" ? 16 : MOVED)) d.mode = "dig";
			},
			end: (_, v) => {
				this.digging = null;
				if (d.mode === "wait") this.pat(p);
				for (; d.load > 0; ) this.drop(d, v.x * between(0.35, 0.75) + between(-14, 14), v.y * between(0.35, 0.75) + between(-14, 14));
			},
		};
	}
	/** A tap leaves a small crater. */
	private pat(p: Point): void {
		const { world } = this;
		world.dust(p.x, world.groundY(p.x), 9, 130);
		world.shore.heap(p.x + 9, world.shore.dig(p.x, world.groundY(p.x) - 2, 8, 3) * 0.5, 4);
		world.shore.heap(p.x - 9, 10, 4);
	}

	// ---- pointer ----

	private toyAt(p: Point): Toy | null {
		let found: Toy | null = null;
		// The last one drawn lies on top.
		for (const toy of this.toys()) if (toy.press && toy.hit?.(p)) found = toy;
		return found;
	}
	press(q: Point): Drag | boolean | undefined {
		const { world } = this;
		const p = world.point(q);
		const toy = this.toyAt(p);
		const drag = toy?.press ? this.outside(toy.press(p)) : undefined;
		if (toy instanceof Castle && drag && drag !== true) return this.buildOn(toy, p, drag);
		if (drag) return drag;
		const surface = world.surfaceY(p.x);
		if (p.y < surface - 3) return undefined;
		const depth = world.shore.water(p.x);
		if (depth > 3 && p.y < surface + depth + 2) {
			world.splash(p.x, 330, 13);
			return this.outside(this.wade());
		}
		return this.outside(this.dig(p));
	}
	/** Presses and drags speak stage units, the beach its own. */
	private outside(drag: Drag | true): Drag | true {
		if (drag === true) return true;
		const { world } = this;
		return {
			move: (p) => drag.move?.(world.point(p)),
			end: (p, v) => drag.end?.(world.point(p), { x: v.x / world.scale, y: v.y / world.scale }),
		};
	}
	/** Resting on a castle goes on building it. */
	private buildOn(castle: Castle, p: Point, swipe: Drag): Drag {
		const d: Digging = { at: p, start: p, since: 0, mode: "wait", castle, load: 0 };
		if (!castle.complete) this.digging = d;
		return {
			move: (q) => {
				if (distance(this.world.point(q), p) > MOVED * 2) this.digging = null;
				swipe.move?.(q);
			},
			end: (q, v) => {
				this.digging = null;
				if (d.mode !== "build") swipe.end?.(q, v);
			},
		};
	}
	/** A hand held in the water keeps throwing up drops while it moves. */
	private wade(): Drag {
		const { world } = this;
		return {
			move: (p) => {
				const { vx, vy } = world.pointer;
				const speed = Math.hypot(vx, vy);
				if (speed > 160 && Math.abs(p.y - world.surfaceY(p.x)) < 16) world.spray(p.x, 2, Math.min(260, speed * 0.4), vx * 0.25);
			},
		};
	}
	hover(q: Point): Cursor | null {
		const { world } = this;
		const p = world.point(q);
		const toy = this.toyAt(p);
		if (toy !== this.hovered) toy?.greet?.();
		this.hovered = toy;
		if (toy) return toy.cursor ?? "pointer";
		if (p.y < world.surfaceY(p.x) - 3) return null;
		return world.shore.water(p.x) > 3 ? "pointer" : "grab";
	}

	// ---- size ----

	resize(): void {
		const { world } = this;
		const before = world.w;
		world.measure();
		if (world.w !== before) {
			const k = world.w / before;
			world.shore.resize(world.w);
			for (const t of [this.crab, this.bottle, ...world.things]) t.x *= k;
			for (const c of this.castles) c.x *= k;
			for (const f of this.shoal.fish) f.x *= k;
		}
		const beach = world.shore.edge;
		const at = placesFor(beach);
		this.furnish(at, beach);
		// Anything without a place on the narrower beach goes; it comes back with the room for it.
		if (!at.palm) this.palm = null;
		if (!at.treasure) this.treasure = null;
		if (!at.rocket) this.rocket = null;
		if (!at.ice) this.ice = null;
		this.gull.eye(this.ice);
		if (this.palm && at.palm) this.palm.x = beach * at.palm;
		if (this.treasure && at.treasure) this.treasure.x = beach * at.treasure;
		if (this.rocket && at.rocket) this.rocket.home = beach * at.rocket;
		if (this.ice && at.ice) this.ice.home = beach * at.ice;
		this.parasol.home = beach * at.parasol;
		this.fire.x = this.pinwheel.x = beach * at.fire;
		for (const t of [this.crab, this.bottle, this.ball, this.boat, ...this.coconuts, ...this.wood]) {
			t.x = clamp(t.x, t.r, world.w - t.r);
			t.y = clamp(t.y, -world.h + t.r, world.groundY(t.x) - t.r);
		}
	}

	busy(): boolean {
		const { world } = this;
		return (
			world.t < 2.2 ||
			!!this.digging ||
			this.fireworks.busy ||
			this.dolphin.active ||
			this.crab.moving ||
			!!this.rocket?.moving ||
			world.shore.energy > 3.5 ||
			world.drops.list.length > 6 ||
			world.things.some((t) => t.moving)
		);
	}

	// ---- picture ----

	draw(g: G): void {
		const { world, stage } = this;
		const intro = clamp(world.t / INTRO_SECONDS, 0, 1);
		const rise = (1 - intro) ** 3 * 70;
		g.save();
		g.translate(0, stage.h);
		g.scale(world.scale, world.scale);
		g.translate(0, rise);

		this.orb.draw(g);
		for (const layer of [0, 1, 2] as const) drawFarSea(g, world, layer);
		this.orb.drawLight(g, "far");
		drawDune(g, world);
		if (this.palm) this.palm.draw(g);
		this.treasure?.draw(g);
		this.rocket?.state === "ready" && this.rocket.draw(g);
		for (const c of this.castles) c.draw(g);
		this.parasol.draw(g);
		if (!world.dark) this.pinwheel.draw(g);
		this.monster.draw(g);
		this.dolphin.draw(g);
		drawSand(g, world);
		groundShadow(g, world, this.parasol.x, 10, 0.4);
		for (const c of this.castles) groundShadow(g, world, c.x, c.half + 3, 0.16);

		for (const t of this.afloat(true)) t.draw(g);
		drawWater(g, world);
		this.shoal.draw(g);
		this.orb.drawLight(g, "near");
		this.fireworks.drawReflection(g);

		if (world.dark) this.fire.draw(g);
		this.ice?.draw(g);
		for (const t of this.afloat(false)) t.draw(g);
		this.treasure?.drawAbove(g);
		if (this.rocket && this.rocket.state !== "ready") this.rocket.draw(g);
		if (this.crab.sunk < 0.3) this.crab.draw(g);
		this.gull.draw(g);
		if (world.dark) this.fire.drawLight(g);
		this.drawPour(g);
		drawBits(g, world);
		this.drawFeathers(g);
		this.fireflies.draw(g);
		this.fireworks.draw(g);
		this.bottle.drawScroll(g);
		g.restore();
	}
	/** Loose things in the water are seen through it, the others stand in front. */
	private *afloat(wet: boolean): Generator<Thing & Toy> {
		for (const t of [...this.wood, ...this.coconuts, this.boat, this.bottle, this.ball]) if (t.sunk > 0 === wet) yield t;
		if (wet && this.crab.sunk >= 0.3) yield this.crab;
	}
	private drawPour(g: G): void {
		const { world } = this;
		for (const b of this.pour.list) {
			g.fillStyle = b.color;
			g.fillRect(b.x - b.size / 2, b.y - b.size, b.size, b.size * 1.8);
		}
		const d = this.digging;
		if (!d || d.load < 8 || d.at.y > world.groundY(d.at.x) - 3) return;
		const size = Math.sqrt(d.load / HANDFUL) * 10;
		g.beginPath();
		g.moveTo(d.at.x - size * 1.25, d.at.y + 2);
		g.quadraticCurveTo(d.at.x - size * 0.4, d.at.y - size * 1.2, d.at.x + size * 0.1, d.at.y - size);
		g.quadraticCurveTo(d.at.x + size * 0.7, d.at.y - size * 0.8, d.at.x + size * 1.25, d.at.y + 2);
		g.quadraticCurveTo(d.at.x, d.at.y + size * 0.75, d.at.x - size * 1.25, d.at.y + 2);
		g.fillStyle = linear(g, 0, d.at.y - size, 0, d.at.y + size * 0.6, world.pal.sandLit, world.pal.sandTop, world.pal.sandMid);
		g.fill();
	}
	private drawFeathers(g: G): void {
		if (!this.feathers.list.length) return;
		const { dark } = this.world;
		this.feathers.draw(g, (_, b) => {
			g.fillStyle = tone(dark ? "#ffffff" : "#c9d3e0", dark);
			oval(g, 0, 0, b.size, b.size * 0.34, 0.2);
			g.fill();
		});
	}
}

export function createSummer(stage: Stage): Scene {
	return new Summer(stage);
}
