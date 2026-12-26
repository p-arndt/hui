/** What everything on the beach shares: its measures, the shore, the pointer, particles and physics. */
import { Bits, Spring, between, clamp, distance, easeOutBack, lerp } from "./kit";
import type { Cursor, Drag, Point, Stage } from "./stage";
import { paletteOf, type G, type Palette } from "./summer-art";
import { Shore } from "./summer-shore";

export const GRAVITY = 900;
const CALM_SCALE = 0.66;
const FASTEST_THROW = 950;
export const RING_LIFE = 1.1;

/** Something in the scene that can be drawn, moved and played with. */
export interface Toy {
	step(dt: number): void;
	draw(g: G): void;
	/** Whether p touches it; a toy without it only watches. */
	hit?(p: Point): boolean;
	press?(p: Point): Drag | true;
	cursor?: Cursor;
	/** The pointer just came over it. */
	greet?(): void;
}

export interface Ring {
	x: number;
	size: number;
	life: number;
}
/** A spark of light in stirred night water. */
export interface Mote {
	x: number;
	depth: number;
	life: number;
	span: number;
}

export class World {
	w = 1;
	h = 1;
	/** Stage units per world unit: the sidebar shows the same beach, only smaller. */
	scale = 1;
	dark = true;
	calm = false;
	t = 0;
	pal: Palette = paletteOf(true);
	pointer = { x: 0, y: -1000, vx: 0, vy: 0, inside: false, down: false, still: 0 };
	shore: Shore;
	/** Seconds since anybody disturbed the sea. */
	quiet = 0;
	/** A light of fireworks falling on everything, fading. */
	flash = { color: "#ffffff", power: 0 };
	/** Fire on the beach: where, and how bright. */
	fire = { x: 0, power: 0 };
	things: Thing[] = [];
	drops = new Bits({ gravity: 620, drag: 0.25, max: 200 });
	grains = new Bits({ gravity: 700, drag: 0.6, max: 160 });
	puffs = new Bits({ gravity: -26, drag: 2.2, max: 70 });
	sparks = new Bits({ gravity: -30, drag: 0.9, max: 110 });
	hearts = new Bits({ gravity: -40, drag: 1.6, max: 14 });
	rings: Ring[] = [];
	motes: Mote[] = [];

	constructor(private stage: Stage) {
		this.measure();
		this.shore = new Shore(this.w);
	}

	measure(): void {
		const { stage } = this;
		this.scale = stage.calm ? CALM_SCALE : clamp(stage.w / 760, stage.w < 300 ? 0.75 : 1, 1.4);
		this.w = stage.w / this.scale;
		this.h = stage.h / this.scale;
		this.calm = stage.calm;
	}
	/** From stage units to the world, where the floor is y = 0. */
	point(p: Point): Point {
		return { x: p.x / this.scale, y: (p.y - this.stage.h) / this.scale };
	}

	groundY(x: number): number {
		return -this.shore.ground(x);
	}
	surfaceY(x: number): number {
		return -this.shore.surface(x);
	}
	/** Angle of the ground or the surface in the drawing's y-down sense. */
	tilt(x: number, span: number, of: "ground" | "surface"): number {
		return -Math.atan(this.shore.slope(x, span, of));
	}
	/** Whether something could stand here without getting its feet wet. */
	dry(x: number): boolean {
		return x < this.shore.edge - 12 && this.shore.water(x) < 1;
	}
	/** Sea breeze with the odd gust, plus the wind of a pointer rushing by. */
	wind(x: number, y: number): number {
		const { t, pointer: p } = this;
		const breeze = Math.sin(t * 0.43 + x * 0.01) * 6 + Math.sin(t * 0.97 + 2) * 4 + Math.max(0, Math.sin(t * 0.19) - 0.72) * 60;
		const near = p.inside ? Math.max(0, 1 - Math.hypot(p.x - x, p.y - y) / 75) : 0;
		return -breeze + clamp(p.vx, -900, 900) * 0.4 * near;
	}

	step(dt: number): void {
		const { stage, pointer: p } = this;
		const at = this.point(stage.pointer);
		this.t += dt;
		this.quiet += dt;
		if (stage.dark !== this.dark) this.dark = stage.dark;
		this.pal = paletteOf(this.dark);
		p.x = at.x;
		p.y = at.y;
		p.vx = stage.pointer.vx / this.scale;
		p.vy = stage.pointer.vy / this.scale;
		p.inside = stage.pointer.inside;
		p.down = stage.pointer.down;
		p.still = p.inside && Math.hypot(p.vx, p.vy) < 60 ? p.still + dt : 0;
		this.flash.power *= 1 - 2.4 * dt;
		this.stirPointer(dt);
		this.stepBits(dt);
	}

	private stirPointer(dt: number): void {
		const { pointer: p, shore } = this;
		if (!p.inside || shore.water(p.x) < 3) return;
		const speed = Math.hypot(p.vx, p.vy);
		if (p.y < this.surfaceY(p.x) - 5 || speed < 25) return;
		this.quiet = 0;
		shore.stir(p.x, p.vx, p.vy, dt);
		if (Math.random() < speed * 0.0011) this.glimmer(p.x + between(-6, 6), Math.max(2, p.y - this.surfaceY(p.x) + between(-5, 5)), 1);
		const cutting = Math.abs(p.y - this.surfaceY(p.x)) < 9;
		if (cutting && Math.random() < speed * 0.0007) this.spray(p.x, 1, speed * 0.35, p.vx * 0.3);
	}

	/** Drops thrown up from the surface at x. */
	spray(x: number, n: number, speed: number, drift = 0): void {
		const y = this.surfaceY(x);
		for (let i = 0; i < n; i++) {
			this.drops.add({
				x: x + between(-4, 4),
				y: y - 1,
				vx: between(-0.42, 0.42) * speed + drift,
				vy: -speed * between(0.35, 1),
				size: between(0.7, 2.1),
				life: between(0.9, 1.7),
			});
		}
	}
	/** Something fell in, or a click hit the water. */
	splash(x: number, speed: number, radius: number): void {
		if (this.shore.water(x) < 1) return;
		this.quiet = 0;
		this.shore.splash(x, speed, radius);
		this.spray(x, clamp(Math.round((speed * radius) / 220), 2, 22), clamp(speed * 0.75, 60, 330));
		this.ring(x, radius);
		this.glimmer(x, 5, clamp(Math.round(speed / 40), 1, 9), radius + 8);
	}
	ring(x: number, size: number): void {
		if (this.rings.length > 12) this.rings.shift();
		this.rings.push({ x, size, life: RING_LIFE });
	}
	glimmer(x: number, depth: number, n: number, spread = 8): void {
		if (!this.dark) return;
		for (let i = 0; i < n; i++) {
			if (this.motes.length > 110) this.motes.shift();
			const span = between(0.7, 2.2);
			this.motes.push({ x: x + between(-spread, spread), depth: depth + between(0, 9), life: span, span });
		}
	}
	/** Loose sand flying up. */
	dust(x: number, y: number, n: number, speed: number, drift = 0): void {
		for (let i = 0; i < n; i++) {
			this.grains.add({
				x: x + between(-5, 5),
				y,
				vx: between(-1, 1) * speed * 0.6 + drift,
				vy: -speed * between(0.3, 1),
				size: between(0.6, 1.5),
				life: between(0.5, 1),
				color: Math.random() < 0.5 ? this.pal.sandLit : this.pal.sandMid,
			});
		}
	}
	love(x: number, y: number, n: number): void {
		for (let i = 0; i < n; i++) this.hearts.add({ x: x + between(-8, 8), y, vx: between(-22, 22), vy: between(-55, -25), size: between(2, 3.4), life: between(1, 1.7), color: "#ff6f91" });
	}

	private stepBits(dt: number): void {
		const { shore } = this;
		for (const bits of [this.drops, this.grains, this.puffs, this.sparks, this.hearts]) if (bits.list.length) bits.step(dt);
		for (const d of this.drops.list) {
			if (d.vy < 0 || d.y < this.surfaceY(d.x)) continue;
			d.life = 0;
			if (shore.water(d.x) > 1) {
				shore.ripple(d.x, d.size * 0.35);
				if (d.size > 1.7 && Math.random() < 0.25) this.ring(d.x, d.size);
			} else {
				const i = shore.column(d.x);
				shore.wet[i] = Math.max(shore.wet[i], 0.55);
			}
		}
		for (const b of this.grains.list) if (b.vy > 0 && b.y > this.surfaceY(b.x)) b.life = 0;
		for (const r of this.rings) r.life -= dt;
		if (this.rings.length && this.rings[0].life <= 0) this.rings.shift();
		for (const m of this.motes) {
			m.life -= dt;
			m.x += shore.flowAt(m.x) * dt * 0.8;
		}
		if (this.motes.length && this.motes[0].life <= 0) this.motes.shift();
	}
}

/** Pops a thing into the scene after a delay. */
export class Entrance {
	private age: number;
	constructor(
		delay: number,
		private span = 0.55,
	) {
		this.age = -delay;
	}
	step(dt: number): void {
		this.age += dt;
	}
	restart(delay = 0): void {
		this.age = -delay;
	}
	get open(): boolean {
		return this.age > 0;
	}
	get size(): number {
		return this.age <= 0 ? 0 : Math.max(0, easeOutBack(this.age / this.span));
	}
}

export interface Matter {
	bounce: number;
	/** How fast it slows down sliding or rolling over sand. */
	friction: number;
	/** Below 1 it floats, and that much of it is under water. */
	density: number;
	/** Round things roll; others settle with this side down. */
	rolls: boolean;
	airDrag?: number;
}

/** A loose thing with weight: thrown, bouncing on the sand, floating on the sea. */
export class Thing implements Point {
	vx = 0;
	vy = 0;
	angle = 0;
	spin = 0;
	/** Share of it that is under water. */
	sunk = 0;
	/** Used up or carried off; the scene drops it. */
	gone = false;
	private dryFor = 1;
	/** Resting on the sand. */
	grounded = false;
	held: Point | null = null;
	/** Stretch along its height; reacts to impacts. */
	squash = new Spring(1, 1, 420, 15);
	/** Told the speed of every knock against the ground. */
	onLand?: (speed: number) => void;

	constructor(
		readonly world: World,
		public x: number,
		public y: number,
		public r: number,
		readonly matter: Matter,
	) {}

	get moving(): boolean {
		return !!this.held || Math.hypot(this.vx, this.vy) > 60;
	}

	step(dt: number): void {
		const w = this.world;
		if (this.held) this.follow(this.held, dt);
		else {
			this.vy += GRAVITY * dt;
			const air = 1 - (this.matter.airDrag ?? 0.12) * dt;
			this.vx *= air;
			this.vy *= air;
		}
		this.float(dt);
		this.x += this.vx * dt;
		this.y += this.vy * dt;
		this.angle += this.spin * dt;
		this.land(dt);
		this.squash.step(dt);
		if (this.x < this.r || this.x > w.w - this.r) {
			this.x = clamp(this.x, this.r, Math.max(this.r, w.w - this.r));
			if (Math.abs(this.vx) > 90) this.squash.v -= 3;
			this.vx *= -0.55;
		}
		if (this.y < -w.h + this.r) {
			this.y = -w.h + this.r;
			this.vy = Math.abs(this.vy) * 0.4;
		}
	}

	private follow(to: Point, dt: number): void {
		const pull = Math.min(1, 26 * dt);
		this.vx = lerp(this.vx, clamp((to.x - this.x) * 17, -1500, 1500), pull * 1.6);
		this.vy = lerp(this.vy, clamp((to.y - this.y) * 17, -1500, 1500), pull * 1.6);
		// Held from above it swings after the hand.
		const hang = clamp(-this.vx * 0.0022, -1, 1);
		this.spin += (Math.sin(hang - this.angle) * 90 - this.spin * 7) * dt;
	}

	private float(dt: number): void {
		const { shore } = this.world;
		const depth = shore.water(this.x);
		const was = this.sunk;
		this.sunk = depth > 1 ? clamp((this.y + this.r - this.world.surfaceY(this.x)) / (2 * this.r), 0, 1) : 0;
		const fresh = was < 0.05 && this.dryFor > 0.3;
		this.dryFor = this.sunk ? 0 : this.dryFor + dt;
		if (!this.sunk) return;
		// Only a real plunge splashes: a boat hopping over waves would otherwise feed them for ever.
		const plunge = this.vy + shore.rise[shore.column(this.x)];
		if (fresh && plunge > 90) {
			this.world.splash(this.x, plunge, this.r);
			this.vy *= 0.6;
		} else if (this.held && Math.hypot(this.vx, this.vy) > 90) {
			shore.stir(this.x, this.vx, this.vy, dt);
			this.world.quiet = 0;
		}
		if (!this.held) this.vy -= (GRAVITY / this.matter.density) * this.sunk * dt;
		const hold = Math.min(1, 4.5 * this.sunk * dt);
		this.vy += (-shore.rise[shore.column(this.x)] - this.vy) * hold;
		this.vx += (shore.flowAt(this.x) * 0.9 - this.vx) * hold * 0.6;
		if (this.matter.rolls) this.spin *= 1 - Math.min(1, 1.6 * this.sunk * dt);
		else if (!this.held) {
			const level = this.world.tilt(this.x, this.r, "surface");
			this.spin += (Math.sin(level - this.angle) * 60 - this.spin * 3.4) * this.sunk * dt * 1.6;
		}
	}

	private land(dt: number): void {
		const w = this.world;
		const ground = w.groundY(this.x) - this.r;
		this.grounded = this.y >= ground - 0.4;
		if (this.y < ground) return;
		this.y = ground;
		const slope = w.shore.slope(this.x, this.r * 0.7, "ground");
		const len = Math.hypot(1, slope);
		const nx = -slope / len;
		const ny = -1 / len;
		const into = -(this.vx * nx + this.vy * ny);
		let along = this.vx * -ny + this.vy * nx;
		if (into <= 0) return;
		const bounced = into > 75 ? into * this.matter.bounce : 0;
		if (into > 75) {
			this.squash.v -= Math.min(11, into / 45);
			if (this.sunk < 0.5) w.dust(this.x, ground + this.r, clamp(Math.round(into / 70), 1, 7), into * 0.3, along * 0.15);
			this.onLand?.(into);
		}
		along *= 1 - Math.min(1, this.matter.friction * dt);
		// Loose sand holds a thing that barely moves, or the ball would always roll into the sea.
		if (Math.abs(along) < 16 && Math.abs(slope) < 0.5 && !bounced) along *= 0.8;
		this.vx = along * -ny + nx * bounced;
		this.vy = along * nx + ny * bounced;
		if (this.matter.rolls) this.spin = lerp(this.spin, along / this.r, 0.35);
		else if (!this.held) {
			const flat = Math.atan(-slope);
			this.spin += (Math.sin(flat - this.angle) * 130 - this.spin * 11) * dt * 2;
		}
	}
}

/** A little leap back to where something belongs, turning upright on the way. */
export class Hop {
	private k = 1;
	private from = { x: 0, y: 0, angle: 0 };
	to: Point = { x: 0, y: 0 };
	private span = 0.6;

	get active(): boolean {
		return this.k < 1;
	}
	start(t: Thing, to: Point): void {
		// The short way round back to upright.
		const angle = Math.atan2(Math.sin(t.angle), Math.cos(t.angle));
		this.from = { x: t.x, y: t.y, angle };
		this.to = to;
		this.span = 0.45 + Math.min(0.7, distance(t, to) / 420);
		this.k = 0;
		t.vx = t.vy = t.spin = 0;
	}
	/** Moves t along; true once it has landed. */
	step(t: Thing, dt: number): boolean {
		this.k = Math.min(1, this.k + dt / this.span);
		const k = this.k * this.k * (3 - 2 * this.k);
		t.x = lerp(this.from.x, this.to.x, k);
		t.y = lerp(this.from.y, this.to.y, k) - Math.sin(k * Math.PI) * (16 + Math.abs(this.to.x - this.from.x) * 0.18);
		t.angle = lerp(this.from.angle, 0, k);
		return this.k >= 1;
	}
}

/** Two round things push each other away; returns how hard they met. */
export function collide(a: Thing, b: Thing): number {
	const reach = a.r + b.r;
	const d = distance(a, b);
	if (d >= reach || d === 0) return 0;
	const nx = (b.x - a.x) / d;
	const ny = (b.y - a.y) / d;
	const ma = a.held ? 0 : 1 / (a.r * a.r * a.matter.density);
	const mb = b.held ? 0 : 1 / (b.r * b.r * b.matter.density);
	const sum = ma + mb;
	if (!sum) return 0;
	const push = (reach - d) / sum;
	a.x -= nx * push * ma;
	a.y -= ny * push * ma;
	b.x += nx * push * mb;
	b.y += ny * push * mb;
	const meet = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
	if (meet <= 0) return 0;
	const j = (1.5 * meet) / sum;
	a.vx -= nx * j * ma;
	a.vy -= ny * j * ma;
	b.vx += nx * j * mb;
	b.vy += ny * j * mb;
	if (meet > 60) {
		a.squash.v -= Math.min(6, meet / 70);
		b.squash.v -= Math.min(6, meet / 70);
	}
	return meet;
}

/** A press that stayed in place counts as a tap; one that moved carries the thing along. */
export function carry(world: World, thing: Thing, p: Point, tap: () => void, thrown?: (v: Point) => void): Drag {
	const offset = { x: thing.x - p.x, y: thing.y - p.y };
	const start = { ...p, t: world.t };
	let moved = false;
	return {
		move(q) {
			if (!moved && distance(q, start) < 4) return;
			moved = true;
			thing.held = { x: q.x + offset.x, y: q.y + offset.y };
		},
		end(_, v) {
			thing.held = null;
			if (!moved) return tap();
			const speed = Math.hypot(v.x, v.y);
			const k = speed > FASTEST_THROW ? FASTEST_THROW / speed : 1;
			thing.vx = v.x * k;
			thing.vy = v.y * k;
			thing.spin += v.x * k * 0.006;
			thrown?.({ x: thing.vx, y: thing.vy });
		},
	};
}

/** Follows a press without lifting anything: sand, trunks and other things that stay where they are. */
export function tug(world: World, p: Point, tap: () => void, move: (q: Point) => void, end: (v: Point) => void = () => {}): Drag {
	let moved = false;
	return {
		move(q) {
			moved ||= distance(p, q) > 4;
			if (moved) move(q);
		},
		end(_, v) {
			if (moved) end(v);
			else tap();
		},
	};
}
