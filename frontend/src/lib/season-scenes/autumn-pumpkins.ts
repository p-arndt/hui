/** Pumpkins to carve, light, roll and smash; each grows on its own place on the vine. */
import { newFace, type Outline } from "./autumn-faces";
import { advance, type Ball, carry, moving, newBall } from "./autumn-loose";
import type { Actor, World } from "./autumn-world";
import { contactShadow, oval, ribbon } from "./autumn-world";
import { between, clamp, easeOutBack, lerp, Spring, TAU } from "./kit";
import type { Cursor, Drag, Point } from "./stage";

/** The outline of a pumpkin, as parts of the radius of the ball it rolls as. */
const WIDE = 1.2;
const TALL = 0.95;
const SMASH = 600;
const REGROW_SECONDS = 7;
const REGROW_WAIT = 2.5;
/** A press that leaves the skin this fast was meant to lift the pumpkin, not to cut it. */
const LIFT_SECONDS = 0.28;
const MAX_STROKES = 14;
const MAX_STROKE_POINTS = 120;
/** A finished lantern knocked on this often lets the ghost out. */
const KNOCKS = 3;
const UPRIGHT_SPEED = 45;

export interface Cut {
	outline: Outline;
	open: Spring;
}
export interface Pumpkin extends Ball {
	slot: number;
	tone: number;
	/** 0..1; small and green at first. */
	grown: number;
	squash: Spring;
	face: Outline[];
	cuts: Cut[];
	strokes: Outline[];
	lit: boolean;
	/** Brightness of the candle, wandering. */
	flame: number;
	knocks: number;
	/** Was hit too hard and bursts in the next step. */
	broken: boolean;
	hot: boolean;
}

/** Whether ghosts are about without being called: the last ten days of October. */
export const isGhostSeason = (d: Date): boolean => d.getMonth() === 9 && d.getDate() >= 22;

export class Pumpkins implements Actor {
	list: Pumpkin[] = [];
	/** Pumpkins the player put somewhere else, which a new layout must leave there. */
	private moved = new Set<Pumpkin>();
	private waiting: { slot: number; left: number }[] = [];

	constructor(private world: World) {
		world.layout.pumpkins.forEach((_, slot) => this.plant(slot));
	}

	private plant(slot: number): Pumpkin {
		const { x, r } = this.world.layout.pumpkins[slot];
		const pumpkin: Pumpkin = {
			...newBall(x, this.world.ground - r, r, 9 * (r / 18) ** 2, 0.28),
			friction: 1.2,
			slot,
			tone: slot % TONES.length,
			grown: 0,
			squash: new Spring(1, 1, 260, 9),
			face: newFace(),
			cuts: [],
			strokes: [],
			lit: false,
			flame: 1,
			knocks: 0,
			broken: false,
			hot: false,
		};
		pumpkin.bump = (speed, other) => {
			// A nut may be as fast as it likes.
			const force = speed * Math.min(1, other.mass / 2.5);
			pumpkin.squash.v -= Math.min(5, force * 0.012);
			if (force > SMASH && pumpkin.grown === 1) pumpkin.broken = true;
		};
		this.list.push(pumpkin);
		return pumpkin;
	}

	resize(): void {
		const { layout, stretch } = this.world;
		const slots = layout.pumpkins;
		for (const p of [...this.list]) {
			const slot = slots[p.slot];
			p.x *= stretch;
			if (!slot) {
				// Only a pumpkin nobody has worked on may go when there is no room for it.
				if (p.cuts.length + p.strokes.length === 0) this.list.splice(this.list.indexOf(p), 1);
				p.r = Math.min(p.r, 12 * layout.figure);
			} else {
				if (!this.moved.has(p)) p.x = slot.x;
				p.r = slot.r;
			}
			p.x = clamp(p.x, p.r, Math.max(p.r, this.world.stage.w - p.r));
			p.y = Math.min(p.y, this.world.ground - p.r);
		}
		this.waiting = this.waiting.filter((w) => slots[w.slot]);
		slots.forEach((_, slot) => {
			if (!this.list.some((p) => p.slot === slot) && !this.waiting.some((w) => w.slot === slot)) this.plant(slot).grown = 1;
		});
	}

	step(dt: number): void {
		const { stage, dust, puddle } = this.world;
		for (const w of this.waiting) w.left -= dt;
		for (const w of this.waiting.filter((w) => w.left <= 0)) {
			this.waiting.splice(this.waiting.indexOf(w), 1);
			this.plant(w.slot);
		}
		for (const p of [...this.list]) {
			const first = stage.t < 3;
			if (!first || stage.t > 0.35 + p.slot * 0.13) p.grown = Math.min(1, p.grown + dt / (first ? 0.7 : REGROW_SECONDS));
			const hit = advance(this.world, p, dt);
			if (hit > 90) p.squash.v -= Math.min(6, hit * 0.012);
			this.rightItself(p, dt);
			p.squash.step(dt);
			for (const c of p.cuts) c.open.step(dt);
			p.flame += (between(0.55, 1.25) - p.flame) * Math.min(1, dt * 9);
			if (p.lit && hit > 60 && puddle.wetness(p.x) > 0.3) this.blowOut(p);
			if (p.lit && Math.random() < dt * 0.8) dust.add({ x: p.x + between(-3, 3), y: p.y - p.r, vy: -between(30, 60), vx: between(-8, 8), size: 0.7, color: "#ffb84a", life: 1 });
			if ((hit > SMASH && p.grown === 1) || p.broken) {
				this.smash(p);
				continue;
			}
			const hot = !p.held && this.world.pointerNear(p.x, p.y, p.r);
			if (hot && !p.hot) p.squash.v -= 1.5;
			p.hot = hot;
		}
	}
	/** Rolls back onto its base once it is slow, rocking like a tumbler toy. */
	private rightItself(p: Pumpkin, dt: number): void {
		const flat = p.y > this.world.ground - p.r - 1;
		if (p.held) {
			p.turn = lerp(p.turn, Math.round(p.turn / TAU) * TAU + clamp(p.vx * 0.0011, -0.5, 0.5), Math.min(1, dt * 7));
			return;
		}
		if (!flat || Math.abs(p.vx) > UPRIGHT_SPEED) return;
		const off = p.turn - Math.round(p.turn / TAU) * TAU;
		p.spin = clamp(-off * 7, -4, 4);
		p.turn += p.spin * dt;
		p.vx += (p.spin * p.r * 0.5 - p.vx) * Math.min(1, dt * 4);
		if (Math.abs(off) < 0.02) p.vx *= 0.9;
	}
	private blowOut(p: Pumpkin): void {
		p.lit = false;
		for (let i = 0; i < 9; i++) this.world.dust.add({ x: p.x + between(-5, 5), y: p.y - p.r * 0.5, vx: between(-10, 10), vy: -between(60, 130), size: between(1.5, 3.4), color: "rgba(190,195,205,0.6)", life: between(0.8, 1.6) });
	}
	private smash(p: Pumpkin): void {
		const { loose, dust, leaves } = this.world;
		this.list.splice(this.list.indexOf(p), 1);
		this.moved.delete(p);
		if (this.world.layout.pumpkins[p.slot]) this.waiting.push({ slot: p.slot, left: REGROW_WAIT });
		const n = p.r > 14 ? 7 : 5;
		for (let i = 0; i < n; i++) {
			const a = (i / n) * Math.PI + Math.PI;
			const chunk = loose.add("chunk", p.x + Math.cos(a) * p.r * 0.6, p.y + Math.sin(a) * p.r * 0.4, Math.cos(a) * between(80, 240) + p.vx * 0.3, Math.sin(a) * between(120, 330));
			chunk.spin = between(-12, 12);
			chunk.turn = a;
		}
		dust.burst(p.x, p.y, 26, 300, () => ({ size: between(0.8, 1.6), color: Math.random() < 0.55 ? "#fff0c4" : "#ffa23c", life: between(0.7, 1.4) }));
		leaves.explode(p.x, p.r * 2.4, 1.1);
	}

	private at(p: Point): Pumpkin | undefined {
		return this.list.findLast((k) => {
			const [x, y] = toSkin(k, p);
			return k.grown > 0.8 && (Math.hypot(x, y) < 1.05 || onStem(x, y));
		});
	}
	hover(p: Point): Cursor | null {
		const k = this.at(p);
		if (!k) return null;
		const [x, y] = toSkin(k, p);
		return onStem(x, y) ? "grab" : "pointer";
	}
	private lift(k: Pumpkin, p: Point): Drag {
		this.moved.add(k);
		return carry(this.world, k, p);
	}
	/** Drawing on the skin cuts it, a click adds the next part of a face, and pulling lifts the pumpkin. */
	press(p: Point): Drag | undefined {
		const k = this.at(p);
		if (!k) return undefined;
		this.list.splice(this.list.indexOf(k), 1);
		this.list.push(k);
		const [sx, sy] = toSkin(k, p);
		k.squash.v -= 2;
		if (onStem(sx, sy)) return this.lift(k, p);
		const { stage } = this.world;
		const since = stage.t;
		const stroke: Outline = [sx, sy];
		let far = 0;
		let sealed = false;
		let lifted: Drag | undefined;
		return {
			move: (q) => {
				if (lifted) return lifted.move?.(q);
				const [x, y] = toSkin(k, q);
				const out = Math.hypot(x, y);
				far = Math.max(far, Math.hypot(q.x - p.x, q.y - p.y));
				if (far < 2.5) return;
				if (out > 1 && stage.t - since < LIFT_SECONDS && !sealed) {
					const i = k.strokes.indexOf(stroke);
					if (i >= 0) k.strokes.splice(i, 1);
					if (k.cuts.length + k.strokes.length === 0) k.lit = false;
					lifted = this.lift(k, q);
				} else if (out > 1.75) {
					lifted = this.lift(k, q);
				} else if (out > 0.93) {
					sealed = true;
				} else if (!sealed) {
					this.cut(k, stroke, x, y, q);
				}
			},
			end: (q, v) => {
				if (lifted) return lifted.end?.(q, v);
				if (far < 2.5) this.click(k);
			},
		};
	}
	private cut(k: Pumpkin, stroke: Outline, x: number, y: number, q: Point): void {
		const n = stroke.length;
		if (Math.hypot(x - stroke[n - 2], y - stroke[n - 1]) < 0.05 || n >= MAX_STROKE_POINTS) return;
		if (n === 2) {
			if (k.strokes.length >= MAX_STROKES) k.strokes.shift();
			k.strokes.push(stroke);
		}
		stroke.push(x, y);
		k.lit = true;
		this.world.dust.add({ x: q.x, y: q.y, vx: between(-40, 40), vy: between(-70, 0), size: between(0.6, 1.3), color: Math.random() < 0.4 ? "#ffe9b0" : "#ff9a35", life: 0.6 });
	}
	private click(k: Pumpkin): void {
		const { dust, ghost } = this.world;
		k.squash.v -= 5;
		if (!k.lit && k.cuts.length > 0) {
			k.lit = true;
			return;
		}
		const next = k.face[k.cuts.length];
		if (!next) {
			// It is finished: knocking makes it laugh.
			k.vy = -120;
			k.flame = 2;
			k.knocks++;
			for (const c of k.cuts) c.open.v += between(3, 6);
			if (k.knocks < KNOCKS) return;
			k.knocks = 0;
			ghost.leave(k);
			return;
		}
		k.lit = true;
		k.cuts.push({ outline: next, open: new Spring(0, 1, 210, 13) });
		k.flame = 1.8;
		dust.burst(k.x, k.y, 9, 110, () => ({ size: between(0.6, 1.5), color: Math.random() < 0.5 ? "#ffe9b0" : "#ff9a35", life: 0.6 }));
		if (k.cuts.length === k.face.length && isGhostSeason(new Date())) ghost.leave(k);
	}
	busy(): boolean {
		return this.list.some((p) => (p.held || Math.abs(p.vx) + Math.abs(p.vy) > 12 || Math.abs(p.squash.v) > 0.6) && moving(p));
	}

	draw(g: CanvasRenderingContext2D): void {
		for (let patch = 0; patch < 2; patch++) this.drawVine(g, patch);
		const { ground, stage, sprites } = this.world;
		for (const p of this.list) {
			const grown = this.scaleOf(p);
			if (grown <= 0) continue;
			contactShadow(g, p.x, ground + 1, p.r * 1.1 * grown, (ground - p.r - p.y) / 160);
			const glow = this.glow(p);
			if (glow > 0) {
				g.globalAlpha = glow * (stage.dark ? 0.85 : 0.6);
				g.save();
				g.translate(p.x, ground + 1.5);
				g.scale(p.r * 0.085, p.r * 0.018);
				sprites.draw(g, "glow", 60, 60, paintGlow);
				g.restore();
				g.globalAlpha = glow * (stage.dark ? 0.62 : 0.4);
				g.save();
				g.translate(p.x, p.y);
				g.scale(p.r * 0.075, p.r * 0.07);
				sprites.draw(g, "glow", 60, 60, paintGlow);
				g.restore();
				g.globalAlpha = 1;
			}
			g.save();
			this.enter(g, p, grown);
			g.scale(p.r / 18, p.r / 18);
			sprites.draw(g, `pumpkin-${p.tone}`, 56, 56, (s) => paintPumpkin(s, TONES[p.tone]));
			if (p.grown < 1 && stage.t > 3) {
				g.globalAlpha = 1 - p.grown;
				sprites.draw(g, "pumpkin-green", 56, 56, (s) => paintPumpkin(s, UNRIPE));
				g.globalAlpha = 1;
			}
			if (p.lit) {
				// Next to a flame the skin looks darker, and the face stands out.
				g.globalAlpha = (stage.dark ? 0.42 : 0.26) * (p.tone === PALE ? 0.55 : 1);
				sprites.draw(g, "pumpkin-dusk", 56, 56, paintDusk);
				g.globalAlpha = 1;
			}
			g.scale(18 * WIDE, 18 * TALL);
			drawCarving(g, p, stage.t);
			g.restore();
		}
	}
	private scaleOf(p: Pumpkin): number {
		return this.world.stage.t < 4 ? easeOutBack(p.grown) : 0.12 + 0.88 * p.grown;
	}
	private glow(p: Pumpkin): number {
		if (!p.lit) return 0;
		return clamp((0.35 + (p.cuts.length + p.strokes.length) * 0.16) * (0.7 + p.flame * 0.35), 0, 1.4) / 1.4;
	}
	/** Moves the origin into the pumpkin, standing on its skin whichever way it is turned. */
	private enter(g: CanvasRenderingContext2D, p: Pumpkin, grown: number): void {
		const feet = Math.hypot(Math.sin(p.turn) * WIDE, Math.cos(p.turn) * TALL) * p.r;
		g.translate(p.x, p.y + p.r + 1);
		g.scale((2 - p.squash.x) * grown, p.squash.x * grown);
		g.translate(0, -feet);
		g.rotate(p.turn);
	}
	private drawVine(g: CanvasRenderingContext2D, patch: number): void {
		const { layout, ground, stage, weather, sprites } = this.world;
		const slots = layout.pumpkins.filter((s) => s.patch === patch);
		if (slots.length === 0) return;
		const grown = easeOutBack((stage.t - 0.2) / 0.8);
		if (grown <= 0) return;
		const f = layout.figure;
		const lo = Math.min(...slots.map((s) => s.x)) - 14 * f;
		const hi = Math.max(...slots.map((s) => s.x)) + 12 * f;
		const sway = weather.at(hi) * 0.02;
		g.fillStyle = "#6f8a37";
		const xy: number[] = [];
		const widths: number[] = [];
		for (let i = 0; i <= 8; i++) {
			const k = i / 8;
			xy.push(lerp(lo, hi, k), ground - (2 + Math.abs(Math.sin(k * 7.3)) * Math.min(1, (1 - k) * 5) * 17 * f) * grown);
			widths.push((0.6 + Math.sin(k * Math.PI) * 0.7) * f);
		}
		ribbon(g, xy, widths);
		g.fill();
		g.strokeStyle = "#86a044";
		g.lineWidth = 0.8 * f;
		g.beginPath();
		for (const i of [1, 4, 7]) {
			const x = xy[i * 2];
			const y = xy[i * 2 + 1];
			g.moveTo(x, y);
			g.bezierCurveTo(x - 3 * f, y - 10 * f, x + 6 * f, y - 12 * f, x + 4 * f + sway, y - 7 * f);
			g.bezierCurveTo(x + 2 * f, y - 4 * f, x - f, y - 8 * f, x + 2 * f, y - 9 * f);
		}
		g.stroke();
		for (const [i, size, turn] of [
			[0, 0.8, -0.5],
			[2, 1.05, 0.2],
			[3, 0.85, -0.7],
			[5, 1.1, 0.35],
			[6, 0.8, -0.2],
			[8, 0.9, 0.6],
		]) {
			g.save();
			g.translate(xy[i * 2], xy[i * 2 + 1] - 1);
			g.rotate(turn + sway * 0.06 + Math.sin(stage.t * 0.8 + i * 2) * 0.05);
			g.scale(size * f * grown, size * f * grown);
			g.translate(0, -7);
			sprites.draw(g, "vine-leaf", 28, 28, paintVineLeaf);
			g.restore();
		}
	}
}

/** What is cut into a pumpkin, and whether a candle burns behind it. */
export type Carving = Pick<Pumpkin, "cuts" | "strokes" | "lit" | "flame">;

/** Draws the holes in a skin whose outline is the unit circle. */
export function drawCarving(g: CanvasRenderingContext2D, p: Carving, t: number): void {
	if (p.cuts.length + p.strokes.length === 0) return;
	const bright = p.lit ? clamp(0.72 + p.flame * 0.24, 0.5, 1) : 0;
	g.lineJoin = "round";
	g.lineCap = "round";
	const trace = (each: (c: Cut) => void) => {
		for (const c of p.cuts) {
			const [mx, my] = middle(c.outline);
			const open = Math.max(0.01, c.open.x);
			g.save();
			g.translate(mx, my + (p.lit ? Math.sin(t * 2 + mx * 3) * 0.004 : 0));
			g.scale(open, open);
			g.translate(-mx, -my);
			line(g, c.outline);
			g.closePath();
			each(c);
			g.restore();
		}
	};
	// The thickness of the wall shows as a pale rim around every hole.
	g.strokeStyle = "#6f2606";
	g.lineWidth = 0.15;
	for (const s of p.strokes) {
		line(g, s);
		g.stroke();
	}
	trace(() => g.stroke());
	g.strokeStyle = p.lit ? "#ff9d2e" : "#e9a552";
	g.lineWidth = 0.08;
	for (const s of p.strokes) {
		line(g, s);
		g.stroke();
	}
	trace(() => g.stroke());
	g.fillStyle = "#3a1506";
	g.strokeStyle = "#3a1506";
	g.lineWidth = 0.06;
	for (const s of p.strokes) {
		line(g, s);
		g.stroke();
	}
	trace(() => g.fill());
	if (bright <= 0) return;
	const fire = g.createRadialGradient(0, 0.28, 0.05, 0, 0.1, 0.95);
	fire.addColorStop(0, "#fffdea");
	fire.addColorStop(0.45, "#ffee8c");
	fire.addColorStop(1, "#ffc02e");
	g.globalAlpha = bright;
	g.fillStyle = fire;
	g.strokeStyle = fire;
	for (const s of p.strokes) {
		line(g, s);
		g.stroke();
	}
	trace(() => g.fill());
	g.globalAlpha = 1;
}

/** From the stage to the skin of a pumpkin, where its outline is the unit circle. */
function toSkin(k: Pumpkin, p: Point): [number, number] {
	const dx = p.x - k.x;
	const dy = p.y - k.y;
	const cos = Math.cos(-k.turn);
	const sin = Math.sin(-k.turn);
	return [(dx * cos - dy * sin) / (k.r * WIDE), (dx * sin + dy * cos) / (k.r * TALL)];
}
const onStem = (x: number, y: number): boolean => Math.abs(x) < 0.4 && y < -0.72 && y > -1.6;

function middle(xy: Outline): [number, number] {
	let x = 0;
	let y = 0;
	for (let i = 0; i < xy.length; i += 2) {
		x += xy[i];
		y += xy[i + 1];
	}
	return [(x * 2) / xy.length, (y * 2) / xy.length];
}
function line(g: CanvasRenderingContext2D, xy: Outline): void {
	g.beginPath();
	for (let i = 0; i < xy.length; i += 2) g.lineTo(xy[i], xy[i + 1]);
}

/** Lit edge, body, shaded edge, line between the ribs. */
type Tone = readonly [string, string, string, string];
export const TONES: readonly Tone[] = [
	["#ffc15a", "#f07f1e", "#a8400f", "#8f3409"],
	["#ffa14e", "#dc5a1b", "#8c2c0e", "#74220a"],
	["#fff3cf", "#e9cf96", "#a88650", "#94733f"],
];
/** The cream one, which must not turn grey in the dark. */
const PALE = 2;
const UNRIPE: Tone = ["#d3e07a", "#8fa83c", "#4f6a20", "#435a1a"];

/** A pumpkin that rolls as a ball of 18, seen from the front. */
export function paintPumpkin(g: CanvasRenderingContext2D, [lit, body, dark, seam]: Tone): void {
	const a = 18 * WIDE;
	const b = 18 * TALL;
	g.fillStyle = seam;
	oval(g, 0, 0, a * 0.96, b * 0.93);
	for (const [at, half, tall] of [
		[-0.72, 0.29, 0.86],
		[0.72, 0.29, 0.86],
		[-0.42, 0.31, 0.96],
		[0.42, 0.31, 0.96],
		[0, 0.3, 1],
	]) {
		const x = at * a;
		const fill = g.createRadialGradient(x - half * a * 0.35, -b * 0.42, 1, x, 0, b * 1.15);
		fill.addColorStop(0, lit);
		fill.addColorStop(0.42, body);
		fill.addColorStop(1, dark);
		g.fillStyle = fill;
		oval(g, x, 0, half * a, tall * b);
		g.strokeStyle = seam;
		g.globalAlpha = 0.55;
		g.lineWidth = 0.7;
		g.stroke();
		g.globalAlpha = 1;
	}
	g.globalCompositeOperation = "source-atop";
	const shade = g.createLinearGradient(-a, -b, a * 0.9, b);
	shade.addColorStop(0, "rgba(255,240,190,0.2)");
	shade.addColorStop(0.5, "rgba(120,40,0,0)");
	shade.addColorStop(1, "rgba(70,14,0,0.5)");
	g.fillStyle = shade;
	g.fillRect(-a, -b, a * 2, b * 2);
	g.fillStyle = "rgba(255,255,255,0.34)";
	oval(g, -a * 0.44, -b * 0.5, a * 0.07, b * 0.2, 0.35);
	oval(g, -a * 0.1, -b * 0.62, a * 0.05, b * 0.13, 0.12);
	g.fillStyle = "rgba(80,24,0,0.4)";
	oval(g, 0, -b * 0.9, a * 0.26, b * 0.12);
	g.globalCompositeOperation = "source-over";
	const stem = g.createLinearGradient(-3, 0, 5, 0);
	stem.addColorStop(0, "#a9b85c");
	stem.addColorStop(0.5, "#728539");
	stem.addColorStop(1, "#3f4d1c");
	g.fillStyle = stem;
	g.beginPath();
	g.moveTo(-5.4, -b * 0.86);
	g.quadraticCurveTo(-2.4, -b - 1.6, -1.8, -b - 5.4);
	g.lineTo(3.4, -b - 7.2);
	g.lineTo(4.4, -b - 4.8);
	g.quadraticCurveTo(2, -b - 2.4, 5.2, -b * 0.86);
	g.quadraticCurveTo(0, -b * 0.95, -5.4, -b * 0.86);
	g.fill();
	g.strokeStyle = "rgba(46,58,18,0.7)";
	g.lineWidth = 0.6;
	g.beginPath();
	g.moveTo(-1.6, -b * 0.92);
	g.quadraticCurveTo(0, -b - 2, 0.2, -b - 5.6);
	g.moveTo(1.8, -b * 0.92);
	g.quadraticCurveTo(1.2, -b - 2.4, 2.4, -b - 5.8);
	g.stroke();
	g.fillStyle = "#c9cf8c";
	oval(g, 3.8, -b - 6, 0.9, 1.4, -0.4);
}
/** The silhouette of the skin, to darken it. */
export function paintDusk(g: CanvasRenderingContext2D): void {
	paintPumpkin(g, TONES[0]);
	g.globalCompositeOperation = "source-atop";
	g.fillStyle = "#4a1204";
	g.fillRect(-28, -18 * TALL, 56, 56);
}
export function paintVineLeaf(g: CanvasRenderingContext2D): void {
	const fill = g.createLinearGradient(-8, -10, 8, 8);
	fill.addColorStop(0, "#a9bf57");
	fill.addColorStop(0.5, "#738f38");
	fill.addColorStop(1, "#465f22");
	g.fillStyle = fill;
	g.beginPath();
	g.moveTo(0, 7);
	g.bezierCurveTo(-5, 10, -11, 6, -9, 1);
	g.bezierCurveTo(-14, -2, -10, -8, -6, -6);
	g.bezierCurveTo(-5, -12, 1, -13, 2, -8);
	g.bezierCurveTo(7, -11, 12, -6, 9, -1);
	g.bezierCurveTo(13, 4, 7, 10, 0, 7);
	g.fill();
	g.strokeStyle = "rgba(214,228,140,0.75)";
	g.lineWidth = 0.7;
	g.lineCap = "round";
	g.beginPath();
	for (const [x, y] of [
		[-6, 4],
		[-7, -3],
		[-1, -9],
		[6, -5],
		[6, 4],
	]) {
		g.moveTo(0, 6);
		g.quadraticCurveTo(x * 0.3, y * 0.2, x, y);
	}
	g.stroke();
}
export function paintGlow(g: CanvasRenderingContext2D): void {
	const fill = g.createRadialGradient(0, 0, 0, 0, 0, 30);
	fill.addColorStop(0, "rgba(255,196,84,0.9)");
	fill.addColorStop(0.35, "rgba(255,150,40,0.42)");
	fill.addColorStop(1, "rgba(255,120,20,0)");
	g.fillStyle = fill;
	g.fillRect(-30, -30, 60, 60);
}
