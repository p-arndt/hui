/** The watering can, its water, the puddles it leaves and the rainbow in its spray. */
import { Spring, TAU, between, clamp, moveBody, type Body } from "./kit";
import { bake, carry, grip, linear, radial, shadow, stamp, type Rollable, type Sprite, type Toy, type World } from "./spring-world";
import type { Drag, Point } from "./stage";

interface Drop extends Point {
	vx: number;
	vy: number;
}
interface Puddle {
	x: number;
	/** 0 to 1. */
	depth: number;
	ripple: number;
}

const MAX_DROPS = 170;
const MAX_PUDDLES = 3;
const DROPS_PER_STEP = 2;
/** The can pours once it is tilted further than this. */
const POURS_AT = 0.4;
const RAINBOW_AFTER = 0.7;
const RAINBOW = ["255, 92, 92", "255, 165, 70", "255, 226, 90", "110, 214, 120", "90, 170, 255", "170, 120, 245"];

/** Falling and lying water. */
export class Water {
	private drops: Drop[] = [];
	readonly puddles: Puddle[] = [];

	constructor(private world: World) {}

	get falling(): boolean {
		return this.drops.length > 0;
	}
	pour(x: number, y: number, vx: number, vy: number): void {
		if (this.drops.length < MAX_DROPS) this.drops.push({ x, y, vx, vy });
	}
	puddleAt(p: Point): Puddle | undefined {
		return this.puddles.find((q) => q.depth > 0.15 && Math.abs(q.x - p.x) < reachOf(q) && Math.abs(p.y - this.world.ground(q.x)) < 7);
	}
	/** Someone jumps into the puddle. */
	splash(q: Puddle, strength = 1): void {
		q.ripple = 1;
		q.depth -= 0.03 * strength;
		this.world.fx.splash(q.x + between(-4, 4), this.world.ground(q.x), Math.round(9 * strength), 95);
	}

	private soak(x: number): void {
		const near = this.puddles.find((q) => Math.abs(q.x - x) < 26);
		if (near) {
			near.x += (x - near.x) * 0.012;
			near.depth = Math.min(1, near.depth + 0.0035);
			near.ripple = Math.max(near.ripple, 0.6);
		} else {
			if (this.puddles.length >= MAX_PUDDLES) this.puddles.shift();
			this.puddles.push({ x, depth: 0.02, ripple: 0 });
		}
	}

	resize(wider: number): void {
		for (const q of this.puddles) q.x *= wider;
		this.drops.length = 0;
	}

	step(dt: number): void {
		const { garden, fx, stage } = this.world;
		for (const d of this.drops) {
			d.vy += 620 * dt;
			d.x += d.vx * dt;
			d.y += d.vy * dt;
			if (d.y < this.world.ground(d.x)) continue;
			garden.rain(d.x);
			if (d.x > 0 && d.x < stage.w) this.soak(d.x);
			if (Math.random() < 0.35) fx.splash(d.x, this.world.ground(d.x), 1, 48);
			d.y = Infinity;
		}
		if (this.drops.length) this.drops = this.drops.filter((d) => d.y < Infinity);
		for (const q of this.puddles) {
			q.depth -= 0.014 * dt;
			q.ripple = Math.max(0, q.ripple - dt * 0.9);
		}
		if (this.puddles.some((q) => q.depth <= 0)) this.puddles.splice(0, this.puddles.length, ...this.puddles.filter((q) => q.depth > 0));
	}

	drawPuddles(g: CanvasRenderingContext2D): void {
		for (const q of this.puddles) {
			const r = reachOf(q);
			g.save();
			g.translate(q.x, this.world.ground(q.x) + 3);
			g.globalAlpha = clamp(q.depth * 6, 0, 1);
			g.scale(r, r * 0.17 + 0.6);
			g.fillStyle = "rgba(20, 50, 45, 0.45)";
			disc(g, 0, 0.1, 1.05);
			g.fillStyle = puddleBlue(g);
			disc(g, 0, 0, 1);
			g.fillStyle = "rgba(255, 255, 255, 0.5)";
			g.beginPath();
			g.ellipse(-0.35, -0.42, 0.34, 0.13, 0, 0, TAU);
			g.fill();
			if (q.ripple > 0) {
				g.strokeStyle = `rgba(255, 255, 255, ${q.ripple * 0.7})`;
				g.lineWidth = 0.05;
				g.beginPath();
				g.arc(0, 0, 1 - q.ripple * 0.85, 0, TAU);
				g.stroke();
			}
			g.restore();
		}
	}
	drawDrops(g: CanvasRenderingContext2D): void {
		if (!this.drops.length) return;
		g.lineCap = "round";
		g.beginPath();
		for (const d of this.drops) {
			g.moveTo(d.x, d.y);
			g.lineTo(d.x - d.vx * 0.014, d.y - d.vy * 0.014);
		}
		g.strokeStyle = this.world.stage.dark ? "rgba(130, 205, 255, 0.85)" : "rgba(60, 150, 225, 0.85)";
		g.lineWidth = 1.15;
		g.stroke();
		g.strokeStyle = "rgba(255, 255, 255, 0.75)";
		g.lineWidth = 0.4;
		g.stroke();
	}
}
const reachOf = (q: Puddle): number => 6 + 19 * Math.sqrt(q.depth);
const puddleBlue = linear(0, -1, 0, 1, "#d2efff", "#79bff0", "#4b92d4");
function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
	g.beginPath();
	g.arc(x, y, r, 0, TAU);
	g.fill();
}

const CAN_R = 11;
/** The rose at the end of the spout, seen from the can's middle. */
const ROSE = { x: 21, y: -9.5 };

export class WateringCan implements Toy, Rollable {
	readonly cursor = "grab";
	readonly mass = 3;
	readonly body: Body;
	private tilt = new Spring(0, 0, 90, 9);
	private squash = new Spring(1, 1, 320, 12);
	private turn = new Spring(1, 1, 170, 16);
	private hand: Point | null = null;
	private pouring = 0;
	private glow = 0;
	/** Where the spray comes down, for the rainbow. */
	private spray: Point = { x: 0, y: 0 };
	private bow: Sprite | null = null;

	constructor(
		x: number,
		private world: World,
	) {
		this.body = { x, y: -30, vx: 0, vy: 0, r: CAN_R * world.size };
	}
	get loose(): boolean {
		return !this.hand;
	}
	get lively(): boolean {
		return !!this.hand || Math.abs(this.body.vy) > 20;
	}
	/** Whether water is coming out right now. */
	get pours(): boolean {
		return this.pouring > 0;
	}

	hit(p: Point): boolean {
		const { x, y } = this.body;
		const k = this.world.size;
		const dx = (p.x - x) * this.turn.target;
		return dx > -19 * k && dx < 25 * k && p.y > y - 19 * k && p.y < y + 12 * k;
	}
	greet(): void {
		if (!this.hand) this.tilt.v += 1.6 * this.turn.target;
	}
	bumped(speed: number): void {
		this.tilt.v += clamp(speed * 0.02, 0, 5) * (Math.random() < 0.5 ? -1 : 1);
	}
	press(p: Point): Drag {
		const grab = { x: this.body.x - p.x, y: this.body.y - p.y };
		const follow = (q: Point) => (this.hand = { x: q.x + grab.x, y: q.y + grab.y });
		this.squash.v -= 3;
		return grip(p, {
			lift: follow,
			move: follow,
			drop: (v) => {
				this.hand = null;
				this.body.vx = v.x * 0.7;
				this.body.vy = v.y * 0.7;
			},
			tap: () => {
				this.body.vy = -150;
				this.tilt.v += 7 * this.turn.target;
				this.slosh(9);
			},
		});
	}
	private slosh(n: number): void {
		const rose = this.rose();
		for (let i = 0; i < n; i++) this.world.water.pour(rose.x, rose.y, between(20, 90) * this.turn.target, between(-130, -40));
	}
	private rose(): Point {
		const k = this.world.size;
		const a = this.tilt.x;
		const x = ROSE.x * this.turn.x * k;
		const y = ROSE.y * k;
		return { x: this.body.x + x * Math.cos(a) - y * Math.sin(a), y: this.body.y + x * Math.sin(a) + y * Math.cos(a) };
	}
	resize(wider: number): void {
		this.hand = null;
		this.body.r = CAN_R * this.world.size;
		this.body.x = clamp(this.body.x * wider, this.body.r, Math.max(this.body.r, this.world.stage.w - this.body.r));
		this.body.y = Math.min(this.body.y, this.world.ground(this.body.x) - this.body.r);
	}

	step(dt: number): void {
		const { body, tilt, world, turn } = this;
		if (this.hand) {
			carry(body, { x: this.hand.x, y: Math.min(this.hand.y, world.ground(body.x) - body.r) }, dt, 16);
			if (Math.abs(body.vx) > 190) turn.target = Math.sign(body.vx);
			if (body.x < 24) turn.target = 1;
			else if (body.x > world.stage.w - 24) turn.target = -1;
			// It tips further the higher it is held, so that lifting it is all there is to do.
			const lifted = clamp((world.ground(body.x) - body.r - body.y - 10) / 20, 0, 1);
			tilt.target = turn.target * (lifted * 0.72 + clamp(-body.vx * 0.0004, -0.2, 0.2));
		} else {
			tilt.target = 0;
			const hit = moveBody(body, world.stage, dt, { gravity: 820, bounce: 0.28, friction: 7, floor: world.ground(body.x) });
			if (hit > 90) {
				this.squash.v -= Math.min(7, hit * 0.018);
				tilt.v += between(-1, 1) * hit * 0.012;
				if (hit > 200) this.slosh(5);
				world.fx.dirt(body.x, body.y + body.r, 4, 60);
				world.brush(body.x, body.y, 34, hit * 0.008);
				if (hit > 260) world.startle(body, 70);
			}
		}
		turn.step(dt);
		tilt.step(dt);
		this.squash.step(dt);
		this.flow(dt);
	}

	private flow(dt: number): void {
		const side = this.turn.target;
		if (this.hand && this.tilt.x * side > POURS_AT) {
			this.pouring += dt;
			const rose = this.rose();
			for (let i = 0; i < DROPS_PER_STEP; i++)
				this.world.water.pour(rose.x + between(-2.5, 2.5), rose.y + between(-2, 2), side * between(28, 92) + this.body.vx * 0.5, between(-18, 42) + this.body.vy * 0.3);
			this.spray.x = rose.x + side * 20;
			this.spray.y = rose.y;
		} else this.pouring = 0;
		this.glow += ((this.pouring > RAINBOW_AFTER ? 1 : 0) - this.glow) * Math.min(1, dt * 1.6);
	}

	drawRainbow(g: CanvasRenderingContext2D): void {
		if (this.glow < 0.02) return;
		this.bow ??= bake([-62, -62, 62, 2], paintRainbow);
		const { world, spray } = this;
		const floor = world.ground(spray.x) + 4;
		g.save();
		g.translate(spray.x, floor);
		const s = world.size * (0.85 + 0.15 * this.glow);
		g.scale(s, s);
		g.globalAlpha = this.glow * 0.95;
		stamp(g, this.bow);
		g.restore();
	}
	draw(g: CanvasRenderingContext2D): void {
		const { body, world } = this;
		const k = world.size;
		const floor = world.ground(body.x);
		const high = clamp((floor - body.y - body.r) / 90, 0, 1);
		shadow(g, body.x, floor + 1, (15 - high * 6) * k, 0.36 * (1 - high * 0.8));
		g.save();
		g.translate(body.x, body.y + (this.hand ? 0 : body.r));
		g.rotate(this.tilt.x);
		g.scale(this.turn.x * k * (2 - this.squash.x), k * this.squash.x);
		g.translate(0, this.hand ? 0 : -CAN_R);
		paintCan(g);
		g.restore();
	}
}

const enamel = linear(-13, 0, 13, 0, "#ff9d8a", "#ef6a5f", "#c2434a", "#a53545");
const enamelDark = linear(0, -14, 0, 12, "#d8565a", "#97303f");
const lip = linear(-10, 0, 10, 0, "#fff6e4", "#f3dcc0", "#cfa98f");
const mouth = linear(0, -12, 0, -7, "#5d1f2c", "#86323c");
const roseFace = radial(0, 0, 5, "#fff3dd", "#e3bf9f");

/** Around its middle, 22 units tall, the spout to the right. */
function paintCan(g: CanvasRenderingContext2D): void {
	g.lineCap = "round";
	const handle = (width: number, color: string | CanvasGradient, off: number) => {
		g.strokeStyle = color;
		g.lineWidth = width;
		g.beginPath();
		g.moveTo(-9.5 + off, 6);
		g.bezierCurveTo(-21 + off, 4, -20 + off, -14, -8 + off, -11 + off);
		g.moveTo(-8.5, -9 + off);
		g.bezierCurveTo(-7, -20 + off, 7, -20 + off, 8, -9 + off);
		g.stroke();
	};
	handle(2.8, enamelDark(g), 0);
	handle(1, "#ffb3a3", -0.5);

	g.fillStyle = enamelDark(g);
	g.beginPath();
	g.moveTo(8, 7);
	g.quadraticCurveTo(14, 3, 19, -8.5);
	g.lineTo(21.4, -7.4);
	g.quadraticCurveTo(18, 6, 9.5, 11);
	g.fill();
	g.strokeStyle = "rgba(255, 190, 170, 0.65)";
	g.lineWidth = 0.9;
	g.beginPath();
	g.moveTo(10, 6);
	g.quadraticCurveTo(15, 2, 19.2, -7);
	g.stroke();
	g.save();
	g.translate(ROSE.x, ROSE.y);
	g.rotate(0.45);
	g.fillStyle = "#b1404a";
	g.beginPath();
	g.moveTo(-2, 3);
	g.lineTo(-5, -0.4);
	g.lineTo(5, -0.4);
	g.lineTo(2, 3);
	g.fill();
	g.fillStyle = roseFace(g);
	g.beginPath();
	g.ellipse(0, -0.6, 5.2, 2, 0, 0, TAU);
	g.fill();
	g.fillStyle = "#8a4b45";
	g.beginPath();
	for (const [x, y] of [[-3, -0.6], [-1, -1.2], [1, -0.2], [3, -0.8], [-1, 0.3], [1.2, -1.4]]) {
		g.moveTo(x + 0.4, y);
		g.arc(x, y, 0.4, 0, TAU);
	}
	g.fill();
	g.restore();

	g.fillStyle = enamel(g);
	g.beginPath();
	g.moveTo(-9.4, -9.4);
	g.bezierCurveTo(-10.6, -2, -11.6, 4, -12, 8.6);
	g.quadraticCurveTo(-11.6, 11, -8, 11);
	g.lineTo(8, 11);
	g.quadraticCurveTo(11.6, 11, 12, 8.6);
	g.bezierCurveTo(11.6, 4, 10.6, -2, 9.4, -9.4);
	g.fill();
	g.fillStyle = "rgba(255, 255, 255, 0.32)";
	g.beginPath();
	g.moveTo(-7.6, -7);
	g.bezierCurveTo(-8.6, -1, -9.4, 4, -9.4, 7.6);
	g.quadraticCurveTo(-7.4, 8.4, -7, 7.4);
	g.bezierCurveTo(-7, 3, -6.2, -2, -5.6, -6.6);
	g.fill();
	g.fillStyle = "rgba(90, 10, 40, 0.22)";
	g.beginPath();
	g.moveTo(-11.8, 7.4);
	g.quadraticCurveTo(0, 10.2, 11.8, 7.4);
	g.quadraticCurveTo(12, 11, 8, 11);
	g.lineTo(-8, 11);
	g.quadraticCurveTo(-12, 11, -11.8, 7.4);
	g.fill();

	g.fillStyle = lip(g);
	g.beginPath();
	g.ellipse(0, -9.4, 10.2, 2.7, 0, 0, TAU);
	g.fill();
	g.fillStyle = mouth(g);
	g.beginPath();
	g.ellipse(0, -9.5, 8.4, 1.8, 0, 0, TAU);
	g.fill();
	g.fillStyle = "rgba(120, 195, 240, 0.85)";
	g.beginPath();
	g.ellipse(0, -8.8, 7, 1.1, 0, 0, TAU);
	g.fill();

	paintedDaisy(g, 1.6, 0.6, 1);
}
function paintedDaisy(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
	g.fillStyle = "#fff8ea";
	g.beginPath();
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * TAU;
		g.moveTo(x, y);
		g.ellipse(x + Math.cos(a) * 2.7 * s, y + Math.sin(a) * 2.7 * s, 2 * s, 1.05 * s, a, 0, TAU);
	}
	g.fill();
	g.fillStyle = "#ffc93f";
	disc(g, x, y, 1.5 * s);
}

function paintRainbow(g: CanvasRenderingContext2D): void {
	const outer = 60;
	const inner = 41;
	const bands = g.createRadialGradient(0, 0, inner, 0, 0, outer);
	bands.addColorStop(0, `rgba(${RAINBOW[5]}, 0)`);
	RAINBOW.forEach((c, i) => bands.addColorStop(0.92 - (i / (RAINBOW.length - 1)) * 0.78, `rgba(${c}, 0.6)`));
	bands.addColorStop(1, `rgba(${RAINBOW[0]}, 0)`);
	g.fillStyle = bands;
	g.beginPath();
	g.arc(0, 0, outer, Math.PI, 0);
	g.arc(0, 0, inner, 0, Math.PI, true);
	g.fill();
	// The feet of a rainbow dissolve before they reach the ground.
	const fade = g.createLinearGradient(0, -outer, 0, 0);
	fade.addColorStop(0, "#000");
	fade.addColorStop(0.45, "rgba(0, 0, 0, 0.8)");
	fade.addColorStop(1, "rgba(0, 0, 0, 0)");
	g.globalCompositeOperation = "destination-in";
	g.fillStyle = fade;
	g.fillRect(-62, -62, 124, 64);
}
