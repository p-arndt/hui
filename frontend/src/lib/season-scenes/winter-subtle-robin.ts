/** The robin that keeps the snowman company: it comes, sits, puffs itself up, sings and goes again. */
import { between, clamp, lerp, Spring, TAU } from "./kit";
import type { Point } from "./stage";

type G = CanvasRenderingContext2D;

export type Perch = "arm" | "hat" | "pine";

/** Where it comes from and goes to; it has faded out long before it gets there. */
const AWAY: Point = { x: -62, y: -112 };
const CHIRP = 1.5;
const FLUFF = 1.3;

interface Flight {
	from: Point;
	/** Null when it leaves. */
	to: Perch | null;
	t: number;
	span: number;
	/** How high over the straight line it goes, and how far to the right of it. */
	high: number;
	aside?: number;
	appears: boolean;
}

export class SubtleRobin {
	private at: Point = { ...AWAY };
	private on: Perch | null = null;
	private flight: Flight | null = null;
	private way = -1;
	private flap = 0;
	private act: { kind: "chirp" | "fluff"; t: number } | null = null;
	private actIn = between(4, 8);
	private hop = new Spring(0, 0, 210, 12);
	private puffed = new Spring(0, 0, 130, 9);
	private cock = new Spring(0, 0, 160, 13);
	private notes: { x: number; y: number; t: number; double: boolean }[] = [];
	private blinkIn = 2;
	/** Seconds until it comes, when away, or leaves, when here. */
	private left = between(22, 45);

	get perch(): Perch | null {
		return this.flight ? null : this.on;
	}
	get here(): boolean {
		return this.on !== null || this.flight !== null;
	}
	get moving(): boolean {
		return !!this.flight || !!this.act || this.notes.length > 0 || Math.abs(this.hop.v) > 4;
	}
	get eyes(): Point {
		return { x: this.at.x, y: this.at.y - 9 };
	}

	contains(p: Point): boolean {
		return this.on !== null && !this.flight && Math.hypot(p.x - this.at.x, p.y - this.at.y + 7.5) < 9.5;
	}

	arrive(perch: Perch, span = 1.5): void {
		if (this.here) return;
		this.left = between(24, 50);
		this.flight = { from: { ...AWAY }, to: perch, t: 0, span, high: 6, appears: true };
	}

	flit(perch: Perch): void {
		if (!this.on || this.flight) return;
		this.act = null;
		this.flight = { from: { ...this.at }, to: perch, t: 0, span: 0.85, high: 15, appears: false };
	}

	/** Shaken off its seat: it flutters above it until things are quiet again. */
	flutter(span: number): void {
		if (!this.on || this.flight) return;
		this.act = null;
		const beside = this.on === "arm";
		this.flight = { from: { ...this.at }, to: this.on, t: 0, span, high: beside ? 9 : 24, aside: beside ? 12 : 0, appears: false };
	}

	leave(): void {
		if (!this.on || this.flight) return;
		this.act = null;
		this.flight = { from: { ...this.at }, to: null, t: 0, span: 1.7, high: 4, appears: false };
	}

	nudge(): void {
		this.cock.v += 5;
		this.puffed.v += 2.4;
	}

	/** Hops and sings two notes. */
	chirp(): void {
		if (this.flight || !this.on) return;
		this.act = { kind: "chirp", t: 0 };
		this.hop.v = 74;
	}

	fluff(): void {
		if (!this.flight && this.on && !this.act) this.act = { kind: "fluff", t: 0 };
	}

	step(dt: number, spot: (perch: Perch) => Point, watch: Point | null): void {
		for (const s of [this.hop, this.puffed, this.cock]) s.step(dt);
		for (const n of this.notes) n.t += dt / 1.5;
		if (this.notes.some((n) => n.t >= 1)) this.notes = this.notes.filter((n) => n.t < 1);
		this.left -= dt;
		if (!this.here) return;
		if (this.flight) return this.fly(dt, this.flight, spot);
		this.at = { ...spot(this.on!) };
		this.blinkIn -= dt;
		if (this.blinkIn < 0) this.blinkIn = between(1.6, 5);
		if (watch && Math.abs(watch.x - this.at.x) > 14) this.way = Math.sign(watch.x - this.at.x);
		// On his arm it faces him rather than sticking its tail in his face.
		else if (this.on === "arm") this.way = -1;
		this.perform(dt);
		if (this.act) return;
		this.actIn -= dt;
		if (this.actIn > 0) return;
		this.actIn = between(5, 13);
		if (Math.random() < 0.4) this.fluff();
		else if (Math.random() < 0.5 && !watch && this.on !== "arm") this.way *= -1;
		else this.cock.v += between(4, 6) * (Math.random() < 0.5 ? -1 : 1);
	}

	/** Has it been here long enough? */
	get restless(): boolean {
		return this.left <= 0;
	}
	/** Away: how long until it is back. */
	stayAway(seconds: number): void {
		this.left = seconds;
	}

	private perform(dt: number): void {
		const { act } = this;
		if (!act) return;
		const before = act.t;
		act.t += dt;
		const passes = (t: number) => before < t && act.t >= t;
		if (act.kind === "fluff") {
			this.puffed.target = act.t < FLUFF * 0.75 ? 1 : 0;
			this.cock.target = act.t < FLUFF * 0.75 ? Math.sin(act.t * 34) * 0.22 : 0;
			if (act.t > FLUFF) this.act = null;
			return;
		}
		if (passes(0.12) || passes(0.62)) this.notes.push({ x: this.at.x + this.way * 9, y: this.at.y - 15, t: 0, double: act.t > 0.5 });
		if (passes(0.6)) this.hop.v = 58;
		this.puffed.target = act.t < 1.1 ? 0.45 : 0;
		if (act.t > CHIRP) this.act = null;
	}

	private fly(dt: number, f: Flight, spot: (perch: Perch) => Point): void {
		this.flap += dt * 30;
		f.t += dt / f.span;
		const k = clamp(f.t, 0, 1);
		// Quick off the seat and slow onto it.
		const e = f.appears ? 1 - (1 - k) ** 1.9 : f.to ? k * k * (3 - 2 * k) : k ** 1.7;
		const goal = f.to ? spot(f.to) : AWAY;
		const x = lerp(f.from.x, goal.x, e) + Math.sin(k * Math.PI) ** 0.6 * (f.aside ?? 0);
		const y = lerp(f.from.y, goal.y, e) - Math.sin(k * Math.PI) * f.high + Math.sin(this.flap * 0.33) * 1.4 * Math.sin(k * Math.PI);
		if (!f.aside && Math.abs(x - this.at.x) > 0.12) this.way = Math.sign(x - this.at.x);
		this.at = { x, y };
		if (k < 1) return;
		this.flight = null;
		this.on = f.to;
		if (!f.to) return;
		this.hop.v = 26;
		if (f.appears) this.actIn = 0.5;
	}

	private get alpha(): number {
		const f = this.flight;
		if (!f) return this.on ? 1 : 0;
		if (f.appears) return clamp((f.t - 0.15) * 3.2, 0, 1);
		return f.to ? 1 : clamp((0.72 - f.t) * 3, 0, 1);
	}

	draw(g: G, dark: boolean): void {
		const { alpha } = this;
		if (alpha > 0) {
			g.save();
			g.globalAlpha = alpha;
			g.translate(this.at.x, this.at.y - Math.max(0, this.hop.x));
			g.scale(this.way, 1);
			this.drawBird(g);
			g.restore();
		}
		for (const n of this.notes) drawNote(g, n, dark);
	}

	private drawBird(g: G): void {
		const flying = !!this.flight;
		const p = clamp(this.puffed.x, -0.2, 1.3);
		if (flying) g.rotate(-0.16);
		else {
			g.strokeStyle = "#8a5a3c";
			g.lineWidth = 0.95;
			g.lineCap = "round";
			g.beginPath();
			g.moveTo(-0.7, -2.4);
			g.lineTo(-0.4, 0.2);
			g.moveTo(1.7, -2.4);
			g.lineTo(2, 0.2);
			g.stroke();
		}
		if (flying) this.drawWing(g, -1);
		g.fillStyle = "#74533e";
		g.beginPath();
		g.moveTo(-3.6, -7);
		g.lineTo(-11.6, -6.6 + (flying ? 0 : 1.2));
		g.quadraticCurveTo(-12, -4.8, -10.9, -4.2 + (flying ? 0 : 1.2));
		g.lineTo(-3, -3.4);
		g.fill();
		g.save();
		// Puffed up it turns into a ball, from its feet upwards.
		g.scale(1 + p * 0.2, 1 + p * 0.13);
		const back = g.createLinearGradient(-5, -14, 3, -2);
		back.addColorStop(0, "#b08a6b");
		back.addColorStop(1, "#7d5b45");
		g.fillStyle = back;
		g.beginPath();
		g.ellipse(0, -6.7, 6.4, 5.4, -0.18, 0, TAU);
		g.fill();
		g.fillStyle = "#fbf3e8";
		g.beginPath();
		g.ellipse(1.7, -4.7, 4.5, 3.4, -0.2, 0, TAU);
		g.fill();
		this.drawHead(g, back);
		if (!flying) {
			g.fillStyle = "#6b4c39";
			g.beginPath();
			g.moveTo(0.6, -9.2);
			g.bezierCurveTo(1.6, -4.4, -3.4, -2.9, -7.8, -4);
			g.bezierCurveTo(-6.6, -7.6, -3.6, -10.2, 0.6, -9.2);
			g.fill();
			g.strokeStyle = "#a27f63";
			g.lineWidth = 0.6;
			g.beginPath();
			g.moveTo(-0.6, -6);
			g.quadraticCurveTo(-3, -4.5, -6, -4.6);
			g.stroke();
		}
		g.restore();
		if (flying) this.drawWing(g, 1);
	}

	private drawHead(g: G, back: CanvasGradient): void {
		g.fillStyle = "#ef6f38";
		g.beginPath();
		g.ellipse(4.1, -8, 3.5, 4.7, -0.32, 0, TAU);
		g.fill();
		g.save();
		g.translate(2.6, -11.3);
		g.rotate(this.cock.x * 0.35);
		g.fillStyle = back;
		g.beginPath();
		g.arc(0, 0, 4.6, 0, TAU);
		g.fill();
		g.fillStyle = "#f47c43";
		g.beginPath();
		g.ellipse(2.1, 1.1, 2.9, 3, -0.2, 0, TAU);
		g.fill();
		const singing = this.act?.kind === "chirp" && Math.sin(this.act.t * 23) > -0.2 && this.act.t < 1.1;
		const gape = singing ? 1 : 0;
		g.fillStyle = "#5b4a45";
		g.beginPath();
		g.moveTo(4.3, -1 - gape * 0.5);
		g.lineTo(7.4, 0.1 - gape * 1.4);
		g.lineTo(4.4, 0.6);
		g.moveTo(4.3, 0.3);
		g.lineTo(6.9, 0.5 + gape * 1.3);
		g.lineTo(4.1, 1.5 + gape * 0.4);
		g.fill();
		const open = this.blinkIn < 0.13 || this.act?.kind === "fluff" ? 0.18 : 1;
		g.fillStyle = "#201c26";
		g.beginPath();
		g.ellipse(1.9, -0.9, 1.05, 1.1 * open, 0, 0, TAU);
		g.fill();
		if (open === 1) {
			g.fillStyle = "#ffffff";
			g.beginPath();
			g.arc(1.55, -1.3, 0.38, 0, TAU);
			g.fill();
		}
		g.restore();
	}

	private drawWing(g: G, side: number): void {
		g.save();
		g.translate(-0.6 - side * 0.5, -8.2);
		g.scale(1, Math.sin(this.flap + (side < 0 ? 0.3 : 0)));
		g.fillStyle = side < 0 ? "#8a664d" : "#6b4c39";
		g.beginPath();
		g.moveTo(3, 0.6);
		g.bezierCurveTo(1.6, -7, -3, -11, -8, -10.4);
		g.bezierCurveTo(-7, -5, -5.4, -1.4, -3.2, 1);
		g.fill();
		g.restore();
	}
}

function drawNote(g: G, n: { x: number; y: number; t: number; double: boolean }, dark: boolean): void {
	g.save();
	g.globalAlpha = Math.min(1, n.t * 8) * (1 - n.t) ** 0.8;
	g.translate(n.x + Math.sin(n.t * 7 + (n.double ? 2 : 0)) * 2.4 + (n.double ? 3 : 0), n.y - n.t * 17);
	g.rotate(-0.12 + Math.sin(n.t * 7) * 0.16);
	g.fillStyle = g.strokeStyle = dark ? "#ffd38a" : "#cf6a35";
	g.lineWidth = 0.9;
	g.beginPath();
	g.ellipse(0, 0, 1.7, 1.25, -0.35, 0, TAU);
	if (n.double) g.ellipse(5, -0.8, 1.7, 1.25, -0.35, 0, TAU);
	g.fill();
	g.beginPath();
	g.moveTo(1.4, -0.3);
	g.lineTo(1.4, -6.4);
	if (n.double) {
		g.lineTo(6.4, -7.2);
		g.lineTo(6.4, -1.1);
	} else g.quadraticCurveTo(2.2, -4.6, 4, -4);
	g.stroke();
	g.restore();
}
