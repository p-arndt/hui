/** Single leaves: lying at the figures' feet, and sailing down through the air. */
import { paintLeaf } from "./autumn-leaf-art";
import type { Sprites } from "./autumn-world";
import { lerp, Spring } from "./kit";
import type { Point } from "./stage";

export interface LeafLook {
	kind: number;
	tone: number;
	size: number;
}

/** A leaf around the origin, tip up. */
export function drawFallenLeaf(g: CanvasRenderingContext2D, sprites: Sprites, { kind, tone, size }: LeafLook): void {
	const box = size * 2.4;
	sprites.draw(g, `leaf-${kind}-${tone}-${size}`, box, box, (s) => {
		s.scale(size, size);
		paintLeaf(s, kind, tone, 0);
	});
}

/** The way of a leaf: tossed up from one place, then rocking down to another. */
export class Glide implements Point {
	x: number;
	y: number;
	private age = 0;
	private swing = 0;

	constructor(
		private from: Point,
		private top: Point,
		private to: Point,
		private rise: number,
		private fall: number,
	) {
		this.x = from.x;
		this.y = from.y;
	}
	/** Part of the way down, 0..1. */
	get down(): number {
		return Math.min(1, Math.max(0, (this.age - this.rise) / this.fall));
	}
	/** True when it has arrived. */
	step(dt: number): boolean {
		this.age += dt;
		if (this.age < this.rise) {
			const k = 1 - (1 - this.age / this.rise) ** 2;
			this.x = lerp(this.from.x, this.top.x, k);
			this.y = lerp(this.from.y, this.top.y, k);
			this.swing = -k * 0.9 + this.age * 3;
			return false;
		}
		const k = this.down;
		const phase = k * this.fall * 2.1;
		// It rocks widely at first and settles into its place at the end.
		const calmer = (1 - k) ** 0.7;
		this.x = lerp(this.top.x, this.to.x, k) + Math.sin(phase) * 13 * calmer;
		this.y = lerp(this.top.y, this.to.y, k) - Math.abs(Math.sin(phase)) * 5 * calmer;
		this.swing = Math.cos(phase) * 0.75 * calmer;
		return k >= 1;
	}
	draw(g: CanvasRenderingContext2D, sprites: Sprites, look: LeafLook): void {
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.swing);
		g.scale(1, 0.72 + 0.28 * Math.cos(this.swing * 2));
		drawFallenLeaf(g, sprites, look);
		g.restore();
	}
}

/** A leaf on the ground that hops when it is touched. */
export class LyingLeaf {
	private hop = new Spring(0, 0, 120, 7);
	private whirl = new Spring(0, 0, 40, 5);
	private hot = false;

	constructor(
		readonly x: number,
		private turn: number,
		readonly look: LeafLook,
		/** Seconds after the start at which it comes to lie. */
		private lands: number,
	) {}
	touch(p: Point | null): void {
		const hot = p !== null && this.hit(p);
		if (hot && !this.hot) this.hop.v += 38;
		this.hot = hot;
	}
	hit(p: Point): boolean {
		return Math.abs(p.x - this.x) < this.look.size + 1.5 && p.y > -9 && p.y < 0;
	}
	flip(): void {
		this.hop.v += 230;
		this.whirl.v += this.turn > 0 ? 16 : -16;
	}
	step(dt: number): void {
		this.hop.step(dt);
		this.whirl.step(dt);
	}
	get busy(): boolean {
		return Math.abs(this.hop.v) > 8;
	}
	draw(g: CanvasRenderingContext2D, sprites: Sprites, t: number): void {
		const k = Math.min(1, (t - this.lands + 0.6) / 0.6);
		if (k <= 0) return;
		const up = Math.max(0, this.hop.x) + (1 - k) ** 1.5 * 34;
		g.save();
		g.globalAlpha = Math.min(1, k * 2.5);
		g.translate(this.x, -4.3 - up);
		g.scale(1, 0.56 + Math.min(0.44, up * 0.03));
		g.rotate(this.turn + this.whirl.x + (1 - k) * 1.6);
		drawFallenLeaf(g, sprites, this.look);
		g.restore();
	}
}
