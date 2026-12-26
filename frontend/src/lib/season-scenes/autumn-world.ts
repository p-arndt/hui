/** What the parts of the autumn scene share: the layout, the ground, cached pictures and drawing helpers. */
import type { Basket } from "./autumn-basket";
import type { Fox } from "./autumn-fox";
import type { Ghost } from "./autumn-ghost";
import type { Mushrooms, Puddle } from "./autumn-ground";
import type { Hedgehog } from "./autumn-hedgehog";
import type { Leaves } from "./autumn-leaves";
import type { Loose } from "./autumn-loose";
import type { Pumpkins } from "./autumn-pumpkins";
import type { Squirrel } from "./autumn-squirrel";
import type { Tree } from "./autumn-tree";
import type { Weather } from "./autumn-weather";
import { type Bits, clamp, TAU } from "./kit";
import type { Cursor, Drag, Point, Stage } from "./stage";

/** Depth of the strip of earth; everything stands on its upper edge. */
export const GROUND = 5;

/** One part of the scene. The scene asks its actors in turn who takes a press. */
export interface Actor {
	step(dt: number): void;
	press?(p: Point): Drag | boolean | undefined;
	hover?(p: Point): Cursor | null;
	resize?(): void;
	busy?(): boolean;
}

export interface Layout {
	/** Size of animals, pumpkins and mushrooms; 1 on a roomy stage. */
	figure: number;
	tree: { x: number; size: number };
	/** Centres of the leaf heaps, with their share of all leaves. */
	heaps: { x: number; share: number }[];
	puddle: { x: number; half: number } | null;
	basket: number | null;
	mushrooms: { x: number; size: number; red: boolean }[];
	/** Pumpkins of one patch hang on one vine. */
	pumpkins: { x: number; r: number; patch: number }[];
}

const WIDE = 380;
/** From here on the stage has room for a second patch and more heaps. */
const VAST = 760;

export function plan({ w, calm }: Pick<Stage, "w" | "calm">): Layout {
	const roomy = w >= WIDE && !calm;
	const figure = calm ? clamp(w / 300, 0.55, 0.86) : clamp(w / 460, 0.55, 1);
	const size = calm ? clamp(w / 380, 0.42, 0.62) : clamp(w / 460, 0.45, 1);
	const tree = { x: roomy ? Math.max(62, w * 0.13) : w * 0.2 + 4, size };
	const vast = roomy && w >= VAST;
	const patch = roomy ? w * 0.87 : w * 0.84;
	const pumpkins = [{ x: patch, r: 18 * figure, patch: 0 }];
	if (w >= 170) pumpkins.push({ x: patch - 33 * figure, r: 12 * figure, patch: 0 });
	if (roomy) pumpkins.push({ x: patch + 33 * figure, r: 10.5 * figure, patch: 0 });
	if (vast) pumpkins.push({ x: w * 0.36, r: 15, patch: 1 }, { x: w * 0.36 + 28, r: 10, patch: 1 });
	const mushrooms = [];
	if (w >= 150) mushrooms.push({ x: tree.x + 40 * size + 8, size: figure, red: true });
	if (roomy) {
		mushrooms.push({ x: tree.x + 40 * size + 25, size: 0.62 * figure, red: true });
		mushrooms.push({ x: w * 0.735, size: 0.8 * figure, red: false });
	}
	if (vast) {
		mushrooms.push({ x: w * 0.735 + 17, size: 0.55, red: false });
		mushrooms.push({ x: w * 0.51, size: 0.9, red: true }, { x: w * 0.51 - 16, size: 0.6, red: true });
	}
	const heaps = [
		{ x: w * 0.335, share: 0.46 },
		{ x: w * 0.68, share: 0.24 },
	];
	const manyHeaps = [
		{ x: w * 0.05, share: 0.1 },
		{ x: w * 0.27, share: 0.22 },
		{ x: w * 0.66, share: 0.26 },
		{ x: w * 0.95, share: 0.12 },
	];
	return {
		figure,
		tree,
		heaps: vast ? manyHeaps : roomy ? heaps : [{ x: w * 0.55, share: 0.45 }],
		puddle: w >= 230 ? { x: roomy ? w * 0.565 : w * 0.5, half: clamp(w * 0.06, 15, 36) } : null,
		basket: roomy && w >= 430 ? w * 0.455 : null,
		mushrooms,
		pumpkins,
	};
}

export class World {
	layout: Layout;
	/** By how much the last resize changed the width: what lies about moves along with it. */
	stretch = 1;
	private width: number;
	readonly sprites = new Sprites();
	weather!: Weather;
	leaves!: Leaves;
	loose!: Loose;
	tree!: Tree;
	mushrooms!: Mushrooms;
	puddle!: Puddle;
	basket!: Basket;
	pumpkins!: Pumpkins;
	hedgehog!: Hedgehog;
	squirrel!: Squirrel;
	fox!: Fox;
	ghost!: Ghost;

	constructor(
		readonly stage: Stage,
		/** Puffs, crumbs, soil and drops. */
		readonly dust: Bits,
	) {
		this.layout = plan(stage);
		this.width = stage.w;
	}
	/** Plans anew for the size the stage now has. */
	resize(): void {
		this.stretch = this.stage.w / this.width;
		this.width = this.stage.w;
		this.layout = plan(this.stage);
	}
	/** The line things stand on. */
	get ground(): number {
		return this.stage.h - GROUND;
	}
	/** Whether the pointer is free (not dragging anything) and within reach of a point. */
	pointerNear(x: number, y: number, reach: number): boolean {
		const p = this.stage.pointer;
		return p.inside && !p.down && Math.hypot(p.x - x, p.y - y) < reach;
	}
}

interface Sprite {
	canvas: HTMLCanvasElement;
	w: number;
	h: number;
}

/** Pictures painted once and reused, at the resolution the stage is drawn with. */
export class Sprites {
	/** Canvas pixels per scene unit. */
	res = 1;
	private cache = new Map<string, Sprite>();

	/** To be called before each frame: another screen or mode needs sharper or smaller pictures. */
	begin(g: CanvasRenderingContext2D): void {
		const res = g.getTransform().a;
		if (Math.abs(res - this.res) < 0.01) return;
		this.res = res;
		this.cache.clear();
	}
	/** A picture w by h units with the origin in its middle. */
	get(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): Sprite {
		const known = this.cache.get(key);
		if (known) return known;
		const canvas = document.createElement("canvas");
		canvas.width = Math.ceil(w * this.res);
		canvas.height = Math.ceil(h * this.res);
		const g = canvas.getContext("2d");
		if (g) {
			g.scale(this.res, this.res);
			g.translate(w / 2, h / 2);
			paint(g);
		}
		const sprite = { canvas, w, h };
		this.cache.set(key, sprite);
		return sprite;
	}
	draw(g: CanvasRenderingContext2D, key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): void {
		g.drawImage(this.get(key, w, h, paint).canvas, -w / 2, -h / 2, w, h);
	}
}

/** Repeatable random numbers, so a picture painted again looks the same. */
export function seeded(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function oval(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, turn = 0): void {
	g.beginPath();
	g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), turn, 0, TAU);
	g.fill();
}

/** A soft shadow where something stands on the ground, fainter the higher (0..1) it is above it. */
export function contactShadow(g: CanvasRenderingContext2D, x: number, y: number, rx: number, lift = 0): void {
	const k = 1 - clamp(lift, 0, 1);
	if (k <= 0.02) return;
	g.fillStyle = `rgba(20,10,4,${0.16 * k})`;
	oval(g, x, y, rx * (1.1 - 0.3 * lift), 2.6);
	g.fillStyle = `rgba(20,10,4,${0.26 * k})`;
	oval(g, x, y, rx * (0.8 - 0.3 * lift), 1.7);
}

/** A closed shape rounded through the middles of its edges; xy holds x and y in turn. */
export function blob(g: CanvasRenderingContext2D, xy: readonly number[]): void {
	const n = xy.length;
	g.beginPath();
	g.moveTo((xy[n - 2] + xy[0]) / 2, (xy[n - 1] + xy[1]) / 2);
	for (let i = 0; i < n; i += 2) {
		const j = (i + 2) % n;
		g.quadraticCurveTo(xy[i], xy[i + 1], (xy[i] + xy[j]) / 2, (xy[i + 1] + xy[j + 1]) / 2);
	}
	g.closePath();
}

/** A band of changing width along a line, as a path: tails, stems. */
export function ribbon(g: CanvasRenderingContext2D, xy: readonly number[], widths: readonly number[]): void {
	const n = widths.length;
	const out = new Array<number>(n * 4);
	for (let i = 0; i < n; i++) {
		const a = Math.max(0, i - 1) * 2;
		const b = Math.min(n - 1, i + 1) * 2;
		const dx = xy[b] - xy[a];
		const dy = xy[b + 1] - xy[a + 1];
		const len = Math.hypot(dx, dy) || 1;
		const nx = (-dy / len) * widths[i];
		const ny = (dx / len) * widths[i];
		out[i * 2] = xy[i * 2] + nx;
		out[i * 2 + 1] = xy[i * 2 + 1] + ny;
		const back = (n * 2 - 1 - i) * 2;
		out[back] = xy[i * 2] - nx;
		out[back + 1] = xy[i * 2 + 1] - ny;
	}
	blob(g, out);
}
