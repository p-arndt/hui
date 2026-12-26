/** The turf and its grass, blade by blade. */
import { between, clamp, easeOutBack, lerp } from "./kit";
import { groundAt, type Wind } from "./spring-world";
import type { Stage } from "./stage";

interface Blade {
	/** Place across the stage, 0 to 1, so the grass stretches with the window. */
	at: number;
	x: number;
	y: number;
	/** How far down the slope it stands, 0 to 1. */
	depth: number;
	/** Its rank in length among its neighbours, 0 to 1. */
	grade: number;
	long: number;
	wide: number;
	lean: number;
	bend: number;
	v: number;
	stiff: number;
}
interface Layer {
	blades: Blade[];
	/** Units between two blades. */
	gap: number;
	long: [number, number];
	/** How far below the ground line the lowest are rooted. */
	sunk: number;
	tones: number;
}

const POINTER_REACH = 44;
const MAX_BLADES = 520;
const SPROUT_S = 0.55;
/** How much of the pointer's speed the blades it passes take on. */
const DRAGGED_ALONG = 0.3;

const TONES = {
	dark: {
		back: [
			["#6fae5c", "#1f4d30"],
			["#5a9a5a", "#1b442d"],
		],
		front: [
			["#b4e070", "#3b8038"],
			["#93cc62", "#2f7034"],
			["#7dbb57", "#286231"],
		],
		turf: ["#5fa347", "#33703a", "#1d4a2d"],
	},
	light: {
		back: [
			["#8cc873", "#4d9250"],
			["#76b86c", "#44884c"],
		],
		front: [
			["#b9e578", "#55a344"],
			["#9bd669", "#479540"],
			["#84c65d", "#3d873c"],
		],
		turf: ["#84c65b", "#57a24a", "#3a823f"],
	},
} as const;

export class Meadow {
	private back: Layer = { blades: [], gap: 3.4, long: [13, 27], sunk: 4, tones: 2 };
	private front: Layer = { blades: [], gap: 2.5, long: [6, 14], sunk: 10, tones: 3 };
	private age = 0;
	private fills: { key: string; back: CanvasGradient[]; front: CanvasGradient[]; turf: CanvasGradient } | null = null;

	constructor(
		private stage: Stage,
		private wind: Wind,
	) {
		this.resize();
	}

	resize(): void {
		for (const layer of [this.back, this.front]) this.sow(layer);
		this.fills = null;
	}

	/** Adds or drops blades until the density fits, and stands every one on the ground again. */
	private sow(layer: Layer): void {
		const n = Math.min(MAX_BLADES, Math.ceil(this.stage.w / layer.gap));
		const { blades } = layer;
		blades.length = Math.min(blades.length, n);
		while (blades.length < n)
			blades.push({ at: 0, x: 0, y: 0, depth: Math.random(), grade: between(0, 1) ** 1.6, long: 0, wide: between(1.5, 2.7), lean: between(-0.4, 0.4), bend: 0, v: 0, stiff: between(70, 130) });
		const k = this.stage.calm ? 0.72 : 1;
		blades.forEach((b, i) => {
			b.at = (i + ((i * 7919) % 13) / 13) / n;
			b.x = b.at * this.stage.w;
			// Tufts: the length follows a slow wave, so the edge of the meadow is not a brush.
			const tuft = 0.75 + 0.25 * Math.sin(b.x * 0.09) + 0.2 * Math.sin(b.x * 0.037 + 1);
			b.y = groundAt(this.stage, b.x) + (1 + b.depth * (layer.sunk - 1)) * k;
			b.long = lerp(layer.long[0], layer.long[1], b.grade) * tuft * k;
		});
	}

	/** Bends the blades around x, as something with this speed passes through them. */
	brush(x: number, y: number, r: number, push: number): void {
		if (y < groundAt(this.stage, x) - 34) return;
		for (const { blades } of [this.back, this.front])
			for (const b of blades) {
				const d = Math.abs(b.x - x);
				if (d < r) b.v += push * (1 - d / r);
			}
	}

	step(dt: number): void {
		this.age += dt;
		const { pointer: q, h } = this.stage;
		const height = q.inside ? clamp(1 - (h - 16 - q.y) / 46, 0, 1) : 0;
		for (const { blades } of [this.back, this.front])
			for (const b of blades) {
				let target = b.lean + this.wind.at(b.x) * 0.2;
				if (height > 0) {
					const dx = b.x - q.x;
					const near = 1 - Math.abs(dx) / POINTER_REACH;
					if (near > 0) {
						target += (dx < 0 ? -1 : 1) * near * near * height * 1.5;
						b.v += clamp(q.vx, -600, 600) * near * height * DRAGGED_ALONG * dt;
					}
				}
				b.v += ((target - b.bend) * b.stiff - b.v * 6.5) * dt;
				b.bend = clamp(b.bend + b.v * dt, -1.5, 1.5);
			}
	}

	private paint(g: CanvasRenderingContext2D) {
		const { h, dark, calm } = this.stage;
		const key = `${h} ${dark} ${calm}`;
		if (this.fills?.key === key) return this.fills;
		const tones = TONES[dark ? "dark" : "light"];
		const fade = (top: number, stops: readonly string[]): CanvasGradient => {
			const made = g.createLinearGradient(0, h - top, 0, h);
			stops.forEach((c, i) => made.addColorStop(i / (stops.length - 1), c));
			return made;
		};
		const k = calm ? 0.68 : 1;
		return (this.fills = {
			key,
			back: tones.back.map((c) => fade(36 * k, c)),
			front: tones.front.map((c) => fade(22 * k, c)),
			turf: fade(18 * k, tones.turf),
		});
	}

	private drawLayer(g: CanvasRenderingContext2D, layer: Layer, fills: CanvasGradient[]): void {
		const sprouting = this.age < 1.6;
		const { blades, tones } = layer;
		for (let tone = 0; tone < tones; tone++) {
			g.beginPath();
			for (let i = tone; i < blades.length; i += tones) {
				const b = blades[i];
				const long = sprouting ? b.long * easeOutBack((this.age - b.at * 0.5) / SPROUT_S) : b.long;
				if (long < 0.5) continue;
				const tipX = b.x + Math.sin(b.bend) * long;
				const tipY = b.y - Math.cos(b.bend) * long;
				const midX = b.x + Math.sin(b.bend * 0.3) * long * 0.55;
				const midY = b.y - long * 0.55;
				const half = b.wide / 2;
				g.moveTo(b.x - half, b.y);
				g.quadraticCurveTo(midX - half * 0.8, midY, tipX, tipY);
				g.quadraticCurveTo(midX + half * 0.8, midY, b.x + half, b.y);
			}
			g.fillStyle = fills[tone];
			g.fill();
		}
	}

	drawBack(g: CanvasRenderingContext2D): void {
		this.drawLayer(g, this.back, this.paint(g).back);
	}
	drawTurf(g: CanvasRenderingContext2D): void {
		const { w, h } = this.stage;
		const rise = easeOutBack(this.age / 0.5);
		g.fillStyle = this.paint(g).turf;
		g.beginPath();
		g.moveTo(0, h);
		for (let x = 0; ; x += 14) {
			const at = Math.min(x, w);
			g.lineTo(at, h - (h - groundAt(this.stage, at)) * rise);
			if (x >= w) break;
		}
		g.lineTo(w, h);
		g.fill();
	}
	drawFront(g: CanvasRenderingContext2D): void {
		this.drawLayer(g, this.front, this.paint(g).front);
	}
}
