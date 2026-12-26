/** Bees, butterflies and the ladybird. */
import { Spring, TAU, between, clamp, distance, pick } from "./kit";
import type { Flower } from "./spring-flower";
import { Blink, carry, grip, linear, radial, type Toy, type World } from "./spring-world";
import type { Drag, Point } from "./stage";

const ANGRY_S = 3.6;

/** Steers a flying thing towards goal, softly enough that it overshoots a little. */
function steer(b: Point & { vx: number; vy: number }, goal: Point, dt: number, pull: number, top: number): void {
	b.vx += ((goal.x - b.x) * pull - b.vx * 3.2) * dt;
	b.vy += ((goal.y - b.y) * pull - b.vy * 3.2) * dt;
	const speed = Math.hypot(b.vx, b.vy);
	if (speed > top) {
		b.vx *= top / speed;
		b.vy *= top / speed;
	}
	b.x += b.vx * dt;
	b.y += b.vy * dt;
}

export class Bee implements Toy {
	readonly cursor = "pointer";
	x: number;
	y: number;
	vx = 0;
	vy = 0;
	mode: "travel" | "sip" | "dizzy" | "angry" = "travel";
	private flower: Flower | null = null;
	private timer = 0;
	private face = new Spring(1, 1, 140, 14);
	private spin = 0;
	private squash = new Spring(1, 1, 300, 10);
	private seed = between(0, 100);
	private blink = new Blink();

	constructor(private world: World) {
		const left = Math.random() < 0.5;
		this.x = left ? -20 : world.stage.w + 20;
		this.y = world.stage.h - between(50, 90) * world.size;
	}

	hit(p: Point): boolean {
		return this.mode !== "dizzy" && distance(p, this) < 8.5;
	}
	press(p: Point): true {
		this.swat({ x: (this.x - p.x) * 20 + between(-60, 60), y: -90 });
		return true;
	}
	private swat(v: Point): void {
		this.mode = "dizzy";
		this.timer = 0.75;
		this.vx = clamp(v.x, -260, 260);
		this.vy = clamp(v.y, -200, 120);
		this.squash.v = -8;
		this.flower = null;
		this.world.fx.star(this.x, this.y, 5);
	}
	get lively(): boolean {
		return this.mode === "dizzy" || this.mode === "angry";
	}
	resize(wider: number): void {
		this.x *= wider;
		this.y = Math.max(this.y, this.world.stage.h - 110);
		this.flower = null;
		if (this.mode === "sip") this.mode = "travel";
	}

	step(dt: number): void {
		const { stage, fx, ground } = this.world;
		const { pointer: q, t } = stage;
		this.timer -= dt;
		this.blink.step(dt);
		this.squash.step(dt);
		if (this.lively === false && q.inside && Math.hypot(q.vx, q.vy) > 750 && distance(q, this) < 17) this.swat({ x: q.vx * 0.3, y: q.vy * 0.3 });
		const wobble = { x: Math.sin(t * 7 + this.seed) * 4, y: Math.sin(t * 9.3 + this.seed * 2) * 4 };
		if (this.mode === "dizzy") {
			this.vy += 330 * dt;
			this.x += this.vx * dt;
			this.y = Math.min(this.y + this.vy * dt, ground(this.x) - 4);
			this.spin += 17 * dt;
			if (this.timer < 0) {
				this.mode = "angry";
				this.timer = ANGRY_S;
				this.spin = 0;
				this.vy = -120;
			}
		} else if (this.mode === "angry") {
			const goal = q.inside ? q : { x: stage.w / 2 + Math.sin(t * 5) * 60, y: stage.h - 70 };
			steer(this, { x: goal.x + wobble.x * 4, y: goal.y + wobble.y * 4 }, dt, 34, 330);
			if (q.inside && distance(q, this) < 9) {
				this.vx = between(-260, 260);
				this.vy = -between(120, 260);
				fx.sparkle(this.x, this.y, 3, 60, ["#ff7a5c", "#ffd84a"]);
			}
			if (this.timer < 0) this.mode = "travel";
		} else if (this.mode === "sip") {
			if (!this.flower?.inviting || this.timer < 0) {
				if (this.flower?.inviting) {
					this.flower.nudge(0.4);
					fx.sparkle(this.x, this.y + 3, 2, 22, ["#ffd23f", "#ffe58a"]);
				}
				this.flower = null;
				this.mode = "travel";
				this.vy = -50;
			} else {
				const at = this.flower.perch;
				this.x += (at.x + Math.sin(t * 2.3 + this.seed) * 1.6 - this.x) * 0.2;
				this.y += (at.y - 3 - this.y) * 0.2;
			}
		} else this.travel(dt, wobble);
		if (Math.abs(this.vx) > 12) this.face.target = Math.sign(this.vx);
		this.face.step(dt);
	}

	private travel(dt: number, wobble: Point): void {
		const { garden, stage, ground } = this.world;
		if (!this.flower?.inviting) this.flower = garden.randomBloom(this, 170);
		const at = this.flower?.perch ?? { x: stage.w * (0.5 + 0.35 * Math.sin(stage.t * 0.3 + this.seed)), y: ground(this.x) - 55 };
		const far = Math.abs(at.x - this.x);
		// It rises in the middle of the way and comes down on the bloom.
		const goal = { x: at.x + wobble.x, y: at.y - 5 - Math.min(26, far * 0.35) + wobble.y };
		steer(this, goal, dt, 5.5, 62);
		if (!this.flower || distance(this, at) > 9) return;
		this.mode = "sip";
		this.timer = between(1.6, 5);
		this.vx = this.vy = 0;
		this.flower.sway(between(-0.6, 0.6));
	}

	draw(g: CanvasRenderingContext2D): void {
		const { stage, size } = this.world;
		const angry = this.mode === "angry";
		g.save();
		g.translate(this.x + (angry ? Math.sin(stage.t * 60) * 0.7 : 0), this.y);
		g.rotate(clamp(this.vx * 0.0025, -0.5, 0.5) + this.spin);
		g.scale(this.face.x * size * 1.12 * (2 - this.squash.x), size * 1.12 * this.squash.x);
		const flap = this.mode === "sip" ? Math.sin(stage.t * 16) * 0.25 : Math.sin(stage.t * 95 + this.seed);
		g.fillStyle = stage.dark ? "rgba(225, 240, 255, 0.62)" : "rgba(150, 185, 225, 0.6)";
		for (const [x, tilt] of [
			[-1, -0.75],
			[1.4, 0.15],
		]) {
			g.beginPath();
			g.ellipse(x + Math.sin(tilt) * 4, -5.4, 2, 4.1 * (0.72 + 0.28 * flap), tilt, 0, TAU);
			g.fill();
		}
		g.fillStyle = "#3a2a22";
		g.beginPath();
		g.moveTo(-5.2, -0.6);
		g.lineTo(-7.6, 0.4);
		g.lineTo(-5, 1.2);
		g.fill();
		g.beginPath();
		g.ellipse(0, 0, 5.8, 4.3, 0, 0, TAU);
		g.fillStyle = angry ? beeRed(g) : beeGold(g);
		g.fill();
		g.save();
		g.clip();
		g.fillStyle = "rgba(48, 30, 28, 0.92)";
		g.beginPath();
		g.ellipse(-1.1, 0, 1, 5, 0.12, 0, TAU);
		g.ellipse(-4.4, 0, 1, 5, 0.12, 0, TAU);
		g.fill();
		g.restore();
		g.fillStyle = "rgba(255, 255, 255, 0.45)";
		g.beginPath();
		g.ellipse(0.8, -2.5, 2.3, 0.8, -0.1, 0, TAU);
		g.fill();
		g.strokeStyle = "#3a2a22";
		g.lineWidth = 0.6;
		g.lineCap = "round";
		g.beginPath();
		g.moveTo(3.4, -3.4);
		g.quadraticCurveTo(4.4, -6, 6.2, -6);
		g.moveTo(2.4, -3.8);
		g.quadraticCurveTo(2.8, -6.2, 4.2, -6.9);
		if (angry) {
			g.moveTo(2, -2.4);
			g.lineTo(4.2, -1.3);
		}
		g.moveTo(3.1, 1.4);
		if (angry) g.quadraticCurveTo(4, 0.7, 4.8, 1.3);
		else g.quadraticCurveTo(3.9, 2.2, 4.7, 1.2);
		g.stroke();
		g.fillStyle = "#2c1f1d";
		g.beginPath();
		g.ellipse(3.5, -0.4, 0.85, this.blink.lid ? 0.2 : 1.05, 0, 0, TAU);
		g.fill();
		g.fillStyle = "#fff";
		g.beginPath();
		g.arc(3.25, -0.8, 0.32, 0, TAU);
		g.fill();
		g.fillStyle = "rgba(255, 110, 90, 0.5)";
		g.beginPath();
		g.arc(2, 1.2, 0.85, 0, TAU);
		g.fill();
		g.restore();
	}
}
const beeGold = radial(1, -2.4, 8, "#fff0a0", "#ffd03e", "#e89a18");
const beeRed = radial(1, -2.4, 8, "#ffc27a", "#ff7a42", "#d63a2a");

export interface Dress {
	inner: string;
	outer: string;
	rim: string;
	spot: string;
}
const DRESSES: readonly Dress[] = [
	{ inner: "#ffd27a", outer: "#ff8a3c", rim: "#7a2f1c", spot: "#fff4d8" },
	{ inner: "#bfe6ff", outer: "#4f9cf5", rim: "#243a86", spot: "#ffffff" },
	{ inner: "#ffd3ea", outer: "#f06bb0", rim: "#8a2468", spot: "#fff2fa" },
	{ inner: "#fff7b8", outer: "#f7d23e", rim: "#a8761a", spot: "#ff9a4a" },
	{ inner: "#d8f7d0", outer: "#4cc38a", rim: "#1c6a58", spot: "#fbffd8" },
];
/** How long the pointer has to rest until a butterfly dares to come. */
const TRUST_S = 1.3;
/** Pointer speed at which it takes flight. */
const ALARM = 260;

export class Butterfly implements Toy {
	readonly cursor = "pointer";
	x: number;
	y: number;
	vx = 0;
	vy = 0;
	mode: "flit" | "sit" | "hand" | "flee" = "flit";
	private flower: Flower | null = null;
	private timer = 0;
	private rest = 0;
	private trust = 0;
	private shy = 0;
	private goal: Point;
	private phase = between(0, 10);
	private fold = new Spring(1, 1, 60, 9);
	private tilt = new Spring(0, 0, 40, 6);
	private pop = new Spring(1, 1, 240, 10);
	private fills: { inner: string; made: CanvasGradient } | null = null;

	constructor(
		private world: World,
		private dress: Dress,
		/** Only one of them comes to the hand. */
		private tame: boolean,
	) {
		this.x = tame ? world.stage.w + 24 : -24;
		this.y = world.stage.h - between(60, 90) * world.size;
		this.goal = this.wander();
	}

	private get invited(): boolean {
		return this.tame && this.trust > TRUST_S && this.shy < 0;
	}
	private wander(): Point {
		const { stage, size } = this.world;
		return { x: between(0.08, 0.92) * stage.w, y: stage.h - between(48, 88) * size };
	}
	hit(p: Point): boolean {
		return distance(p, this) < 10 * this.world.size + 1;
	}
	/** Touched, it bursts into glitter and flies on in another dress. */
	press(): true {
		const { fx } = this.world;
		fx.sparkle(this.x, this.y, 14, 95, [this.dress.inner, this.dress.outer, "#fff"]);
		this.dress = pick(DRESSES.filter((d) => d !== this.dress));
		this.pop.v = 9;
		this.flee({ x: between(-1, 1), y: -1 });
		return true;
	}
	private flee(v: Point): void {
		this.mode = "flee";
		this.timer = 1.1;
		this.trust = 0;
		this.shy = 3;
		this.flower = null;
		const d = Math.hypot(v.x, v.y) || 1;
		this.vx = (v.x / d) * 190;
		this.vy = Math.min(-60, (v.y / d) * 190);
	}
	startled(p: Point, r: number): void {
		if (distance(p, this) < r) this.flee({ x: this.x - p.x, y: this.y - p.y - 20 });
	}
	resize(wider: number): void {
		this.x *= wider;
		this.y = Math.max(this.y, this.world.stage.h - 110);
		this.flower = null;
		this.mode = "flit";
		this.goal = this.wander();
	}

	step(dt: number): void {
		const { stage, garden } = this.world;
		const q = stage.pointer;
		const speed = q.inside ? Math.hypot(q.vx, q.vy) : 0;
		this.timer -= dt;
		this.shy -= dt;
		this.trust = q.inside && speed < 45 && !q.down && (this.mode === "hand" || this.world.handFree(this)) ? this.trust + dt : 0;
		if (this.mode !== "flee" && speed > ALARM && distance(q, this) < 52) this.flee({ x: this.x - q.x, y: this.y - q.y });

		const resting = this.mode === "sit" || this.mode === "hand";
		this.phase += dt * (resting ? 0 : this.mode === "flee" ? 30 : 19);
		this.fold.target = resting ? 0.56 + 0.44 * Math.sin((this.rest += dt) * 1.5) ** 3 : 1;
		this.fold.step(dt);
		this.pop.step(dt);
		this.tilt.target = clamp(this.vx * 0.006, -0.6, 0.6) + (resting ? 0.35 : 0);
		this.tilt.step(dt);

		if (this.mode === "flee") {
			this.x += this.vx * dt;
			this.y += this.vy * dt + Math.sin(this.phase) * 0.8;
			this.vx *= 1 - 1.4 * dt;
			this.vy *= 1 - 1.4 * dt;
			if (this.timer < 0) this.mode = "flit";
		} else if (this.mode === "hand") {
			this.x += (q.x + 2 - this.x) * 0.25;
			this.y += (q.y - 5 - this.y) * 0.25;
			if (!q.inside || q.down || this.timer < 0) this.flee({ x: between(-1, 1), y: -1 });
		} else if (this.mode === "sit") {
			if (!this.flower?.inviting || this.timer < 0 || this.invited) {
				this.mode = "flit";
				this.flower = null;
				this.goal = this.wander();
				return;
			}
			const at = this.flower.perch;
			this.x += (at.x - this.x) * 0.25;
			this.y += (at.y - 3 - this.y) * 0.25;
			this.vx = this.vy = 0;
		} else this.flit(dt, garden.randomBloom.bind(garden));
		this.x = clamp(this.x, -30, stage.w + 30);
	}

	private flit(dt: number, bloom: (from: Point) => Flower | null): void {
		const { stage } = this.world;
		const q = stage.pointer;
		const { invited } = this;
		const goal = invited ? { x: q.x + 2, y: q.y - 5 } : (this.flower?.perch ?? this.goal);
		const near = distance(this, goal);
		const flutter = Math.min(1, near / 30);
		steer(
			this,
			{ x: goal.x + Math.sin(stage.t * 2.7 + this.phase * 0.02) * 22 * flutter, y: goal.y + Math.sin(stage.t * 3.9) * 16 * flutter },
			dt,
			invited ? 7 : 4,
			invited ? 165 : 66,
		);
		this.y += Math.sin(this.phase) * 0.55;
		if (near > 7) return;
		if (invited) {
			this.mode = "hand";
			this.timer = between(9, 16);
			this.world.fx.sparkle(q.x, q.y - 6, 3, 30);
		} else if (this.flower) {
			this.mode = "sit";
			this.timer = between(4, 10);
			this.flower.sway(between(-0.5, 0.5));
		} else if (Math.random() < 0.65) this.flower = bloom(this);
		else this.goal = this.wander();
	}

	draw(g: CanvasRenderingContext2D): void {
		const k = this.world.size * this.pop.x * 0.92;
		const { dress } = this;
		const resting = this.mode === "sit" || this.mode === "hand";
		const open = resting ? clamp(this.fold.x, 0.1, 1) : 0.28 + 0.72 * Math.abs(Math.cos(this.phase));
		if (this.fills?.inner !== dress.inner) {
			this.fills = { inner: dress.inner, made: wingFill(g, dress) };
		}
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.tilt.x);
		g.scale(k, k);
		for (const side of [-1, 1]) {
			g.save();
			// The wing on the far side seems shorter, so it does not look pinned down.
			g.scale(side * open * (side < 0 ? 0.86 : 1), 1);
			paintWing(g, dress, this.fills?.made ?? dress.outer);
			g.restore();
		}
		g.strokeStyle = "#3b2a33";
		g.lineWidth = 0.5;
		g.lineCap = "round";
		g.beginPath();
		g.moveTo(-0.3, -4);
		g.quadraticCurveTo(-1, -7, -2.8, -8);
		g.moveTo(0.3, -4);
		g.quadraticCurveTo(1, -7, 2.8, -8);
		g.stroke();
		g.fillStyle = "#4b3640";
		g.beginPath();
		g.ellipse(0, 0.4, 1, 4.6, 0, 0, TAU);
		g.fill();
		g.beginPath();
		g.arc(0, -4, 1.25, 0, TAU);
		g.fill();
		g.restore();
	}
}
export function wingFill(g: CanvasRenderingContext2D, dress: Dress): CanvasGradient {
	const made = g.createRadialGradient(0, 0, 1, 0, 0, 13);
	made.addColorStop(0, dress.inner);
	made.addColorStop(0.62, dress.outer);
	made.addColorStop(1, dress.rim);
	return made;
}
/** A pair of wings on one side, reaching to the right from the body at the origin. */
export function paintWing(g: CanvasRenderingContext2D, dress: Dress, fill: CanvasGradient | string): void {
	g.fillStyle = fill;
	g.strokeStyle = dress.rim;
	g.lineWidth = 0.7;
	g.lineJoin = "round";
	g.beginPath();
	g.moveTo(0.3, 0.6);
	g.bezierCurveTo(5, 0, 9.6, 3.4, 8, 7.4);
	g.bezierCurveTo(6.6, 10.6, 2, 7.6, 0.3, 1.6);
	g.fill();
	g.stroke();
	g.beginPath();
	g.moveTo(0.3, -1.6);
	g.bezierCurveTo(2, -8.6, 9, -11.6, 11.6, -8.6);
	g.bezierCurveTo(13, -5, 8.6, 1.2, 0.3, 1);
	g.fill();
	g.stroke();
	g.fillStyle = dress.spot;
	g.beginPath();
	for (const [x, y, r] of [[8.6, -6.6, 1.15], [5.4, -4.4, 0.7], [5.8, 5.8, 1]]) {
		g.moveTo(x + r, y);
		g.arc(x, y, r, 0, TAU);
	}
	g.fill();
}
export const dressFor = (i: number): Dress => DRESSES[i % DRESSES.length];

const LADYBIRD_R = 3.7;

export class Ladybird implements Toy {
	readonly cursor = "grab";
	x: number;
	y: number;
	vx = 0;
	vy = 0;
	private mode: "climb" | "ready" | "fly" | "held" = "fly";
	private flower: Flower | null = null;
	private up = 0;
	private timer = 0;
	private angle = 0;
	private wings = new Spring(0, 0, 130, 13);
	private hand: Point = { x: 0, y: 0 };
	private pause = 0;

	constructor(private world: World) {
		this.x = -12;
		this.y = world.stage.h - 100 * world.size;
	}
	hit(p: Point): boolean {
		return distance(p, this) < 7;
	}
	press(p: Point): Drag {
		const hold = (q: Point) => {
			this.hand = { x: q.x, y: q.y };
		};
		return grip(p, {
			lift: (q) => {
				this.mode = "held";
				this.flower = null;
				hold(q);
			},
			move: hold,
			drop: () => this.takeOff(),
			tap: () => {
				this.world.fx.sparkle(this.x, this.y, 4, 40, ["#ff8a75", "#fff"]);
				this.takeOff();
			},
		});
	}
	private takeOff(): void {
		this.mode = "fly";
		this.flower = null;
		this.vy = -60;
		this.timer = between(0.7, 1.6);
	}
	resize(wider: number): void {
		this.x *= wider;
		this.y = this.world.stage.h - 60 * this.world.size;
		this.takeOff();
	}

	step(dt: number): void {
		const { stage, garden } = this.world;
		this.timer -= dt;
		this.wings.target = this.mode === "fly" || this.mode === "ready" ? 1 : 0;
		this.wings.step(dt);
		if (this.mode === "held") {
			const body = { x: this.x, y: this.y, vx: 0, vy: 0, r: 3 };
			carry(body, this.hand, dt);
			this.x = body.x;
			this.y = body.y;
			this.angle *= 0.9;
			return;
		}
		if (this.mode === "fly") {
			if (this.timer < 0 && !this.flower) this.flower = garden.randomBloom(this);
			const foot = this.flower?.along(0.12);
			const goal = foot ?? { x: this.x + Math.sin(stage.t * 3) * 60, y: stage.h - 70 * this.world.size };
			steer(this, { x: goal.x, y: goal.y - (foot ? Math.min(30, Math.abs(goal.x - this.x) * 0.4) : 0) }, dt, 6, 75);
			this.angle += (clamp(this.vx * 0.008, -0.6, 0.6) - this.angle) * 0.1;
			if (!foot || distance(this, foot) > 4) return;
			this.mode = "climb";
			this.up = 0.12;
			return;
		}
		if (!this.flower?.rooted) return this.takeOff();
		if (this.mode === "climb") {
			this.pause -= dt;
			if (this.pause < 0) this.up += dt * (4.6 / Math.max(12, this.flower.root.y - this.flower.tip.y));
			if (Math.random() < 0.35 * dt) this.pause = between(0.4, 1.8);
			if (this.up >= 0.97) {
				this.mode = "ready";
				this.timer = between(0.7, 1.5);
			}
		} else if (this.timer < 0) return this.takeOff();
		const at = this.flower.along(Math.min(1, this.up));
		this.x = at.x;
		this.y = at.y;
		this.angle = at.angle;
	}

	/** Walking upwards on the right side of whatever it holds on to. */
	draw(g: CanvasRenderingContext2D): void {
		const { stage } = this.world;
		const k = this.world.size * 1.1;
		const w = this.wings.x;
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.angle - Math.PI / 2);
		g.scale(k, k);
		g.translate(0, -0.8);
		const r = LADYBIRD_R;
		if (w > 0.1) {
			g.fillStyle = stage.dark ? "rgba(230, 240, 255, 0.55)" : "rgba(150, 175, 210, 0.55)";
			g.beginPath();
			g.ellipse(-1.8, -4.6 * w, 1.6, 3.8 * w * (0.7 + 0.3 * Math.sin(stage.t * 90)), -0.5, 0, TAU);
			g.fill();
		}
		g.strokeStyle = "#241b20";
		g.lineWidth = 0.6;
		g.lineCap = "round";
		const walk = this.mode === "climb" && this.pause < 0 ? Math.sin(stage.t * 16) * 0.5 : 0;
		g.beginPath();
		for (const [i, x] of [-1.7, 0.2, 2].entries()) {
			g.moveTo(x, -0.4);
			g.lineTo(x + (i % 2 ? walk : -walk) + 0.3, 1.1);
		}
		g.moveTo(3.6, -2.4);
		g.quadraticCurveTo(4.6, -3.8, 5.6, -3.7);
		g.stroke();
		g.fillStyle = "#2b2026";
		g.beginPath();
		g.arc(3, -1.5, 1.75, 0, TAU);
		g.fill();
		g.beginPath();
		g.ellipse(-0.2, -0.3, 3.2, 1.2, 0, 0, TAU);
		g.fill();
		g.fillStyle = "#fff";
		g.beginPath();
		g.arc(3.6, -1.9, 0.62, 0, TAU);
		g.fill();
		g.fillStyle = "#1c1418";
		g.beginPath();
		g.arc(3.8, -1.9, 0.32, 0, TAU);
		g.fill();
		g.save();
		g.translate(1.6, -1);
		g.rotate(-w * 0.75);
		g.translate(-1.6, 1);
		g.fillStyle = ladyRed(g);
		g.beginPath();
		g.moveTo(-r, -0.2);
		g.bezierCurveTo(-r, -r * 1.45, r * 0.75, -r * 1.45, r * 0.78, -0.2);
		g.fill();
		g.fillStyle = "#2b2026";
		g.beginPath();
		for (const [x, y, s] of [[-1.7, -1.5, 0.75], [0.3, -2.7, 0.75], [1, -0.9, 0.6]]) {
			g.moveTo(x + s, y);
			g.arc(x, y, s, 0, TAU);
		}
		g.fill();
		g.fillStyle = "rgba(255, 255, 255, 0.6)";
		g.beginPath();
		g.ellipse(-1.2, -3, 0.95, 0.42, -0.45, 0, TAU);
		g.fill();
		g.restore();
		g.restore();
	}
}
const ladyRed = linear(-2, -4.5, 2, 0, "#ff7a5e", "#ea3a34", "#b81f2d");
