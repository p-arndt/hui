/** A snowman with a mind of his own: three balls on springs, a face, two twigs and a temper. */
import { between, clamp, distance, easeOutBack, lerp, moveBody, pick, Spring, TAU } from "./kit";
import type { Point } from "./stage";
import { contactShadow, scarfTail, snowball, WOOLS, type HatStyle, type Shade } from "./winter-art";
import { coal, drawFace, type Face, type Mood } from "./winter-face";
import { Item, type ItemKind, type Wearer } from "./winter-items";
import { carry, GRAVITY, type Loose, type World } from "./winter-world";

type Act = "wave" | "tip" | "scowl" | "throw" | "sneeze" | "look" | "sway" | "taste";
const ACT_TIME: Record<Act, number> = { wave: 1.7, tip: 1.25, scowl: 1.1, throw: 1.05, sneeze: 1.5, look: 2.2, sway: 2.6, taste: 2 };
/** Too slow to need the full frame rate. */
const SLOW: readonly Act[] = ["look", "sway", "taste"];

/** When in the throw the arm has scooped, and when it lets go. */
const SCOOPED = 0.36;
const LET_GO = 0.78;
const BASE = 0;
const TORSO = 1;
const HEAD = 2;
/** Strokes over him within a second that count as tickling. */
const TICKLES = 3;
/** Falling faster than this he goes to pieces. */
const BREAKS_AT = 620;

interface Part extends Loose {
	turn: number;
	seed: number;
	/** Off the body, tumbling on its own. */
	loose: boolean;
	/** On its way back: 0 to 1, from where it was. */
	back: { from: Point; t: number } | null;
}

export interface SnowmanLook {
	hat: HatStyle;
	hatWool: Shade;
	scarf: Shade;
}

export function randomLook(december: boolean): SnowmanLook {
	const styles: HatStyle[] = december ? ["beanie", "santa", "pot", "beanie"] : ["beanie", "pot", "beanie", "top"];
	return { hat: pick(styles), hatWool: pick(WOOLS), scarf: pick(WOOLS) };
}

export class Snowman implements Wearer {
	parts: Part[];
	dress: Partial<Record<ItemKind, Item>> = {};
	items: Item[];
	/** The foot: where he stands. */
	vx = 0;
	vy = 0;
	held: Point | null = null;
	age = 0;
	/** Pulls his head off its place before it gives. */
	pull = { x: new Spring(0, 0, 320, 14), y: new Spring(0, 0, 320, 14) };
	squash = new Spring(0, 0, 210, 10);
	private lean = new Spring(0, 0, 95, 7);
	private nod = new Spring(0, 0, 120, 8);
	private arms = [new Spring(0.1, 0.1, 130, 11), new Spring(0.05, 0.05, 130, 11)];
	private gaze = { x: new Spring(-0.3, -0.3, 90, 14), y: new Spring(0, 0, 90, 14) };
	private wander: Point = { x: -0.4, y: 0 };
	private wanderLeft = 2;
	private blink = 0;
	private blinkIn = between(1, 3);
	mood: Mood = "calm";
	private moodLeft = 0;
	private act: { kind: Act; t: number } | null = null;
	private idleIn = between(5.5, 9);
	private waveRest = 1;
	private near = false;
	private strokes: { count: number; left: number; way: number } = { count: 0, left: 0, way: 0 };
	private foe: Point | null = null;
	private foeBy: Snowman | null = null;
	private snowOnFace = 0;
	private gather = 0;
	private readonly armRest = [between(-0.05, 0.3), between(-0.25, 0.15)];
	/** The hand holds a scooped ball. */
	private loaded = false;

	constructor(
		public x: number,
		public y: number,
		radii: readonly number[],
		look: SnowmanLook,
		/** Seconds until he is there: the resident is dropped in piece by piece, others pop to life. */
		private entrance: "built" | "dropped",
	) {
		this.parts = radii.map((r, i) => ({ x, y, vx: 0, vy: 0, r, held: null, turn: between(-0.4, 0.4), seed: i, loose: false, back: null }));
		const size = radii[HEAD];
		this.items = [
			new Item("scarf", this, look.scarf, "top", size),
			new Item("carrot", this, WOOLS[2], "top", size),
			new Item("hat", this, look.hatWool, look.hat, size),
		];
		this.place();
	}

	// ---- what others need to know ----

	get head(): Part {
		return this.parts[HEAD];
	}
	get headSize(): number {
		return this.head.r;
	}
	get whole(): boolean {
		return this.parts.every((p) => !p.loose);
	}
	get reach(): number {
		return Math.max(...this.parts.map((p) => p.r));
	}
	get moving(): boolean {
		return !!this.held || this.vy !== 0 || !this.whole || (!!this.act && !SLOW.includes(this.act.kind)) || this.age < 2 || Math.abs(this.squash.v) > 0.4;
	}

	spot(kind: ItemKind): { x: number; y: number; turn: number } | null {
		const { x, y, r, turn, back } = this.head;
		if (back) return null;
		if (kind === "hat") return { x: x + Math.sin(turn) * r * 0.77, y: y - Math.cos(turn) * r * 0.77, turn };
		if (kind === "scarf") {
			const torso = this.parts[TORSO];
			if (torso.loose || this.head.loose) return null;
			return { x: lerp(x, torso.x, 0.4), y: lerp(y, torso.y, 0.46) - r * 0.04, turn: this.lean.x * 0.7 };
		}
		const f = this.face();
		const aim = Math.atan2(this.gaze.y.x * 0.45 + 0.08, this.pointing());
		return { x: f.x, y: f.y + r * 0.12, turn: turn + aim };
	}

	dressed(item: Item, on: boolean): void {
		if (this.age < 1) return;
		if (on) {
			this.squash.v += 2.4;
			this.feel("joy", 1.6);
		} else if (this.mood !== "cross") this.feel("startled", 1.3);
	}

	contains(p: Point): "head" | "body" | null {
		if (distance(p, this.head) < this.head.r * 1.05) return "head";
		return this.parts.some((b) => distance(p, b) < b.r * 1.03) ? "body" : null;
	}

	// ---- what happens to him ----

	feel(mood: Mood, seconds: number): void {
		this.mood = mood;
		this.moodLeft = seconds;
	}

	click(): void {
		if (!this.whole) return;
		this.hop(150);
		this.feel("joy", 1.7);
		this.play("tip");
	}

	/** Slid along the ground by something heavy. */
	pushed(dx: number): void {
		this.x += dx;
		this.lean.v -= clamp(dx * 0.35, -1.2, 1.2);
		if (this.mood !== "cross") this.feel("startled", 0.7);
	}

	sneeze(): void {
		if (this.whole) this.play("sneeze");
	}

	giggle(): void {
		this.feel("joy", 1.3);
		this.squash.v += between(1.6, 2.6) * (Math.random() < 0.5 ? -1 : 1);
		this.lean.v += between(-3, 3);
	}

	hop(speed: number): void {
		if (this.vy !== 0 || this.held) return;
		this.vy = -speed * Math.sqrt(this.parts[BASE].r / 19);
		this.squash.v -= 2.5;
	}

	grow(): void {
		this.squash.x = -0.35;
		this.hop(210);
		this.feel("joy", 2.4);
		this.play("wave");
	}

	/** Struck by a ball: the hat goes, and somebody will get one back. */
	hit(world: World, vx: number, vy: number, where: "head" | "body", from: Point | null, by: Snowman | null, revenge = true): void {
		const push = clamp(vx / 420, -1, 1);
		this.lean.v += push * 7;
		this.nod.v += push * (where === "head" ? 12 : 4);
		this.squash.v += 2;
		if (where === "head") {
			this.snowOnFace = 1;
			this.dress.hat?.knockOff(vx * 0.35 + push * 60, -230 - Math.abs(vy) * 0.12);
		}
		world.puff(this.head.x, this.head.y, 6, 70);
		if (!revenge) return this.feel("startled", 1.6);
		this.foe = from;
		this.foeBy = by;
		this.feel("cross", 3);
		this.play("scowl");
	}

	/** Goes to pieces, and pulls himself together later. */
	shatter(world: World, vx: number): void {
		if (this.age < 0.8) return;
		this.held = null;
		this.act = null;
		this.loaded = false;
		this.pull.x.x = this.pull.y.x = 0;
		for (const kind of ["hat", "carrot", "scarf"] as const) {
			const item = this.dress[kind];
			item?.knockOff(vx * between(0.2, 0.6) + between(-70, 70), between(-330, -180));
			item?.hurry(between(6.5, 8.5));
		}
		this.parts.forEach((p, i) => {
			p.loose = true;
			p.back = null;
			p.vx = vx * between(0.25, 0.75) + between(-60, 60);
			p.vy = -between(90, 170) * (1 + i * 0.4);
			world.puff(p.x, p.y, 8, 90);
		});
		this.gather = between(3, 4);
		this.vx = this.vy = 0;
		this.feel("dizzy", 6);
	}

	/** The head comes away in the hand. */
	behead(world: World): void {
		const { head } = this;
		head.loose = true;
		this.act = null;
		this.loaded = false;
		world.puff(head.x, head.y + head.r * 0.7, 9, 70);
		this.pull.x.x = this.pull.y.x = 0;
		this.lean.v += 3;
		this.gather = 12;
		this.feel("dizzy", 999);
		const { scarf } = this.dress;
		if (scarf) {
			scarf.knockOff(between(-40, 40), -60);
			scarf.hurry(1);
		}
	}

	/** Sets the head back on when it is let go close to the neck. */
	rehead(world: World): boolean {
		if (!this.head.loose || this.parts[TORSO].loose) return false;
		if (distance(this.head, this.neck()) > this.head.r * 1.7) return false;
		this.attach(HEAD, world);
		return true;
	}

	private attach(i: number, world: World): void {
		const p = this.parts[i];
		p.loose = false;
		p.back = null;
		p.held = null;
		p.vx = p.vy = 0;
		p.turn = between(-0.25, 0.25);
		this.squash.v += 3;
		world.puff(p.x, p.y + p.r * 0.6, 7, 60);
		if (i === HEAD) this.feel("joy", 1.8);
	}

	private play(kind: Act): void {
		this.act = { kind, t: 0 };
		this.loaded = false;
	}

	// ---- one step ----

	step(dt: number, world: World): void {
		this.age += dt;
		this.stand(dt, world);
		this.think(dt, world);
		this.perform(dt, world);
		for (const s of [this.squash, this.lean, this.nod, this.gaze.x, this.gaze.y, this.pull.x, this.pull.y, ...this.arms]) s.step(dt);
		this.squash.x = clamp(this.squash.x, -0.4, 0.4);
		this.place();
		this.parts.forEach((p, i) => p.loose && this.tumble(p, i, dt, world));
		if (!this.whole) this.regather(dt, world);
	}

	private stand(dt: number, world: World): void {
		const ground = world.floorAt(this.x) + this.sink();
		const base = this.parts[BASE];
		if (base.loose) return;
		if (this.held) {
			const before = this.vx;
			this.vx = (this.held.x - this.x) * 13;
			this.vy = (this.held.y - this.y) * 13;
			this.x += this.vx * dt;
			this.y = Math.min(this.y + this.vy * dt, ground);
			this.lean.target = clamp(this.vx * 0.0016, -0.5, 0.5);
			this.lean.v += (this.vx - before) * 0.004;
			return;
		}
		this.lean.target = 0;
		const airborne = this.y < ground - 0.6 || this.vy < 0;
		if (!airborne) {
			this.y = ground;
			this.vy = 0;
			this.vx = 0;
		} else {
			this.vy += GRAVITY * dt;
			this.x += this.vx * dt;
			this.y += this.vy * dt;
			if (this.y >= ground) this.land(ground, world);
		}
		const { w } = world.stage;
		const inside = clamp(this.x, Math.min(w / 2, base.r), Math.max(w / 2, w - base.r));
		if (inside !== this.x) {
			if (Math.abs(this.vx) > 420) this.shatter(world, -this.vx * 0.5);
			this.x = inside;
			this.vx *= -0.4;
		}
	}

	private land(ground: number, world: World): void {
		const speed = this.vy;
		this.y = ground;
		this.vy = 0;
		if (speed > BREAKS_AT || Math.abs(this.vx) > BREAKS_AT) return this.shatter(world, this.vx);
		this.lean.v += this.vx * 0.012;
		this.vx = 0;
		this.squash.v += clamp(speed * 0.018, 1, 6.5);
		const { r } = this.parts[BASE];
		if (speed < 80) return;
		world.puff(this.x - r * 0.8, ground, 5, 40, -30, -20);
		world.puff(this.x + r * 0.8, ground, 5, 40, 30, -20);
	}

	private sink(): number {
		return this.parts[BASE].r * 0.14;
	}

	private neck(): Point {
		const torso = this.parts[TORSO];
		const d = (torso.r + this.head.r) * 0.83 * (1 - this.squash.x * 0.8);
		const a = this.lean.x * 1.5 + this.nod.x * 0.12;
		return { x: torso.x + Math.sin(a) * d, y: torso.y - Math.cos(a) * d };
	}

	/** Stacks the parts that are where they belong. */
	private place(): void {
		const [base, torso, head] = this.parts;
		const q = this.squash.x;
		if (!base.loose) {
			base.x = this.x;
			base.y = this.y - base.r * 0.92 * (1 - q);
		}
		if (!torso.loose) {
			const d = (base.r + torso.r) * 0.76 * (1 - q);
			torso.x = base.x + Math.sin(this.lean.x) * d;
			torso.y = base.y - Math.cos(this.lean.x) * d;
		}
		if (!head.loose) {
			const neck = this.neck();
			head.x = neck.x + this.pull.x.x;
			head.y = neck.y + this.pull.y.x;
			head.turn = this.lean.x * 0.9 + this.nod.x * 0.35 + this.gaze.x.x * 0.07 + this.pull.x.x * 0.02;
		}
		if (this.entrance === "dropped" && this.age < 1.6) {
			this.parts.forEach((p, i) => (p.y -= 130 * (1 - this.arrival(i)) ** 2 * (this.arrival(i) < 1 ? 1 : 0)));
		}
	}

	/** 0 to 1 while a part falls into place at the start; the clothes come last. */
	private arrival(i: number): number {
		if (this.entrance === "built") return i <= HEAD ? 1 : clamp((this.age - 0.12 * (i - HEAD)) / 0.3, 0, 1);
		return clamp((this.age - 0.35 - i * 0.2) / 0.32, 0, 1);
	}

	private tumble(p: Part, i: number, dt: number, world: World): void {
		if (p.back) return;
		if (p.held) {
			carry(p, dt, 22);
			p.turn = lerp(p.turn, clamp(p.vx * 0.001, -0.6, 0.6), dt * 8);
			return;
		}
		const hit = moveBody(p, world.stage, dt, { bounce: 0.3, friction: 1.6, floor: world.floorAt(p.x) + p.r * 0.14 });
		p.turn += (p.vx / p.r) * dt;
		if (hit > 120) world.puff(p.x, p.y + p.r, 5, 45, 0, -20);
		if (i !== HEAD || Math.abs(p.vx) > 12) return;
		const upright = Math.round(p.turn / TAU) * TAU;
		p.turn = lerp(p.turn, upright, dt * 3);
	}

	/** Pieces find back together from the bottom up. */
	private regather(dt: number, world: World): void {
		if (this.head.held) {
			this.gather = 12;
			return;
		}
		this.gather -= dt;
		if (this.gather > 0) return;
		const i = this.parts.findIndex((p) => p.loose);
		const p = this.parts[i];
		if (i === BASE) {
			this.x = p.x;
			this.y = world.floorAt(p.x) + this.sink();
			this.attach(BASE, world);
			this.gather = 0.25;
			return;
		}
		p.back ??= { from: { x: p.x, y: p.y }, t: 0 };
		p.back.t += dt / 0.5;
		const k = Math.min(1, p.back.t);
		const below = this.parts[i - 1];
		const goal = i === HEAD ? this.neck() : { x: below.x, y: below.y - (below.r + p.r) * 0.76 };
		p.x = lerp(p.back.from.x, goal.x, k);
		p.y = lerp(p.back.from.y, goal.y, k) - Math.sin(k * Math.PI) * 34;
		p.turn += dt * 9 * (1 - k);
		if (k < 1) return;
		this.attach(i, world);
		this.gather = 0.2;
	}

	/** Mood, eyes, blinking, and when to do what of his own accord. */
	private think(dt: number, world: World): void {
		const { pointer } = world.stage;
		this.moodLeft -= dt;
		if (this.moodLeft <= 0 && this.whole) this.mood = "calm";
		if (this.mood === "dizzy" && this.whole) this.moodLeft = Math.min(this.moodLeft, 0.6);
		this.snowOnFace = Math.max(0, this.snowOnFace - dt * 0.7);
		this.blinkIn -= dt;
		if (this.blinkIn <= 0) {
			this.blink = 1;
			this.blinkIn = Math.random() < 0.2 ? 0.22 : between(1.8, 5.5);
		}
		this.blink = Math.max(0, this.blink - dt * 7);

		const away = distance(pointer, this.head);
		const size = this.head.r / 10.5;
		const sees = pointer.inside && away < 460 * size;
		this.lookAt(dt, world, sees);
		if (this.age < 2) return;
		if (world.peril && !this.held && Math.abs(world.peril.x - this.x) < 220 * size) this.feel("startled", 0.5);

		this.waveRest -= dt;
		const near = pointer.inside && away < 95 * size;
		if (near && !this.near && this.waveRest <= 0 && !this.act && this.mood === "calm" && !pointer.down) {
			this.play("wave");
			this.waveRest = between(9, 16);
		}
		if (near || !pointer.inside || away > 150 * size) this.near = near;
		this.tickle(dt, world);

		if (this.act || !this.whole || this.held) return;
		this.idleIn -= dt;
		if (this.idleIn > 0) return;
		this.idleIn = between(6, 17);
		this.play(pick<Act>(["look", "look", "sway", "taste", "sneeze", "tip"]));
	}

	private lookAt(dt: number, world: World, sees: boolean): void {
		const target = world.peril ?? (this.act && this.foe && this.mood === "cross" ? this.foe : sees ? world.stage.pointer : null);
		if (target) {
			const dx = target.x - this.head.x;
			const dy = target.y - this.head.y;
			const d = Math.hypot(dx, dy) + this.head.r * 3;
			this.gaze.x.target = clamp((dx / d) * 1.15, -1, 1);
			this.gaze.y.target = clamp((dy / d) * 1.15, -1, 1);
			return;
		}
		this.wanderLeft -= dt;
		if (this.wanderLeft <= 0) {
			this.wanderLeft = between(1.6, 5);
			this.wander = { x: between(0.25, 0.9) * (Math.random() < 0.65 ? -1 : 1), y: between(-0.4, 0.3) };
		}
		this.gaze.x.target = this.wander.x;
		this.gaze.y.target = this.wander.y;
	}

	private tickle(dt: number, world: World): void {
		const { pointer } = world.stage;
		const s = this.strokes;
		s.left -= dt;
		if (s.left <= 0) s.count = 0;
		if (pointer.down || !pointer.inside || Math.abs(pointer.vx) < 60 || !this.contains(pointer)) return;
		const way = Math.sign(pointer.vx);
		this.lean.v += pointer.vx * 0.0011;
		if (way === s.way) return;
		s.way = way;
		s.count++;
		s.left = 1;
		if (s.count >= TICKLES && this.mood !== "cross" && this.whole) {
			this.giggle();
			this.act = null;
			if (s.count > 7 && this.dress.hat) this.dress.hat.lift.v = 5;
		}
	}

	/** Plays the running act: where the arms are, and the moments something happens. */
	private perform(dt: number, world: World): void {
		const { t: clock } = world.stage;
		const [left, right] = this.arms;
		const joy = this.mood === "joy" ? 0.55 + Math.sin(this.age * 13) * 0.2 : 0;
		const alarm = this.mood === "startled" || this.held ? 0.8 + Math.sin(this.age * 21) * 0.3 : 0;
		const grope = this.head.loose ? 0.7 + Math.sin(this.age * 4.4) * 0.5 : 0;
		const lifted = Math.max(joy, alarm, grope);
		left.target = Math.max(lifted, this.armRest[0] + Math.sin(clock * 0.9) * 0.05);
		right.target = Math.max(grope ? 0.7 - Math.sin(this.age * 5.1) * 0.5 : lifted, this.armRest[1] + Math.sin(clock * 0.7 + 2) * 0.05);
		this.nod.target = 0;
		if (!this.act) return;
		const { kind } = this.act;
		const before = this.act.t;
		const t = (this.act.t += dt);
		const passes = (at: number) => before < at && t >= at;
		if (kind === "wave") left.target = 1 + Math.sin(t * 12) * 0.42;
		else if (kind === "tip") this.tip(t);
		else if (kind === "scowl") {
			this.nod.target = Math.sin(t * 17) * 0.8 * (t < 0.7 ? 1 : 0);
			left.target = right.target = -0.55;
		} else if (kind === "throw") this.throwBack(t, passes, world);
		else if (kind === "sneeze") this.achoo(t, passes, world);
		else if (kind === "sway") this.lean.target = Math.sin(t * 4.8) * 0.09;
		else if (kind === "taste") this.nod.target = t < 1.6 ? -0.5 : 0;
		if (t < ACT_TIME[kind]) return;
		this.act = null;
		if (kind === "scowl" && this.whole) this.play("throw");
	}

	private tip(t: number): void {
		const { hat } = this.dress;
		this.arms[0].target = t < 0.95 ? 1.32 : 0.2;
		this.nod.target = t > 0.25 && t < 0.85 ? 0.7 : 0;
		if (hat) hat.lift.target = t > 0.22 && t < 0.85 ? 0.62 : 0;
	}

	private achoo(t: number, passes: (at: number) => boolean, world: World): void {
		if (t < 0.75) {
			this.nod.target = -1.1 * Math.min(1, t * 2);
			this.squash.target = -0.07 * Math.min(1, t * 2);
			return;
		}
		this.squash.target = 0;
		if (!passes(0.75)) return;
		const f = this.face();
		const way = this.pointing() < 0 ? -1 : 1;
		this.squash.v += 5;
		this.nod.v += way * 9;
		world.puff(f.x + way * 4, f.y + 3, 14, 60, way * 130, 10);
		if (this.dress.hat) this.dress.hat.lift.v = 9;
	}

	private throwBack(t: number, passes: (at: number) => boolean, world: World): void {
		const arm = this.arms[this.throwSide(world)];
		if (t < SCOOPED) {
			arm.target = -1.15;
			this.squash.target = 0.13;
		} else if (t < LET_GO) {
			arm.target = 0.95;
			this.squash.target = -0.05;
		} else {
			arm.target = 0.1;
			this.squash.target = 0;
		}
		if (passes(SCOOPED)) {
			this.loaded = true;
			const hand = this.hand(this.throwSide(world));
			world.puff(hand.x, world.floorAt(hand.x), 6, 40, 0, -40);
			world.snow.carve(hand.x, 5 * world.k, 3 * world.k);
		}
		if (!passes(LET_GO)) return;
		this.loaded = false;
		const { pointer } = world.stage;
		const target = this.foeBy ? this.foe : pointer.inside ? pointer : this.foe;
		if (!target) return;
		this.lean.v += Math.sign(target.x - this.x) * 3;
		world.throwAt(this.hand(this.throwSide(world)), target, Math.max(3, this.head.r * 0.45), this, !this.foeBy);
	}

	private throwSide(world: World): number {
		const target = this.foe ?? world.stage.pointer;
		return target.x < this.x ? 0 : 1;
	}

	/** Starts a snowball fight, unless he is busy with something else. */
	attack(other: Snowman): boolean {
		if (this.act || !this.whole || this.held) return false;
		this.foe = other.head;
		this.foeBy = other;
		this.feel("joy", 1.4);
		this.play("throw");
		return true;
	}

	resize(sx: number, sk: number, world: World): void {
		this.x *= sx;
		this.held = null;
		for (const p of this.parts) {
			p.r *= sk;
			p.x *= sx;
			p.held = null;
			p.y = Math.min(p.y, world.stage.h - p.r);
		}
		const { r } = this.parts[BASE];
		this.x = clamp(this.x, r, Math.max(r, world.stage.w - r));
		this.y = world.floorAt(this.x) + this.sink();
		this.vx = this.vy = 0;
		this.place();
	}

	// ---- drawing ----

	private face(): Point {
		const { x, y, r, turn } = this.head;
		const fx = this.gaze.x.x * r * 0.32;
		const fy = this.gaze.y.x * r * 0.2;
		return { x: x + fx * Math.cos(turn) - fy * Math.sin(turn), y: y + fx * Math.sin(turn) + fy * Math.cos(turn) };
	}

	/** How far the nose sticks out to the side: hardly at all when he looks straight ahead. */
	private pointing(): number {
		const x = this.gaze.x.x;
		return clamp(x * 1.1 + (x < 0 ? -0.22 : 0.22), -1, 1);
	}

	private hand(side: number): Point {
		const torso = this.parts[TORSO];
		const way = side === 0 ? -1 : 1;
		const a = this.arms[side].x;
		const reach = torso.r * 1.5;
		return { x: torso.x + way * (torso.r * 0.8 + Math.cos(a) * reach), y: torso.y - torso.r * 0.15 - Math.sin(a) * reach };
	}

	draw(g: CanvasRenderingContext2D, world: World): void {
		const { dark } = world.stage;
		const [base, torso, head] = this.parts;
		const q = this.squash.x;
		if (this.arrival(BASE) > 0) snowball(g, base, dark, 1 + q * 0.7, 1 - q);
		if (this.arrival(TORSO) > 0) {
			if (!torso.loose) this.drawArm(g, 0, dark);
			if (!torso.loose) this.drawArm(g, 1, dark);
			snowball(g, torso, dark, 1 + q * 0.6, 1 - q);
			this.drawButtons(g);
		}
		if (this.arrival(HEAD) > 0) {
			snowball(g, head, dark, 1 + q * 0.4, 1 - q * 0.6);
			drawFace(g, head, this.expression());
		}
		if (this.loaded) {
			const hand = this.hand(this.throwSide(world));
			snowball(g, { ...hand, r: head.r * 0.45, turn: 0, seed: 1 }, dark);
		}
		this.drawClothes(g);
	}

	drawShadow(g: CanvasRenderingContext2D, world: World): void {
		const grounded = this.parts[BASE].loose ? this.parts : [this.parts[BASE], ...(this.head.loose ? [this.head] : [])];
		for (const p of grounded) {
			const floor = world.floorAt(p.x);
			contactShadow(g, p.x, floor, p.r * this.arrival(BASE), Math.max(0, floor - p.y - p.r * 0.9));
		}
	}

	private drawClothes(g: CanvasRenderingContext2D): void {
		const { scarf, carrot, hat } = this.dress;
		const torso = this.parts[TORSO];
		if (scarf && this.arrival(3) > 0) {
			g.save();
			g.translate(scarf.x + this.head.r * 0.5, scarf.y + this.head.r * 0.25);
			g.scale(scarf.size * easeOutBack(this.arrival(3)), scarf.size * easeOutBack(this.arrival(3)));
			g.rotate(-this.lean.x * 1.2 - 0.12);
			scarfTail(g, scarf.wool, clamp(this.lean.v * -0.05 - this.vx * 0.002, -1, 1) + 0.12, clamp((torso.r / this.head.r) * 1.05, 0.9, 1.5));
			g.restore();
			scarf.draw(g);
		}
		if (carrot && this.arrival(3) > 0) carrot.draw(g, (0.35 + Math.abs(this.pointing()) * 1.05) * easeOutBack(this.arrival(3)));
		if (hat && this.arrival(4) > 0) {
			const drop = this.entrance === "dropped" ? (1 - this.arrival(4)) * 90 : 0;
			g.save();
			g.translate(0, -drop);
			hat.draw(g);
			g.restore();
		}
	}

	private drawArm(g: CanvasRenderingContext2D, side: number, dark: boolean): void {
		const torso = this.parts[TORSO];
		const way = side === 0 ? -1 : 1;
		const a = this.arms[side].x;
		const reach = torso.r * 1.5;
		g.save();
		g.translate(torso.x + way * torso.r * 0.7, torso.y - torso.r * 0.15);
		g.scale(way * reach, reach);
		g.rotate(-a);
		g.lineCap = "round";
		g.lineJoin = "round";
		for (const [color, width, dy] of [
			[dark ? "#6b4b38" : "#5b3f30", 0.125, 0],
			[dark ? "#b48a66" : "#94704f", 0.045, -0.03],
		] as const) {
			g.strokeStyle = color;
			g.lineWidth = width;
			g.beginPath();
			g.moveTo(0, dy);
			g.quadraticCurveTo(0.42, 0.13 + dy, 0.78, dy);
			g.lineTo(1.08, -0.1 + dy);
			g.moveTo(0.78, dy);
			g.lineTo(1.1, 0.1 + dy);
			g.moveTo(0.72, dy);
			g.lineTo(0.88, -0.24 + dy);
			g.stroke();
		}
		g.restore();
	}

	private drawButtons(g: CanvasRenderingContext2D): void {
		const { x, y, r, turn, loose } = this.parts[TORSO];
		g.save();
		g.translate(x, y);
		g.rotate(loose ? turn : this.lean.x);
		const shift = loose ? 0 : this.gaze.x.x * r * 0.14;
		for (const by of [0.12, 0.52]) coal(g, shift, by * r, r * 0.095);
		g.restore();
	}

	/** What his face shows: without a body, or in somebody's hand, more than his mood alone. */
	private expression(): Face {
		const { head, act } = this;
		const mood = head.held || (head.loose && this.mood !== "dizzy") ? "startled" : this.mood;
		const during = (kind: Act, from: number, to: number) => act?.kind === kind && act.t > from && act.t < to;
		return {
			mood,
			gaze: { x: this.gaze.x.x, y: this.gaze.y.x },
			blink: this.blink,
			age: this.age,
			inhaling: during("sneeze", 0, 0.75),
			squeezed: during("sneeze", 0.35, 1.05),
			tasting: during("taste", 0.3, 1.7),
			snow: this.snowOnFace,
		};
	}
}
