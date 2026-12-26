/** What the inhabitants of the spring meadow share: the ground, the wind, effects and drawing helpers. */
import { Bits, TAU, between, clamp, distance, pick, type Bit, type Body } from "./kit";
import type { Garden } from "./spring-garden";
import type { Water } from "./spring-water";
import type { Cursor, Drag, Point, Stage } from "./stage";

/** Something that can be touched. */
export interface Toy {
	hit(p: Point): boolean;
	press(p: Point): Drag | true;
	readonly cursor: Cursor;
	/** The pointer has just come over it. */
	greet?(): void;
}

/** Someone who likes worms. */
export interface Eater extends Point {
	/** Where its beak is, when it would take a bite now. */
	mouth(): Point | null;
	eat(): void;
}

/** A body that rolls into others. */
export interface Rollable {
	readonly body: Body;
	/** Whether it can be pushed right now; a held or still one only pushes. */
	readonly loose: boolean;
	readonly mass: number;
	bumped(speed: number): void;
}

export interface World {
	readonly stage: Stage;
	readonly fx: Effects;
	readonly wind: Wind;
	readonly garden: Garden;
	readonly water: Water;
	readonly eaters: Eater[];
	/** Scale of every figure: smaller in the sidebar. */
	readonly size: number;
	ground(x: number): number;
	/** Something passes through grass and flowers at x, pushing them along. */
	brush(x: number, y: number, r: number, push: number): void;
	/** Something sudden happens at p; timid animals within r flee. */
	startle(p: Point, r: number): void;
	/** The worm, while it is out in the open. */
	wormAt(): Point | null;
	/** The pointer is in the empty air, over nothing but, at most, guest itself. */
	handFree(guest: Toy): boolean;
}

export const figureSize = (stage: Stage): number => (stage.calm ? 0.72 : 1);

export function groundAt(stage: Stage, x: number): number {
	const height = stage.calm ? 7 : 11;
	const roll = stage.calm ? 1.6 : 3.6;
	return stage.h - height - Math.sin(x * 0.013 + 0.6) * roll - Math.sin(x * 0.031 + 2) * roll * 0.4;
}

/** A steady breeze with a gust travelling through now and then. */
export class Wind {
	private t = between(0, 100);
	private gustX = -1e4;
	private gustDir = 1;
	private nextGust = between(4, 9);

	constructor(private stage: Stage) {}

	step(dt: number): void {
		this.t += dt;
		this.gustX += this.gustDir * 210 * dt;
		this.nextGust -= dt;
		if (this.nextGust > 0) return;
		this.nextGust = between(9, 24);
		this.gustDir = Math.random() < 0.7 ? 1 : -1;
		this.gustX = this.gustDir > 0 ? -160 : this.stage.w + 160;
	}

	/** Strength at x, about -1 to 1, up to 2 inside a gust. */
	at(x: number): number {
		const { t } = this;
		const breeze = Math.sin(t * 0.9 - x * 0.021) * 0.35 + Math.sin(t * 0.37 - x * 0.008) * 0.4;
		return breeze + this.gustAt(x) * 1.7 * this.gustDir;
	}

	gustAt(x: number): number {
		const d = (x - this.gustX) / 85;
		return d > 3 || d < -3 ? 0 : Math.exp(-d * d);
	}
}

const SOIL = ["#6b4a30", "#8a6242", "#553a26", "#a07a55"];
const SPARKLE = ["#fff6c2", "#ffe27a", "#ffffff"];

/** Every short-lived thing in the air. */
export class Effects {
	private soil = new Bits({ gravity: 620, drag: 0.6, max: 110 });
	private petals = new Bits({ gravity: 85, drag: 2.1, max: 90 });
	private splashes = new Bits({ gravity: 640, drag: 0.4, max: 110 });
	private sparks = new Bits({ gravity: -8, drag: 2.6, max: 80 });
	private hearts = new Bits({ gravity: -26, drag: 1.4, max: 14 });
	private notes = new Bits({ gravity: -20, drag: 1.2, max: 12 });
	private stars = new Bits({ gravity: 60, drag: 1.8, max: 24 });
	private sleep = new Bits({ gravity: -9, drag: 0.8, max: 6 });
	private readonly all = [this.soil, this.petals, this.splashes, this.sparks, this.hearts, this.notes, this.stars, this.sleep];

	dirt(x: number, y: number, n: number, speed = 90): void {
		for (let i = 0; i < n; i++)
			this.soil.add({
				x: x + between(-4, 4),
				y,
				vx: between(-0.6, 0.6) * speed,
				vy: -between(0.4, 1.3) * speed,
				size: between(0.6, 1.7),
				color: pick(SOIL),
				life: between(0.35, 0.8),
			});
	}
	petal(x: number, y: number, n: number, color: string, speed = 90): void {
		this.petals.burst(x, y, n, speed, () => ({
			color,
			size: between(1.8, 3.4),
			spin: between(-7, 7),
			turn: between(0, TAU),
			life: between(0.9, 2),
		}));
	}
	splash(x: number, y: number, n: number, speed = 70): void {
		for (let i = 0; i < n; i++)
			this.splashes.add({
				x,
				y,
				vx: between(-0.7, 0.7) * speed,
				vy: -between(0.4, 1.2) * speed,
				size: between(0.5, 1.2),
				color: "#a9dcff",
				life: between(0.25, 0.55),
			});
	}
	sparkle(x: number, y: number, n: number, spread = 45, colors: readonly string[] = SPARKLE): void {
		this.sparks.burst(x, y, n, spread, () => ({
			color: pick(colors),
			size: between(1.1, 2.7),
			turn: between(0, TAU),
			spin: between(-2, 2),
			life: between(0.4, 1),
		}));
	}
	heart(x: number, y: number): void {
		this.hearts.add({ x, y, vx: between(-12, 12), vy: -24, size: between(2.6, 3.8), color: pick(["#ff6f91", "#ff8fa8"]), life: 1.3 });
	}
	note(x: number, y: number): void {
		this.notes.add({ x, y, vx: between(4, 18), vy: -20, size: 3, color: pick(["#ffb84d", "#6fc3ff", "#ff8fb4"]), life: 1.5 });
	}
	star(x: number, y: number, n: number): void {
		this.stars.burst(x, y, n, 105, () => ({ color: pick(["#ffd84a", "#fff2a8"]), size: between(2.2, 3.4), spin: between(-6, 6), life: 0.8 }));
	}
	snooze(x: number, y: number): void {
		this.sleep.add({ x, y, vx: 5, vy: -7, size: between(2.4, 3.4), color: "#a9b8d8", life: 2.2 });
	}

	get lively(): boolean {
		return this.soil.list.length + this.splashes.list.length + this.stars.list.length > 0;
	}
	step(dt: number): void {
		for (const b of this.petals.list) b.vx += Math.sin(b.life * 9 + b.span * 20) * 90 * dt;
		for (const bits of this.all) if (bits.list.length) bits.step(dt);
	}
	draw(g: CanvasRenderingContext2D): void {
		this.soil.draw(g);
		this.splashes.draw(g);
		this.petals.draw(g, petalBit);
		this.sparks.draw(g, sparkBit);
		this.stars.draw(g, starBit);
		this.hearts.draw(g, heartBit);
		this.notes.draw(g, noteBit);
		this.sleep.draw(g, sleepBit);
	}
}

function petalBit(g: CanvasRenderingContext2D, b: Bit): void {
	// Seen from the edge and from the front in turn, as a falling petal is.
	g.scale(1, 0.3 + 0.7 * Math.abs(Math.cos(b.life * 6)));
	g.beginPath();
	g.ellipse(0, 0, b.size, b.size * 0.6, 0, 0, TAU);
	g.fill();
}
function sparkBit(g: CanvasRenderingContext2D, b: Bit): void {
	const r = b.size * Math.sin(Math.PI * clamp(b.life / b.span, 0, 1));
	g.beginPath();
	for (let i = 0; i < 4; i++) {
		const a = (i / 4) * TAU;
		g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
		g.lineTo(Math.cos(a + TAU / 8) * r * 0.22, Math.sin(a + TAU / 8) * r * 0.22);
	}
	g.fill();
}
function starBit(g: CanvasRenderingContext2D, b: Bit): void {
	g.beginPath();
	for (let i = 0; i < 10; i++) {
		const r = i % 2 ? b.size * 0.45 : b.size;
		g.lineTo(Math.sin((i / 10) * TAU) * r, -Math.cos((i / 10) * TAU) * r);
	}
	g.fill();
}
export function heartPath(g: CanvasRenderingContext2D, s: number): void {
	g.beginPath();
	g.moveTo(0, s);
	g.bezierCurveTo(-s * 1.7, -s * 0.2, -s * 0.8, -s * 1.3, 0, -s * 0.45);
	g.bezierCurveTo(s * 0.8, -s * 1.3, s * 1.7, -s * 0.2, 0, s);
}
function heartBit(g: CanvasRenderingContext2D, b: Bit): void {
	heartPath(g, b.size * Math.min(1, (b.span - b.life) * 7));
	g.fill();
}
function noteBit(g: CanvasRenderingContext2D, b: Bit): void {
	const s = b.size;
	g.rotate(Math.sin(b.life * 6) * 0.25);
	g.beginPath();
	g.ellipse(-s * 0.3, s * 0.7, s * 0.55, s * 0.4, -0.35, 0, TAU);
	g.fill();
	g.strokeStyle = b.color;
	g.lineWidth = s * 0.24;
	g.beginPath();
	g.moveTo(s * 0.15, s * 0.6);
	g.lineTo(s * 0.15, -s);
	g.quadraticCurveTo(s * 0.3, -s * 0.5, s * 0.85, -s * 0.4);
	g.stroke();
}
function sleepBit(g: CanvasRenderingContext2D, b: Bit): void {
	const s = b.size * (1.3 - (0.6 * b.life) / b.span) * 0.6;
	g.strokeStyle = b.color;
	g.lineWidth = s * 0.45;
	g.lineJoin = "round";
	g.beginPath();
	g.moveTo(-s, -s);
	g.lineTo(s, -s);
	g.lineTo(-s, s);
	g.lineTo(s, s);
	g.stroke();
}

// ---- moving things by hand ----

/** Pulls b after the hand that holds it, a little late, so it seems to have weight. */
export function carry(b: Body, hand: Point, dt: number, eagerness = 20): void {
	const k = 1 - Math.exp(-eagerness * dt);
	const dx = (hand.x - b.x) * k;
	const dy = (hand.y - b.y) * k;
	b.x += dx;
	b.y += dy;
	b.vx = dx / dt;
	b.vy = dy / dt;
}

const TAP_SLOP = 4;
const MAX_THROW = 820;

/** Tells a tap from a drag. The thing is lifted only once the pointer really moves. */
export function grip(start: Point, on: { lift(p: Point): void; move(p: Point): void; drop(v: Point): void; tap(): void }): Drag {
	let lifted = false;
	return {
		move(p) {
			if (!lifted && distance(p, start) > TAP_SLOP) {
				lifted = true;
				on.lift(p);
			}
			if (lifted) on.move(p);
		},
		end(_, v) {
			if (!lifted) return on.tap();
			const k = Math.min(1, MAX_THROW / (Math.hypot(v.x, v.y) + 1));
			on.drop({ x: v.x * k, y: v.y * k });
		},
	};
}

/** Rolling bodies hit each other along the ground. */
export function collide(list: readonly Rollable[]): void {
	for (let i = 0; i < list.length; i++)
		for (let j = i + 1; j < list.length; j++) {
			const a = list[i];
			const b = list[j];
			const reach = a.body.r + b.body.r;
			const dx = b.body.x - a.body.x;
			if (Math.abs(dx) >= reach || Math.abs(b.body.y - a.body.y) >= reach) continue;
			const side = dx < 0 ? -1 : 1;
			const speed = (a.body.vx - b.body.vx) * side;
			if (speed < 25) continue;
			const share = a.mass / (a.mass + b.mass);
			if (a.loose) a.body.vx -= side * speed * 1.4 * (1 - share);
			if (b.loose) {
				b.body.vx += side * speed * 1.4 * share;
				if (speed > 120) b.body.vy = Math.min(b.body.vy, -speed * 0.35);
			}
			a.bumped(speed);
			b.bumped(speed);
		}
}

// ---- drawing ----

export type Box = readonly [x0: number, y0: number, x1: number, y1: number];
export interface Sprite {
	image: HTMLCanvasElement;
	box: Box;
}
/** Device pixels per unit in a sprite: the wide stage on a retina screen draws at 3.2. */
const DENSITY = 3.8;

/** Renders art once, to be stamped with stamp() on every frame. */
export function bake(box: Box, draw: (g: CanvasRenderingContext2D) => void, density = DENSITY): Sprite {
	const image = document.createElement("canvas");
	image.width = Math.ceil((box[2] - box[0]) * density);
	image.height = Math.ceil((box[3] - box[1]) * density);
	const g = image.getContext("2d");
	if (g) {
		g.scale(density, density);
		g.translate(-box[0], -box[1]);
		draw(g);
	}
	return { image, box };
}
export function stamp(g: CanvasRenderingContext2D, { image, box }: Sprite): void {
	g.drawImage(image, box[0], box[1], box[2] - box[0], box[3] - box[1]);
}

/** Gradients live in the coordinates of whoever fills with them, so one can serve every frame. */
export function once(make: (g: CanvasRenderingContext2D) => CanvasGradient): (g: CanvasRenderingContext2D) => CanvasGradient {
	let made: CanvasGradient | null = null;
	return (g) => (made ??= make(g));
}
export function radial(x: number, y: number, r: number, ...stops: readonly string[]): (g: CanvasRenderingContext2D) => CanvasGradient {
	return once((g) => addStops(g.createRadialGradient(x, y, r * 0.05, x, y, r), stops));
}
export function linear(x0: number, y0: number, x1: number, y1: number, ...stops: readonly string[]): (g: CanvasRenderingContext2D) => CanvasGradient {
	return once((g) => addStops(g.createLinearGradient(x0, y0, x1, y1), stops));
}
function addStops(made: CanvasGradient, stops: readonly string[]): CanvasGradient {
	stops.forEach((c, i) => made.addColorStop(i / (stops.length - 1), c));
	return made;
}

export function shadow(g: CanvasRenderingContext2D, x: number, y: number, r: number, strength = 0.3): void {
	g.fillStyle = `rgba(8, 22, 14, ${strength})`;
	g.beginPath();
	g.ellipse(x, y, r, r * 0.22, 0, 0, TAU);
	g.fill();
}

/** An eye with a light in it. look shifts the light and lid closes it, 0 to 1. */
export function eye(g: CanvasRenderingContext2D, x: number, y: number, r: number, lid: number, look: Point): void {
	if (lid > 0.75) {
		g.strokeStyle = "#2a2130";
		g.lineWidth = r * 0.5;
		g.lineCap = "round";
		g.beginPath();
		g.arc(x, y - r * 0.2, r * 0.8, 0.15 * Math.PI, 0.85 * Math.PI);
		g.stroke();
		return;
	}
	g.fillStyle = "#231c2b";
	g.beginPath();
	g.ellipse(x, y, r, r * 1.12 * (1 - lid), 0, 0, TAU);
	g.fill();
	g.fillStyle = "#fff";
	g.beginPath();
	g.arc(x - r * 0.28 + look.x * r * 0.25, y - r * 0.38 + look.y * r * 0.2, r * 0.36, 0, TAU);
	g.fill();
}

/** Closes for a moment at irregular times. */
export class Blink {
	private next = between(0.5, 4);
	step(dt: number): void {
		this.next -= dt;
		if (this.next < -0.13) this.next = Math.random() < 0.2 ? 0.12 : between(1.6, 6);
	}
	get lid(): number {
		return this.next < 0 ? 1 : 0;
	}
}

/** Where to look from (x, y): at the pointer when there is one, as a vector no longer than 1. */
export function glance(stage: Stage, x: number, y: number): Point {
	const q = stage.pointer;
	if (!q.inside) return { x: 0, y: 0 };
	const dx = q.x - x;
	const dy = q.y - y;
	const d = Math.hypot(dx, dy) + 30;
	return { x: dx / d, y: dy / d };
}
