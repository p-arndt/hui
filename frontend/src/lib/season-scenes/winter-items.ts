/** Hats, carrots and scarves: worn by a snowman (or a penguin), or loose with a body of their own. */
import { between, clamp, distance, lerp, moveBody, Spring } from "./kit";
import type { Point } from "./stage";
import { carrot, hat, HAT_HEIGHT, scarfBand, scarfTail, type HatStyle, type Shade } from "./winter-art";
import { carry, type Loose, type World } from "./winter-world";

export type ItemKind = "hat" | "carrot" | "scarf";

/** Somebody with a head to dress. */
export interface Wearer {
	readonly dress: Partial<Record<ItemKind, Item>>;
	readonly headSize: number;
	/** Where an item of that kind sits, or null while there is no head to put it on. */
	spot(kind: ItemKind): { x: number; y: number; turn: number } | null;
	/** Told when something was put on or taken off. */
	dressed?(item: Item, on: boolean): void;
}

/** Seconds a lost item waits to be put back by hand before it finds its own way home. */
const PATIENCE = 16;
const HOP_TIME = 0.75;
/** How far below its own origin each kind touches the ground, in head radii. */
const FOOT: Record<ItemKind, number> = { hat: 0.12, carrot: 0.2, scarf: 0.32 };

export class Item implements Loose {
	x = 0;
	y = 0;
	vx = 0;
	vy = 0;
	r = 1;
	turn = 0;
	spin = 0;
	held: Point | null = null;
	worn: Wearer | null = null;
	/** Seconds it has been lying about. */
	idle = 0;
	/** Just knocked off, so it must not fall straight back on. */
	fresh = 0;
	/** Snow settled on it, 0 to 1. */
	snow = 0;
	/** Raised off the head: tipping, hovering, being knocked. */
	lift = new Spring(0, 0, 220, 13);
	/** Swinging end of a scarf, or the tip of a pointed hat. */
	sway = new Spring(0, 0, 60, 5);
	private hop: { from: Point; t: number } | null = null;
	/** Stuck to a rolling ball: it goes round with it. */
	stuck: { to: { x: number; y: number; r: number; turn: number }; angle: number; far: number } | null = null;

	constructor(
		readonly kind: ItemKind,
		readonly home: Wearer,
		readonly wool: Shade,
		readonly style: HatStyle = "top",
		public size = 10,
	) {
		this.putOn(home);
	}

	get loose(): boolean {
		return !this.worn && !this.held;
	}
	get moving(): boolean {
		return !this.worn && (!!this.held || !!this.hop || !!this.stuck || Math.hypot(this.vx, this.vy) > 14);
	}

	putOn(who: Wearer): void {
		const old = who.dress[this.kind];
		if (old && old !== this) old.knockOff(between(-90, 90), -190);
		this.worn = who;
		who.dress[this.kind] = this;
		this.held = this.hop = this.stuck = null;
		this.idle = 0;
		this.lift.x = 0.5;
		this.lift.v = 0;
		who.dressed?.(this, true);
	}

	takeOff(): void {
		const who = this.worn;
		if (!who) return;
		delete who.dress[this.kind];
		this.worn = null;
		this.idle = 0;
		who.dressed?.(this, false);
	}

	knockOff(vx: number, vy: number): void {
		this.takeOff();
		this.vx = vx;
		this.vy = vy;
		this.spin = vx * 0.03 + between(-3, 3);
		this.fresh = 0.45;
	}

	/** The nearest head this could go on from where it is. */
	headNear(world: World, reach: number): Wearer | null {
		let best: Wearer | null = null;
		let nearest = Infinity;
		for (const who of world.wearers) {
			const spot = who.spot(this.kind);
			if (!spot) continue;
			const d = distance(spot, this);
			if (d < Math.max(who.headSize, this.size) * reach && d < nearest) {
				best = who;
				nearest = d;
			}
		}
		return best;
	}

	step(dt: number, world: World): void {
		this.lift.step(dt);
		this.sway.target = clamp(-this.vx * 0.004 * (this.worn ? 0 : 1), -1.1, 1.1);
		this.sway.step(dt);
		this.fresh = Math.max(0, this.fresh - dt);
		const want = (this.worn ?? this.home).headSize;
		this.size = lerp(this.size, want, Math.min(1, dt * 6));
		this.r = this.size * FOOT[this.kind];
		if (this.worn) this.follow(this.worn);
		else if (this.held) {
			carry(this, dt, 30);
			this.turn = lerp(this.turn, clamp(this.vx * 0.0011, -0.7, 0.7), dt * 10);
			this.idle = 0;
		} else if (this.stuck) this.ride();
		else if (this.hop) this.hopHome(dt);
		else this.tumble(dt, world);
	}

	private follow(who: Wearer): void {
		const spot = who.spot(this.kind);
		if (!spot) return;
		this.vx = this.vy = 0;
		this.x = spot.x;
		this.y = spot.y;
		this.turn = spot.turn;
	}

	private ride(): void {
		const { to, angle, far } = this.stuck!;
		this.x = to.x + Math.cos(angle + to.turn) * far;
		this.y = to.y + Math.sin(angle + to.turn) * far;
		this.turn = angle + to.turn + Math.PI / 2;
		this.idle = 0;
	}

	private hopHome(dt: number): void {
		const hop = this.hop!;
		const goal = this.home.spot(this.kind);
		if (!goal || this.home.dress[this.kind]) {
			this.hop = null;
			this.vx = this.vy = 0;
			return;
		}
		hop.t += dt / HOP_TIME;
		const k = Math.min(1, hop.t);
		const high = 26 + Math.abs(goal.x - hop.from.x) * 0.18;
		this.x = lerp(hop.from.x, goal.x, k);
		this.y = lerp(hop.from.y, goal.y, k) - Math.sin(k * Math.PI) * high;
		this.turn = Math.sin(k * Math.PI) * 0.7 * Math.sign(goal.x - hop.from.x || 1) + goal.turn * k;
		if (k >= 1) this.putOn(this.home);
	}

	private tumble(dt: number, world: World): void {
		const airborne = this.y < world.floorAt(this.x) - this.r - 1.5;
		const drag = airborne ? { hat: 1.1, scarf: 2.6, carrot: 0.1 }[this.kind] : 0;
		this.vx -= this.vx * drag * dt;
		if (this.vy > 0) this.vy -= this.vy * drag * dt;
		const hit = moveBody(this, world.stage, dt, { gravity: 760, bounce: 0.32, friction: 4, floor: world.floorAt(this.x) - this.r * (this.kind === "scarf" ? 0.7 : -0.2) });
		if (hit > 90) {
			world.puff(this.x, this.y, 4, 30, 0, -20);
			this.spin *= -0.4;
		}
		if (airborne) this.turn += this.spin * dt;
		else {
			this.spin = 0;
			const flat = Math.round(this.turn / (Math.PI * 2)) * Math.PI * 2 + (this.kind === "carrot" ? 0.12 : 0.1);
			this.turn = lerp(this.turn, flat, Math.min(1, dt * 9));
		}
		if (this.fresh === 0 && airborne && this.vy > 0) {
			const who = this.headNear(world, 1.15);
			if (who && !who.dress[this.kind]) return this.putOn(who);
		}
		this.idle += dt;
		if (this.idle > PATIENCE && !this.home.dress[this.kind] && this.home.spot(this.kind)) {
			this.hop = { from: { x: this.x, y: this.y }, t: 0 };
			this.idle = 0;
		}
	}

	/** Comes back sooner than patience would allow. */
	hurry(seconds: number): void {
		this.idle = Math.max(this.idle, PATIENCE - seconds);
	}

	contains(p: Point): boolean {
		const dx = (p.x - this.x) / this.size;
		const dy = (p.y - this.y) / this.size;
		const c = Math.cos(this.turn);
		const n = Math.sin(this.turn);
		const x = dx * c + dy * n;
		const y = dy * c - dx * n;
		// Loose things are small on a big floor and get a little more room.
		const slack = this.worn ? 0 : 0.25;
		if (this.kind === "hat") return Math.abs(x) < 0.95 + slack && y < 0.2 + slack && y > -HAT_HEIGHT[this.style] - this.lift.x - 0.15 - slack;
		if (this.kind === "carrot") return x > -0.2 - slack && x < 1.15 + slack && Math.abs(y) < 0.24 + slack;
		return Math.abs(x) < 1 + slack && Math.abs(y - 0.1) < 0.32 + slack;
	}

	/** reach is how much of a carrot is seen: a worn one points at whatever its wearer looks at. */
	draw(g: CanvasRenderingContext2D, reach = 1.35): void {
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.turn);
		g.scale(this.size, this.size);
		if (this.kind === "hat") {
			g.translate(0, -this.lift.x);
			g.rotate(this.lift.x * 0.5);
			hat(g, this.style, this.wool, this.snow, this.sway.x * 0.3);
		} else if (this.kind === "carrot") {
			g.scale(1 + this.lift.x * 0.4, 1 + this.lift.x * 0.4);
			// Pointing left it is turned half round; flipped, so its light still comes from above.
			if (Math.cos(this.turn) < 0) g.scale(1, -1);
			carrot(g, reach);
		} else if (this.worn) {
			scarfBand(g, this.wool);
		} else {
			g.save();
			g.translate(-0.55, 0.05);
			g.rotate(this.held || Math.abs(this.vy) > 40 ? 0 : 1.15);
			scarfTail(g, this.wool, this.sway.x + 0.3);
			g.restore();
			scarfBand(g, this.wool);
		}
		g.restore();
	}
}
