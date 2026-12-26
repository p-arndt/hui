/** The visitor: a butterfly that fades in, sits on a bloom for a while, and is gone again. */
import { Spring, TAU, between, clamp, pick } from "./kit";
import { dressFor, paintWing, wingFill } from "./spring-bugs";
import type { Point } from "./stage";

const SIZE = 0.82;
const COMES_S = 2.3;
const SPIRAL_S = 2.1;
const FADE_S = 0.6;
/** Pink and blue ones: they show against every bloom they sit on. */
const VISITORS = [2, 1];

/** What it needs to know about a bloom. */
export interface Seat {
	readonly perch: Point;
	readonly inviting: boolean;
	push(v: number): void;
}

type Mode = "away" | "coming" | "sitting" | "spiral" | "leaving";

export class Visitor {
	private mode: Mode = "away";
	private clock = 0;
	private stay = 0;
	private from: Point = { x: 0, y: 0 };
	private at: Point = { x: 0, y: 0 };
	private seat: Seat | null = null;
	private fold = new Spring(1, 1, 45, 9);
	private phase = 0;
	private fill: CanvasGradient | null = null;
	private dress = dressFor(VISITORS[0]);

	constructor(
		private seats: readonly Seat[],
		/** The first visit starts after this many seconds. */
		private pause: number,
	) {}

	get busy(): boolean {
		return this.mode === "spiral" || this.mode === "coming";
	}
	get here(): boolean {
		return this.mode !== "away";
	}
	hit(p: Point): boolean {
		return this.mode === "sitting" && Math.hypot(p.x - this.at.x, p.y - this.at.y + 6) < 10;
	}
	greet(): void {
		this.fold.v -= 5;
	}
	/** Up in a spiral and down to the same bloom. */
	press(): void {
		if (this.mode !== "sitting") return;
		this.mode = "spiral";
		this.clock = 0;
		this.from = { ...this.at };
		this.seat?.push(0.5);
	}
	/** The seat has gone from under it. */
	private leave(): void {
		this.mode = "leaving";
		this.clock = 0;
		this.from = { ...this.at };
	}

	/** left is how far to that side it may go. */
	step(dt: number, left: number): void {
		this.clock += dt;
		this.fold.step(dt);
		if (this.mode === "away") {
			this.pause -= dt;
			if (this.pause < 0) this.come(left);
			return;
		}
		if (this.mode === "sitting") {
			// Mostly shut, opening slowly now and then: that is how a resting one breathes.
			this.fold.target = 0.12 + 0.62 * Math.max(0, Math.sin(this.clock * 0.9)) ** 3;
			this.stay -= dt;
			if (this.seat) this.at = { ...this.seat.perch };
			if (this.stay < 0 || !this.seat?.inviting) this.leave();
			return;
		}
		this.phase += dt * (this.mode === "spiral" ? 25 : 19);
		this.fold.target = 0.5 + 0.5 * Math.sin(this.phase);
		this.fold.x += (this.fold.target - this.fold.x) * 0.6;
		if (this.mode === "leaving") this.fly(clamp(this.clock / COMES_S, 0, 1), { x: Math.max(left, this.from.x - 62), y: this.from.y - 34 });
		else if (this.mode === "coming") this.fly(clamp(this.clock / COMES_S, 0, 1), this.seat?.perch ?? this.from);
		else this.spiral(clamp(this.clock / SPIRAL_S, 0, 1));
	}
	private come(left: number): void {
		const free = this.seats.filter((s) => s.inviting);
		if (!free.length) {
			this.pause = 3;
			return;
		}
		this.seat = free[Math.floor(Math.random() * free.length)];
		this.dress = dressFor(pick(VISITORS));
		this.fill = null;
		this.mode = "coming";
		this.clock = 0;
		this.stay = between(9, 16);
		this.from = { x: Math.max(left, this.seat.perch.x - 70), y: -between(72, 88) };
		this.at = { ...this.from };
	}
	/** A dipping flight, wide in the middle and exact at both ends. */
	private fly(k: number, to: Point): void {
		const ease = k * k * (3 - 2 * k);
		const loose = Math.sin(k * Math.PI);
		this.at.x = this.from.x + (to.x - this.from.x) * ease + Math.sin(k * 11) * 5 * loose;
		this.at.y = this.from.y + (to.y - this.from.y) * ease - Math.sin(k * 8.5) * 7 * loose + Math.sin(this.phase) * 0.9 * loose;
		if (k < 1) return;
		if (this.mode === "leaving") {
			this.mode = "away";
			this.pause = between(24, 55);
			this.seat = null;
		} else this.settle();
	}
	private spiral(k: number): void {
		const to = this.seat?.perch ?? this.from;
		const high = Math.sin(k * Math.PI) ** 0.8;
		const round = k * TAU * 3;
		// Its axis leans inwards: the tulip stands close to the edge of the canvas.
		this.at.x = to.x + (Math.sin(round) * 10 - 6) * high;
		this.at.y = to.y - 34 * high - Math.cos(round) * 3 * high;
		if (k >= 1) this.settle();
	}
	private settle(): void {
		this.mode = "sitting";
		this.clock = 0;
		this.stay = Math.max(this.stay, 5);
		this.seat?.push(0.35);
	}

	draw(g: CanvasRenderingContext2D): void {
		if (this.mode === "away") return;
		const { dress, clock } = this;
		const alpha = this.mode === "coming" ? clock / FADE_S : this.mode === "leaving" ? (COMES_S - clock) / FADE_S : 1;
		this.fill ??= wingFill(g, dress);
		const flying = this.mode !== "sitting";
		const open = clamp(this.fold.x, 0, 1);
		g.save();
		g.globalAlpha *= clamp(alpha, 0, 1);
		g.translate(this.at.x, this.at.y - 1.6);
		g.scale(SIZE, SIZE);
		g.rotate(flying ? 0.35 : 0.12);
		// Seen from the side: both pairs stand up over the body, and tip away from each other to open.
		this.wings(g, open, -0.2 - open * 0.34, 0.92);
		g.strokeStyle = "#4b3640";
		g.lineCap = "round";
		g.lineWidth = 1.7;
		g.beginPath();
		g.moveTo(-3.6, -0.6);
		g.lineTo(3.8, 0.9);
		g.stroke();
		g.lineWidth = 0.5;
		g.beginPath();
		g.moveTo(-4, -1);
		g.quadraticCurveTo(-6, -2.6, -7.6, -5);
		g.moveTo(-4, -1);
		g.quadraticCurveTo(-6.8, -1.8, -9, -3.2);
		g.stroke();
		this.wings(g, open, 0.06 + open * 0.2, 1);
		g.restore();
	}
	private wings(g: CanvasRenderingContext2D, open: number, lean: number, size: number): void {
		g.save();
		g.translate(0, -0.4);
		g.rotate(-Math.PI / 2 + lean);
		g.scale(size * (1 - open * 0.55), size);
		paintWing(g, this.dress, this.fill ?? this.dress.outer);
		g.restore();
	}
}
