/** The quiet snowman: two round balls, a lantern on one arm, the other one free for his hat and a bird. */
import { between, clamp, distance, easeOutBack, lerp, Spring, TAU } from "./kit";
import type { Point } from "./stage";
import { carrot, hat, scarfBand, scarfTail, snowball, WOOLS } from "./winter-art";
import { coal } from "./winter-face";

type G = CanvasRenderingContext2D;

export type Act = "tip" | "sneeze" | "catch" | "doze";
const SPAN: Record<Act, number> = { tip: 1.9, sneeze: 4.1, catch: 4, doze: 6.2 };

const BODY = 18.6;
const HEAD = 13.8;
const HAT = 12.4;
const FOOT = -2.2;
/** From the middle of his body to that of his head. */
const NECK = 24.6;
const SHOULDER = 15.4;
const REST_HAND = { x: 37, y: -33.5 };
/** How he holds his head and hat when nothing is going on. */
const TILT = -0.075;
const COCKED = 0.13;
const MOUTH = { x: 0, y: 0.47 };
/** Moments of an act, in seconds. */
const ACHOO = 0.95;
const STRAIGHTEN = { from: 2.15, to: 3.05 };
const GULP = 2.3;
const HAT_FLIES = 0.6;

const RED = WOOLS[0];

export class SubtleSnowman {
	/** The act he is in the middle of. */
	act: { kind: Act; t: number } | null = null;
	age = 0;
	hatSnow = 0.35;
	private squash = new Spring(0, 0, 150, 9);
	private lean = new Spring(0, 0, 50, 7);
	private nod = new Spring(TILT, TILT, 70, 10);
	private gaze = { x: new Spring(-0.45, -0.45, 60, 13), y: new Spring(0, 0, 60, 13) };
	private hand = { x: new Spring(REST_HAND.x, REST_HAND.x, 90, 13), y: new Spring(REST_HAND.y, REST_HAND.y, 90, 13) };
	private lift = new Spring(0, 0, 130, 13);
	private nose = new Spring(0, 0, 190, 12);
	private wander: Point = { x: -0.45, y: 0 };
	private wanderIn = 2.5;
	/** Never in the first seconds: with reduced motion they are all there is, ending in one picture. */
	private blinkIn = between(4.3, 6.5);
	private blink = 0;
	private head: Point = { x: 0, y: -45 };
	/** The hat while it is off his head. */
	private lost: { at: Point; held: Point | null; from: Point; t: number; turn: number } | null = null;
	private breath = 0;
	private flake: Point = { x: 0, y: 0 };

	get moving(): boolean {
		return !!this.lost || (!!this.act && this.act.kind !== "doze") || Math.abs(this.squash.v) > 0.3;
	}
	get hatOff(): boolean {
		return this.lost !== null;
	}

	/** The hand the lantern hangs on. */
	get holding(): Point {
		return { x: -33 + this.lean.x * 24, y: -36.4 + this.squash.x * 14 - this.breath * 0.4 };
	}
	/** Where a bird can sit. */
	get forearm(): Point {
		return { x: this.hand.x.x - 3.6, y: this.hand.y.x + 0.4 };
	}
	get hatTop(): Point {
		const { x, y, turn } = this.hatSpot();
		return { x: x + Math.sin(turn) * HAT * 1.2, y: y - Math.cos(turn) * HAT * 1.2 };
	}
	/** The hat's brim in the scene, worn or not. */
	get hatAt(): Point {
		return this.lost?.at ?? this.hatSpot();
	}

	private get turn(): number {
		return this.nod.x + this.lean.x * 0.7;
	}

	/** A point of his head, in head radii, as a place in the scene. */
	private onHead(px: number, py: number): Point {
		const c = Math.cos(this.turn);
		const s = Math.sin(this.turn);
		return { x: this.head.x + (px * c - py * s) * HEAD, y: this.head.y + (px * s + py * c) * HEAD };
	}

	private hatSpot(): Point & { turn: number } {
		const lift = Math.max(0, this.lift.x);
		return { ...this.onHead(0.08 + lift * 0.42, -0.72 - lift * 0.62), turn: this.turn + COCKED + lift * 0.62 };
	}

	private get nosePoint(): Point {
		return this.onHead(this.gaze.x.x * 0.3, 0.12 + this.gaze.y.x * 0.18);
	}

	part(p: Point): "hat" | "nose" | "body" | null {
		const h = this.hatAt;
		if (Math.abs(p.x - h.x) < 11 && p.y < h.y + 1.5 && p.y > h.y - HAT * 1.3) return "hat";
		if (distance(p, this.nosePoint) < 5.5) return "nose";
		if (distance(p, this.head) < HEAD || distance(p, this.middle) < BODY) return "body";
		return null;
	}

	private get middle(): Point {
		return { x: 0, y: FOOT - BODY * (1 - this.squash.x) };
	}

	play(kind: Act): void {
		if (this.lost) return;
		this.act = { kind, t: 0 };
		if (kind !== "tip") return;
		this.squash.v -= 0.9;
	}

	nudge(): void {
		this.squash.v += 0.55;
		if (this.act?.kind === "doze") this.act = null;
	}

	takeHat(p: Point): void {
		if (!this.lost) this.squash.v += 0.8;
		this.act = null;
		this.lost ??= { at: this.hatSpot(), held: p, from: p, t: 0, turn: COCKED };
		this.lost.held = p;
	}
	dropHat(): void {
		if (!this.lost) return;
		this.lost.held = null;
		this.lost.from = { ...this.lost.at };
		this.lost.t = 0;
	}

	/** Lets go of everything at once, for a stage that changed under him. */
	reset(): void {
		this.lost = null;
		this.act = null;
	}

	step(dt: number, t: number, watch: Point | null, puff: (at: Point, way: number) => void): void {
		this.age += dt;
		this.breath = Math.sin(t * 1.35);
		this.rest(t);
		this.look(dt, watch);
		this.perform(dt, puff);
		const { gaze, hand } = this;
		for (const s of [this.squash, this.lean, this.nod, this.lift, this.nose, gaze.x, gaze.y, hand.x, hand.y]) s.step(dt);
		this.squash.x = clamp(this.squash.x, -0.25, 0.25);
		const m = this.middle;
		const up = NECK * (1 - this.squash.x * 0.9) + this.breath * 0.35;
		this.head = { x: m.x + Math.sin(this.lean.x) * up - 0.6, y: m.y - Math.cos(this.lean.x) * up };
		this.followHat(dt);
	}

	/** What he returns to by himself: everything below only ever sets other targets for a while. */
	private rest(t: number): void {
		this.lean.target = 0.018 * Math.sin(t * 0.62) - 0.012;
		this.nod.target = TILT + 0.02 * Math.sin(t * 0.43 + 1);
		this.hand.x.target = REST_HAND.x;
		this.hand.y.target = REST_HAND.y - this.breath * 0.35;
		this.lift.target = 0;
		this.nose.target = 0;
		this.squash.target = 0;
	}

	private look(dt: number, watch: Point | null): void {
		this.blinkIn -= dt;
		if (this.blinkIn < 0) {
			this.blink = 1;
			this.blinkIn = Math.random() < 0.18 ? 0.25 : between(2.2, 6);
		}
		this.blink = Math.max(0, this.blink - dt * 6);
		const seen = this.lost?.at ?? watch;
		if (seen) {
			const dx = seen.x - this.head.x;
			const dy = seen.y - this.head.y;
			const d = Math.hypot(dx, dy) + 24;
			this.gaze.x.target = clamp((dx / d) * 1.1, -0.9, 0.9);
			this.gaze.y.target = clamp((dy / d) * 1.1, -0.9, 0.9);
			this.nod.target += this.gaze.x.target * 0.05;
			return;
		}
		this.wanderIn -= dt;
		if (this.wanderIn < 0) {
			this.wanderIn = between(3, 8);
			this.wander = { x: between(0.2, 0.7) * (Math.random() < 0.7 ? -1 : 1), y: between(-0.35, 0.2) };
		}
		this.gaze.x.target = this.wander.x;
		this.gaze.y.target = this.wander.y;
	}

	private perform(dt: number, puff: (at: Point, way: number) => void): void {
		const { act } = this;
		if (!act) return;
		const before = act.t;
		act.t += dt;
		const passes = (t: number) => before < t && act.t >= t;
		if (act.kind === "tip") this.tip(act.t);
		else if (act.kind === "sneeze") this.sneeze(act.t, passes, puff);
		else if (act.kind === "catch") this.catchFlake(act.t, passes);
		else this.doze(act.t, passes);
		if (act.t > SPAN[act.kind]) this.act = null;
	}

	private reachFor(p: Point): void {
		this.hand.x.target = p.x;
		this.hand.y.target = p.y;
	}

	private tip(t: number): void {
		const brim = this.hatSpot();
		if (t < 1.4) this.reachFor({ x: brim.x + Math.cos(brim.turn) * HAT * 1.02, y: brim.y + Math.sin(brim.turn) * HAT * 1.02 - 1 });
		if (t < 0.32 || t > 1.22) return;
		this.lift.target = 1;
		this.nod.target = TILT + 0.2;
		this.lean.target = 0.07;
		this.gaze.x.target = 0.05;
		this.gaze.y.target = 0.25;
	}

	private sneeze(t: number, passes: (t: number) => boolean, puff: (at: Point, way: number) => void): void {
		if (t < ACHOO) {
			const k = Math.min(1, t / 0.7);
			this.nod.target = TILT + 0.16 * k;
			this.squash.target = -0.055 * k;
			this.gaze.x.target = -0.45;
			this.gaze.y.target = -0.4 * k;
		}
		if (passes(ACHOO)) {
			this.nod.v -= 3.4;
			this.squash.v += 2.6;
			this.lift.v += 5.5;
			this.nose.v += 9;
			puff(this.onHead(-0.7, 0.35), -1);
		}
		// The carrot stays askew until he has noticed.
		if (t < ACHOO || t > STRAIGHTEN.to) return;
		this.nose.target = 0.62;
		this.gaze.x.target = -0.3;
		this.gaze.y.target = t > 1.5 ? 0.45 : 0;
		if (t < STRAIGHTEN.from) return;
		this.reachFor(this.onHead(0.52, 0.42));
		this.nod.target = TILT + 0.05;
		if (t > STRAIGHTEN.from + 0.45) this.nose.target = 0;
		if (passes(STRAIGHTEN.from + 0.45)) this.squash.v += 0.8;
	}

	private catchFlake(t: number, passes: (t: number) => boolean): void {
		const mouth = this.onHead(MOUTH.x + this.gaze.x.x * 0.3, MOUTH.y);
		const k = clamp(t / GULP, 0, 1);
		// Round the brim of his hat, and only then in to him.
		this.flake = { x: mouth.x - 31 * (1 - k ** 2.2) + Math.sin(k * 9) * 3 * (1 - k), y: lerp(-102, mouth.y, k ** 0.9) };
		if (t < GULP) {
			const dx = this.flake.x - this.head.x;
			const dy = this.flake.y - this.head.y;
			const d = Math.hypot(dx, dy) + 14;
			this.gaze.x.target = (dx / d) * 0.9;
			this.gaze.y.target = clamp(dy / d, -0.75, 0.3);
			this.nod.target = TILT + 0.1 * (1 - k);
			this.squash.target = -0.03 * k;
		}
		if (passes(GULP)) this.squash.v += 1.7;
		if (t > GULP) this.nod.target = TILT + Math.sin((t - GULP) * 9) * 0.04 * Math.max(0, 1 - (t - GULP) / 1.3);
	}

	private doze(t: number, passes: (t: number) => boolean): void {
		const deep = clamp((t - 0.6) / 3, 0, 1);
		if (t < 4.6) {
			this.nod.target = TILT - 0.17 * deep;
			this.squash.target = 0.045 * deep;
			this.gaze.y.target = 0.35 * deep;
		}
		// Woken by his own nodding.
		if (passes(4.6)) {
			this.squash.v -= 1.5;
			this.nod.v += 1.1;
			this.blink = 1;
		}
	}

	private followHat(dt: number): void {
		const { lost } = this;
		if (!lost) return;
		if (lost.held) {
			const x = lerp(lost.at.x, lost.held.x, Math.min(1, dt * 18));
			lost.turn = lerp(lost.turn, clamp((lost.held.x - lost.at.x) * 0.05, -0.5, 0.5), Math.min(1, dt * 9));
			lost.at = { x, y: lerp(lost.at.y, lost.held.y + HAT * 0.55, Math.min(1, dt * 18)) };
			return;
		}
		lost.t += dt / HAT_FLIES;
		const k = Math.min(1, lost.t);
		const home = this.hatSpot();
		lost.at = { x: lerp(lost.from.x, home.x, k), y: lerp(lost.from.y, home.y, k * k) - Math.sin(k * Math.PI) * 13 };
		lost.turn = lerp(lost.turn, home.turn, k * 0.3);
		if (k < 1) return;
		this.lost = null;
		this.lift.x = 0.22;
		this.squash.v += 1.9;
	}

	// ---- drawing ----

	private get arrived(): number {
		return easeOutBack((this.age - 0.35) / 0.45);
	}

	draw(g: G, dark: boolean, light: number): void {
		const up = this.arrived;
		if (up <= 0.02) return;
		g.save();
		g.scale(1, up);
		const q = this.squash.x;
		const m = this.middle;
		const wide = 1 + q * 0.8 + this.breath * 0.006;
		this.drawArm(g, { x: m.x - SHOULDER, y: m.y - 6.5 }, this.holding, 3.4);
		// In front of his face only when he sees to his nose or his hat.
		const reaching = this.hand.x.x < REST_HAND.x - 5;
		if (!reaching) this.drawFreeArm(g, m);
		snowball(g, { x: m.x, y: m.y, r: BODY, turn: 0.4 + this.lean.x, seed: 1 }, dark, wide, 1 - q, true);
		this.warmth(g, m, BODY, light * (dark ? 0.7 : 0.34));
		for (const y of [1.5, 9.2]) coal(g, m.x - 1.2 + this.lean.x * 5, m.y + y, 1.75);
		this.drawScarfTail(g, m);
		this.drawHead(g, dark, light, q);
		if (reaching) this.drawFreeArm(g, m);
		g.restore();
	}

	/** Lamplight from the left on something round. */
	private warmth(g: G, at: Point, r: number, strength: number): void {
		const warm = g.createRadialGradient(at.x - r * 1.1, at.y + r * 0.1, 1, at.x - r * 1.05, at.y + r * 0.1, r * 1.1);
		warm.addColorStop(0, `rgba(255,182,88,${(strength * 0.95).toFixed(3)})`);
		warm.addColorStop(1, "rgba(255,182,88,0)");
		g.fillStyle = warm;
		g.beginPath();
		g.arc(at.x, at.y, r * 0.99, 0, TAU);
		g.fill();
	}

	private drawScarfTail(g: G, m: Point): void {
		// The dark his head throws on his chest, before the scarf covers most of it.
		g.fillStyle = "rgba(70,98,152,0.28)";
		g.beginPath();
		g.ellipse(this.head.x + 1, m.y - BODY * 0.72, 12.4, 5.2, 0, 0, TAU);
		g.fill();
		g.save();
		g.translate(this.head.x + 7.4, this.head.y + HEAD * 0.93);
		g.scale(HEAD * 0.95, HEAD * 0.95);
		g.rotate(-0.2 - this.lean.v * 0.05);
		scarfTail(g, RED, 0.14 + 0.07 * Math.sin(this.age * 1.15) - this.squash.v * 0.05, 1.25);
		g.restore();
	}

	private drawHead(g: G, dark: boolean, light: number, q: number): void {
		const { head, turn } = this;
		snowball(g, { ...head, r: HEAD, turn, seed: 2 }, dark, 1 + q * 0.5, 1 - q * 0.6, true);
		this.warmth(g, head, HEAD, light * (dark ? 0.5 : 0.2));
		g.save();
		g.translate(head.x, head.y);
		g.rotate(turn);
		g.scale(HEAD, HEAD);
		if (this.lost || this.lift.x > 0.3) drawTuft(g);
		this.drawFace(g);
		g.translate(0, 0.83);
		g.scale(0.98, 0.98);
		scarfBand(g, RED);
		g.restore();
		this.drawHat(g, dark);
		if (this.act?.kind === "catch" && this.act.t < GULP) this.drawFlake(g, this.act.t, dark);
	}

	private drawHat(g: G, dark: boolean): void {
		const dropped = clamp((this.age - 0.8) / 0.3, 0, 1);
		if (dropped <= 0) return;
		const { lost } = this;
		const spot = this.hatSpot();
		const at = lost?.at ?? spot;
		g.save();
		g.globalAlpha *= dropped;
		g.translate(at.x, at.y - (1 - dropped) ** 2 * 26);
		g.rotate(lost?.turn ?? spot.turn);
		g.scale(HAT, HAT);
		hat(g, "top", RED, 0, 0);
		drawCap(g, this.hatSnow, dark);
		g.restore();
	}

	private drawFlake(g: G, t: number, dark: boolean): void {
		g.save();
		g.strokeStyle = dark ? "#ffffff" : "#7ba3d6";
		g.globalAlpha *= Math.min(1, t * 2.4);
		crystal(g, this.flake.x, this.flake.y, 2.7, t * 1.3);
		g.restore();
	}

	private drawFreeArm(g: G, m: Point): void {
		this.drawArm(g, { x: m.x + SHOULDER, y: m.y - 6.5 }, { x: this.hand.x.x, y: this.hand.y.x }, 4.2);
	}

	private drawArm(g: G, from: Point, to: Point, sag: number): void {
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const d = Math.hypot(dx, dy) || 1;
		const ux = dx / d;
		const uy = dy / d;
		const way = Math.sign(dx) || 1;
		// Across the arm, always towards the ground, where the elbow is.
		const nx = -uy * way;
		const ny = ux * way;
		g.lineCap = "round";
		g.lineJoin = "round";
		for (const [color, width, shift] of [
			["#6a4836", 2.5, 0],
			["#b0855f", 0.8, -0.5],
		] as const) {
			g.strokeStyle = color;
			g.lineWidth = width;
			g.beginPath();
			g.moveTo(from.x - ux * 3, from.y - uy * 3 + shift);
			g.quadraticCurveTo(from.x + dx * 0.5 + nx * sag, from.y + dy * 0.5 + ny * sag + shift, to.x, to.y + shift);
			g.lineTo(to.x + ux * 3.4 - nx * 1.9, to.y + uy * 3.4 - ny * 1.9 + shift);
			g.moveTo(to.x, to.y + shift);
			g.lineTo(to.x + ux * 3.4 + nx * 2, to.y + uy * 3.4 + ny * 2 + shift);
			g.stroke();
		}
	}

	// The face is drawn in head radii around the middle of the head.
	private drawFace(g: G): void {
		const { act } = this;
		const t = act?.t ?? 0;
		const happy = (act?.kind === "tip" && t > 0.35) || (act?.kind === "catch" && t > GULP) || (act?.kind === "sneeze" && t > STRAIGHTEN.to - 0.2);
		const asleep = act?.kind === "doze" ? clamp((t - 0.3) * 1.2, 0, 1) * (t < 4.6 ? 1 : 0) : 0;
		const squeezed = act?.kind === "sneeze" && t > 0.4 && t < ACHOO + 0.35;
		g.save();
		g.translate(this.gaze.x.x * 0.3, this.gaze.y.x * 0.18);
		g.fillStyle = `rgba(245,112,112,${happy ? 0.5 : 0.34})`;
		g.beginPath();
		for (const side of [-1, 1]) g.ellipse(side * 0.55, 0.2, 0.18, 0.125, 0, 0, TAU);
		g.fill();
		for (const side of [-1, 1]) this.drawEye(g, side, happy, squeezed, asleep);
		this.drawMouth(g, happy);
		const out = clamp(this.gaze.x.x * 1.05 + (this.gaze.x.x < 0 ? -0.24 : 0.24), -0.95, 0.95);
		g.translate(0, 0.12);
		g.rotate(Math.atan2(this.gaze.y.x * 0.3 + 0.07, out) - this.nose.x);
		if (out < 0) g.scale(1, -1);
		g.scale(1.12, 1.12);
		carrot(g, 0.36 + Math.abs(out) * 0.85);
		g.restore();
	}

	private drawEye(g: G, side: number, happy: boolean, squeezed: boolean, asleep: number): void {
		const x = side * 0.36;
		const y = -0.2;
		const shut = Math.max(asleep, Math.sin(Math.min(1, this.blink) * Math.PI));
		if (!happy && !squeezed && shut < 0.75) {
			g.save();
			g.translate(x + this.gaze.x.x * 0.05, y + this.gaze.y.x * 0.05);
			g.scale(0.92, 1.12 * (1 - shut * 0.9));
			coal(g, 0, 0, 0.145);
			g.restore();
			return;
		}
		g.strokeStyle = "#20242f";
		g.lineWidth = 0.095;
		g.lineCap = "round";
		g.beginPath();
		const bend = happy ? -0.2 : squeezed ? 0 : 0.13;
		g.moveTo(x - 0.15, y + (happy ? 0.07 : 0));
		g.quadraticCurveTo(x, y + bend, x + 0.15, y + (happy ? 0.07 : squeezed ? 0.05 : 0));
		g.stroke();
	}

	private drawMouth(g: G, happy: boolean): void {
		const { act } = this;
		const t = act?.t ?? 0;
		const waiting = act?.kind === "catch" && t > 0.7 && t < GULP;
		const inhaling = act?.kind === "sneeze" && t < ACHOO;
		if (waiting || inhaling || (act?.kind === "tip" && happy)) {
			const wide = waiting ? 0.2 : inhaling ? 0.1 : 0.2;
			const tall = waiting ? 0.05 + 0.13 * clamp((t - 0.7) * 1.4, 0, 1) : inhaling ? 0.09 : 0.14;
			g.fillStyle = "#4a2632";
			g.beginPath();
			g.ellipse(0, MOUTH.y + 0.02, wide, tall, 0, 0, TAU);
			g.fill();
			g.fillStyle = "#ee8088";
			g.beginPath();
			g.ellipse(0, MOUTH.y + 0.02 + tall * 0.5, wide * 0.6, tall * 0.4, 0, 0, TAU);
			g.fill();
			return;
		}
		const chewing = act?.kind === "catch" && t > GULP ? Math.sin((t - GULP) * 15) * Math.max(0, 1.2 - (t - GULP)) * 0.05 : 0;
		const wide = act?.kind === "sneeze" && t < STRAIGHTEN.to ? 0.13 : 0.27;
		const deep = act?.kind === "sneeze" && t < STRAIGHTEN.to ? 0 : 0.2;
		g.strokeStyle = "#20242f";
		g.lineWidth = 0.085;
		g.lineCap = "round";
		g.beginPath();
		g.moveTo(-wide, MOUTH.y - 0.06);
		g.quadraticCurveTo(chewing * 2, MOUTH.y - 0.06 + deep + chewing, wide, MOUTH.y - 0.06);
		g.stroke();
	}
}

/** Snow on the crown of his hat, in the hat's own units; outlined where the page is as white as it is. */
function drawCap(g: G, snow: number, dark: boolean): void {
	g.fillStyle = "#ffffff";
	g.beginPath();
	g.moveTo(-0.74, -1.13);
	g.bezierCurveTo(-0.8, -1.3 - 0.36 * snow, 0.8, -1.28 - 0.36 * snow, 0.75, -1.12);
	g.bezierCurveTo(0.6, -0.98, 0.42, -0.97, 0.26, -1.08);
	g.bezierCurveTo(0.1, -1.0, -0.14, -0.9, -0.3, -1.06);
	g.bezierCurveTo(-0.46, -1.0, -0.62, -0.98, -0.74, -1.13);
	g.fill();
	if (dark) return;
	g.strokeStyle = "rgba(122,154,198,0.8)";
	g.lineWidth = 0.05;
	g.stroke();
}

/** What he keeps under his hat. */
function drawTuft(g: G): void {
	g.strokeStyle = "#6a4836";
	g.lineWidth = 0.09;
	g.lineCap = "round";
	g.beginPath();
	g.moveTo(0.02, -0.92);
	g.quadraticCurveTo(-0.02, -1.15, -0.16, -1.24);
	g.moveTo(0.02, -0.92);
	g.quadraticCurveTo(0.06, -1.2, 0.2, -1.3);
	g.stroke();
	g.fillStyle = "#4f9d7c";
	g.beginPath();
	g.ellipse(0.29, -1.35, 0.13, 0.07, -0.5, 0, TAU);
	g.fill();
}

/** A snowflake big enough to be seen as one. */
export function crystal(g: G, x: number, y: number, r: number, turn: number): void {
	g.lineWidth = r * 0.24;
	g.lineCap = "round";
	g.beginPath();
	for (let i = 0; i < 6; i++) {
		const a = turn + (i * TAU) / 6;
		const c = Math.cos(a) * r;
		const s = Math.sin(a) * r;
		g.moveTo(x, y);
		g.lineTo(x + c, y + s);
		for (const side of [-0.5, 0.5]) {
			g.moveTo(x + c * 0.58, y + s * 0.58);
			g.lineTo(x + c * 0.58 + Math.cos(a + side * 2) * r * 0.32, y + s * 0.58 + Math.sin(a + side * 2) * r * 0.32);
		}
	}
	g.stroke();
}
