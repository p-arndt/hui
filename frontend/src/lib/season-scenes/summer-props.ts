/** What stands in the sand and can be pulled out of it: the parasol. */
import { Spring, clamp, lerp } from "./kit";
import type { Drag, Point } from "./stage";
import type { G } from "./summer-art";
import { drawParasol } from "./summer-figures";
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
