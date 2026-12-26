/**
 * The hedgehog: strolls and sniffs, looks at the pointer, loves apples and mushrooms, and rolls up
 * when touched. As a ball he can be thrown, and whatever lies about sticks to his spikes.
 */
import { drawLeaf, leafAtlas } from "./autumn-leaf-art";
import type { Ball, Item } from "./autumn-loose";
import { advance, carry, moving, newBall, paintItem } from "./autumn-loose";
import type { Actor, World } from "./autumn-world";
import { contactShadow, oval, seeded } from "./autumn-world";
import { between, clamp, lerp, Spring, TAU } from "./kit";
import type { Cursor, Drag, Point } from "./stage";

type Mood = "stroll" | "sniff" | "fetch" | "eat" | "ball" | "dizzy" | "shake" | "nap";

const RADIUS = 13;
const STROLL = 13;
const TROT = 46;
/** Rolls with less than this for a while: he dares to come out again. */
const ROLL_MIN = 14;
const CURLED_SECONDS = 1.1;
const DIZZY_TURNS = 7;
const EAT_SECONDS = 3;
const SMELLS = 330;
/** Hit by something this fast he curls up in fright. */
const FRIGHT = 90;
const MAX_STUCK = 9;
const NAP_AFTER = 75;

interface Stuck {
	angle: number;
	depth: number;
	kind: number;
	tone: number;
	size: number;
	turn: number;
}

export class Hedgehog implements Actor {
	readonly body: Ball;
	mood: Mood = "stroll";
	stuck: Stuck[] = [
		{ angle: -1.9, depth: 1, kind: 0, tone: 1, size: 4, turn: 0.4 },
		{ angle: -2.7, depth: 0.95, kind: 3, tone: 0, size: 3.5, turn: 2 },
	];
	private apple = false;
	private meal: Item | null = null;
	private goal: number;
	/** -1 looking left, 1 right; passes through 0 as he turns. */
	private facing = new Spring(1, 1, 120, 15);
	private dir = 1;
	private left = 0;
	private rolled = 0;
	private gait = 0;
	private speed = 0;
	private bristle = new Spring(1, 1, 220, 9);
	private squash = new Spring(1, 1, 240, 10);
	private head = new Spring(0, 0, 90, 11);
	private blink = between(1, 4);
	private lonely = 0;

	constructor(private world: World) {
		const { stage, layout } = world;
		const r = RADIUS * layout.figure;
		// He is already on his way in when the scene opens.
		this.body = newBall(clamp(stage.w * 0.5, r, Math.max(r, stage.w - r)), world.ground - r, r, 2.6, 0.5);
		this.goal = clamp(stage.w * 0.62, r, Math.max(r, stage.w - r));
		this.body.bump = (speed, other) => {
			if ("kind" in other && (other as Item).kind === "apple" && speed > 130 && !this.apple && !other.held) {
				this.apple = true;
				world.loose.remove(other as Item);
			}
			this.squash.v -= Math.min(5, speed * 0.012);
		};
	}
	get size(): number {
		return this.world.layout.figure;
	}
	/** Curls up when something comes flying at him. */
	meet(b: Ball): void {
		const speed = Math.hypot(b.vx, b.vy);
		if (b.held || speed < FRIGHT || Math.hypot(b.x - this.body.x, b.y - this.body.y) > b.r + this.body.r) return;
		if ((b.x - this.body.x) * b.vx > 0) return;
		this.curl();
	}
	/** Whether he can be bumped into and rolls. */
	get curled(): boolean {
		return this.mood === "ball";
	}
	resize(): void {
		const { stage, ground, stretch } = this.world;
		const b = this.body;
		b.r = RADIUS * this.size;
		b.x = clamp(b.x * stretch, b.r, Math.max(b.r, stage.w - b.r));
		b.y = Math.min(b.y, ground - b.r);
		this.goal = clamp(this.goal * stretch, b.r, Math.max(b.r, stage.w - b.r));
	}

	private enter(mood: Mood, seconds = 0): void {
		this.mood = mood;
		this.left = seconds;
	}
	private curl(): void {
		if (this.mood === "ball") return;
		this.meal = null;
		this.rolled = 0;
		this.body.turn = 0;
		this.squash.v = -4;
		this.bristle.v = 7;
		this.enter("ball", CURLED_SECONDS);
	}

	step(dt: number): void {
		const b = this.body;
		this.left -= dt;
		this.blink -= dt;
		if (this.blink < -0.13) this.blink = between(1.4, 5);
		this.facing.target = this.dir;
		this.facing.step(dt);
		this.squash.step(dt);
		this.look();
		this.head.step(dt);
		this.bristle.step(dt);
		if (this.mood === "ball") {
			this.roll(dt);
			return;
		}
		// Pushed off the ground or away, he still falls and slides like anything else.
		advance(this.world, b, dt);
		b.vx *= 1 - Math.min(1, dt * 8);
		b.turn = 0;
		this.speed = 0;
		this[this.mood](dt);
		this.gait += this.speed * dt * 0.42;
		this.wade();
	}

	/** Head and spikes follow the pointer when it is near. */
	private look(): void {
		const { pointer: p } = this.world.stage;
		const b = this.body;
		const near = this.world.pointerNear(b.x, b.y, 120 * this.size);
		const touching = this.world.pointerNear(b.x, b.y, b.r * 1.6);
		this.bristle.target = touching ? 1.4 : 1 + Math.min(0.3, Math.abs(this.world.weather.gust) * 0.001);
		this.lonely = near ? 0 : this.lonely + 1 / 60;
		if (this.mood === "eat") this.head.target = 0.24 + Math.sin(this.world.stage.t * 11) * 0.05;
		else if (this.mood === "sniff" || this.mood === "nap") this.head.target = near ? this.angleTo(p) : 0.2;
		else this.head.target = near ? this.angleTo(p) * 0.7 : 0;
	}
	private angleTo(p: Point): number {
		return clamp((p.y - (this.body.y - this.body.r * 0.2)) / 90, -0.5, 0.25);
	}
	/** Rustles leaves out of the way as he walks. */
	private wade(): void {
		const b = this.body;
		if (this.speed < 5 || Math.random() > this.speed * 0.0022) return;
		if (this.world.leaves.heightAt(b.x + this.dir * b.r) > 1) this.world.leaves.explode(b.x + this.dir * b.r, 8, 0.32, 0.4);
		if (this.world.puddle.wetness(b.x) > 0.2) this.world.puddle.splash(b.x, 0.22);
	}
	private walkTo(x: number, speed: number, dt: number): boolean {
		const b = this.body;
		const way = x - b.x;
		if (Math.abs(way) < 1.5) return true;
		this.dir = Math.sign(way);
		// He turns round first and then sets off.
		if (this.facing.x * this.dir < 0.4) return false;
		this.speed = speed * this.size;
		b.x += clamp(way, -this.speed * dt, this.speed * dt);
		return false;
	}

	private stroll(dt: number): void {
		if (this.smellFood()) return;
		if (this.walkTo(this.goal, STROLL, dt)) this.enter("sniff", between(2, 5.5));
	}
	private sniff(): void {
		if (this.smellFood()) return;
		const { stage } = this.world;
		if (this.world.pointerNear(this.body.x, this.body.y, 100) && Math.abs(stage.pointer.x - this.body.x) > 8) this.dir = Math.sign(stage.pointer.x - this.body.x);
		if (this.left > 0) return;
		if (this.lonely > NAP_AFTER && Math.random() < 0.5) return this.enter("nap", between(15, 30));
		const m = this.body.r * 1.6;
		this.goal = clamp(this.body.x + between(50, 170) * (Math.random() < 0.5 ? -1 : 1), m, Math.max(m, stage.w - m));
		this.enter("stroll");
	}
	private nap(): void {
		if (this.lonely < 1 || this.left <= 0) this.enter("sniff", 1.5);
		else this.smellFood();
	}
	private smellFood(): boolean {
		let best = SMELLS;
		for (const item of this.world.loose.items) {
			if (item.kind !== "apple" && item.kind !== "mushroom" && item.kind !== "chunk") continue;
			if (item.y < this.world.ground - 34 || (!item.held && item.still < 0.25)) continue;
			const d = Math.abs(item.x - this.body.x);
			if (d >= best || (item.kind === "chunk" && item.left < 2)) continue;
			best = d;
			this.meal = item;
		}
		if (best === SMELLS) return false;
		this.enter("fetch");
		return true;
	}
	private fetch(dt: number): void {
		const item = this.meal;
		if (!item || !this.world.loose.items.includes(item) || item.y < this.world.ground - 60) {
			this.meal = null;
			return this.enter("sniff", 1);
		}
		const reach = this.body.r * 1.15 + item.r;
		const way = item.x - this.body.x;
		// Too close is as bad as too far: he backs off until it lies before his nose.
		const side = Math.abs(way) < 2 ? this.dir : Math.sign(way);
		const { w } = this.world.stage;
		const at = clamp(item.x - side * reach, this.body.r, Math.max(this.body.r, w - this.body.r));
		if (!this.walkTo(at, TROT, dt)) return;
		this.dir = side;
		if (item.held && Math.hypot(item.vx, item.vy) > 40) return;
		this.enter("eat", EAT_SECONDS);
	}
	private eat(dt: number): void {
		const item = this.meal;
		if (!item || !this.world.loose.items.includes(item) || Math.abs(item.x - this.body.x) > this.body.r * 2.4 + item.r || item.y < this.world.ground - 40) {
			this.meal = null;
			return this.enter("sniff", 1);
		}
		item.eaten += dt / EAT_SECONDS;
		item.left = Math.max(item.left, 1);
		if (Math.random() < dt * 9) this.world.dust.add({ x: item.x - this.dir * item.r, y: item.y, vx: between(-40, 40), vy: between(-80, -20), size: between(0.5, 1.2), color: item.kind === "chunk" ? "#ffb757" : "#fbeec4", life: 0.5 });
		if (item.eaten < 1) return;
		this.world.loose.remove(item);
		this.meal = null;
		this.squash.v = -3;
		this.enter("sniff", 1.6);
	}

	private roll(dt: number): void {
		const b = this.body;
		const hit = advance(this.world, b, dt);
		if (hit > 80) this.squash.v -= Math.min(6, hit * 0.012);
		this.rolled += Math.abs(b.spin) * dt;
		const speed = Math.hypot(b.vx, b.vy);
		if (speed > 70 && this.stuck.length < MAX_STUCK && Math.random() < 0.25) this.collect();
		if (b.held || speed > ROLL_MIN || b.y < this.world.ground - b.r - 1) this.left = CURLED_SECONDS;
		if (this.left > 0) return;
		this.squash.v = 5;
		this.dir = Math.random() < 0.5 ? -1 : 1;
		this.facing.x = this.dir;
		b.turn = 0;
		b.vx = 0;
		if (this.rolled > DIZZY_TURNS) this.enter("dizzy", 2.1);
		else if (this.stuck.length > 2 || this.apple) this.enter("shake", 0.9);
		else this.enter("sniff", 1.2);
	}
	private collect(): void {
		const b = this.body;
		const leaf = this.world.leaves.take(b, b.r + 6);
		if (!leaf) return;
		const angle = Math.atan2(leaf.y - b.y, leaf.x - b.x) - b.turn;
		this.stuck.push({ angle, depth: between(0.75, 1.1), kind: leaf.kind, tone: leaf.tone, size: leaf.size * 0.9, turn: between(0, TAU) });
	}
	private dizzy(): void {
		if (this.left > 0) return;
		this.enter("shake", 0.9);
	}
	private shake(): void {
		const b = this.body;
		const { leaves, loose, stage } = this.world;
		this.bristle.target = 1.35;
		if (this.left < 0.6 && this.stuck.length > 0 && Math.random() < 0.35) {
			const s = this.stuck.pop();
			if (s) {
				const leaf = leaves.spawn(b.x + Math.cos(s.angle) * b.r, b.y - b.r * 0.7, between(-170, 170), between(-260, -120));
				leaf.kind = s.kind;
				leaf.tone = s.tone;
			}
		}
		if (this.left < 0.45 && this.apple) {
			this.apple = false;
			const to = b.x > stage.w / 2 ? -1 : 1;
			loose.add("apple", b.x + to * b.r, b.y - b.r, to * 60, -190);
		}
		if (this.left <= 0) this.enter("sniff", 0.8);
	}

	private hit(p: Point): boolean {
		const b = this.body;
		return Math.hypot(p.x - b.x - (this.mood === "ball" ? 0 : this.dir * 3), p.y - b.y) < b.r * 1.3;
	}
	hover(p: Point): Cursor | null {
		return this.hit(p) ? "grab" : null;
	}
	press(p: Point): Drag | undefined {
		if (!this.hit(p)) return undefined;
		this.curl();
		return carry(this.world, this.body, p);
	}
	busy(): boolean {
		return (this.mood === "ball" && moving(this.body)) || this.mood === "shake";
	}

	draw(g: CanvasRenderingContext2D): void {
		const { ground, stage } = this.world;
		const b = this.body;
		const lift = (ground - b.r - b.y) / 110;
		contactShadow(g, b.x, ground + 0.9, b.r * (this.mood === "ball" ? 0.95 : 1.35), lift);
		g.save();
		if (this.mood === "ball") {
			g.translate(b.x, b.y + b.r);
			g.scale(2 - this.squash.x, this.squash.x);
			g.translate(0, -b.r);
			g.rotate(b.turn);
			g.scale(this.size, this.size);
			this.drawBall(g);
			g.restore();
			return;
		}
		const wag = this.mood === "shake" ? Math.sin(stage.t * 62) * 0.11 : 0;
		const breath = Math.sin(stage.t * (this.mood === "nap" ? 1.6 : 2.6)) * 0.014;
		g.translate(b.x + (this.mood === "shake" ? Math.sin(stage.t * 70) * 0.9 : 0), b.y + b.r + 1);
		const turn = this.facing.x;
		g.scale((Math.sign(turn) || 1) * Math.max(0.25, Math.abs(turn)) * this.size * (2 - this.squash.x), this.size * (this.squash.x + breath));
		g.rotate(wag + (this.mood === "dizzy" ? Math.sin(stage.t * 5) * 0.09 : 0));
		this.drawWalking(g);
		g.restore();
	}

	private drawStuck(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, upper: boolean): void {
		const atlas = leafAtlas(this.world.sprites);
		for (const s of this.stuck) {
			const a = upper ? -Math.PI * (0.22 + 0.68 * Math.abs(Math.sin(s.angle * 1.7))) : s.angle;
			g.save();
			g.translate(cx + Math.cos(a) * rx * s.depth, cy + Math.sin(a) * ry * s.depth);
			g.rotate(s.turn);
			g.scale(1, 0.8);
			drawLeaf(g, atlas, s.kind, s.tone, false, s.size);
			g.restore();
		}
		if (!this.apple) return;
		g.save();
		g.translate(cx - rx * 0.35, cy - ry * 1.12);
		paintItem(g, this.world, "apple");
		g.restore();
	}

	private drawBall(g: CanvasRenderingContext2D): void {
		drawSpikes(g, 0, 0, 0.62, 0.62, 0, TAU, this.bristle.x, 0.25);
		// Nose, paws and a pinched eye show where he has tucked himself in.
		const face = g.createRadialGradient(-1, 1.5, 0.5, 0, 3, 7);
		face.addColorStop(0, "#f8dcb4");
		face.addColorStop(1, "#b98556");
		g.fillStyle = face;
		oval(g, 0.4, 3.4, 6, 4.8, 0.15);
		g.fillStyle = "#e9b98c";
		oval(g, -3.4, 6.6, 2, 1.3, 0.4);
		oval(g, 3.8, 6.8, 2, 1.3, -0.3);
		g.fillStyle = "#24130d";
		oval(g, 0.5, 4.8, 1.5, 1.2);
		g.fillStyle = "rgba(255,255,255,0.8)";
		oval(g, 0.1, 4.4, 0.45, 0.3);
		g.strokeStyle = "#3a2015";
		g.lineWidth = 0.8;
		g.lineCap = "round";
		g.beginPath();
		g.arc(-2.4, 2, 1.2, 0.3, Math.PI - 0.3);
		g.moveTo(4.4, 2.4);
		g.arc(3.3, 2, 1.2, 0.3, Math.PI - 0.3);
		g.stroke();
		g.fillStyle = "rgba(236,120,96,0.4)";
		oval(g, -3.8, 4.2, 1.2, 0.8);
		oval(g, 4.8, 4.2, 1.2, 0.8);
		this.drawStuck(g, 0, 0, RADIUS, RADIUS, false);
	}

	/** Facing right, standing on y = 0. */
	private drawWalking(g: CanvasRenderingContext2D): void {
		const { t } = this.world.stage;
		const walking = this.speed > 1;
		const bob = walking ? Math.abs(Math.sin(this.gait)) * 1.1 : 0;
		const foot = (x: number, phase: number, colour: string) => {
			const swing = walking ? Math.sin(this.gait + phase) : 0;
			const up = walking ? Math.max(0, Math.cos(this.gait + phase)) * 1.8 : 0;
			g.fillStyle = colour;
			oval(g, x + swing * 2.6, -1.2 - up, 2.7, 1.5, -up * 0.15);
		};
		foot(-7.5, Math.PI, "#8d5d3b");
		foot(7, 0, "#8d5d3b");
		g.save();
		g.translate(0, -bob);
		const fur = g.createLinearGradient(0, -20, 4, 0);
		fur.addColorStop(0, "#fbe2bd");
		fur.addColorStop(0.55, "#e6b98a");
		fur.addColorStop(1, "#b37c50");
		g.fillStyle = fur;
		oval(g, -2, -7, 15, 6.6);
		this.drawFace(g, t);
		g.restore();
		g.save();
		g.translate(0, -bob * 0.7);
		drawSpikes(g, -3.5, -9, 0.78, 0.66, -0.62, -3.55, this.bristle.x, -0.5);
		this.drawStuck(g, -3.5, -9, 14, 11, true);
		g.restore();
		foot(-4.5, 0, "#c48d61");
		foot(9.5, Math.PI, "#c48d61");
		if (this.mood === "dizzy") drawStars(g, 9, -25, t);
		if (this.mood === "nap") drawSnooze(g, 19, -17, t);
	}
	private drawFace(g: CanvasRenderingContext2D, t: number): void {
		g.save();
		g.translate(5, -9);
		g.rotate(this.head.x);
		// Continues the gradient of the body, so that no seam shows at the neck.
		const fur = g.createLinearGradient(-5, -11, -1, 9);
		fur.addColorStop(0, "#fbe2bd");
		fur.addColorStop(0.55, "#e6b98a");
		fur.addColorStop(1, "#b37c50");
		g.fillStyle = fur;
		const sniff = this.mood === "sniff" || this.mood === "fetch" ? Math.sin(t * 15) * Math.max(0, Math.sin(t * 1.7)) * 0.8 : 0;
		g.beginPath();
		g.moveTo(-3, -8.5);
		g.bezierCurveTo(4, -11.5, 9.5, -5, 13.5, -1.2 - sniff);
		g.bezierCurveTo(15.6, 0.2 - sniff, 14.8, 2.6 - sniff, 12.8, 2.6 - sniff);
		g.bezierCurveTo(9, 4.4, 5, 7.6, -3, 7.4);
		g.closePath();
		g.fill();
		g.fillStyle = "rgba(255,244,222,0.75)";
		oval(g, 6, 2.6, 6, 2.5, 0.05);
		g.fillStyle = "rgba(238,112,88,0.42)";
		oval(g, 4.2, 1.6, 2, 1.3);
		g.fillStyle = "#c08a5e";
		oval(g, -0.4, -6.8, 3.1, 3.3, -0.3);
		g.fillStyle = "#f0b9a0";
		oval(g, 0, -6.4, 1.8, 2, -0.3);
		g.fillStyle = "#21110c";
		oval(g, 14.2, -0.6 - sniff, 2.1, 1.75);
		g.fillStyle = "rgba(255,255,255,0.85)";
		oval(g, 13.6, -1.3 - sniff, 0.65, 0.42);
		g.strokeStyle = "#6b3f28";
		g.lineWidth = 0.75;
		g.lineCap = "round";
		g.beginPath();
		const chew = this.mood === "eat" ? Math.abs(Math.sin(t * 11)) * 1.4 : 0;
		g.moveTo(12.4, 2 - sniff);
		g.quadraticCurveTo(10.4, 4 + chew, 7.8, 2.9);
		g.stroke();
		this.drawEye(g, t);
		g.restore();
	}
	private drawEye(g: CanvasRenderingContext2D, t: number): void {
		g.strokeStyle = "#24120c";
		g.lineWidth = 0.95;
		if (this.mood === "dizzy") {
			g.beginPath();
			for (let i = 0; i <= 14; i++) {
				const a = i * 0.8 - t * 9;
				g.lineTo(7 + Math.cos(a) * i * 0.17, -2.6 + Math.sin(a) * i * 0.17);
			}
			g.stroke();
			return;
		}
		const shut = this.blink < 0 || this.mood === "nap" || this.mood === "shake";
		if (shut || this.mood === "eat") {
			g.beginPath();
			// Closed downwards asleep, upwards with delight.
			if (this.mood === "eat") g.arc(7, -1.9, 1.7, Math.PI + 0.3, -0.3);
			else g.arc(7, -3.2, 1.7, 0.3, Math.PI - 0.3);
			g.stroke();
			return;
		}
		const wide = lerp(1, 1.18, clamp((this.bristle.x - 1) * 2.5, 0, 1));
		g.fillStyle = "#1d0e0a";
		oval(g, 7, -2.6, 1.85 * wide, 2.1 * wide);
		g.fillStyle = "#ffffff";
		oval(g, 7.6, -3.4, 0.75, 0.8);
		oval(g, 6.4, -1.7, 0.35, 0.35);
	}
}

/** Rows of spikes from the outside in: distance, count, length, root and tip colour. */
const ROWS: readonly (readonly [number, number, number, string, string])[] = [
	[17, 34, 6.4, "#3f2a1f", "#a98a66"],
	[14.6, 31, 6.6, "#5a3e2c", "#d6b88e"],
	[11.4, 25, 6.2, "#6f4e36", "#e8cda2"],
	[8, 19, 5.8, "#7f5b3f", "#f0d9b0"],
	[4.4, 12, 5.2, "#8b6446", "#f4e0bb"],
];
const JITTER = Array.from({ length: 64 }, seeded(5));

/** A coat of spikes over the arc from..to of an ellipse; lay combs them backwards. */
function drawSpikes(g: CanvasRenderingContext2D, cx: number, cy: number, sx: number, sy: number, from: number, to: number, bristle: number, lay: number): void {
	const full = Math.abs(to - from) > TAU - 0.01;
	const coat = g.createRadialGradient(cx - 3, cy - 6, 1, cx, cy, 18);
	coat.addColorStop(0, "#805a3e");
	coat.addColorStop(1, "#3b261b");
	g.fillStyle = coat;
	g.beginPath();
	g.ellipse(cx, cy, 16 * sx, 16 * sy, 0, Math.min(from, to), Math.max(from, to));
	g.fill();
	for (let r = 0; r < ROWS.length; r++) {
		const [distance, count, length, root, tip] = ROWS[r];
		const n = full ? count : Math.round((count * Math.abs(to - from)) / TAU) + 2;
		for (const top of [false, true]) {
			g.fillStyle = top ? tip : root;
			g.beginPath();
			for (let i = 0; i < n; i++) {
				const noise = JITTER[(i * 7 + r * 13) % 64];
				const a = from + ((to - from) * (i + (r % 2) * 0.5 + (noise - 0.5) * 0.5)) / (full ? n : n - 0.5);
				const nx = Math.cos(a);
				const ny = Math.sin(a);
				let dx = nx + (full ? -ny * lay : lay);
				let dy = ny + (full ? nx * lay : 0.1);
				const d = Math.hypot(dx, dy) || 1;
				dx /= d;
				dy /= d;
				const len = length * (0.8 + noise * 0.4) * bristle * 0.8;
				const x = cx + nx * distance * sx;
				const y = cy + ny * distance * sy;
				const start = top ? len * 0.5 : -1;
				const half = top ? 0.55 : 1.25;
				g.moveTo(x + dx * start - dy * half, y + dy * start + dx * half);
				g.lineTo(x + dx * len, y + dy * len);
				g.lineTo(x + dx * start + dy * half, y + dy * start - dx * half);
			}
			g.fill();
		}
	}
}

function drawStars(g: CanvasRenderingContext2D, x: number, y: number, t: number): void {
	for (let i = 0; i < 3; i++) {
		const a = t * 4.4 + (i * TAU) / 3;
		const near = 0.75 + Math.sin(a) * 0.25;
		g.save();
		g.translate(x + Math.cos(a) * 9, y + Math.sin(a) * 2.6);
		g.rotate(a);
		g.scale(near, near);
		g.fillStyle = "#ffcf3f";
		g.beginPath();
		for (let k = 0; k < 10; k++) {
			const r = k % 2 ? 1.1 : 2.6;
			g.lineTo(Math.cos((k * TAU) / 10) * r, Math.sin((k * TAU) / 10) * r);
		}
		g.fill();
		g.restore();
	}
}
export function drawSnooze(g: CanvasRenderingContext2D, x: number, y: number, t: number): void {
	g.strokeStyle = "#9aa8c0";
	g.lineCap = "round";
	g.lineJoin = "round";
	for (let i = 0; i < 2; i++) {
		const k = (t * 0.33 + i * 0.5) % 1;
		const s = 1 + k * 1.6;
		g.globalAlpha = Math.sin(k * Math.PI) * 0.8;
		g.lineWidth = 0.9;
		g.beginPath();
		const zx = x + k * 7 + Math.sin(k * 6) * 1.5;
		const zy = y - k * 15;
		g.moveTo(zx, zy);
		g.lineTo(zx + 1.6 * s, zy);
		g.lineTo(zx, zy + 1.8 * s);
		g.lineTo(zx + 1.6 * s, zy + 1.8 * s);
		g.stroke();
	}
	g.globalAlpha = 1;
}
