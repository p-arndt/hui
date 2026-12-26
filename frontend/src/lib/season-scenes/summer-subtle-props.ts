/** Around the crab: its heap of sand, the castle, the parasol, and a ball by day or a lantern by night. */
import { Bits, Spring, TAU, between, clamp } from "./kit";
import type { Point } from "./stage";
import { contact, glow, hash, line, linear, oval, tone, type G, type Palette } from "./summer-art";
import { PARASOL_TOP, drawBeachBall, drawCastlePart, drawParasol, type CastlePart, type Cloth } from "./summer-figures";

/** The heap runs out this far to both sides of the vignette's middle. */
export const HEAP = { left: -60, right: 64, height: 12.5 };

/** Height of the sand; the floor is 0. */
export function sand(x: number): number {
	const k = (x - (HEAP.left + HEAP.right) / 2) / ((HEAP.right - HEAP.left) / 2);
	if (Math.abs(k) >= 1) return 0;
	return HEAP.height * (1 - k * k) ** 1.45 + Math.sin(x * 0.13 + 1) * 0.55 * (1 - k * k);
}

/** A light whose lower half is squeezed, so that it has faded out before the floor cuts it. */
export function halo(g: G, x: number, y: number, r: number, color: string, alpha: number): void {
	for (const [way, tall] of [[-1, r], [1, -y]]) {
		g.save();
		g.beginPath();
		g.rect(x - r, way < 0 ? y - r : y, 2 * r, way < 0 ? r : -y);
		g.clip();
		g.translate(x, y);
		g.scale(1, tall / r);
		glow(g, 0, 0, r, color, alpha);
		g.restore();
	}
}

export function drawHeap(g: G, pal: Palette, size: number): void {
	if (size <= 0) return;
	const { left, right } = HEAP;
	const y = (x: number) => -sand(x) * size;
	const trace = () => {
		for (let x = left; x <= right; x += 4) g.lineTo(x, y(x));
	};
	g.beginPath();
	g.moveTo(left - 5, 0);
	trace();
	g.lineTo(right + 5, 0);
	g.closePath();
	g.fillStyle = linear(g, 20, -HEAP.height, -14, 1, pal.sandLit, pal.sandTop, pal.sandMid);
	g.fill();
	line(g, pal.sandLit, 1.1, (p) => {
		p.moveTo(left + 14, y(left + 14) + 0.5);
		for (let x = left + 18; x <= right - 14; x += 4) p.lineTo(x, y(x) + 0.5);
	});
	for (let i = 0; i < 26; i++) {
		const x = left + 8 + hash(i) * (right - left - 16);
		const top = sand(x) * size;
		if (top < 4) continue;
		g.fillStyle = i % 2 ? pal.speckDark : pal.speckLight;
		g.globalAlpha = 0.5;
		oval(g, x, -1.4 - hash(i + 50) * (top - 3.4), 0.55 + hash(i + 90) * 0.35);
		g.fill();
	}
	g.globalAlpha = 1;
	// Single grains let the heap run out instead of ending.
	for (const [i, x] of [left - 8.5, left - 3, right + 4, right + 7.5].entries()) {
		g.fillStyle = i % 2 ? pal.sandTop : pal.sandMid;
		oval(g, x, -0.8, 0.95 - hash(i) * 0.3, 0.75);
		g.fill();
	}
}
/** A shell in the sand in front. */
export function drawShell(g: G, x: number, dark: boolean): void {
	g.save();
	g.translate(x, -sand(x) + 7.4);
	g.rotate(0.35);
	g.beginPath();
	g.moveTo(0, 2.6);
	g.bezierCurveTo(-5, 0.6, -4, -3.6, 0, -3.6);
	g.bezierCurveTo(4, -3.6, 5, 0.6, 0, 2.6);
	g.fillStyle = linear(g, -3, 1, 3, -3, tone("#e58f86", dark), tone("#ffd9c8", dark));
	g.fill();
	line(g, tone("#c86f6c", dark), 0.6, () => {
		for (const a of [-2, 0, 2]) {
			g.moveTo(0, 2);
			g.lineTo(a, -2.7);
		}
	});
	g.restore();
}

const KEEP = 21;
const CASTLE: CastlePart[] = [
	{ kind: "wall", x: -8, w: 14, h: 9 },
	{ kind: "wall", x: 8, w: 14, h: 8 },
	{ kind: "tower", x: 0, w: 14, h: KEEP },
	{ kind: "spire", x: -14, w: 8.6, h: 13.5 },
	{ kind: "tower", x: 13, w: 8, h: 11.5 },
	{ kind: "gate", x: 0, w: 12, h: 8 },
].map((p) => ({ ...p, base: 0, melt: 0, grow: { x: 1 } }) as CastlePart);
const TURRET = { h: 8.5, seconds: 8 };

export class SmallCastle {
	private turret = new Spring(0, 0, 170, 12);
	private spin = new Spring(0, 0, 26, 3.4);
	private left = 0;
	private grains = new Bits({ gravity: 260, drag: 1, max: 24 });

	constructor(readonly x: number) {}
	get y(): number {
		return -sand(this.x) + 3;
	}
	get lively(): boolean {
		return Math.abs(this.spin.v) > 1.5 || Math.abs(this.turret.v) > 0.3;
	}
	private get top(): number {
		return this.y - KEEP - 3 - Math.max(0, this.turret.x) * (TURRET.h + 1);
	}
	hit(p: Point): "flag" | "castle" | null {
		if (Math.abs(p.x - this.x - 4) < 9 && p.y < this.top - 1 && p.y > this.top - 15) return "flag";
		const up = this.y - p.y;
		const tall = Math.abs(p.x - this.x) < 8 ? KEEP + 4 + this.turret.x * TURRET.h : 19;
		return Math.abs(p.x - this.x) < 19 && up > 0 && up < tall ? "castle" : null;
	}
	nudge(): void {
		this.spin.v += 2.4;
	}
	twirl(): void {
		this.spin.v += 9;
		this.spin.target = Math.round((this.spin.x + TAU * 2) / TAU) * TAU;
	}
	/** One more turret on top; it lasts for a while. */
	extend(): void {
		this.twirl();
		this.left = TURRET.seconds;
		if (this.turret.target) {
			this.turret.v += 2.5;
			return;
		}
		this.turret.target = 1;
		this.crumble(8);
	}
	private crumble(n: number): void {
		for (let i = 0; i < n; i++) {
			this.grains.add({ x: this.x + between(-7, 7), y: this.y - KEEP - 2, vx: between(-22, 22), vy: between(-55, -10), size: between(0.5, 0.95), life: between(0.4, 0.7), color: i % 2 ? "#e9bf7f" : "#c9985f" });
		}
	}
	step(dt: number): void {
		this.turret.step(dt);
		this.spin.step(dt);
		if (this.grains.list.length) this.grains.step(dt);
		if (this.left <= 0) return;
		this.left -= dt;
		if (this.left > 0) return;
		this.turret.target = 0;
		this.crumble(14);
	}
	drawWalls(g: G, dark: boolean, size: number): void {
		if (size <= 0) return;
		g.save();
		g.translate(this.x, this.y);
		g.scale(size, size);
		for (const p of CASTLE) drawCastlePart(g, p, dark, 3.7);
		g.restore();
	}
	/** Stands behind the keep's battlements, so it is drawn before the walls. */
	drawTurret(g: G, dark: boolean): void {
		if (this.turret.x < 0.03) return;
		g.save();
		g.translate(this.x, this.y);
		drawCastlePart(g, { kind: "tower", x: 0, w: 8.6, h: TURRET.h, base: KEEP - 1, melt: 0, grow: { x: Math.max(0, this.turret.x) } }, dark, 1.3);
		g.restore();
	}
	drawFlag(g: G, dark: boolean, t: number, size: number): void {
		this.grains.draw(g);
		if (size <= 0) return;
		g.save();
		g.translate(this.x, this.top);
		g.scale(size, size);
		line(g, tone("#8a5a36", dark), 1.2, () => {
			g.moveTo(0, 2.4);
			g.lineTo(0, -12);
		});
		const beat = t * 2.6;
		g.scale(Math.cos(this.spin.x), 1);
		g.beginPath();
		g.moveTo(0, -12);
		g.bezierCurveTo(4, -13.6 + Math.sin(beat), 8, -9.4 + Math.sin(beat - 1) * 1.2, 12, -10 + Math.sin(beat - 2) * 1.2);
		g.quadraticCurveTo(7, -5.6 + Math.sin(beat - 1), 0, -5.4);
		g.closePath();
		g.fillStyle = linear(g, 0, 0, 12, 0, tone("#e79a1f", dark), tone("#ffc74a", dark));
		g.fill();
		g.restore();
	}
}

/** Turquoise, so that the red crab below stands out. */
const CLOTH: Cloth = { panels: ["#2fa9a3", "#ffe6c4"], inside: "#17606b" };
const PARASOL = { size: 1.32, tilt: 0.24, sunk: 4 };

export class SmallParasol {
	private open = new Spring(0, 0, 150, 9);
	private sway = new Spring(0, 0, 50, 4);
	private reopen = 0.75;

	constructor(readonly x: number) {}
	get lively(): boolean {
		return this.reopen > 0 || Math.abs(this.open.v) > 0.2;
	}
	get foot(): number {
		return -sand(this.x) + PARASOL.sunk;
	}
	nudge(power = 0.35): void {
		this.sway.v += power;
	}
	snap(): void {
		if (this.reopen > 0) return;
		this.open.target = 0;
		this.open.v = 1.6;
		this.reopen = 0.75;
	}
	step(dt: number, t: number): void {
		this.sway.target = Math.sin(t * 0.55) * 0.012 + Math.sin(t * 0.23 + 1) * 0.01;
		this.sway.step(dt);
		this.open.step(dt);
		if (this.open.x < 0) this.open.x = this.open.v = 0;
		if (this.reopen <= 0) return;
		this.reopen -= dt;
		if (this.reopen > 0) return;
		this.open.target = 1;
		this.sway.v += 0.5;
	}
	hit(p: Point): boolean {
		const a = -(PARASOL.tilt + this.sway.x);
		const x = ((p.x - this.x) * Math.cos(a) - (p.y - this.foot) * Math.sin(a)) / PARASOL.size;
		const y = ((p.x - this.x) * Math.sin(a) + (p.y - this.foot) * Math.cos(a)) / PARASOL.size;
		const half = 5 + 26 * Math.min(1, this.open.x);
		return (y < -PARASOL_TOP + 16 && y > -PARASOL_TOP - 3 && Math.abs(x) < half * clamp((y + PARASOL_TOP + 6) / 14, 0.25, 1)) || (Math.abs(x) < 3 && y < 0 && y > -PARASOL_TOP);
	}
	draw(g: G, dark: boolean, size: number): void {
		if (size <= 0) return;
		g.save();
		g.translate(this.x, this.foot);
		g.rotate(PARASOL.tilt + this.sway.x);
		g.scale(PARASOL.size * size, PARASOL.size * size);
		drawParasol(g, this.open.x, dark, CLOTH);
		g.restore();
	}
}

/** Lies a little apart by day. It may be thrown, and always rolls home. */
export class SmallBall implements Point {
	readonly r = 9;
	x: number;
	y: number;
	held: Point | null = null;
	private vx = 0;
	private vy = 0;
	private angle = 0.5;
	private squash = new Spring(1, 1, 380, 14);

	constructor(readonly home: number) {
		this.x = home;
		this.y = -70;
	}
	get lively(): boolean {
		return !!this.held || Math.hypot(this.vx, this.vy) > 8;
	}
	hit(p: Point): boolean {
		return Math.hypot(p.x - this.x, p.y - this.y) < this.r + 2;
	}
	nudge(): void {
		this.squash.v += 1.8;
	}
	kick(side: number): void {
		this.vy = -165;
		this.vx = side * 26;
		this.squash.v += 4;
	}
	toss(vx: number, vy: number): void {
		const k = Math.min(1, 260 / (Math.hypot(vx, vy) || 1));
		this.vx = vx * k;
		this.vy = vy * k;
	}
	/** room is how far it may go to both sides and up. */
	step(dt: number, room: { left: number; right: number; top: number }): void {
		const before = this.x;
		if (this.held) {
			this.vx = (this.held.x - this.x) * 14;
			this.vy = (this.held.y - this.y) * 14;
		} else {
			this.vy += 520 * dt;
			this.vx += ((this.home - this.x) * 7 - this.vx * 2.4) * dt;
		}
		this.x += this.vx * dt;
		this.y += this.vy * dt;
		this.squash.step(dt);
		if (this.x < room.left + this.r || this.x > room.right - this.r) {
			this.x = clamp(this.x, room.left + this.r, room.right - this.r);
			this.vx *= -0.5;
		}
		if (this.y < -room.top + this.r) {
			this.y = -room.top + this.r;
			this.vy = Math.max(0, this.vy);
		}
		const floor = -sand(this.x) - this.r;
		if (this.y > floor) {
			this.y = floor;
			if (this.vy > 45) this.squash.v -= Math.min(7, this.vy / 40);
			this.vy = this.vy > 45 ? -this.vy * 0.52 : 0;
		}
		this.angle += (this.x - before) / this.r;
	}
	draw(g: G, dark: boolean, size: number, shadow: string): void {
		if (size <= 0) return;
		const high = clamp((-sand(this.x) - this.r - this.y) / 50, 0, 1);
		contact(g, this.x, -sand(this.x) - 0.9, this.r * (1 - high * 0.4), shadow, 0.55 * (1 - high));
		const s = clamp(this.squash.x, 0.75, 1.25);
		g.save();
		g.translate(this.x, this.y + this.r * (1 - s));
		g.scale(1 / Math.sqrt(s), s);
		drawBeachBall(g, this.r, this.angle, dark);
		g.restore();
	}
}

/** Its place at night. */
export class Lantern {
	private swing = new Spring(0, 0, 90, 4);
	private flare = new Spring(1, 1, 46, 5);

	constructor(readonly x: number) {}
	get lively(): boolean {
		return Math.abs(this.flare.v) > 0.4 || Math.abs(this.swing.v) > 0.5;
	}
	/** How much brighter than usual it burns. */
	get excess(): number {
		return clamp(this.flare.x - 1, 0, 1);
	}
	hit(p: Point): boolean {
		return Math.abs(p.x - this.x) < 9 && p.y > -26;
	}
	nudge(): void {
		this.flare.v += 1.2;
	}
	brighten(): void {
		this.flare.v += 11;
		this.swing.v += 3.4;
	}
	step(dt: number): void {
		this.flare.step(dt);
		this.swing.step(dt);
	}
	private power(t: number): number {
		return clamp(this.flare.x, 0.3, 2.2) * (0.95 + 0.035 * Math.sin(t * 5.1) + 0.03 * Math.sin(t * 8.3 + 1));
	}
	/** reach keeps the light clear of the canvas's side. */
	drawLight(g: G, t: number, reach: number, size: number): void {
		halo(g, this.x, -10, Math.min(46, reach), "#ffb054", 0.4 * this.power(t) * size);
	}
	draw(g: G, t: number, size: number): void {
		if (size <= 0) return;
		const p = this.power(t);
		g.save();
		g.translate(this.x, 0);
		g.rotate(this.swing.x * 0.05);
		g.scale(size, size);
		line(g, "#8d7f86", 1.1, () => {
			g.moveTo(-4.6, -17);
			g.bezierCurveTo(-5, -25.5, 5, -25.5, 4.6, -17);
		});
		// Glass and flame.
		g.beginPath();
		g.moveTo(-4.8, -4);
		g.quadraticCurveTo(-7, -9.6, -3.8, -15);
		g.lineTo(3.8, -15);
		g.quadraticCurveTo(7, -9.6, 4.8, -4);
		g.closePath();
		g.fillStyle = linear(g, 0, -15, 0, -4, "#a8642f", "#ffc163", "#ffe3a0");
		g.fill();
		const h = 7.4 * Math.min(1.35, p) + Math.sin(t * 6.7) * 0.3;
		const tip = Math.sin(t * 3.1) * 0.5 + this.swing.x * 0.4;
		for (const [w, k, color] of [[2.5, 1, "#ff9a35"], [1.5, 0.66, "#fff6d2"]] as const) {
			g.beginPath();
			g.moveTo(0, -4.4);
			g.bezierCurveTo(-w * 1.3, -5, -w, -4.4 - h * k * 0.5, tip, -4.4 - h * k);
			g.bezierCurveTo(w, -4.4 - h * k * 0.5, w * 1.3, -5, 0, -4.4);
			g.fillStyle = color;
			g.fill();
		}
		line(g, "rgba(255,255,255,0.6)", 0.8, () => {
			g.moveTo(3.4, -13);
			g.quadraticCurveTo(4.9, -10, 4, -7);
		});
		// Base and cap.
		g.fillStyle = linear(g, -6, 0, 6, 0, "#3d3447", "#75697a", "#a79a9f");
		g.beginPath();
		g.moveTo(-6.4, 0);
		g.lineTo(-5.4, -4.4);
		g.lineTo(5.4, -4.4);
		g.lineTo(6.4, 0);
		g.closePath();
		g.moveTo(-5.2, -14.6);
		g.quadraticCurveTo(-3.6, -18.4, 0, -19.2);
		g.quadraticCurveTo(3.6, -18.4, 5.2, -14.6);
		g.closePath();
		g.fill();
		g.restore();
	}
}

/** They drift about the night vignette on their own slow paths; cheer makes them all light up at once. */
export function drawFireflies(g: G, t: number, size: number, cheer: number): void {
	if (size <= 0) return;
	const paths = [
		{ x: -70, y: -47, a: 11, b: 9, w: 0.42, s: 0 },
		{ x: 38, y: -57, a: 17, b: 7, w: 0.31, s: 2 },
		{ x: -56, y: -27, a: 9, b: 7, w: 0.52, s: 4.4 },
	];
	for (const p of paths) {
		const x = p.x + Math.sin(t * p.w + p.s) * p.a + Math.sin(t * p.w * 2.3) * 2;
		const y = p.y + Math.cos(t * p.w * 1.4 + p.s) * p.b;
		const pulse = clamp(0.6 + 0.55 * Math.sin(t * 1.2 + p.s * 3) + cheer * 1.5, 0.12, 1.25) * size;
		glow(g, x, y, 8 + cheer * 5, "#d8ff6a", 0.6 * pulse);
		g.globalAlpha = Math.min(1, 0.3 + 0.7 * pulse);
		g.fillStyle = "#f6ffc4";
		oval(g, x, y, 1.1);
		g.fill();
		g.globalAlpha = 1;
	}
}
