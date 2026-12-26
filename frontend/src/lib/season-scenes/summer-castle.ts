/** Sandcastles: each one is different, grows while the sand is pressed and melts when a wave gets it. */
import { Spring, between, clamp, lerp, pick } from "./kit";
import type { Drag, Point } from "./stage";
import { line, tone, type G } from "./summer-art";
import { drawCastlePart, type CastlePart } from "./summer-figures";
import { LEVEL } from "./summer-shore";
import { tug, type Thing, type Toy, type World } from "./summer-world";

interface Part extends CastlePart {
	grow: Spring;
}

const FLAGS = ["#f2553d", "#ffb52e", "#34a4d8", "#ef5da8", "#46b978"];
const SECONDS_PER_PART = 0.24;

/** A random plan, in the order in which the parts rise. */
function plan(): Omit<Part, "grow" | "melt">[] {
	const keep = { w: between(14, 18), h: between(19, 25) };
	const side = pick([-1, 1]);
	const near = keep.w / 2 + between(5, 7);
	const far = near + between(9, 11);
	const second = Math.random() < 0.75;
	const parts: Omit<Part, "grow" | "melt">[] = [
		{ kind: "tower", x: 0, w: keep.w, h: keep.h, base: 0 },
		{ kind: "wall", x: side * near, w: 17, h: between(9, 12), base: 0 },
		{ kind: pick(["tower", "spire"]), x: side * far, w: between(9, 11), h: between(14, 19), base: 0 },
		{ kind: "wall", x: -side * near, w: 15, h: between(7, 10), base: 0 },
	];
	if (second) parts.push({ kind: pick(["tower", "spire"]), x: -side * (far - 1), w: between(8, 10), h: between(10, 15), base: 0 });
	parts.push({ kind: pick(["spire", "tower", "spire"]), x: between(-2, 2), w: keep.w * 0.55, h: between(8, 11), base: keep.h - 0.5 });
	parts.push({ kind: "gate", x: between(-3, 3), w: between(13, 16), h: between(8.5, 10.5), base: 0 });
	return parts;
}

export class Castle implements Toy {
	readonly cursor = "pointer";
	readonly parts: Part[] = [];
	private readonly todo = plan();
	private readonly seed = Math.random() * 100;
	private readonly flagColor = pick(FLAGS);
	private flag = new Spring(0, 0, 130, 8);
	private sway = new Spring(0, 0, 170, 7);
	private next = 0;
	private y: number;

	constructor(
		readonly world: World,
		public x: number,
	) {
		this.y = world.groundY(x);
	}

	get complete(): boolean {
		return this.todo.length === 0;
	}
	get half(): number {
		return this.parts.reduce((m, p) => Math.max(m, Math.abs(p.x) + p.w / 2), 0);
	}
	/** Average melt of what was built. */
	get worn(): number {
		return this.parts.length ? this.parts.reduce((s, p) => s + p.melt, 0) / this.parts.length : 0;
	}
	get gone(): boolean {
		return this.parts.length > 0 && this.worn > 0.96;
	}

	/** Goes on building while the hand rests on the sand. */
	build(dt: number): void {
		this.next -= dt;
		if (this.next > 0) return;
		const part = this.todo.shift();
		if (!part) {
			this.next = 0.8;
			this.sway.v += between(-0.8, 0.8);
			return;
		}
		this.next = SECONDS_PER_PART;
		this.parts.push({ ...part, grow: new Spring(0, 1, 150, 11), melt: 0 });
		this.world.dust(this.x + part.x, this.y - part.base, 6, 90);
		if (this.parts.length === 3 || this.complete) this.flag.target = 1;
		if (this.complete) this.celebrate();
	}
	private celebrate(): void {
		const { world: w } = this;
		w.sparks.burst(this.x, this.y - 34, 10, 90, () => ({ size: between(0.6, 1.2), color: pick(["#ffe08a", "#ffffff", "#ffc2dd"]), life: between(0.5, 1) }));
	}

	step(dt: number): void {
		const { world: w } = this;
		this.y = lerp(this.y, w.groundY(this.x), Math.min(1, 14 * dt));
		this.flag.step(dt);
		this.sway.step(dt);
		for (const p of this.parts) {
			p.grow.step(dt);
			const x = this.x + p.x;
			const depth = w.shore.water(x);
			const drop = w.shore.ground(this.x) - w.shore.ground(x);
			// Undermined by digging, or licked by the sea.
			const loss = (depth > 0.8 ? 0.1 + depth * 0.05 + Math.abs(w.shore.flowAt(x)) * 0.012 : 0) + (Math.abs(drop) > 9 ? 0.9 : 0);
			if (!loss || p.melt >= 1) continue;
			this.wear(p, loss * dt);
		}
	}
	private wear(p: Part, amount: number): void {
		const before = p.melt;
		p.melt = Math.min(1, p.melt + amount);
		const lost = (p.melt - before) * p.w * p.h;
		this.world.shore.heap(this.x + p.x, lost * 0.32, 9);
		if (Math.random() < lost * 0.5) this.world.dust(this.x + p.x, this.y - p.base - p.h * (1 - p.melt), 1, 30);
		// What stood on the keep comes down with it.
		if (p === this.parts[0]) for (const q of this.parts) if (q.base > 0) q.base = Math.max(0, p.h * (1 - p.melt * 0.8) - 0.5);
	}
	/** Something ran into it at x with this speed. */
	strike(x: number, speed: number, height = 0): void {
		const power = clamp(speed / 900, 0, 1);
		for (const p of this.parts) {
			const near = Math.max(0, 1 - Math.abs(this.x + p.x - x) / 24);
			if (p.base + p.h * (1 - p.melt) < height - 6) continue;
			this.wear(p, near * power * 0.75);
		}
		this.sway.v += Math.sign(this.x - x) * power * 5;
		this.world.dust(x, this.y - Math.max(4, height), Math.round(3 + power * 9), 60 + power * 170);
	}
	/** Lets a thrown thing bounce off it. */
	block(t: Thing): void {
		const dx = t.x - this.x;
		const height = (this.parts[0]?.h ?? 0) * (1 - this.worn);
		const top = this.y - height;
		const half = this.half * 0.8;
		if (Math.abs(dx) > half + t.r || t.y + t.r < top || height < 6) return;
		const speed = Math.hypot(t.vx, t.vy);
		const inside = half + t.r - Math.abs(dx);
		if (t.y < top && t.vy > 0) {
			t.y = top - t.r;
			t.vy *= -0.35;
			// Nothing comes to rest on the battlements.
			t.vx += (Math.sign(dx) || 1) * 14;
		} else {
			const side = Math.sign(dx) || 1;
			t.x += side * Math.min(inside, 3);
			if (t.vx * side < 0) t.vx *= -0.35;
		}
		if (speed > 130) this.strike(t.x, speed, this.y - t.y);
	}

	hit(p: Point): boolean {
		const up = this.y - p.y;
		return this.worn < 0.8 && this.parts.some((q) => Math.abs(p.x - this.x - q.x) < q.w / 2 + 1 && up > 0 && up < q.base + (q.h + 4) * (1 - q.melt));
	}
	greet(): void {
		this.sway.v += 0.7;
		this.flag.v += 3;
	}
	/** A tap shakes it, a swipe goes right through it; a long press is the scene's to build on. */
	press(p: Point): Drag {
		return tug(
			this.world,
			p,
			() => {
				this.sway.v += p.x < this.x ? 3 : -3;
				this.flag.v += 9;
				this.world.dust(p.x, p.y, 5, 50);
			},
			(q) => {
				const { vx, vy } = this.world.pointer;
				const speed = Math.hypot(vx, vy);
				if (speed > 60 && Math.abs(q.x - this.x) < this.half + 6) this.strike(q.x, Math.min(420, speed), this.y - q.y);
			},
		);
	}

	draw(g: G): void {
		if (!this.parts.length) return;
		g.save();
		g.translate(this.x, this.y + 3);
		g.transform(1, 0, -this.sway.x * 0.05, 1, 0, 0);
		const order = (p: Part) => (p.kind === "wall" ? 0 : p.base > 0 ? 1 : p.kind === "gate" ? 3 : 2);
		let drawn = 0;
		for (let layer = 0; layer < 4 && drawn < this.parts.length; layer++) {
			for (const p of this.parts) {
				if (order(p) !== layer) continue;
				drawCastlePart(g, p, this.world.dark, this.seed);
				drawn++;
			}
		}
		this.drawFlag(g);
		g.restore();
	}

	private drawFlag(g: G): void {
		const size = clamp(this.flag.x, 0, 1.4) * (1 - clamp(this.worn * 3, 0, 1));
		if (size < 0.05) return;
		const { world: w } = this;
		const [keep] = this.parts;
		const top = this.parts.find((p) => p.base > 0);
		const on = top ?? keep;
		const roof = on.kind === "spire" ? (on.w / 2) * 1.5 + 4 : 1;
		const y = -((top ? top.base + top.h : keep.h) + 2 + roof) * clamp(on.grow.x, 0, 1.2);
		const wind = clamp(-w.wind(this.x, this.y + y) * 0.04, -3, 3);
		const way = wind < -0.8 ? -1 : 1;
		g.save();
		g.translate(on.x, y);
		g.scale(size, size);
		line(g, tone("#8a5a36", w.dark), 1, () => {
			g.moveTo(0, 3);
			g.lineTo(0, -10);
		});
		const beat = w.t * (5 + Math.abs(wind) * 2);
		g.beginPath();
		g.moveTo(0, -10);
		g.bezierCurveTo(way * 4, -12 + Math.sin(beat) * 1.4, way * 7, -7 + Math.sin(beat - 1) * 1.8, way * 11, -8 + Math.sin(beat - 2) * 1.8);
		g.quadraticCurveTo(way * 6, -4 + Math.sin(beat - 1) * 1.2, 0, -4);
		g.closePath();
		g.fillStyle = tone(this.flagColor, w.dark);
		g.fill();
		g.restore();
	}
}

/** Whether a castle can be built on this spot. */
export const buildable = (world: World, x: number): boolean => world.shore.ground(x) > LEVEL + 1 && world.shore.water(x) < 1 && x > 16;
