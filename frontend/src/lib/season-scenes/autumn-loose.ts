/** Things that roll: their physics, which pumpkins and the hedgehog share, and nuts, apples and chunks. */
import type { Actor, World } from "./autumn-world";
import { contactShadow, oval, seeded } from "./autumn-world";
import { between, type Body, clamp, moveBody, TAU } from "./kit";
import type { Cursor, Drag, Point } from "./stage";

export interface Ball extends Body {
	turn: number;
	spin: number;
	mass: number;
	bounce: number;
	friction: number;
	held: boolean;
	/** Where the hand is while held. */
	tx: number;
	ty: number;
	/** Hit something, or was hit, with this speed. */
	bump?(speed: number, other: Ball): void;
}

const GRAVITY = 900;
const MAX_THROW = 900;
/** Speed of the little hop a click gives. */
const HOP = 150;

export function newBall(x: number, y: number, r: number, mass: number, bounce = 0.45): Ball {
	return { x, y, r, mass, bounce, vx: 0, vy: 0, turn: 0, spin: 0, friction: 1.6, held: false, tx: x, ty: y };
}

/** Moves a ball by one step; returns the speed of its hardest contact with floor or wall. */
export function advance(world: World, b: Ball, dt: number): number {
	const { stage, ground } = world;
	if (b.held) {
		const k = Math.min(1, dt * 24);
		const dx = (b.tx - b.x) * k;
		const dy = (b.ty - b.y) * k;
		b.x += dx;
		b.y += dy;
		b.vx = dx / dt;
		b.vy = dy / dt;
		b.turn += clamp(b.vx * 0.012, -6, 6) * dt;
		world.leaves.plough(b);
		return 0;
	}
	const vx = b.vx;
	let hit = moveBody(b, stage, dt, { gravity: GRAVITY, bounce: b.bounce, friction: b.friction, floor: ground });
	if (vx * b.vx < 0) hit = Math.max(hit, Math.abs(vx));
	if (b.y >= ground - b.r - 0.5) {
		b.spin = b.vx / b.r;
		if (Math.abs(b.vx) < 2) b.vx = 0;
	}
	b.turn += b.spin * dt;
	world.mushrooms.bounce(b);
	world.puddle.meet(b, hit);
	world.leaves.plough(b);
	return hit;
}

export const moving = (b: Ball): boolean => b.held || Math.abs(b.vx) + Math.abs(b.vy) > 25;

/** Picks a ball up where it was touched. A press that never moved gives it a hop, or calls click. */
export function carry(world: World, b: Ball, p: Point, click?: () => void): Drag {
	const ox = b.x - p.x;
	const oy = b.y - p.y;
	let far = 0;
	b.held = true;
	b.tx = b.x;
	b.ty = b.y;
	return {
		move(q) {
			far = Math.max(far, Math.hypot(q.x - p.x, q.y - p.y));
			b.tx = clamp(q.x + ox, b.r, Math.max(b.r, world.stage.w - b.r));
			b.ty = Math.min(q.y + oy, world.ground - b.r);
		},
		end(_, v) {
			b.held = false;
			const speed = Math.hypot(v.x, v.y);
			const k = speed > MAX_THROW ? MAX_THROW / speed : 1;
			b.vx = v.x * k;
			b.vy = v.y * k;
			b.spin = b.vx / b.r / 2;
			if (far > 3) return;
			if (click) return click();
			b.vy = -HOP;
			b.vx = between(-50, 50);
			b.spin = b.vx * 0.2;
		},
	};
}

/** Pushes overlapping balls apart and lets them exchange speed by weight. */
export function collide(balls: readonly Ball[]): void {
	for (let i = 0; i < balls.length; i++) {
		for (let j = i + 1; j < balls.length; j++) {
			const a = balls[i];
			const b = balls[j];
			const dx = b.x - a.x;
			const reach = a.r + b.r;
			if (dx > reach || dx < -reach) continue;
			const dy = b.y - a.y;
			const d = Math.hypot(dx, dy) || 0.01;
			if (d >= reach) continue;
			const nx = dx / d;
			const ny = dy / d;
			const share = a.held ? 0 : b.held ? 1 : b.mass / (a.mass + b.mass);
			const overlap = (reach - d) * 0.6;
			a.x -= nx * overlap * share;
			a.y -= ny * overlap * share;
			b.x += nx * overlap * (1 - share);
			b.y += ny * overlap * (1 - share);
			const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
			if (closing <= 0) continue;
			const push = closing * 1.45;
			a.vx -= push * nx * share;
			a.vy -= push * ny * share;
			b.vx += push * nx * (1 - share);
			b.vy += push * ny * (1 - share);
			if (closing < 40) continue;
			a.bump?.(closing, b);
			b.bump?.(closing, a);
		}
	}
}

export type LooseKind = "acorn" | "chestnut" | "burr" | "apple" | "mushroom" | "chunk";

export interface Item extends Ball {
	kind: LooseKind;
	age: number;
	/** Seconds it has lain still. */
	still: number;
	/** 0..1, how much of it has been eaten. */
	eaten: number;
	/** Seconds until it is gone; only chunks spoil. */
	left: number;
	look: number;
	hot: boolean;
}

const RADIUS: Record<LooseKind, number> = { acorn: 3.7, chestnut: 3.7, burr: 5.6, apple: 5.6, mushroom: 5, chunk: 5 };
const MAX_ITEMS = 24;
const CHUNK_LIFE: [number, number] = [6, 9];
const BURR_BREAKS = 130;

export class Loose implements Actor {
	items: Item[] = [];
	constructor(private world: World) {}

	add(kind: LooseKind, x: number, y: number, vx = 0, vy = 0): Item {
		if (this.items.length >= MAX_ITEMS) {
			const old = this.items.findIndex((i) => !i.held);
			this.items.splice(Math.max(0, old), 1);
		}
		const r = RADIUS[kind] * (0.6 + 0.4 * this.world.layout.figure);
		const item: Item = {
			...newBall(x, y, r, kind === "apple" ? 1.6 : 1),
			vx,
			vy,
			turn: between(-0.5, 0.5),
			kind,
			age: 0,
			still: 0,
			eaten: 0,
			left: kind === "chunk" ? between(...CHUNK_LIFE) : Infinity,
			look: Math.floor(Math.random() * 3),
			hot: false,
		};
		this.items.push(item);
		return item;
	}
	remove(item: Item): void {
		const i = this.items.indexOf(item);
		if (i >= 0) this.items.splice(i, 1);
	}
	step(dt: number): void {
		for (const item of [...this.items]) {
			const hit = advance(this.world, item, dt);
			item.age += dt;
			item.left -= dt;
			item.still = moving(item) ? 0 : item.still + dt;
			item.vx += this.world.weather.gust * 0.35 * dt;
			if (item.kind === "burr" && hit > BURR_BREAKS) this.open(item);
			if (item.left <= 0) this.remove(item);
			const hot = this.world.pointerNear(item.x, item.y, item.r + 4);
			if (hot && !item.hot && item.still > 0.3) item.vx += between(-22, 22);
			item.hot = hot;
		}
	}
	/** The prickly shell bursts and lets the chestnut out. */
	private open(burr: Item): void {
		burr.kind = "chestnut";
		burr.r = RADIUS.chestnut * (0.6 + 0.4 * this.world.layout.figure);
		burr.vy = -190;
		burr.vx += between(-60, 60);
		this.world.dust.burst(burr.x, burr.y, 9, 130, () => ({ color: Math.random() < 0.5 ? "#9db04a" : "#6f8432", size: between(1, 2.2), life: 0.7 }));
	}
	resize(): void {
		const { stage, stretch, ground, layout } = this.world;
		for (const i of this.items) {
			i.r = RADIUS[i.kind] * (0.6 + 0.4 * layout.figure);
			i.x = clamp(i.x * stretch, i.r, Math.max(i.r, stage.w - i.r));
			i.y = Math.min(i.y, ground - i.r);
		}
	}
	private find(p: Point): Item | undefined {
		return this.items.findLast((i) => Math.hypot(i.x - p.x, i.y - p.y) < i.r + 3.5);
	}
	hover(p: Point): Cursor | null {
		return this.find(p) ? "grab" : null;
	}
	press(p: Point): Drag | undefined {
		const item = this.find(p);
		return item && carry(this.world, item, p);
	}
	busy(): boolean {
		return this.items.some(moving);
	}

	draw(g: CanvasRenderingContext2D): void {
		const { ground } = this.world;
		for (const i of this.items) {
			contactShadow(g, i.x, ground + 0.6, i.r, (ground - i.r - i.y) / 70);
			g.save();
			g.translate(i.x, i.y);
			g.rotate(i.turn);
			const size = (i.r / RADIUS[i.kind]) * clamp(i.left * 2, 0, 1) * clamp(i.age * 8, 0.3, 1);
			g.scale(size, size);
			paintItem(g, this.world, i.kind, i.kind === "chunk" ? i.look : Math.min(3, Math.floor(i.eaten * 4)));
			g.restore();
		}
	}
}

/** Draws a thing at the origin; look is the bites taken, or the shape of a chunk. */
export function paintItem(g: CanvasRenderingContext2D, world: World, kind: LooseKind, look = 0): void {
	world.sprites.draw(g, `${kind}-${look}`, 22, 22, (s) => PAINT[kind](s, look));
}

function radial(g: CanvasRenderingContext2D, r: number, light: string, mid: string, dark: string): CanvasGradient {
	const fill = g.createRadialGradient(-r * 0.4, -r * 0.5, r * 0.1, 0, 0, r * 1.25);
	fill.addColorStop(0, light);
	fill.addColorStop(0.45, mid);
	fill.addColorStop(1, dark);
	return fill;
}
function gloss(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
	g.fillStyle = "rgba(255,255,255,0.6)";
	oval(g, x, y, rx, ry, -0.6);
}
function bites(g: CanvasRenderingContext2D, n: number): void {
	g.globalCompositeOperation = "destination-out";
	const at = [5.4, -1.5, 3.4, 3.6, -0.5, -5];
	for (let i = 0; i < n; i++) oval(g, at[i * 2], at[i * 2 + 1], 3.4, 3.2);
	g.globalCompositeOperation = "source-over";
}

const PAINT: Record<LooseKind, (g: CanvasRenderingContext2D, look: number) => void> = {
	acorn(g) {
		g.fillStyle = radial(g, 4, "#f4c983", "#c98a3c", "#7d4a18");
		g.beginPath();
		g.moveTo(-3, -1);
		g.bezierCurveTo(-3.4, 2.4, -1.2, 4.2, 0, 5.2);
		g.bezierCurveTo(1.2, 4.2, 3.4, 2.4, 3, -1);
		g.fill();
		gloss(g, -1.3, 0.9, 0.6, 1.3);
		g.fillStyle = radial(g, 4, "#a87a4c", "#7a5230", "#4a2f1a");
		g.beginPath();
		g.moveTo(-4, -0.6);
		g.bezierCurveTo(-4, -4.4, 4, -4.4, 4, -0.6);
		g.quadraticCurveTo(0, 0.7, -4, -0.6);
		g.fill();
		g.strokeStyle = "rgba(50,28,12,0.5)";
		g.lineWidth = 0.4;
		g.beginPath();
		for (let i = -3; i <= 3; i += 1.5) {
			g.moveTo(i, -0.4);
			g.lineTo(i * 0.5 + 0.8, -3);
			g.moveTo(i, -0.4);
			g.lineTo(i * 0.5 - 0.8, -3);
		}
		g.stroke();
		g.strokeStyle = "#5b3a20";
		g.lineWidth = 1;
		g.lineCap = "round";
		g.beginPath();
		g.moveTo(0, -3.3);
		g.quadraticCurveTo(0.1, -4.8, 1.2, -5.4);
		g.stroke();
	},
	chestnut(g) {
		g.fillStyle = radial(g, 4, "#c4743c", "#80391b", "#43190c");
		g.beginPath();
		g.moveTo(0, -4.3);
		g.bezierCurveTo(3.4, -3.8, 4.6, -0.6, 4, 1.8);
		g.bezierCurveTo(3, 4.2, -3, 4.2, -4, 1.8);
		g.bezierCurveTo(-4.6, -0.6, -3.4, -3.8, 0, -4.3);
		g.fill();
		g.fillStyle = "#dcbc92";
		oval(g, 0, 2.6, 2.7, 1.1);
		gloss(g, -1.8, -1.4, 0.6, 1.4);
	},
	burr(g) {
		const random = seeded(7);
		for (const [r, colour] of [
			[7.4, "#64782c"],
			[6.2, "#8ba03e"],
		] as const) {
			g.fillStyle = colour;
			g.beginPath();
			for (let i = 0; i < 26; i++) {
				const a = (i / 26) * TAU + random() * 0.15;
				g.lineTo(Math.cos(a - 0.12) * 4.6, Math.sin(a - 0.12) * 4.6);
				g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
			}
			g.fill();
		}
		g.fillStyle = radial(g, 5, "#cfdd7c", "#9fb04a", "#5e7228");
		oval(g, 0, 0, 5, 5);
		g.strokeStyle = "#e6efa6";
		g.lineWidth = 0.5;
		g.beginPath();
		for (let i = 0; i < 18; i++) {
			const a = random() * TAU;
			const r = random() * 3.6;
			g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
			g.lineTo(Math.cos(a) * (r + 1.8), Math.sin(a) * (r + 1.8));
		}
		g.stroke();
		g.strokeStyle = "#6d3618";
		g.lineWidth = 1.3;
		g.beginPath();
		g.moveTo(-1, -3);
		g.quadraticCurveTo(0.8, 0, -0.4, 3.2);
		g.stroke();
	},
	apple(g, look) {
		g.fillStyle = radial(g, 6, "#ff8f70", "#d8302a", "#7e1220");
		g.beginPath();
		g.moveTo(0, -4);
		g.bezierCurveTo(3.4, -6.6, 6.8, -3.4, 6, 0.8);
		g.bezierCurveTo(5.4, 4.4, 2.6, 6.4, 0, 5);
		g.bezierCurveTo(-2.6, 6.4, -5.4, 4.4, -6, 0.8);
		g.bezierCurveTo(-6.8, -3.4, -3.4, -6.6, 0, -4);
		g.fill();
		g.fillStyle = "rgba(255,206,92,0.4)";
		oval(g, 1.8, 1.4, 1.6, 2.8, 0.4);
		gloss(g, -3, -2, 1, 1.9);
		bites(g, look);
		if (look > 0) {
			g.globalCompositeOperation = "destination-over";
			g.fillStyle = "#fbeec4";
			oval(g, 0, 0.4, 4.4, 4.5);
			g.globalCompositeOperation = "source-over";
		}
		g.strokeStyle = "#5b3a20";
		g.lineWidth = 1.1;
		g.lineCap = "round";
		g.beginPath();
		g.moveTo(0, -3.8);
		g.quadraticCurveTo(0, -6, 1, -7.4);
		g.stroke();
		g.fillStyle = "#7fae3f";
		oval(g, 3, -6.6, 2.4, 1.1, -0.35);
	},
	mushroom(g, look) {
		const stem = g.createLinearGradient(-2, 0, 2.4, 0);
		stem.addColorStop(0, "#fff6e4");
		stem.addColorStop(1, "#cdb491");
		g.fillStyle = stem;
		g.beginPath();
		g.moveTo(-1.7, -1);
		g.quadraticCurveTo(-1.6, 3, -2.6, 5);
		g.quadraticCurveTo(0, 6.6, 2.6, 5);
		g.quadraticCurveTo(1.6, 3, 1.7, -1);
		g.fill();
		g.fillStyle = radial(g, 6, "#ff8a63", "#d6362a", "#8b1820");
		g.beginPath();
		g.moveTo(-6.4, 0);
		g.bezierCurveTo(-6, -7.6, 6, -7.6, 6.4, 0);
		g.quadraticCurveTo(0, 2, -6.4, 0);
		g.fill();
		g.fillStyle = "#fff4e2";
		oval(g, -2.8, -2.6, 1.1, 0.9);
		oval(g, 0.8, -4.2, 1.2, 0.9);
		oval(g, 3.4, -1.7, 1, 0.8);
		bites(g, look);
	},
	chunk(g, look) {
		g.rotate(look * 2.1);
		const rx = 5.4 - look * 0.7;
		g.fillStyle = "#c4541a";
		g.beginPath();
		g.arc(0, -1.2, rx, 0.15, Math.PI - 0.15);
		g.quadraticCurveTo(-rx * 0.3, -2.4, 0, -1);
		g.quadraticCurveTo(rx * 0.4, -2.8, rx, -0.4);
		g.fill();
		g.fillStyle = "#ffc46b";
		g.beginPath();
		g.arc(0, -1.6, rx * 0.8, 0.15, Math.PI - 0.15);
		g.quadraticCurveTo(-rx * 0.3, -2.4, 0, -1);
		g.quadraticCurveTo(rx * 0.3, -2.8, rx * 0.8, -1);
		g.fill();
		g.fillStyle = "#fff2cf";
		oval(g, -1, 0.6, 0.8, 0.5, 0.4);
		oval(g, 1.4, 1, 0.8, 0.5, -0.5);
	},
};
