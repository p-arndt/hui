/** The crab on holiday: sits under its parasol with an ice cream, in sunglasses. */
import { Bits, Spring, between, clamp, lerp } from "./kit";
import type { Point } from "./stage";
import { contact, gaze, line, linear, mix, oval, tone, type G } from "./summer-art";
import { drawIceCream, type Scoop } from "./summer-figures";

export type Act = "rest" | "greet" | "lick" | "treat" | "doze" | "stroll" | "glance";

/** Seconds each act takes before the crab settles down again. */
const SPAN: Record<Act, number> = { rest: Infinity, greet: 2, lick: 2.3, treat: 2.7, doze: 7.4, stroll: 6.6, glance: 1.5 };
/** Drawn in the units of the beach's crab, only larger. */
const SIZE = 1.5;
const RED = "#ee5a41";
const DEEP = "#5c1230";
const EYES = -18.8;
const HOP_GRAVITY = 620;
/** When the doze's bubble bursts and wakes it up. */
const POP = 6;

export class Lounger {
	x: number;
	act: Act = "rest";
	/** It is on its way round the back of the castle. */
	behind = false;
	private t = 0;
	private hop = 0;
	private rise = 0;
	/** 0 has the sunglasses on, 1 pushed up, below 0 slipped down the eyes. */
	private shades: Spring;
	private wave = new Spring(0, 0, 120, 13);
	private lift = new Spring(0, 0, 70, 12);
	private lids = new Spring(0, 0, 320, 30);
	private squash = new Spring(1, 1, 260, 13);
	private lean = new Spring(0, 0, 60, 9);
	private wobble = new Spring(0, 0, 120, 5);
	private look = { x: new Spring(0, 0, 90, 15), y: new Spring(0, 0, 90, 15) };
	private blink = 4.8;
	private stride = 0;
	private bubble = 0;
	private drops = new Bits({ gravity: 90, drag: 1.5, max: 8 });
	private scoops: Scoop[] = [
		{ color: "#ff9db5", mass: 1, drop: { x: 0, v: 0 } },
		{ color: "#fff0c9", mass: 1, drop: { x: 0, v: 0 } },
	];
	private extra: { color: string; mass: number; drop: Spring } | null = null;

	constructor(
		private home: number,
		private far: number,
		private ground: (x: number) => number,
		private dark: boolean,
	) {
		this.x = home;
		this.shades = new Spring(dark ? 1 : 0, dark ? 1 : 0, 150, 12);
	}
	get resting(): boolean {
		return this.act === "rest";
	}
	/** Something is going on that a sluggish picture would spoil. */
	get lively(): boolean {
		return this.act === "greet" || this.act === "treat" || this.act === "lick" || this.hop > 0;
	}
	/** Where its feet are. */
	private get y(): number {
		return -this.ground(this.x) + 1.5 - (this.behind ? -2.5 : 0) - this.hop;
	}
	theme(dark: boolean): void {
		this.dark = dark;
	}

	start(act: Act): void {
		// Halfway round the castle it can only jump for joy.
		if (this.act === "stroll") {
			this.leap(70);
			return;
		}
		if (this.act === "doze" && this.bubble > 0.5) this.burst();
		if (this.extra && act !== "treat") this.extra = null;
		this.act = act;
		this.t = 0;
		this.bubble = 0;
		if (act !== "treat") return;
		const drop = new Spring(26, 0, 170, 11);
		this.extra = { color: "#a4ead0", mass: 1, drop };
		this.scoops = [...this.scoops.slice(0, 2), this.extra];
		this.wobble.v += 5;
	}
	nudge(what: "crab" | "ice"): void {
		if (what === "ice") this.wobble.v += 5;
		else this.squash.v += 0.9;
	}
	private leap(speed: number): void {
		if (this.hop <= 0) this.rise = speed;
		this.hop = Math.max(this.hop, 0.01);
	}
	private burst(): void {
		const at = this.bubbleAt;
		this.drops.burst(at.x, at.y, 6, 26, () => ({ size: between(0.5, 0.9), color: this.dark ? "#cdeeff" : "#79b7dc", life: between(0.3, 0.55) }));
		this.bubble = 0;
	}

	/** pointer is null unless it is near enough to be of interest. */
	step(dt: number, time: number, pointer: Point | null): void {
		this.t += dt;
		const base = this.dark ? 1 : 0;
		this.shades.target = base;
		this.wave.target = this.lift.target = this.lids.target = this.lean.target = 0;
		this.play(time, dt, base);
		if (this.t > SPAN[this.act]) {
			this.act = "rest";
			this.t = 0;
			this.x = this.home;
			this.behind = false;
			if (this.extra) this.scoops = this.scoops.slice(0, 2);
			this.extra = null;
		}
		// Over the rim of the glasses it can see who is there.
		if (this.act === "rest" && pointer && !this.dark) this.shades.target = -0.62;
		this.watch(time, pointer);

		this.blink -= dt;
		if (this.blink < -0.13) this.blink = between(2, 6.5);
		if (this.blink < 0) this.lids.target = 1;
		if (this.hop > 0) {
			this.rise -= HOP_GRAVITY * dt;
			this.hop += this.rise * dt;
			if (this.hop <= 0) {
				this.hop = 0;
				this.squash.v -= 3.4;
			}
		}
		this.extra?.drop.step(dt);
		for (const s of [this.shades, this.wave, this.lift, this.lids, this.squash, this.lean, this.wobble, this.look.x, this.look.y]) s.step(dt);
		if (this.drops.list.length) this.drops.step(dt);
	}
	private watch(time: number, pointer: Point | null): void {
		const { look, act } = this;
		if (act === "glance") {
			look.x.target = -0.35;
			look.y.target = -1;
		} else if (act === "lick" || act === "treat") {
			look.x.target = -0.9;
			look.y.target = 0.1;
		} else if (pointer) {
			const [x, y] = gaze(this.x, this.y + EYES * SIZE, pointer.x, pointer.y, 1);
			look.x.target = x;
			look.y.target = y;
		} else {
			look.x.target = Math.sin(time * 0.37) * 0.8;
			look.y.target = Math.sin(time * 0.23 + 1) * 0.35 - 0.1;
		}
	}
	private play(time: number, dt: number, base: number): void {
		const { t } = this;
		const at = (when: number) => t >= when && t - dt < when;
		switch (this.act) {
			case "greet":
				if (at(0)) this.squash.v -= 3;
				if (at(0.13)) this.leap(105);
				this.shades.target = t > 0.1 && t < 1.55 ? 1 - base : base;
				if (t > 0.2 && t < 1.6) {
					this.wave.target = 1 + Math.sin((t - 0.2) * 14) * 0.13;
					this.lean.target = -0.07;
				}
				return;
			case "lick":
			case "treat": {
				const from = this.act === "treat" ? 0.75 : 0.1;
				const until = SPAN[this.act] - 0.55;
				if (t > from && t < until) this.lift.target = 1;
				if (this.act === "lick") this.scoops[1].mass = 1 - 0.14 * clamp((t - 0.8) / 0.8, 0, 1) * clamp((SPAN.lick - t) / 0.4, 0, 1);
				else if (this.extra) this.extra.mass = 1 - clamp((t - 1.25) / 0.7, 0, 1);
				if (t > until - 0.45) this.lids.target = 1;
				if (at(until)) this.squash.v += 2.4;
				return;
			}
			case "doze":
				this.doze(at);
				return;
			case "stroll":
				this.stroll(at, dt);
				return;
			case "glance":
				if (t > 0.1 && t < 1.2) this.shades.target = this.dark ? 1 : -0.62;
				if (at(0.62)) this.squash.v -= 2.4;
				return;
			default:
				this.squash.target = 1 + Math.sin(time * 1.5) * 0.014;
		}
	}
	private doze(at: (when: number) => boolean): void {
		const { t } = this;
		if (t < POP) {
			this.lids.target = 1;
			this.lean.target = 0.13 * clamp(t / 1.2, 0, 1);
			this.shades.target = this.dark ? 1 : -0.3;
			this.squash.target = 1 + Math.sin(t * 2) * 0.03;
			// It grows with every breath and shrinks a little in between.
			const grown = clamp((t - 1.4) / (POP - 1.4), 0, 1);
			this.bubble = t < 1.4 ? 0 : 8.4 * grown ** 0.8 * (0.8 + 0.2 * Math.sin(t * 2 - 1.2));
		}
		if (!at(POP)) return;
		this.burst();
		this.leap(85);
		this.squash.target = 1;
	}
	/** Out behind the castle, a look round its corner, and home in front of it. */
	private stroll(at: (when: number) => boolean, dt: number): void {
		const { t } = this;
		const ease = (k: number) => {
			const c = clamp(k, 0, 1);
			return c * c * (3 - 2 * c);
		};
		const before = this.x;
		this.x = t < 3.4 ? lerp(this.home, this.far, ease((t - 0.35) / 2.1)) : lerp(this.far, this.home, ease((t - 3.7) / 2.4));
		if (at(0.1) || at(2.7) || at(3.35)) this.leap(at(2.7) ? 95 : 75);
		if (at(0.22)) this.behind = true;
		if (at(3.47)) this.behind = false;
		const speed = (this.x - before) / dt;
		this.stride += Math.abs(speed) * dt * 0.34;
		this.lean.target = clamp(speed * 0.004, -0.12, 0.12);
	}

	private get bubbleAt(): Point {
		return { x: this.x + 4.2 * SIZE + this.bubble * 0.95, y: this.y - 6.4 * SIZE - this.bubble * 0.85 };
	}
	hit(p: Point): "crab" | "ice" | null {
		const x = (p.x - this.x) / SIZE;
		const y = (p.y - this.y) / SIZE;
		if (Math.hypot(x + 15, (y + 17) * 0.75) < 6.5) return "ice";
		return Math.abs(x) < 17 && y < 1 && y > -14 || (Math.abs(x) < 9 && y <= -14 && y > -25) ? "crab" : null;
	}

	/** size runs from 0 to 1 when it first shows up. */
	draw(g: G, size: number, shadow: string): void {
		if (size <= 0) return;
		const c = (hex: string) => tone(hex, this.dark);
		if (!this.behind) contact(g, this.x, -this.ground(this.x) + 2.4, 19 * size * (1 - Math.min(0.5, this.hop * 0.03)), shadow, 0.5);
		const s = clamp(this.squash.x, 0.75, 1.25);
		const walking = this.act === "stroll";
		g.save();
		g.translate(this.x, this.y - (walking ? Math.abs(Math.sin(this.stride)) * 1.4 : 0));
		g.rotate(this.lean.x);
		g.scale((SIZE * size) / s, SIZE * size * s);
		this.drawLegs(g, c);
		this.drawFreeClaw(g, c);
		this.drawBody(g, c);
		this.drawEyes(g, c);
		this.drawShades(g);
		this.drawCone(g, c);
		g.restore();
		this.drawBubble(g);
	}
	private drawLegs(g: G, c: (hex: string) => string): void {
		const walking = this.act === "stroll";
		for (const side of [-1, 1]) {
			for (let i = 0; i < 2; i++) {
				const step = walking ? Math.sin(this.stride + i * Math.PI + (side > 0 ? 1 : 0)) : 0;
				const up = Math.max(0, step) * 2.4 + Math.min(3, this.hop * 0.2);
				const knee = { x: side * (13.4 - i * 2.8), y: -6.4 + i * 2.4 - up * 0.5 };
				const foot = { x: side * (17.6 - i * 5.4 + step), y: 0.4 + i * 0.5 - up * 0.7 };
				line(g, c(mix(RED, DEEP, 0.38 - i * 0.16)), 2.3, () => {
					g.moveTo(side * 6, -5.4 + i * 0.8);
					g.quadraticCurveTo(side * 9, knee.y - 1.2, knee.x, knee.y);
					g.lineTo(foot.x, foot.y);
				});
			}
		}
	}
	private drawBody(g: G, c: (hex: string) => string): void {
		g.beginPath();
		g.moveTo(-10, -8.2);
		g.bezierCurveTo(-9.6, -14.6, 9.6, -14.6, 10, -8.2);
		g.bezierCurveTo(10, -2.4, 5.4, -0.2, 0, -0.2);
		g.bezierCurveTo(-5.4, -0.2, -10, -2.4, -10, -8.2);
		g.fillStyle = linear(g, -7, 0, 6, -14, c(mix(RED, "#6d1532", 0.45)), c(RED), c("#ff9c78"));
		g.fill();
		oval(g, 0, -2.5, 6, 1.9);
		g.fillStyle = "rgba(255,220,188,0.4)";
		g.fill();
		g.fillStyle = "rgba(255,228,205,0.7)";
		for (const [x, y, r] of [[5, -11.4, 1], [7, -9.6, 0.65]]) {
			oval(g, x, y, r);
			g.fill();
		}
		g.fillStyle = "rgba(255,122,130,0.75)";
		for (const x of [-6, 6]) {
			oval(g, x, -5.9, 1.9, 1.25);
			g.fill();
		}
		this.drawMouth(g);
	}
	private drawMouth(g: G): void {
		const { act, t } = this;
		const ink = "#4a1020";
		if (act === "greet" && t < 1.6) {
			g.beginPath();
			g.moveTo(-3, -6.4);
			g.quadraticCurveTo(0, -5.6, 3, -6.4);
			g.quadraticCurveTo(2.4, -1.9, 0, -1.9);
			g.quadraticCurveTo(-2.4, -1.9, -3, -6.4);
			g.fillStyle = ink;
			g.fill();
			oval(g, 0, -2.9, 1.5, 0.9);
			g.fillStyle = "#ff8b93";
			g.fill();
		} else if (this.lift.x > 0.55 && this.lids.x < 0.5) {
			// The tongue goes for the ice.
			line(g, "#ff8b93", 1.7, () => {
				g.moveTo(-0.6, -5.2);
				g.quadraticCurveTo(-2, -5.6 + Math.sin(t * 11) * 0.7, -3, -6.6 + Math.sin(t * 11) * 0.9);
			});
			line(g, ink, 1, () => {
				g.moveTo(-1.6, -5.8);
				g.quadraticCurveTo(0.4, -3.8, 2.4, -5.8);
			});
		} else if (act === "doze" && t < POP && t > 1) {
			oval(g, 1.8, -5.2, 0.9 + this.bubble * 0.05, 0.8);
			g.fillStyle = ink;
			g.fill();
		} else {
			line(g, ink, 1, () => {
				g.moveTo(-2.4, -6);
				g.quadraticCurveTo(0, -3.3, 2.4, -6);
			});
		}
	}
	private drawEyes(g: G, c: (hex: string) => string): void {
		const { lids, look } = this;
		const droop = this.act === "doze" ? clamp(this.lean.x * 8, 0, 1) : 0;
		for (const side of [-1, 1]) {
			const x = side * 4.2;
			const y = EYES + droop * 0.8;
			line(g, c(mix(RED, DEEP, 0.12)), 1.9, () => {
				g.moveTo(side * 3.2, -12);
				g.lineTo(x, y + 2);
			});
			const shut = lids.x > 0.55;
			// Its own rim keeps the white of the eye apart from a white panel behind it.
			oval(g, x, y, 3.65);
			g.fillStyle = c(mix(RED, DEEP, 0.12));
			g.fill();
			oval(g, x, y, 3);
			g.fillStyle = shut ? c(mix(RED, "#ffb08c", 0.25)) : "#fffaf2";
			g.fill();
			if (shut) {
				line(g, DEEP, 0.85, () => {
					g.moveTo(x - 2.2, y + 0.4);
					g.quadraticCurveTo(x, y + 1.8, x + 2.2, y + 0.4);
				});
				continue;
			}
			oval(g, x + look.x.x * 1.25, y + look.y.x * 1.25, 1.7);
			g.fillStyle = "#23121c";
			g.fill();
			oval(g, x + look.x.x * 1.25 + 0.55, y + look.y.x * 1.25 - 0.6, 0.6);
			g.fillStyle = "#fff";
			g.fill();
		}
	}
	private drawShades(g: G): void {
		const up = this.shades.x;
		g.save();
		g.translate(0, EYES - up * 5.4);
		g.rotate(clamp(up, 0, 1) * -0.09 + this.shades.v * 0.012);
		const frame = this.dark ? "#322c4d" : "#231c2e";
		for (const x of [-4.2, 4.2]) {
			g.beginPath();
			g.moveTo(x - 3.7, -2.5);
			g.lineTo(x + 3.7, -2.5);
			g.bezierCurveTo(x + 4.1, 2.4, x + 2, 3.5, x, 3.5);
			g.bezierCurveTo(x - 2, 3.5, x - 4.1, 2.4, x - 3.7, -2.5);
			g.fillStyle = linear(g, x - 3, -3, x + 3, 4, frame, "#4b3a63", this.dark ? "#a8684f" : "#d9745a");
			g.fill();
			line(g, "rgba(255,255,255,0.75)", 0.8, () => {
				g.moveTo(x - 1.9, -0.6);
				g.lineTo(x - 0.6, 1.7);
			});
		}
		line(g, frame, 1.5, () => {
			g.moveTo(-8.2, -2.6);
			g.lineTo(8.2, -2.6);
		});
		g.restore();
	}

	private drawFreeClaw(g: G, c: (hex: string) => string): void {
		const up = this.wave.x;
		const at = { x: 13.6 + up * 1.2, y: -4.4 - up * 13 };
		this.drawArm(g, c, 1, at, up * 4);
		this.drawClaw(g, c, 1, at, lerp(1.15, -0.12, up) + (up > 0.4 ? Math.sin(this.t * 14) * 0.38 : 0), 0.35 + clamp(up, 0, 1) * 0.35);
	}
	private drawCone(g: G, c: (hex: string) => string): void {
		const k = this.lift.x;
		const at = { x: lerp(-15, -13.4, k), y: lerp(-9.6, -1.8, k) + Math.sin(this.t * 11) * 0.4 * k };
		const tilt = lerp(-0.12, 0.98, k);
		this.drawArm(g, c, -1, at, 1);
		g.save();
		g.translate(at.x, at.y - 1);
		g.rotate(tilt);
		g.scale(0.74, 0.74);
		g.translate(0, -5.4);
		drawIceCream(g, this.scoops, this.wobble.x, this.dark);
		g.restore();
		this.drawClaw(g, c, -1, at, -0.05 - k * 0.5, 0.16);
	}
	private drawArm(g: G, c: (hex: string) => string, side: number, at: Point, bend: number): void {
		line(g, c(mix(RED, "#7a1c34", 0.28)), 2.9, () => {
			g.moveTo(side * 7.6, -7.6);
			g.quadraticCurveTo(side * 12.6, -5 - bend, at.x, at.y + 1.6);
		});
	}
	private drawClaw(g: G, c: (hex: string) => string, side: number, at: Point, turn: number, open: number): void {
		g.save();
		g.translate(at.x, at.y);
		g.rotate(side * turn);
		g.scale(side, 1);
		g.fillStyle = linear(g, -4, 2, 4, -6, c(mix(RED, "#7a1c34", 0.3)), c(RED), c("#ffa584"));
		for (const jaw of [-1, 1]) {
			g.save();
			g.rotate(jaw * open * 0.45);
			g.beginPath();
			g.moveTo(jaw * 0.2, 2);
			g.bezierCurveTo(jaw * 5.6, 1.7, jaw * 5.2, -5, jaw * 0.8, -7.4);
			g.quadraticCurveTo(jaw * 1.9, -3.6, jaw * 0.1, -1.2);
			g.closePath();
			g.fill();
			g.restore();
		}
		oval(g, 0, 0.7, 3.1, 2.7);
		g.fill();
		g.restore();
	}
	private drawBubble(g: G): void {
		this.drops.draw(g);
		const r = this.bubble;
		if (r < 0.4) return;
		const { x, y } = this.bubbleAt;
		oval(g, x, y, r);
		g.fillStyle = this.dark ? "rgba(178,226,255,0.24)" : "rgba(140,205,240,0.3)";
		g.fill();
		g.strokeStyle = this.dark ? "rgba(214,241,255,0.85)" : "rgba(84,156,205,0.85)";
		g.lineWidth = 0.7;
		g.stroke();
		g.beginPath();
		g.arc(x, y, r * 0.62, Math.PI * 1.08, Math.PI * 1.45);
		g.strokeStyle = "#ffffff";
		g.lineWidth = 0.9;
		g.stroke();
	}
}
