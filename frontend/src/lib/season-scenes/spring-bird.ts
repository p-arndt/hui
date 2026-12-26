/** The round little bird. */
import { Spring, between, clamp, distance, type Body } from "./kit";
import { paintBird } from "./spring-bird-art";
import { Blink, carry, glance, grip, shadow, type Eater, type Toy, type World } from "./spring-world";
import type { Worm } from "./spring-worm";
import type { Drag, Point } from "./stage";

type Mode = "ground" | "fly" | "tug" | "bathe" | "held" | "tumble";
const BIRD_R = 11;

export class Bird implements Toy, Eater {
	readonly cursor = "grab";
	x: number;
	/** Its feet. */
	y: number;
	private vx = 0;
	private vy = 0;
	private mode: Mode = "fly";
	/** Where it still flies to; the last one is a place to land. */
	private route: Point[] = [];
	private timer = 0;
	private face = new Spring(-1, -1, 160, 15);
	private squash = new Spring(1, 1, 290, 12);
	private tilt = new Spring(0, 0, 90, 9);
	private bow = new Spring(0, 0, 210, 15);
	private beak = new Spring(0, 0, 300, 18);
	private lean = 0;
	private flap = 0;
	private wing = new Spring(0, 0, 200, 12);
	private blink = new Blink();
	private hand: Point | null = null;
	private jerks = 0;
	private happy = 0;
	private air = false;

	constructor(
		home: number,
		private world: World,
		private worm: Worm,
	) {
		const { stage } = world;
		this.x = stage.w + 30;
		this.y = stage.h - 120 * world.size;
		this.route = [{ x: home, y: 0 }];
	}

	get lively(): boolean {
		return this.mode !== "ground" || this.air;
	}
	private get k(): number {
		return this.world.size;
	}
	hit(p: Point): boolean {
		return Math.hypot(p.x - this.x, p.y - this.y + 13 * this.k) < 14 * this.k + 1;
	}
	greet(): void {
		this.tilt.v += 5;
		if (this.mode === "ground") this.wing.v += 5;
	}
	press(p: Point): Drag {
		const grab = { x: this.x - p.x, y: this.y - p.y };
		const follow = (q: Point) => (this.hand = { x: q.x + grab.x, y: q.y + grab.y });
		this.squash.v -= 6;
		this.dropWorm();
		return grip(p, {
			lift: (q) => {
				this.mode = "held";
				follow(q);
			},
			move: follow,
			drop: (v) => {
				this.hand = null;
				this.mode = "tumble";
				this.timer = 0.5;
				this.vx = v.x;
				this.vy = v.y;
			},
			tap: () => {
				this.sing(3);
				this.happy = 1.4;
				if (this.mode === "ground" || this.mode === "bathe") this.hop(0, 150);
				this.wing.v += 12;
			},
		});
	}
	startled(p: Point, r: number): void {
		if (Math.abs(p.x - this.x) < r && Math.abs(p.y - this.y) < r + 20 && (this.mode === "ground" || this.mode === "tug" || this.mode === "bathe")) this.flyUp(p.x);
	}
	private flyUp(from: number): void {
		const { stage, ground } = this.world;
		const away = this.x < from ? -1 : 1;
		const up = Math.min(150, stage.h * 0.4) * (stage.calm ? 0.8 : 1);
		const inside = (x: number) => clamp(x, 24, Math.max(24, stage.w - 24));
		const land = inside(between(0.12, 0.88) * stage.w);
		this.dropWorm();
		this.squash.v += 6;
		this.route = [
			{ x: inside(this.x + away * between(40, 90)), y: ground(this.x) - up },
			{ x: inside((this.x + land) / 2 + between(-60, 60)), y: ground(land) - up * between(0.6, 0.9) },
			{ x: land, y: 0 },
		];
		this.mode = "fly";
		this.vy = -190;
		this.world.fx.petal(this.x, this.y - 10, 3, "#8fc6ec", 60);
	}
	private dropWorm(): void {
		if (this.mode === "tug") this.worm.pullTo(null);
	}
	private sing(n: number): void {
		this.beak.v += 14;
		for (let i = 0; i < n; i++) this.world.fx.note(this.x + this.face.target * 14 * this.k, this.y - (20 + i * 5) * this.k);
	}

	mouth(): Point | null {
		if (this.mode !== "ground" && this.mode !== "held") return null;
		return { x: this.x + this.face.target * 14 * this.k, y: this.y - 15 * this.k };
	}
	eat(): void {
		this.happy = 2.6;
		this.beak.v -= 6;
		this.squash.v -= 6;
		for (let i = 0; i < 3; i++) this.world.fx.heart(this.x + between(-6, 6), this.y - 26 * this.k);
		if (this.mode === "ground") this.hop(0, 110);
		this.timer = 1.5;
	}
	resize(wider: number): void {
		const { stage, ground } = this.world;
		this.dropWorm();
		this.hand = null;
		this.x = clamp(this.x * wider, 18, Math.max(18, stage.w - 18));
		this.y = ground(this.x);
		this.mode = "ground";
		this.vx = this.vy = 0;
	}

	// ---- time ----
	step(dt: number): void {
		const { stage } = this.world;
		this.timer -= dt;
		this.happy -= dt;
		for (const s of [this.face, this.squash, this.tilt, this.bow, this.beak, this.wing]) s.step(dt);
		this.blink.step(dt);
		if (this.mode === "fly") this.flying(dt);
		else if (this.mode === "held") this.dangle(dt);
		else if (this.mode === "tumble") this.tumble(dt);
		else this.stand(dt);
		const flying = this.mode === "fly" || this.mode === "held" || this.mode === "tumble";
		if (flying) this.flap += dt * (this.mode === "held" ? 38 : 27);
		else if (this.mode === "bathe") this.flap += dt * 40;
		this.lean += ((this.mode === "fly" ? clamp(this.vx * 0.0022, -0.4, 0.4) : 0) - this.lean) * 0.12;
		if (this.mode === "ground" && stage.pointer.inside) {
			const look = glance(stage, this.x, this.y - 18);
			// A tilted head is how a bird looks up at you.
			this.tilt.target = clamp(-look.y * 0.55 * this.face.target, -0.5, 0.5);
		} else this.tilt.target = 0;
	}

	private flying(dt: number): void {
		const { ground } = this.world;
		const goal = this.route[0];
		if (!goal) {
			this.mode = "ground";
			return;
		}
		const last = this.route.length === 1;
		const y = last ? ground(goal.x) - Math.min(46, Math.abs(goal.x - this.x) * 0.45) : goal.y;
		this.vx += ((goal.x - this.x) * 7 - this.vx * 4) * dt;
		this.vy += ((y - this.y) * 9 - this.vy * 4.6) * dt;
		const speed = Math.hypot(this.vx, this.vy);
		if (speed > 260) {
			this.vx *= 260 / speed;
			this.vy *= 260 / speed;
		}
		this.x += this.vx * dt;
		this.y += this.vy * dt + Math.sin(this.flap) * 0.35;
		if (Math.abs(this.vx) > 15) this.face.target = Math.sign(this.vx);
		if (!last && distance(this, goal) < 26) this.route.shift();
		if (last && Math.abs(goal.x - this.x) < 5 && this.y > ground(this.x) - 4) this.land();
	}
	private land(): void {
		this.route = [];
		this.mode = "ground";
		this.y = this.world.ground(this.x);
		this.vx = this.vy = 0;
		this.squash.v -= 7;
		this.timer = between(0.6, 1.6);
		this.world.brush(this.x, this.y, 24, 2);
	}
	private dangle(dt: number): void {
		if (!this.hand) return;
		const b: Body = { x: this.x, y: this.y, vx: 0, vy: 0, r: BIRD_R };
		carry(b, this.hand, dt);
		this.x = b.x;
		this.y = Math.min(b.y, this.world.ground(b.x));
		if (Math.abs(b.vx) > 60) this.face.target = Math.sign(b.vx);
		this.lean = clamp(b.vx * 0.001, -0.5, 0.5);
	}
	private tumble(dt: number): void {
		const { stage, ground } = this.world;
		this.vy += 420 * dt;
		this.x = clamp(this.x + this.vx * dt, 14, Math.max(14, stage.w - 14));
		this.y += this.vy * dt;
		this.vx *= 1 - 1.5 * dt;
		if (this.y > ground(this.x)) return this.land();
		if (this.timer > 0) return;
		this.mode = "fly";
		this.route = [{ x: clamp(this.x + this.vx * 0.4, 24, Math.max(24, stage.w - 24)), y: 0 }];
	}

	private stand(dt: number): void {
		const { stage, ground } = this.world;
		const q = stage.pointer;
		const near = q.inside && Math.hypot(q.x - this.x, q.y - this.y + 12);
		if (near !== false && near < 58 && Math.hypot(q.vx, q.vy) > 900 && !q.down) return this.flyUp(q.x);
		if (this.air) {
			this.vy += 720 * dt;
			this.x = clamp(this.x + this.vx * dt, 14, Math.max(14, stage.w - 14));
			this.y += this.vy * dt;
			if (this.y >= ground(this.x)) {
				this.air = false;
				this.vx = this.vy = 0;
				this.squash.v -= 5;
				const wet = this.world.water.puddleAt({ x: this.x, y: ground(this.x) });
				if (wet) this.world.water.splash(wet, 0.8);
			}
		} else this.y = ground(this.x);
		if (this.mode === "tug") return this.pullWorm();
		if (this.mode === "bathe") return this.splashAbout(dt);
		if (!this.air && this.timer < 0) this.decide();
	}

	private hop(dx: number, up = 92): void {
		this.air = true;
		this.vy = -up;
		this.vx = clamp(dx * 2.4, -75, 75);
		this.squash.v += 4;
		if (Math.abs(dx) > 2) this.face.target = Math.sign(dx);
	}
	private decide(): void {
		const { stage, water, wormAt } = this.world;
		this.timer = between(0.35, 0.6);
		const loose = wormAt();
		if (loose && Math.abs(loose.x - this.x) < 160) {
			// Its beak, not its feet, has to get there.
			const side = Math.sign(loose.x - this.x) || 1;
			this.face.target = side;
			this.beak.target = 0.8;
			const dx = loose.x - side * 14 * this.k - this.x;
			return this.hop(clamp(dx, -30, 30), 105);
		}
		this.beak.target = 0;
		if (this.worm.peeking) {
			const dx = this.worm.x - this.x;
			if (Math.abs(dx) < 20 * this.k) return this.startTug();
			if (Math.abs(dx) < 220) return this.hop(clamp(dx - Math.sign(dx) * 15 * this.k, -30, 30));
		}
		const wet = water.puddles.find((p) => p.depth > 0.3);
		if (wet) {
			if (Math.abs(wet.x - this.x) > 7) return this.hop(clamp(wet.x - this.x, -30, 30));
			this.mode = "bathe";
			this.timer = between(1.6, 3);
			return;
		}
		const luck = Math.random();
		if (luck < 0.34) {
			const home = this.x < stage.w * 0.2 ? 1 : this.x > stage.w * 0.8 ? -1 : Math.random() < 0.5 ? -1 : 1;
			this.hop(home * between(9, 28));
			this.timer = between(0.3, 2.4);
		} else if (luck < 0.6) {
			this.bow.v += 13;
			this.world.fx.dirt(this.x + this.face.target * 14 * this.k, this.y, 2, 35);
			this.timer = Math.random() < 0.5 ? 0.3 : between(1, 3);
		} else if (luck < 0.67) {
			this.sing(1);
			this.timer = between(1.5, 4);
		} else if (luck < 0.78) {
			this.face.target *= -1;
			this.timer = between(1, 3);
		} else if (luck < 0.82) {
			this.worm.peekAt(this.x + this.face.target * 16 * this.k, 6);
			this.timer = 0.7;
		} else {
			this.wing.v += 9;
			this.squash.v += 3;
			this.timer = between(1.4, 4.5);
		}
	}

	private startTug(): void {
		this.mode = "tug";
		this.face.target = Math.sign(this.worm.x - this.x) || 1;
		this.jerks = 0;
		this.timer = 0.5;
		this.bow.target = 0.75;
	}
	/** Three pulls, each longer than the last, and it sits down backwards when the worm gives. */
	private pullWorm(): void {
		if (!this.worm.peeking) {
			this.mode = "ground";
			this.bow.target = 0;
			return;
		}
		const side = this.face.target;
		const back = [0, 3, 6, 10][Math.min(3, this.jerks)] * this.k;
		if (this.jerks > 0) {
			this.bow.target = 0.45 - this.jerks * 0.22;
			const a = this.bow.x;
			this.worm.pullTo({ x: this.x + side * (14 - back * 0.6) * this.k, y: this.y - (15 - a * 13) * this.k });
		}
		if (this.timer > 0) return;
		this.timer = between(0.4, 0.75);
		this.squash.v -= 4;
		if (++this.jerks <= 3) return;
		this.world.fx.dirt(this.worm.x, this.y, 9, 110);
		this.worm.vanish(between(16, 36));
		this.bow.target = 0;
		this.mode = "ground";
		this.hop(-side * 16, 120);
		this.face.target = side;
		this.happy = 2.4;
		this.timer = 1.8;
		this.world.fx.heart(this.x, this.y - 28 * this.k);
	}
	private splashAbout(dt: number): void {
		const wet = this.world.water.puddles.find((p) => Math.abs(p.x - this.x) < 26);
		if (wet && Math.random() < 9 * dt) {
			this.world.water.splash(wet, 0.6);
			this.squash.v -= 3;
		}
		if (this.timer > 0 && wet) return;
		this.mode = "ground";
		this.happy = 1.5;
		this.timer = 1;
		this.sing(1);
	}

	// ---- drawing ----
	draw(g: CanvasRenderingContext2D): void {
		const { world, k } = this;
		const floor = world.ground(this.x);
		const high = clamp((floor - this.y) / 100, 0, 1);
		if (high < 1) shadow(g, this.x, floor + 1, 10 * k * (1 - high * 0.5), 0.36 * (1 - high));
		const flying = this.mode === "fly" || this.mode === "held" || this.mode === "tumble";
		const beat = flying || this.mode === "bathe" ? Math.sin(this.flap) : null;
		const look = glance(world.stage, this.x, this.y - 18 * k);
		g.save();
		g.translate(this.x, this.y);
		g.scale(this.face.x * k * (2 - this.squash.x), k * this.squash.x);
		g.rotate(this.lean * this.face.target);
		paintBird(g, {
			tucked: flying,
			gliding: this.mode === "fly",
			bow: this.bow.x * 0.8,
			farWing: beat === null ? null : beat * 1.1 - 0.7,
			nearWing: beat === null ? clamp(-this.wing.x * 0.12, -0.8, 0.2) : beat * 1.25 - 0.55,
			beak: clamp(this.beak.x, 0, 1),
			tilt: this.tilt.x,
			lid: this.happy > 0 ? 1 : this.blink.lid,
			look,
			ahead: look.x * this.face.target,
		});
		g.restore();
	}
}
