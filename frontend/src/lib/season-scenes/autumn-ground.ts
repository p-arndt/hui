/** The strip of earth and grass, mushrooms to bounce on, and a puddle to splash in. */
import type { Ball } from "./autumn-loose";
import { carry } from "./autumn-loose";
import type { Actor, World } from "./autumn-world";
import { contactShadow, oval, seeded } from "./autumn-world";
import { between, clamp, easeOutBack, Spring, TAU } from "./kit";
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

interface Mushroom {
	x: number;
	size: number;
	red: boolean;
	/** Height of the cap, 1 at rest: pressed down below, pulled long above. */
	stretch: Spring;
	sway: Spring;
	/** Below 1 it is still growing; it was picked when negative. */
	grown: number;
	hot: boolean;
}
const CAP_HALF = 11;
const CAP_TOP = 21;
/** Pulled this far, a mushroom comes off. */
const PLUCK = 15;
const REGROW_WAIT = 9;

export class Mushrooms implements Actor {
	list: Mushroom[] = [];
	constructor(private world: World) {
		this.resize();
	}
	resize(): void {
		this.list = this.world.layout.mushrooms.map((m, i) => ({
			...m,
			stretch: this.list[i]?.stretch ?? new Spring(1, 1, 320, 7),
			sway: this.list[i]?.sway ?? new Spring(0, 0, 120, 6),
			grown: this.list[i]?.grown ?? -0.3 - i * 0.15,
			hot: false,
		}));
	}
	step(dt: number): void {
		for (const m of this.list) {
			m.grown = Math.min(1, m.grown + dt * (m.grown < 0 ? 1 : 1.8));
			m.stretch.step(dt);
			m.sway.target = this.world.weather.at(m.x) * 0.0006;
			m.sway.step(dt);
			const hot = this.world.pointerNear(m.x, this.world.ground - 13 * m.size, 13 * m.size);
			if (hot && !m.hot) {
				m.stretch.v -= 2;
				m.sway.v += clamp(this.world.stage.pointer.vx * 0.01, -2.5, 2.5);
			}
			m.hot = hot;
		}
	}
	/** Throws back what lands on a cap, a little off to the side so that it does not go on for ever. */
	bounce(b: Ball): void {
		if (b.vy < 70 || b.held) return;
		for (const m of this.list) {
			const top = this.world.ground - CAP_TOP * m.size;
			const feet = b.y + b.r;
			if (m.grown < 1 || Math.abs(b.x - m.x) > CAP_HALF * m.size + b.r * 0.4 || feet < top || feet > top + b.vy / 60 + 5) continue;
			m.stretch.v = -Math.min(13, 4 + b.vy * 0.022);
			b.y = top - b.r;
			b.vy = -(b.vy * 0.88 + 60);
			b.vx += (b.x - m.x) * 5 + between(-30, 30);
			this.spores(m, 5);
		}
	}
	private spores(m: Mushroom, n: number): void {
		const y = this.world.ground - 13 * m.size;
		for (let i = 0; i < n; i++) {
			this.world.dust.add({
				x: m.x + between(-9, 9) * m.size,
				y,
				vx: between(-45, 45),
				vy: between(-150, -40),
				size: between(0.7, 1.7),
				color: m.red ? "#ffd9a0" : "#e8c98a",
				life: between(0.8, 1.8),
			});
		}
	}
	private find(p: Point): Mushroom | undefined {
		return this.list.find((m) => m.grown > 0.5 && Math.abs(p.x - m.x) < (CAP_HALF + 1) * m.size && p.y > this.world.ground - (CAP_TOP + 3) * m.size && p.y < this.world.ground);
	}
	hover(p: Point): Cursor | null {
		return this.find(p) ? "grab" : null;
	}
	/** Press for spores; pull and it stretches, snaps back, or comes off and can be thrown or fed. */
	press(p: Point): Drag | undefined {
		const m = this.find(p);
		if (!m) return undefined;
		const { world } = this;
		m.stretch.target = 0.62;
		let picked: Drag | undefined;
		return {
			move: (q) => {
				if (picked) return picked.move?.(q);
				const up = p.y - q.y;
				m.stretch.target = clamp(1 + up / (CAP_TOP * m.size), 0.5, 1.8);
				m.sway.x = clamp((q.x - p.x) / (CAP_TOP * m.size), -0.6, 0.6);
				if (Math.hypot(q.x - p.x, up) < PLUCK) return;
				m.grown = -REGROW_WAIT;
				m.stretch.target = m.stretch.x = 1;
				world.dust.burst(m.x, world.ground, 8, 90, () => ({ color: "#6b4a2c", size: between(0.8, 1.8) }));
				picked = carry(world, world.loose.add("mushroom", q.x, q.y), q);
			},
			end: (q, v) => {
				if (picked) return picked.end?.(q, v);
				m.stretch.target = 1;
				m.stretch.v += 7;
				this.spores(m, 16);
			},
		};
	}
	busy(): boolean {
		return this.list.some((m) => Math.abs(m.stretch.v) > 0.8);
	}
	draw(g: CanvasRenderingContext2D): void {
		const { ground, sprites } = this.world;
		for (const m of this.list) {
			if (m.grown <= 0) continue;
			const size = m.size * easeOutBack(m.grown);
			const tall = clamp(m.stretch.x, 0.45, 1.9);
			contactShadow(g, m.x, ground + 0.8, 8 * size);
			g.save();
			g.translate(m.x, ground + 1.5);
			g.transform(1, 0, -m.sway.x, 1, 0, 0);
			g.scale(size / Math.sqrt(tall), size * tall);
			g.translate(0, -12);
			sprites.draw(g, m.red ? "toadstool" : "bolete", 28, 28, (s) => paintMushroom(s, m.red));
			g.restore();
		}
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
