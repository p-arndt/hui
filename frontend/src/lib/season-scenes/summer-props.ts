/** What stands in the sand and can be pulled out of it: the parasol and the ice cream. */
import { Spring, between, clamp, lerp, pick } from "./kit";
import type { Drag, Point } from "./stage";
import { oval, tone, type G } from "./summer-art";
import { drawIceCream, drawParasol, type Scoop } from "./summer-figures";
import { groundShadow } from "./summer-shore-art";
import { Entrance, Hop, Thing, carry, type Toy, type World } from "./summer-world";

/** From the foot of the parasol's pole to its middle, and how deep it stands in the sand. */
const PARASOL = { middle: 27, sunk: 5 };

export class Parasol extends Thing implements Toy {
	readonly cursor = "grab";
	private open = new Spring(0, 0, 230, 10);
	private lean = new Spring(0, 0, 90, 5);
	private planted = true;
	private hop = new Hop();
	private idle = 0;
	private entrance = new Entrance(0.25, 0.5);
	private snapAt = 0.75;

	constructor(
		world: World,
		public home: number,
	) {
		super(world, home, 0, 9, { bounce: 0.35, friction: 2, density: 0.35, rolls: false, airDrag: 0.6 });
	}
	private upright(x: number): Point {
		return { x, y: this.world.groundY(x) + PARASOL.sunk - PARASOL.middle };
	}
	get isOpen(): boolean {
		return this.open.target > 0.5;
	}

	step(dt: number): void {
		this.entrance.step(dt);
		this.snapAt -= dt;
		if (this.snapAt < 0 && this.snapAt + dt >= 0) this.open.target = 1;
		this.open.step(dt);
		const wind = this.world.wind(this.x, this.y - 18);
		if (this.held && this.planted) {
			this.planted = false;
			this.world.dust(this.x, this.world.groundY(this.x), 9, 130);
		}
		if (this.planted) {
			const at = this.upright(this.home);
			this.x = at.x;
			this.y = lerp(this.y, at.y, Math.min(1, 16 * dt));
			if (!this.y || Math.abs(this.y - at.y) > 40) this.y = at.y;
			this.lean.target = clamp(wind * 0.0009, -0.35, 0.35) * (0.3 + this.open.x);
			this.lean.step(dt);
			this.angle = -0.09 + this.lean.x;
			if (this.world.shore.water(this.x) > 7) this.planted = false;
			return;
		}
		if (this.hop.active) {
			if (this.hop.step(this, dt)) this.plant();
			return;
		}
		this.fly(dt, wind);
	}
	private fly(dt: number, wind: number): void {
		// Open, it sails; closed, it drops like a stick.
		const lift = this.open.x > 0.5 && !this.held;
		if (lift) {
			if (this.vy > 45) this.vy -= (this.vy - 45) * 6 * dt;
			this.vx += clamp(wind, -200, 200) * 1.6 * dt;
			this.spin += (Math.sin(this.world.t * 3 + this.x * 0.05) * 7 - Math.sin(this.angle) * 5) * dt;
		}
		super.step(dt);
		const settled = !this.held && Math.hypot(this.vx, this.vy) < 30 && (this.grounded || this.sunk > 0);
		this.idle = settled ? this.idle + dt : 0;
		if (this.idle < (this.sunk ? 3.5 : 0.7)) return;
		if (this.world.dry(this.x) && this.x > 14) this.home = this.x;
		this.hop.start(this, this.upright(this.home));
		this.idle = 0;
	}
	private plant(): void {
		this.planted = true;
		this.lean.v = 2.5;
		this.world.dust(this.x, this.world.groundY(this.x), 7, 90);
	}

	hit(p: Point): boolean {
		const c = Math.cos(-this.angle);
		const s = Math.sin(-this.angle);
		const x = (p.x - this.x) * c - (p.y - this.y) * s;
		const y = (p.x - this.x) * s + (p.y - this.y) * c;
		const half = 6 + 24 * this.open.x;
		return (y > -26 && y < -4 && Math.abs(x) < half * clamp((y + 30) / 14, 0.3, 1)) || (Math.abs(x) < 5 && y > -26 && y < 24);
	}
	greet(): void {
		this.lean.v += 1.1;
		if (this.isOpen) this.open.v -= 1.2;
	}
	press(p: Point): Drag {
		return carry(this.world, this, p, () => {
			this.open.target = this.isOpen ? 0 : 1;
			this.open.v += this.isOpen ? 9 : -5;
			this.lean.v += p.x < this.x ? 1.6 : -1.6;
		});
	}

	draw(g: G): void {
		const size = this.entrance.size;
		if (!size) return;
		const { world: w } = this;
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.angle);
		g.translate(0, PARASOL.middle);
		g.scale(size, size);
		drawParasol(g, this.open.x, w.dark);
		g.restore();
	}
}

const FLAVOURS = ["#ff9db5", "#fff0c9", "#a4ead0", "#96614a", "#a9aef2", "#ffc65e"];
const MELT_SECONDS = 170;
const TALLEST = 5;
interface Falling extends Scoop {
	drop: Spring;
}
interface Splat extends Point {
	vx: number;
	vy: number;
	color: string;
	size: number;
	life: number;
	landed: boolean;
}

export class IceCream extends Thing implements Toy {
	readonly cursor = "grab";
	scoops: Falling[] = [];
	/** A gull has it. */
	stolen = false;
	private splats: Splat[] = [];
	private wobble = new Spring(0, 0, 120, 4.5);
	private planted = true;
	private hop = new Hop();
	private idle = 0;
	private entrance = new Entrance(0.6);

	constructor(
		world: World,
		public home: number,
	) {
		super(world, home, 0, 8, { bounce: 0.2, friction: 4, density: 0.55, rolls: false });
		this.refill();
	}
	private refill(): void {
		const first = pick(FLAVOURS);
		this.scoops = [first, pick(FLAVOURS.filter((f) => f !== first))].map((color) => ({ color, mass: 1, drop: new Spring(0) }));
	}
	get available(): boolean {
		return this.planted && !this.stolen && this.entrance.open && this.scoops.length > 0;
	}
	/** Where a beak would grab it. */
	get grip(): Point {
		return { x: this.x, y: this.y - 5 };
	}
	snatch(): void {
		this.stolen = true;
		this.planted = false;
	}
	/** Let go in mid-air by a startled gull. */
	release(p: Point, vx: number): void {
		this.stolen = false;
		this.x = p.x;
		this.y = p.y + 8;
		this.vx = vx;
		this.vy = -40;
		this.spin = between(-3, 3);
	}
	/** Eaten for good: a new one takes its place. */
	replace(): void {
		this.stolen = false;
		this.planted = true;
		this.refill();
		this.entrance.restart(7);
	}

	step(dt: number): void {
		this.entrance.step(dt);
		this.stepSplats(dt);
		if (this.stolen || !this.entrance.open) return;
		const { world: w } = this;
		if (this.held && this.planted) {
			this.planted = false;
			w.dust(this.x, w.groundY(this.x), 4, 70);
		}
		this.wobble.target = clamp(-this.vx * 0.0018, -0.5, 0.5) * (this.planted ? 0 : 1);
		this.wobble.step(dt);
		this.melt(dt);
		if (this.planted) {
			const at = this.upright(this.home);
			this.x = at.x;
			this.y = at.y;
			this.angle = 0.1 + this.wobble.x * 0.12;
			if (w.shore.water(this.x) > 5) this.planted = false;
			return;
		}
		if (this.hop.active) {
			if (this.hop.step(this, dt)) {
				this.planted = true;
				this.wobble.v = 4;
			}
			return;
		}
		super.step(dt);
		if (Math.abs(this.angle) > 1.9 && !this.held && this.scoops.length > 1) this.lose();
		const settled = !this.held && Math.hypot(this.vx, this.vy) < 26 && (this.grounded || this.sunk > 0);
		this.idle = settled ? this.idle + dt : 0;
		if (this.idle < (this.sunk ? 2.5 : 0.45)) return;
		if (w.dry(this.x) && this.x > 10) this.home = this.x;
		this.hop.start(this, this.upright(this.home));
		this.idle = 0;
	}
	private upright(x: number): Point {
		return { x, y: this.world.groundY(x) - 8 };
	}
	private melt(dt: number): void {
		const { world: w } = this;
		const heat = 1 + (w.fire.power > 0 ? 22 * Math.max(0, 1 - Math.abs(w.fire.x - this.x) / 34) : 0) + (this.sunk ? 14 : 0);
		for (const s of this.scoops) {
			s.drop.step(dt);
			if (s.drop.x < 0) {
				s.drop.x = 0;
				s.drop.v *= -0.25;
			}
		}
		const top = this.scoops[this.scoops.length - 1];
		if (!top) {
			this.replace();
			this.entrance.restart(1.2);
			return;
		}
		top.mass -= (dt * heat) / MELT_SECONDS;
		if (Math.random() < dt * 0.22 * Math.sqrt(heat)) this.fling(pick(this.scoops).color, 1.1, 0, 0);
		if (top.mass < 0.25) this.scoops.pop();
	}
	private fling(color: string, size: number, vx: number, vy: number): void {
		if (this.splats.length > 14) this.splats.shift();
		this.splats.push({ x: this.x + between(-4, 4), y: this.y - 3, vx, vy, color, size, life: 7, landed: false });
	}
	private lose(): void {
		const s = this.scoops.pop();
		if (s) this.fling(s.color, 5 * Math.sqrt(s.mass), this.vx * 0.5 + between(-30, 30), -70);
	}
	private stepSplats(dt: number): void {
		const { world: w } = this;
		for (const s of this.splats) {
			s.life -= dt;
			if (s.landed) continue;
			s.vy += 700 * dt;
			s.x += s.vx * dt;
			s.y += s.vy * dt;
			if (s.y < w.surfaceY(s.x)) continue;
			if (w.shore.water(s.x) > 1) {
				w.splash(s.x, 40 + s.size * 12, s.size);
				s.life = 0;
			}
			s.landed = true;
		}
		if (this.splats.length && this.splats[0].life <= 0) this.splats.shift();
	}

	hit(p: Point): boolean {
		return !this.stolen && this.entrance.open && Math.abs(p.x - this.x) < 9 && p.y < this.y + 12 && p.y > this.y - 12 - this.scoops.length * 6;
	}
	greet(): void {
		this.wobble.v += 5;
	}
	press(p: Point): Drag {
		return carry(this.world, this, p, () => this.serve());
	}
	/** One more scoop, until the tower cannot stand any more. */
	serve(): void {
		if (this.scoops.length < TALLEST) {
			const last = this.scoops[this.scoops.length - 1]?.color;
			const drop = new Spring(34, 0, 160, 9);
			drop.v = 60;
			this.scoops.push({ color: pick(FLAVOURS.filter((f) => f !== last)), mass: 1, drop });
			this.wobble.v += between(3, 5) * pick([-1, 1]) * this.scoops.length * 0.5;
			return;
		}
		const way = pick([-1, 1]);
		while (this.scoops.length > 1) {
			const s = this.scoops.pop()!;
			this.fling(s.color, 5, way * between(20, 40) * (this.scoops.length + 0.5), -between(40, 120));
		}
		this.wobble.v -= way * 14;
	}

	draw(g: G): void {
		this.drawSplats(g);
		const size = this.entrance.size;
		if (this.stolen || !size) return;
		if (this.planted) groundShadow(g, this.world, this.x, 6 * size);
		this.drawAt(g, this.x, this.y, this.angle, size);
	}
	drawAt(g: G, x: number, y: number, angle: number, size = 1): void {
		const { world: w } = this;
		g.save();
		g.translate(x, y);
		g.rotate(angle);
		g.scale(size, size);
		drawIceCream(g, this.scoops, this.wobble.x, w.dark);
		g.restore();
	}
	private drawSplats(g: G): void {
		const { world: w } = this;
		for (const s of this.splats) {
			if (s.life <= 0) continue;
			g.globalAlpha = clamp(s.life / 2, 0, 1);
			g.fillStyle = tone(s.color, w.dark);
			if (s.landed) oval(g, s.x, w.groundY(s.x) + 0.8, s.size * 1.7, s.size * 0.42);
			else oval(g, s.x, s.y, s.size);
			g.fill();
		}
		g.globalAlpha = 1;
	}
}
