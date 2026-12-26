/**
 * What stands around the quiet snowman: his mound, a small pine and the lantern on his arm. All of
 * the vignette is laid out in its own space: x = 0 under the snowman, y = 0 the floor, up is negative.
 */
import { between, Bits, clamp, easeOutBack, Spring, TAU } from "./kit";
import type { Point } from "./stage";
import { glow, seeded } from "./winter-art";

type G = CanvasRenderingContext2D;

const LAMP = "255,190,96";

/** A drawing kept as a picture for as long as key stays the same. */
class Picture {
	private canvas: HTMLCanvasElement | null = null;
	private key = "";

	constructor(private box: { x: number; y: number; w: number; h: number }) {}

	draw(g: G, key: string, paint: (g: G) => void): void {
		const m = g.getTransform();
		// Without its rotation or shear, the scale it is seen at; a little spare for the way it sways.
		const scale = Math.max(1, Math.hypot(m.a, m.b));
		const { x, y, w, h } = this.box;
		const full = `${key}@${scale.toFixed(2)}`;
		this.canvas ??= document.createElement("canvas");
		if (full !== this.key) {
			this.key = full;
			this.canvas.width = Math.ceil(w * scale);
			this.canvas.height = Math.ceil(h * scale);
			const inner = this.canvas.getContext("2d");
			if (!inner) return;
			inner.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
			paint(inner);
		}
		g.drawImage(this.canvas, x, y, this.canvas.width / scale, this.canvas.height / scale);
	}
}

// ---- mound ----

export const MOUND = { left: -68, right: 47 };

/** Height of the snow at x: a soft heap under the snowman, a lower one under the pine, then nothing. */
export function moundAt(x: number): number {
	const k = (x - MOUND.left) / (MOUND.right - MOUND.left);
	if (k <= 0 || k >= 1) return 0;
	const taper = Math.min(1, k * 3.6, (1 - k) * 3);
	const soft = taper ** 1.5 * (2.5 - 1.5 * taper);
	const heaps = 5 + 2.6 * Math.exp(-(((x - 2) / 17) ** 2)) + 1.8 * Math.exp(-(((x + 45) / 10) ** 2)) + 0.5 * Math.sin(x * 0.31);
	return soft * heaps;
}

export class Mound {
	private picture = new Picture({ x: MOUND.left - 12, y: -14, w: MOUND.right - MOUND.left + 24, h: 14 });

	draw(g: G, dark: boolean, light: number): void {
		this.picture.draw(g, String(dark), (p) => paintMound(p, dark));
		// The lantern's light, squeezed flat onto the snow under it.
		g.save();
		g.translate(-33, -5);
		g.scale(1, 0.17);
		glow(g, 0, 0, 25, LAMP, light * (dark ? 0.5 : 0.4));
		g.restore();
	}
}

function paintMound(g: G, dark: boolean): void {
	const fill = g.createLinearGradient(0, -9, 0, 0);
	fill.addColorStop(0, dark ? "#f4f8ff" : "#ffffff");
	fill.addColorStop(0.5, dark ? "#d2dff4" : "#e3edf9");
	fill.addColorStop(1, dark ? "#9ab0d8" : "#b3c8e4");
	const top = (from: number, to: number) => {
		for (let x = from; x <= to; x += 1.5) g.lineTo(x, -moundAt(x));
	};
	g.fillStyle = fill;
	g.beginPath();
	g.moveTo(MOUND.left, 0);
	top(MOUND.left, MOUND.right);
	g.lineTo(MOUND.right, 0);
	for (const [x, half, tall] of CRUMBS) {
		g.moveTo(x + half, 0);
		g.bezierCurveTo(x + half * 0.8, -tall * 1.35, x - half * 0.9, -tall * 1.3, x - half, 0);
	}
	g.fill();
	// The lit edge fades before the snow runs out, or it would go on as a line of its own.
	g.beginPath();
	top(MOUND.left, MOUND.right);
	const edge = g.createLinearGradient(MOUND.left, 0, MOUND.right, 0);
	const rgb = dark ? "255,255,255" : "126,156,198";
	for (const [k, alpha] of [
		[0.05, 0],
		[0.3, 0.75],
		[0.7, 0.75],
		[0.94, 0],
	]) {
		edge.addColorStop(k, `rgba(${rgb},${alpha})`);
	}
	g.strokeStyle = edge;
	g.lineWidth = 0.7;
	g.lineCap = "round";
	g.stroke();
	// Where they stand it is a little darker.
	for (const [x, half] of [
		[2, 20],
		[-45, 12],
	]) {
		g.save();
		g.translate(x, -3.4);
		g.scale(1, 0.17);
		glow(g, 0, 0, half, "62,92,150", 0.42);
		g.restore();
	}
}

/** Bits of snow beside the mound, so that it ends like snow and not like a shape. */
const CRUMBS = [
	[MOUND.left - 5, 1.9, 1.7],
	[MOUND.right + 3.5, 2.4, 2.1],
	[MOUND.right + 7.6, 1, 0.9],
] as const;

// ---- pine ----

const TIERS = [
	{ y: -8, half: 16, tall: 17, lobes: 5 },
	{ y: -19, half: 12.6, tall: 15.5, lobes: 4 },
	{ y: -29, half: 9.2, tall: 14, lobes: 3 },
	{ y: -38, half: 5.8, tall: 12.5, lobes: 2 },
];
/** Steps in which its snow comes back, each one a new picture. */
const COVERS = 12;
/** Snow back on the branches per second. */
const SNOWS_IN = 0.11;

export class LittlePine {
	readonly x = -45;
	private sway = new Spring(0, 0, 60, 4.2);
	private pulled: number | null = null;
	private load = 1;
	private age = 0;
	private picture = new Picture({ x: -20, y: -56, w: 40, h: 58 });

	get moving(): boolean {
		return this.pulled !== null || Math.abs(this.sway.v) > 0.25;
	}
	/** Where its tip is, for the robin. */
	get tip(): Point {
		return { x: this.x + Math.sin(this.sway.x) * 50 + 1, y: -51.5 };
	}

	contains(p: Point): boolean {
		const up = -p.y / 52;
		return up > 0.08 && up < 1.03 && Math.abs(p.x - this.x - this.sway.x * -p.y) < 17 * (1 - up) + 2.5;
	}

	nudge(): void {
		this.sway.v += 0.35;
	}

	pull(p: Point): void {
		this.pulled = clamp((p.x - this.x) / Math.max(20, -p.y), -0.4, 0.4);
	}

	letGo(snow: Powder): void {
		if (this.pulled !== null && Math.abs(this.pulled) > 0.12) this.shed(snow);
		this.pulled = null;
	}

	/** Shakes itself like a wet dog, and its snow comes off. */
	shake(snow: Powder): void {
		this.sway.v += 3.4;
		this.shed(snow);
	}

	private shed(snow: Powder): void {
		if (this.load < 0.5) return;
		for (const tier of TIERS) {
			for (let i = 0; i < 3; i++) snow.drop(this.x + between(-0.85, 0.85) * tier.half, tier.y - between(2, 7), between(1, 2.1));
		}
		snow.puff(this.x, -26, 9, 24);
		this.load = 0;
	}

	step(dt: number, t: number): void {
		this.age += dt;
		this.load = Math.min(1, this.load + dt * SNOWS_IN);
		this.sway.target = this.pulled ?? 0.012 * Math.sin(t * 0.8) + 0.006 * Math.sin(t * 1.7 + 1);
		this.sway.stiffness = this.pulled === null ? 60 : 200;
		this.sway.damping = this.pulled === null ? 4.2 : 20;
		this.sway.step(dt);
	}

	draw(g: G, dark: boolean, light: number): void {
		const up = easeOutBack((this.age - 0.15) / 0.45);
		if (up <= 0.02) return;
		const cover = Math.round(this.load * COVERS) / COVERS;
		g.save();
		g.translate(this.x, 0);
		g.transform(1, 0, -this.sway.x, 1, 0, 0);
		g.scale(up, up);
		this.picture.draw(g, `${dark} ${cover}`, (p) => paintPine(p, dark, cover));
		g.restore();
		if (dark) glow(g, this.x + 9, -26, 17, LAMP, light * 0.22);
	}
}

function paintPine(g: G, dark: boolean, cover: number): void {
	g.fillStyle = "#7a5240";
	g.beginPath();
	g.roundRect(-2.4, -12, 4.8, 10.5, 1);
	g.fill();
	const next = seeded(5);
	for (const tier of TIERS) paintTier(g, tier, dark, cover, next);
}

function paintTier(g: G, tier: (typeof TIERS)[number], dark: boolean, cover: number, next: () => number): void {
	const { y, half, tall, lobes } = tier;
	const needles = g.createLinearGradient(-half, y - tall * 0.4, half, y);
	needles.addColorStop(0, dark ? "#5cae90" : "#5fae92");
	needles.addColorStop(0.5, dark ? "#33806c" : "#388570");
	needles.addColorStop(1, dark ? "#1f5a55" : "#286560");
	const side = (s: number, k: number) => ({ x: s * half * k, y: y - tall * (1 - k) ** 1.45 });
	g.fillStyle = needles;
	g.beginPath();
	g.moveTo(0, y - tall - 1);
	for (const k of [0.25, 0.5, 0.75, 1]) {
		const p = side(1, k);
		g.lineTo(p.x, p.y);
	}
	// Round, drooping boughs along the lower edge.
	const step = (half * 2) / lobes;
	for (let i = 0; i < lobes; i++) {
		const x = half - i * step;
		const droop = 2.6 + next() * 1.4;
		g.bezierCurveTo(x - step * 0.1, y + droop, x - step * 0.8, y + droop, x - step, y + (i === lobes - 1 ? 0 : 0.6));
	}
	for (const k of [0.75, 0.5, 0.25]) {
		const p = side(-1, k);
		g.lineTo(p.x, p.y);
	}
	g.closePath();
	g.fill();
	if (cover <= 0) return;
	const lying = g.createLinearGradient(-half, 0, half, 0);
	lying.addColorStop(0, dark ? "#f8fbff" : "#ffffff");
	lying.addColorStop(0.5, dark ? "#e6eefb" : "#eaf2fb");
	lying.addColorStop(1, dark ? "#b4c6e6" : "#c4d6ec");
	g.fillStyle = lying;
	g.beginPath();
	g.moveTo(0, y - tall - 1.4 - cover);
	for (const k of [0.25, 0.5, 0.75, 0.98]) {
		const p = side(1, k);
		g.lineTo(p.x + 0.5, p.y - 0.9 * cover);
	}
	const drops = lobes + 1;
	for (let i = 0; i <= drops; i++) {
		const k = 0.98 - (i / drops) * 1.96;
		const edge = side(Math.sign(k), Math.abs(k));
		const deep = (i % 2 ? 0.62 : 0.3) * (y - edge.y) * cover + 1.1 * cover;
		const width = (half * 1.96) / drops / 2;
		g.quadraticCurveTo(edge.x + width, edge.y + deep + 1.6 * cover, edge.x, edge.y + deep);
	}
	for (const k of [0.98, 0.75, 0.5, 0.25]) {
		const p = side(-1, k);
		g.lineTo(p.x - 0.5, p.y - 0.9 * cover);
	}
	g.closePath();
	g.fill();
	if (dark) return;
	g.strokeStyle = "rgba(112,148,190,0.7)";
	g.lineWidth = 0.55;
	g.stroke();
}

// ---- lantern ----

/** From the ring it hangs by down to its foot. */
const LANTERN_TALL = 21;

export class Lantern {
	/** Where it hangs: set by whoever holds it. */
	x = 0;
	y = 0;
	private swing = new Spring(0, 0, 34, 1.6);
	private pulled: number | null = null;
	/** Flared up by a click, falling back to 0. */
	private flare = 0;
	private flicker = 1;
	private grown = 0;

	get moving(): boolean {
		return this.pulled !== null || this.flare > 0.05 || Math.abs(this.swing.v) > 0.5;
	}
	/** How brightly it lights what is around it. */
	get light(): number {
		return this.grown * this.flicker * (1 + this.flare * 0.7);
	}
	private get middle(): Point {
		return { x: this.x - Math.sin(this.swing.x) * 12, y: this.y + Math.cos(this.swing.x) * 12 };
	}

	contains(p: Point): boolean {
		const m = this.middle;
		return Math.abs(p.x - m.x) < 8 && Math.abs(p.y - m.y) < LANTERN_TALL / 2 + 2;
	}

	push(v: number): void {
		this.swing.v += v;
	}

	pull(p: Point): void {
		this.pulled = clamp(-Math.atan2(p.x - this.x, Math.max(4, p.y - this.y)), -0.95, 0.95);
	}
	letGo(): void {
		this.pulled = null;
	}

	flareUp(sparks: Bits): void {
		this.flare = 1;
		this.push(1.7);
		const m = this.middle;
		for (let i = 0; i < 9; i++) {
			sparks.add({ x: m.x + between(-2, 2), y: m.y - 6, vx: between(-13, 13), vy: between(-34, -14), size: between(0.5, 1), color: "#ffc35c", life: between(0.6, 1.3) });
		}
	}

	step(dt: number, t: number): void {
		this.grown = clamp((t - 0.7) / 0.35, 0, 1);
		this.flare = Math.max(0, this.flare - dt * 0.75);
		const calm = 0.9 + 0.06 * Math.sin(t * 2.3) + 0.05 * Math.sin(t * 5.1 + 1) * Math.sin(t * 0.9);
		this.flicker += (calm - this.flicker) * Math.min(1, dt * 8);
		this.swing.target = this.pulled ?? 0.03 * Math.sin(t * 1.1);
		this.swing.stiffness = this.pulled === null ? 34 : 180;
		this.swing.damping = this.pulled === null ? 1.6 : 18;
		this.swing.step(dt);
	}

	draw(g: G, dark: boolean): void {
		if (this.grown <= 0) return;
		const m = this.middle;
		glow(g, m.x, m.y, 30 + this.flare * 14, LAMP, this.light * (dark ? 0.42 : 0.3));
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.swing.x);
		g.scale(this.grown, this.grown);
		g.strokeStyle = "#8d6636";
		g.lineWidth = 1.1;
		g.beginPath();
		g.arc(0, 1.6, 2, 0, TAU);
		g.stroke();
		this.drawGlass(g);
		drawBrass(g);
		g.restore();
	}

	private drawGlass(g: G): void {
		const warm = g.createRadialGradient(0, 14, 0.5, 0, 13, 7.5);
		warm.addColorStop(0, "#fff6cf");
		warm.addColorStop(0.45, "#ffd272");
		warm.addColorStop(1, "#e88a35");
		g.fillStyle = warm;
		g.beginPath();
		g.moveTo(-4.2, 7.4);
		g.lineTo(4.2, 7.4);
		g.lineTo(5, 18.2);
		g.lineTo(-5, 18.2);
		g.fill();
		const tall = 5.4 * this.flicker * (1 + this.flare * 0.45);
		g.save();
		g.translate(0, 17);
		g.rotate(-this.swing.x * 0.7);
		for (const [w, h, color] of [
			[2.1, tall, "#ff8a2e"],
			[1.2, tall * 0.62, "#fffbe6"],
		] as const) {
			g.fillStyle = color;
			g.beginPath();
			g.moveTo(0, -h);
			g.bezierCurveTo(w * 1.3, -h * 0.45, w, 0.4, 0, 0.4);
			g.bezierCurveTo(-w, 0.4, -w * 1.3, -h * 0.45, 0, -h);
			g.fill();
		}
		g.restore();
	}
}

function drawBrass(g: G): void {
	const brass = g.createLinearGradient(-6, 0, 6, 0);
	brass.addColorStop(0, "#e2b468");
	brass.addColorStop(0.4, "#b98440");
	brass.addColorStop(1, "#75502a");
	g.strokeStyle = brass;
	g.lineWidth = 1.2;
	g.beginPath();
	g.moveTo(-4.2, 7.4);
	g.lineTo(-5, 18.2);
	g.moveTo(4.2, 7.4);
	g.lineTo(5, 18.2);
	g.stroke();
	g.fillStyle = brass;
	g.beginPath();
	g.moveTo(-6.2, 7.9);
	g.quadraticCurveTo(-2.6, 6.6, -1.6, 3.4);
	g.lineTo(1.6, 3.4);
	g.quadraticCurveTo(2.6, 6.6, 6.2, 7.9);
	g.closePath();
	g.roundRect(-6, 17.8, 12, 2.6, 1);
	g.fill();
	// A little cap of snow on its roof.
	g.fillStyle = "#ffffff";
	g.beginPath();
	g.moveTo(-5.4, 7.2);
	g.quadraticCurveTo(-3, 5, -1.9, 2.9);
	g.quadraticCurveTo(0, 1.9, 1.9, 2.9);
	g.quadraticCurveTo(2.5, 4.6, 4, 5.9);
	g.quadraticCurveTo(2.4, 6.2, 1.2, 5.4);
	g.quadraticCurveTo(-0.6, 7.4, -2.2, 6.3);
	g.quadraticCurveTo(-3.4, 7.9, -5.4, 7.2);
	g.fill();
}

// ---- loose snow ----

const MOST_CLUMPS = 16;

/** Snow in the air: a breath of powder, and clumps that melt into the mound. */
export class Powder {
	private dust = new Bits({ gravity: 70, drag: 2.2, max: 60 });
	private clumps: { x: number; y: number; vx: number; vy: number; r: number }[] = [];

	constructor(private color: () => string) {}

	get moving(): boolean {
		return this.dust.list.length + this.clumps.length > 0;
	}

	puff(x: number, y: number, n: number, speed: number, vx = 0, vy = 0): void {
		for (let i = 0; i < n; i++) {
			const a = Math.random() * TAU;
			const s = speed * between(0.2, 1);
			this.dust.add({ x, y, vx: Math.cos(a) * s + vx, vy: Math.sin(a) * s + vy, size: between(0.6, 1.3), color: this.color(), life: between(0.5, 1.1) });
		}
	}

	drop(x: number, y: number, r: number): void {
		if (this.clumps.length < MOST_CLUMPS) this.clumps.push({ x, y, r, vx: between(-9, 9), vy: between(-16, 4) });
	}

	step(dt: number): void {
		this.dust.step(dt);
		if (!this.clumps.length) return;
		for (const c of this.clumps) {
			c.vy += 230 * dt;
			c.x += c.vx * dt;
			c.y += c.vy * dt;
			if (c.y > -moundAt(c.x) + 1) this.puff(c.x, -moundAt(c.x), 2, 13, 0, -9);
		}
		this.clumps = this.clumps.filter((c) => c.y <= -moundAt(c.x) + 1);
	}

	draw(g: G, dark: boolean): void {
		if (this.clumps.length) {
			g.fillStyle = dark ? "#eaf1fd" : "#ffffff";
			g.strokeStyle = "rgba(122,154,198,0.7)";
			g.lineWidth = 0.4;
			g.beginPath();
			for (const c of this.clumps) {
				g.moveTo(c.x + c.r, c.y);
				g.arc(c.x, c.y, c.r, 0, TAU);
			}
			g.fill();
			g.stroke();
		}
		this.dust.draw(g);
	}
}
