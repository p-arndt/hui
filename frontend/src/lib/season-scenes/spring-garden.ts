/** The flower bed as a whole: sowing, making room, and the dandelions' flying seeds. */
import { TAU, between, clamp, pick } from "./kit";
import { SPECIES, newGenome, type Species } from "./spring-blooms";
import { CLOCK_SEEDS, Flower, tuft } from "./spring-flower";
import type { Toy, World } from "./spring-world";
import type { Drag, Point } from "./stage";

const MAX_FLUFF = 70;
/** Pointer speed that blows a dandelion's seeds off. */
const SWEEP = 380;

/** A dandelion seed on its parachute. */
interface Fluff extends Point {
	vx: number;
	vy: number;
	sway: number;
	fertile: boolean;
	life: number;
}
/** A seed on its way into the ground. */
interface Seed extends Point {
	vy: number;
	species: Species | undefined;
}

export class Garden implements Toy {
	readonly cursor = "grab";
	/** Oldest first. */
	flowers: Flower[] = [];
	readonly fluff: Fluff[] = [];
	private seeds: Seed[] = [];
	private touched: Flower | null = null;

	constructor(private world: World) {}

	/** How many flowers fit before the oldest has to go. */
	get room(): number {
		return Math.round(clamp(this.world.stage.w / 9, 14, 90));
	}
	get lively(): boolean {
		return this.seeds.length > 0 || this.flowers.some((f) => f.state === "loose" || f.state === "held" || f.age < 1.3);
	}

	/** A seed falls from p and grows where it lands. */
	sow(p: Point, species?: Species): void {
		this.seeds.push({ x: clamp(p.x, 6, Math.max(6, this.world.stage.w - 6)), y: Math.min(p.y, this.world.ground(p.x) - 4), vy: 40, species });
	}
	plant(x: number, species?: Species, clock = false): Flower {
		const f = new Flower(newGenome(species ?? this.nextSpecies()), x, this.world);
		if (clock) f.ripen();
		this.flowers.push(f);
		const standing = this.flowers.filter((o) => o.rooted && !o.dormant);
		for (let i = 0; i < standing.length - this.room; i++) standing[i].startWilting();
		return f;
	}
	/** Every species comes up before one repeats, in an order of its own each time. */
	private nextSpecies(): Species {
		if (!this.deck.length) this.deck = [...SPECIES].sort(() => Math.random() - 0.5);
		return this.deck.pop() ?? "daisy";
	}
	private deck: Species[] = [];

	private at(p: Point): Flower | undefined {
		return this.flowers.findLast((f) => f.hit(p));
	}
	hit(p: Point): boolean {
		return !!this.at(p);
	}
	press(p: Point): Drag | true {
		return this.at(p)?.press(p) ?? true;
	}

	randomBloom(from: Point, reach = Infinity): Flower | null {
		const open = this.flowers.filter((f) => f.inviting);
		const near = open.filter((f) => Math.abs(f.x - from.x) < reach);
		return open.length ? pick(near.length ? near : open) : null;
	}

	/** Blows up to n seeds off a dandelion. */
	blow(f: Flower, v: Point, n: number, fertile = true): void {
		const { clock } = f;
		if (!clock || clock.left === 0) return;
		f.sway(clamp(v.x * 0.004, -2.5, 2.5));
		for (let i = 0; i < CLOCK_SEEDS && n > 0; i++) {
			if (clock.off[i]) continue;
			const p = f.seedAt(i);
			clock.off[i] = true;
			clock.left--;
			n--;
			if (this.fluff.length >= MAX_FLUFF) this.fluff.shift();
			this.fluff.push({
				x: f.tip.x + p.x,
				y: f.tip.y + p.y,
				vx: v.x * between(0.4, 1.1) + p.x * 4,
				vy: v.y * between(0.4, 1.1) + p.y * 4 - between(10, 50),
				sway: between(0, TAU),
				fertile: fertile && Math.random() < 0.28,
				life: between(7, 13),
			});
		}
	}

	brush(x: number, y: number, r: number, push: number): void {
		for (const f of this.flowers) {
			const d = Math.abs(f.x - x);
			if (d < r && y > f.tip.y - 8) f.sway(push * (1 - d / r));
		}
	}
	/** Water comes down at x. */
	rain(x: number): void {
		for (const f of this.flowers) if (Math.abs(f.x - x) < 8) f.water(0.0045);
	}

	resize(wider: number): void {
		for (const f of this.flowers) {
			f.x = clamp(f.x * wider, 6, Math.max(6, this.world.stage.w - 6));
			if (!f.rooted) f.tip.x = clamp(f.tip.x * wider, 6, Math.max(6, this.world.stage.w - 6));
		}
		const kept = this.flowers.filter((f) => f.state !== "wilting");
		// The newest stay in sight; the others wait for a wider window.
		kept.forEach((f, i) => (f.dormant = i < kept.length - this.room));
		this.fluff.length = 0;
	}

	step(dt: number): void {
		this.sweep();
		for (const s of this.seeds) {
			s.vy += 720 * dt;
			s.y += s.vy * dt;
			if (s.y < this.world.ground(s.x)) continue;
			this.world.fx.dirt(s.x, this.world.ground(s.x), 5, 70);
			this.plant(s.x, s.species);
		}
		this.seeds = this.seeds.filter((s) => s.y < this.world.ground(s.x));
		for (const f of this.flowers) {
			if (f.dormant) continue;
			f.step(dt);
			// A gust takes a seed or two along by itself, but only a hand sows with them.
			if (f.clock && Math.random() < 3 * dt && this.world.wind.gustAt(f.tip.x) > 0.6) this.blow(f, { x: this.world.wind.at(f.tip.x) * 45, y: -15 }, 1, false);
		}
		if (this.flowers.some((f) => f.state === "gone")) this.flowers = this.flowers.filter((f) => f.state !== "gone");
		this.drift(dt);
	}

	/** What the passing pointer does: it bends stems, greets blooms and blows seeds away. */
	private sweep(): void {
		const { pointer: q } = this.world.stage;
		if (!q.inside) return;
		const speed = Math.hypot(q.vx, q.vy);
		for (const f of this.flowers) {
			if (f.dormant || !f.rooted) continue;
			const d = Math.hypot(f.tip.x - q.x, f.tip.y - q.y);
			if (d > 34) continue;
			f.sway(clamp(q.vx, -500, 500) * 0.0011 * (1 - d / 34));
			if (f.clock?.left && speed > SWEEP && d < 24) this.blow(f, { x: q.vx * 0.28, y: q.vy * 0.2 }, Math.ceil(speed / 170));
		}
		const over = q.down ? null : (this.at(q) ?? null);
		if (over && over !== this.touched) over.nudge(0.6);
		this.touched = over;
	}

	private drift(dt: number): void {
		const { stage, wind } = this.world;
		const { pointer: q } = stage;
		for (const s of this.fluff) {
			s.life -= dt;
			const drag = 1 - 1.5 * dt;
			s.vx = s.vx * drag + (wind.at(s.x) * 26 + Math.sin(stage.t * 2.1 + s.sway) * 14) * dt;
			s.vy = s.vy * drag + (17 + Math.sin(stage.t * 1.6 + s.sway) * 11) * dt * (s.life < 4 ? 2 : 1);
			const d = q.inside ? Math.hypot(s.x - q.x, s.y - q.y) : 999;
			if (d < 55) {
				s.vx += q.vx * (1 - d / 55) * 2.6 * dt;
				s.vy += q.vy * (1 - d / 55) * 2.6 * dt;
			}
			s.x += s.vx * dt;
			s.y += s.vy * dt;
			if (s.y < this.world.ground(s.x)) continue;
			if (s.fertile && s.x > 6 && s.x < stage.w - 6) {
				this.world.fx.sparkle(s.x, s.y - 2, 2, 25);
				this.plant(s.x);
			}
			s.life = 0;
		}
		if (!this.fluff.some((s) => s.life <= 0)) return;
		const alive = this.fluff.filter((s) => s.life > 0);
		this.fluff.splice(0, this.fluff.length, ...alive);
	}

	draw(g: CanvasRenderingContext2D): void {
		for (const f of this.flowers) if (f.state === "rooted" || f.state === "wilting") f.draw(g);
	}
	/** Whatever is in the hand or in the air, in front of everything that stands. */
	drawAloft(g: CanvasRenderingContext2D): void {
		for (const f of this.flowers) if (f.state === "held" || f.state === "loose") f.draw(g);
		g.fillStyle = "#c79a5b";
		for (const s of this.seeds) {
			g.beginPath();
			g.ellipse(s.x, s.y, 1.4, 2.1, 0, 0, TAU);
			g.fill();
		}
		if (!this.fluff.length) return;
		const { dark, t } = this.world.stage;
		const size = this.world.size;
		g.strokeStyle = dark ? "rgba(240, 246, 255, 0.9)" : "rgba(96, 112, 148, 0.9)";
		g.lineWidth = 0.45;
		g.lineCap = "round";
		g.beginPath();
		for (const s of this.fluff) {
			const a = -Math.PI / 2 + clamp(s.vx * 0.012, -1, 1) + Math.sin(t * 2.4 + s.sway) * 0.22;
			const x = s.x + Math.cos(a) * 4 * size;
			const y = s.y + Math.sin(a) * 4 * size;
			g.moveTo(s.x, s.y);
			tuft(g, x, y, a, 3.4 * size);
		}
		g.stroke();
		g.fillStyle = "#94703f";
		g.beginPath();
		for (const s of this.fluff) {
			g.moveTo(s.x + 0.7, s.y);
			g.arc(s.x, s.y, 0.7, 0, TAU);
		}
		g.fill();
	}
}
