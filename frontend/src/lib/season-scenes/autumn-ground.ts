/** The strip of earth and grass, and a puddle to splash in. */
import type { Ball } from "./autumn-loose";
import type { Actor, World } from "./autumn-world";
import { oval, seeded } from "./autumn-world";
import { between, clamp, TAU } from "./kit";
import type { Cursor, Drag, Point } from "./stage";

const TUFT_GAP = 13;
/** Share of the places for a tuft that stay bare. */
const BARE = 0.42;

/** A fixed random number 0..1 for a whole number, so that the grass stands still. */
const scatter = (i: number): number => {
	const v = Math.sin(i * 127.1 + 3.7) * 43758.5453;
	return v - Math.floor(v);
};

export function drawEarth(g: CanvasRenderingContext2D, world: World): void {
	const { stage, ground } = world;
	const fill = g.createLinearGradient(0, ground - 2, 0, stage.h);
	if (stage.dark) {
		fill.addColorStop(0, "#6b5330");
		fill.addColorStop(0.35, "#47331f");
		fill.addColorStop(1, "#291c13");
	} else {
		fill.addColorStop(0, "#b79a5c");
		fill.addColorStop(0.35, "#97744a");
		fill.addColorStop(1, "#7c5b3b");
	}
	g.fillStyle = fill;
	g.beginPath();
	g.moveTo(0, stage.h);
	for (let x = 0; x <= stage.w + 12; x += 12) g.lineTo(x, ground - 0.4 + Math.sin(x * 0.071) * 0.8 + Math.sin(x * 0.19) * 0.4);
	g.lineTo(stage.w + 12, stage.h);
	g.fill();
}

/** Blades of dry grass in front of everything, bending with the wind. */
export function drawGrass(g: CanvasRenderingContext2D, world: World): void {
	const { stage, ground, weather } = world;
	const tones = stage.dark ? ["#6d7331", "#8f7230"] : ["#8d8a35", "#b98f33"];
	for (let tone = 0; tone < tones.length; tone++) {
		g.fillStyle = tones[tone];
		g.beginPath();
		for (let i = tone; i * TUFT_GAP < stage.w; i += tones.length) {
			if (scatter(i) < BARE) continue;
			const x = (i + scatter(i + 500)) * TUFT_GAP;
			const bend = weather.at(x) * 0.02 + Math.sin(stage.t * 1.1 + i) * 0.35;
			const blades = 2 + Math.floor(scatter(i + 90) * 4);
			for (let blade = 0; blade < blades; blade++) {
				const h = 2.6 + scatter(i * 9 + blade) * 4.6;
				const side = blade - (blades - 1) / 2;
				const tipX = x + side * 2.3 + bend * h * 0.5;
				g.moveTo(x + side * 0.7 - 0.2, ground + 3.2);
				g.quadraticCurveTo(x + side * 0.9 - 0.6, ground + 2 - h * 0.6, tipX, ground + 2.2 - h * 1.15);
				g.quadraticCurveTo(x + side * 0.9 + 0.6, ground + 2 - h * 0.5, x + side * 0.7 + 0.2, ground + 3.2);
			}
		}
		g.fill();
	}
}

/** Stands on y = 12, the top of its cap at y = -11. */
export function paintMushroom(g: CanvasRenderingContext2D, red: boolean): void {
	const stem = g.createLinearGradient(-4, 0, 4, 0);
	stem.addColorStop(0, "#fffaf0");
	stem.addColorStop(0.5, "#eedfc4");
	stem.addColorStop(1, "#b89c78");
	g.fillStyle = stem;
	g.beginPath();
	g.moveTo(-3, -2);
	g.bezierCurveTo(-2.8, 5, -4.8, 8, -4.6, 11);
	g.quadraticCurveTo(0, 14, 4.6, 11);
	g.bezierCurveTo(4.8, 8, 2.8, 5, 3, -2);
	g.fill();
	if (red) {
		g.fillStyle = "#fff6e6";
		g.beginPath();
		g.moveTo(-3.4, 1.2);
		g.quadraticCurveTo(-5.4, 4, -4.8, 5);
		g.quadraticCurveTo(-2.4, 4, -1, 5.4);
		g.quadraticCurveTo(1, 4, 2.4, 5.2);
		g.quadraticCurveTo(4, 4.2, 4.8, 4.8);
		g.quadraticCurveTo(5, 3, 3.4, 1.2);
		g.fill();
	}
	g.fillStyle = red ? "#d8b48e" : "#c79a5c";
	oval(g, 0, -0.6, 10.6, 2.8);
	g.strokeStyle = "rgba(110,66,34,0.45)";
	g.lineWidth = 0.4;
	g.beginPath();
	for (let i = -9; i <= 9; i += 1.5) {
		g.moveTo(i * 0.3, -1.2);
		g.lineTo(i, 0.6);
	}
	g.stroke();
	const cap = g.createRadialGradient(-4, -8, 1, 0, -3, 13);
	for (const [at, colour] of (red ? [[0, "#ff9468"], [0.4, "#dd3a2a"], [1, "#8a1622"]] : [[0, "#e6ab6c"], [0.45, "#a8652f"], [1, "#5b3017"]]) as [number, string][]) cap.addColorStop(at, colour);
	g.fillStyle = cap;
	g.beginPath();
	g.moveTo(-11.4, -0.6);
	g.bezierCurveTo(-11.4, -14.2, 11.4, -14.2, 11.4, -0.6);
	g.bezierCurveTo(8, 1.2, -8, 1.2, -11.4, -0.6);
	g.fill();
	if (red) {
		for (const [x, y, r] of [
			[-6.6, -4, 1.7],
			[-1.6, -7.8, 1.9],
			[2, -3.2, 1.6],
			[5.8, -6, 1.5],
			[8.4, -2, 1.1],
			[-3, -1.8, 1],
		]) {
			g.fillStyle = "rgba(90,10,14,0.35)";
			oval(g, x + 0.3, y + 0.5, r, r * 0.8);
			g.fillStyle = "#fff5e4";
			oval(g, x, y, r, r * 0.8);
		}
	}
	g.fillStyle = "rgba(255,255,255,0.4)";
	oval(g, -5.6, -7.6, 2.6, 1, -0.6);
}

export class Puddle implements Actor {
	private ripples: { x: number; age: number; force: number }[] = [];
	private nextDrop = between(5, 11);
	constructor(private world: World) {}

	/** Deep enough for something this far off its middle, from 0 at the rim to 1. */
	wetness(x: number): number {
		const p = this.world.layout.puddle;
		return p ? clamp(1 - Math.abs(x - p.x) / p.half, 0, 1) : 0;
	}
	splash(x: number, force: number): void {
		const { dust, ground } = this.world;
		this.ripple(x, clamp(force, 0.3, 1));
		const n = Math.round(4 + force * 20);
		for (let i = 0; i < n; i++) {
			const side = between(-1, 1);
			dust.add({ x: x + side * 6, y: ground, vx: side * 95 * force + between(-12, 12), vy: -between(70, 250) * force * (1.1 - Math.abs(side) * 0.6), size: between(0.8, 2), color: Math.random() < 0.3 ? "#e6f6ff" : "#7fb6dc", life: between(0.5, 0.9) });
		}
	}
	private ripple(x: number, force: number): void {
		if (this.ripples.length > 7) this.ripples.shift();
		this.ripples.push({ x, age: 0, force });
	}
	meet(b: Ball, hit: number): void {
		if (this.wetness(b.x) < 0.12 || b.y + b.r < this.world.ground - 2) return;
		if (hit > 90) this.splash(b.x, clamp((hit / 500) * (0.6 + b.r / 18), 0.25, 1.3));
		else if (Math.abs(b.vx) > 40 && Math.random() < 0.12) this.splash(b.x, 0.22);
	}
	step(dt: number): void {
		for (const r of this.ripples) r.age += dt;
		this.ripples = this.ripples.filter((r) => r.age < 1.6);
		const { layout, stage, ground } = this.world;
		if (!layout.puddle) return;
		const { pointer: p } = stage;
		if (p.inside && !p.down && p.y > ground - 9 && this.wetness(p.x) > 0.1 && Math.abs(p.vx) > 60 && Math.random() < 0.2) this.ripple(p.x, 0.5);
		this.nextDrop -= dt;
		if (this.nextDrop > 0) return;
		this.nextDrop = between(4, 13);
		this.ripple(layout.puddle.x + between(-0.6, 0.6) * layout.puddle.half, 0.4);
	}
	private hit(p: Point): boolean {
		return this.wetness(p.x) > 0 && p.y > this.world.ground - 4;
	}
	hover(p: Point): Cursor | null {
		return this.hit(p) ? "pointer" : null;
	}
	press(p: Point): Drag | undefined {
		if (!this.hit(p)) return undefined;
		this.splash(p.x, 1);
		let last = p.x;
		return {
			move: (q) => {
				if (Math.abs(q.x - last) < 7 || !this.hit(q)) return;
				last = q.x;
				this.splash(q.x, 0.4);
			},
		};
	}
	draw(g: CanvasRenderingContext2D): void {
		const { layout, ground, stage } = this.world;
		const p = layout.puddle;
		if (!p) return;
		const half = p.half * clamp(stage.t * 1.6, 0.01, 1);
		const y = ground + 1.6;
		g.fillStyle = stage.dark ? "#33261a" : "#806040";
		oval(g, p.x, y, half + 2.5, 3.9);
		const water = g.createLinearGradient(0, y - 3, 0, y + 3);
		water.addColorStop(0, stage.dark ? "#2f5d86" : "#6aa5cf");
		water.addColorStop(0.5, stage.dark ? "#5b93bd" : "#a5d3ee");
		water.addColorStop(1, stage.dark ? "#9ccbe6" : "#e2f4fd");
		g.fillStyle = water;
		oval(g, p.x, y, half, 3);
		g.save();
		g.clip();
		g.lineWidth = 0.7;
		for (const r of this.ripples) {
			const k = r.age / 1.6;
			g.strokeStyle = `rgba(255,255,255,${(1 - k) * 0.8 * r.force})`;
			g.beginPath();
			g.ellipse(r.x, y, 2 + k * 26, 0.4 + k * 3.4, 0, 0, TAU);
			g.stroke();
		}
		g.fillStyle = "rgba(255,255,255,0.5)";
		oval(g, p.x - half * 0.45, y - 1.3, half * 0.2, 0.45);
		oval(g, p.x + half * 0.35, y + 1.1, half * 0.13, 0.35);
		g.restore();
	}
}

/** Little stones and clover, painted into the strip so that it is not bare. */
export function drawPebbles(g: CanvasRenderingContext2D, world: World): void {
	const { stage, ground } = world;
	const random = seeded(11);
	for (let x = 8; x < stage.w; x += 23 + random() * 26) {
		const r = 0.8 + random() * 1.1;
		g.fillStyle = stage.dark ? "#8b7a68" : "#c7b59c";
		oval(g, x, ground + 1.8 + random() * 1.6, r * 1.3, r * 0.7);
	}
}
