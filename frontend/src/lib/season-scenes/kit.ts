/** Small helpers the seasonal scenes share. */
import type { Point, Stage } from "./stage";

export const TAU = Math.PI * 2;

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const between = (min: number, max: number): number => min + Math.random() * (max - min);
export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** 0..1 to 0..1 with a little overshoot, for things that pop up. */
export function easeOutBack(k: number): number {
	const c = 1.70158;
	const u = clamp(k, 0, 1) - 1;
	return 1 + (c + 1) * u ** 3 + c * u ** 2;
}

/** A value that swings towards its target like a spring: squash, wobble, turning heads. */
export class Spring {
	v = 0;
	constructor(
		public x: number,
		public target = x,
		public stiffness = 180,
		public damping = 12,
	) {}
	step(dt: number): number {
		this.v += ((this.target - this.x) * this.stiffness - this.v * this.damping) * dt;
		this.x += this.v * dt;
		return this.x;
	}
}

/** A round body under gravity that bounces off the floor and the sides of the stage. */
export interface Body extends Point {
	vx: number;
	vy: number;
	r: number;
}

/** Moves b by one step; returns the speed it hit the floor with, 0 when it did not. */
export function moveBody(
	b: Body,
	stage: Pick<Stage, "w" | "h">,
	dt: number,
	{ gravity = 900, bounce = 0.4, friction = 3, floor = stage.h }: { gravity?: number; bounce?: number; friction?: number; floor?: number } = {},
): number {
	b.vy += gravity * dt;
	b.x += b.vx * dt;
	b.y += b.vy * dt;
	if (b.x < b.r || b.x > stage.w - b.r) {
		b.x = clamp(b.x, b.r, Math.max(b.r, stage.w - b.r));
		b.vx *= -bounce;
	}
	if (b.y < floor - b.r) return 0;
	b.y = floor - b.r;
	const hit = b.vy;
	b.vy = hit > 60 ? -hit * bounce : 0;
	b.vx *= Math.max(0, 1 - friction * dt);
	return hit > 60 ? hit : 0;
}

export interface Bit extends Point {
	vx: number;
	vy: number;
	size: number;
	color: string;
	/** Seconds left, out of span. */
	life: number;
	span: number;
	spin: number;
	turn: number;
}

/** Short-lived particles: puffs, splashes, sparks. */
export class Bits {
	list: Bit[] = [];
	constructor(
		private opts: { gravity?: number; drag?: number; max?: number } = {},
	) {}
	add(bit: Partial<Bit> & Point): void {
		if (this.list.length >= (this.opts.max ?? 300)) this.list.shift();
		const span = bit.life ?? bit.span ?? 0.8;
		this.list.push({ vx: 0, vy: 0, size: 2, color: "#fff", spin: 0, turn: 0, ...bit, life: span, span });
	}
	/** n bits flying out of (x, y) at up to speed. */
	burst(x: number, y: number, n: number, speed: number, make: () => Partial<Bit>): void {
		for (let i = 0; i < n; i++) {
			const a = Math.random() * TAU;
			const s = speed * (0.3 + Math.random() * 0.7);
			this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ...make() });
		}
	}
	step(dt: number): void {
		const { gravity = 400, drag = 1 } = this.opts;
		for (const b of this.list) {
			b.vy += gravity * dt;
			const k = Math.max(0, 1 - drag * dt);
			b.vx *= k;
			b.vy *= k;
			b.x += b.vx * dt;
			b.y += b.vy * dt;
			b.turn += b.spin * dt;
			b.life -= dt;
		}
		this.list = this.list.filter((b) => b.life > 0);
	}
	/** Round dots fading out, unless shape draws them: it is called at the bit's place and turn. */
	draw(g: CanvasRenderingContext2D, shape?: (g: CanvasRenderingContext2D, b: Bit) => void): void {
		for (const b of this.list) {
			g.save();
			g.globalAlpha *= clamp((b.life / b.span) * 1.6, 0, 1);
			g.fillStyle = b.color;
			g.translate(b.x, b.y);
			g.rotate(b.turn);
			if (shape) shape(g, b);
			else {
				g.beginPath();
				g.arc(0, 0, b.size, 0, TAU);
				g.fill();
			}
			g.restore();
		}
	}
}
