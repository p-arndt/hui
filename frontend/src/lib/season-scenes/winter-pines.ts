/** Pines that bend, shed their snow and, in December, light up. */
import { between, clamp, easeOutBack, Spring, TAU } from "./kit";
import type { Point } from "./stage";
import { contactShadow, glow, seeded, star } from "./winter-art";
import type { World } from "./winter-world";

type G = CanvasRenderingContext2D;

interface Tier {
	/** Height of its lower edge and its own size, as shares of the tree. */
	at: number;
	tall: number;
	half: number;
	/** Lower edge from right to left: x in half widths, droop in tier heights. */
	fringe: readonly (readonly [number, number])[];
	/** Lower edge of the snow lying on it. */
	cover: readonly (readonly [number, number])[];
}

const BULBS = ["255,92,82", "255,205,84", "96,214,140", "98,178,255", "255,140,220"];
export type LightMode = "steady" | "twinkle" | "chase" | "off";
/** How much further than the trunk the branches lean in a bend. */
const LEAN = 1.45;
const MODES: readonly LightMode[] = ["twinkle", "chase", "steady", "off"];

function tiers(seed: number, count: number): Tier[] {
	const next = seeded(seed);
	return Array.from({ length: count }, (_, i) => {
		const u = i / count;
		const teeth = 7 - i;
		const fringe = Array.from({ length: teeth * 2 + 1 }, (_, j) => {
			const x = 1 - (j / (teeth * 2)) * 2;
			return [x, j % 2 ? -0.07 + next() * 0.05 : 0.02 + next() * 0.07 + (1 - Math.abs(x)) * 0.1] as const;
		});
		const cover = [-0.82, -0.58, -0.34, -0.1, 0.14, 0.38, 0.6, 0.82].map(
			(x, j) => [x + next() * 0.05, (j % 2 ? 0.3 : 0.62) + next() * 0.16] as const,
		);
		return { at: 0.13 + u * 0.72, tall: 0.42 - u * 0.12, half: 0.31 * (1 - u * 0.78) + next() * 0.015, fringe, cover };
	});
}

export class Pine {
	bend = new Spring(0, 0, 70, 3.4);
	/** Snow on the branches, 0 to 1. */
	load = 1;
	held = false;
	/** Where the hand has it, as a share of its height. */
	private grip = 1;
	private tiers: Tier[];
	/** The star on top, as something of its own for the pointer to be over. */
	readonly star = {};
	private age = 0;
	private modeAt = 0;
	private flash = 0;
	private shine = new Spring(1, 1, 160, 10);

	constructor(
		public x: number,
		/** Height in scene units, already scaled. */
		public tall: number,
		readonly seed: number,
		readonly lights: boolean,
	) {
		this.tiers = tiers(seed, tall > 40 ? 4 : 3);
	}

	get moving(): boolean {
		return this.held || Math.abs(this.bend.v) > 0.35 || this.age < 1.6;
	}
	get mode(): LightMode {
		return MODES[this.modeAt];
	}

	private ground(world: World): number {
		return world.stage.h - world.snow.depth + 2.5 * world.k;
	}

	/** A point on the trunk; u is the share of its height. */
	at(u: number, world: World): Point {
		const a = this.bend.x * u;
		return { x: this.x + Math.sin(a) * this.tall * u, y: this.ground(world) - Math.cos(a) * this.tall * u };
	}
	/** Its tip: the topmost tier leans further than the trunk under it. */
	top(world: World): Point {
		const last = this.tiers[this.tiers.length - 1];
		const p = this.at(last.at, world);
		const a = this.bend.x * last.at * LEAN;
		return { x: p.x + Math.sin(a) * last.tall * this.tall, y: p.y - Math.cos(a) * last.tall * this.tall };
	}

	contains(p: Point, world: World): boolean {
		const u = clamp((this.ground(world) - p.y) / this.tall, 0, 1.05);
		if (p.y > this.ground(world) + 4 || p.y < this.top(world).y - 4) return false;
		return Math.abs(p.x - this.at(u, world).x) < this.tall * (0.3 * (1 - u) + 0.035);
	}
	onStar(p: Point, world: World): boolean {
		const top = this.top(world);
		return this.lights && Math.hypot(p.x - top.x, p.y - top.y) < 7 * world.k + 2;
	}

	nextMode(): void {
		this.modeAt = (this.modeAt + 1) % MODES.length;
		this.shine.v += 9;
		this.flash = 1;
	}

	grab(p: Point, world: World): void {
		this.held = true;
		this.grip = clamp((this.ground(world) - p.y) / this.tall, 0.35, 1);
		this.pullTo(p, world);
	}
	pullTo(p: Point, world: World): void {
		const up = Math.max(4, this.ground(world) - p.y);
		this.bend.target = clamp((Math.atan2(p.x - this.x, up) / this.grip) * 1.05, -1.1, 1.1);
	}
	letGo(): void {
		this.held = false;
		this.bend.target = 0;
	}

	/** Shaken: a push sideways, and the snow comes off. Returns whether there was any. */
	shake(world: World, push: number): boolean {
		this.bend.v += push;
		return this.shed(world, push * 34);
	}

	private shed(world: World, vx: number): boolean {
		if (this.load < 0.4) return false;
		const n = Math.round(5 + this.tall * 0.16);
		for (let i = 0; i < n; i++) {
			const u = between(0.2, 0.95);
			const p = this.at(u, world);
			world.clump(p.x + between(-0.3, 0.3) * (1 - u) * this.tall * 2, p.y, between(0.02, 0.038) * this.tall * (this.tall < 40 ? 1.3 : 1), vx * u + between(-24, 24), between(-60, 10));
			world.puff(p.x, p.y, 2, 34);
		}
		this.load = 0.08;
		return true;
	}

	step(dt: number, world: World): void {
		const { pointer, t } = world.stage;
		this.age += dt;
		this.load = Math.min(1, this.load + dt * 0.013);
		this.flash = Math.max(0, this.flash - dt * 2.4);
		this.shine.step(dt);
		this.bend.stiffness = this.held ? 260 : 70;
		this.bend.damping = this.held ? 24 : 3.4;
		if (!this.held) this.bend.target = 0.012 * Math.sin(t * 0.7 + this.seed) + 0.009 * Math.sin(t * 1.9 + this.seed * 2);
		if (pointer.inside && !pointer.down && Math.abs(pointer.vx) > 40 && this.contains(pointer, world)) {
			this.bend.v += clamp(pointer.vx, -900, 900) * 0.0026 * dt * 60 * 0.35;
		}
		this.bend.step(dt);
		// Let go from a deep bend, it whips back and throws its snow off.
		if (!this.held && Math.abs(this.bend.v) > 4.5) this.shed(world, this.bend.v * 26);
	}

	draw(g: G, world: World): void {
		const { dark, t } = world.stage;
		const up = easeOutBack((this.age - 0.05 - (this.seed % 5) * 0.09) / 0.55);
		if (up <= 0.01) return;
		const ground = this.ground(world);
		const { tall } = this;
		g.save();
		g.translate(0, ground);
		g.scale(1, up);
		g.translate(0, -ground);
		g.fillStyle = "#6b4735";
		g.fillRect(this.x - tall * 0.035, ground - tall * 0.2, tall * 0.07, tall * 0.2 + 6);
		for (const tier of this.tiers) this.drawTier(g, tier, world, dark);
		if (this.lights) this.drawLights(g, world, t, dark);
		g.restore();
	}

	private drawTier(g: G, tier: Tier, world: World, dark: boolean): void {
		const p = this.at(tier.at, world);
		const w = tier.half * this.tall;
		const h = tier.tall * this.tall;
		g.save();
		g.translate(p.x, p.y);
		g.rotate(this.bend.x * tier.at * LEAN);
		const needles = g.createLinearGradient(-w, -h * 0.3, w, 0);
		needles.addColorStop(0, dark ? "#4f9d82" : "#5aa488");
		needles.addColorStop(0.45, dark ? "#2d7564" : "#357f6b");
		needles.addColorStop(1, dark ? "#1a4b4c" : "#22585a");
		g.fillStyle = needles;
		g.beginPath();
		g.moveTo(0, -h);
		g.quadraticCurveTo(w * 0.3, -h * 0.35, w, -h * 0.02);
		for (const [x, droop] of tier.fringe) g.lineTo(x * w, droop * h);
		g.lineTo(-w, -h * 0.02);
		g.quadraticCurveTo(-w * 0.3, -h * 0.35, 0, -h);
		g.fill();
		g.fillStyle = "rgba(8,30,44,0.28)";
		g.beginPath();
		g.moveTo(-w * 0.92, -h * 0.02);
		g.quadraticCurveTo(0, -h * 0.26, w * 0.94, -h * 0.04);
		for (const [x, droop] of tier.fringe) g.lineTo(x * w, droop * h);
		g.fill();
		this.drawCover(g, tier, w, h, dark);
		g.restore();
	}

	private drawCover(g: G, tier: Tier, w: number, h: number, dark: boolean): void {
		const load = clamp(this.load * 1.15, 0, 1);
		if (load < 0.05) return;
		// The slope of the tier's side: how high its edge is at x.
		const edge = (x: number) => -h * (1 - Math.abs(x)) ** 1.75;
		g.fillStyle = dark ? "#e4edfb" : "#fbfdff";
		g.beginPath();
		g.moveTo(0, -h - 1.6 * load);
		g.quadraticCurveTo(w * 0.3, -h * 0.35 - 1.6 * load, w * 0.97, -h * 0.04);
		for (let i = tier.cover.length - 1; i >= 0; i--) {
			const [x, deep] = tier.cover[i];
			const y = edge(x) * (1 - deep * load);
			g.quadraticCurveTo((x + 0.12) * w, y + h * 0.1 * load, x * w, y);
		}
		g.quadraticCurveTo(-w * 0.95, h * 0.02, -w * 0.97, -h * 0.04);
		g.quadraticCurveTo(-w * 0.3, -h * 0.35 - 1.6 * load, 0, -h - 1.6 * load);
		g.fill();
		if (dark) return;
		g.strokeStyle = "rgba(110,146,190,0.55)";
		g.lineWidth = 0.5;
		g.stroke();
	}

	private drawLights(g: G, world: World, t: number, dark: boolean): void {
		const { k } = world;
		const off = this.mode === "off";
		let n = 0;
		for (const tier of this.tiers) {
			const p = this.at(tier.at + 0.045, world);
			const turn = this.bend.x * tier.at * LEAN;
			const w = tier.half * this.tall * 0.86;
			const count = Math.max(2, Math.round(w / (4.6 * k)));
			g.strokeStyle = "rgba(20,40,44,0.7)";
			g.lineWidth = 0.6 * k;
			g.beginPath();
			g.moveTo(p.x - Math.cos(turn) * w, p.y - Math.sin(turn) * w);
			g.quadraticCurveTo(p.x, p.y + w * 0.34, p.x + Math.cos(turn) * w, p.y + Math.sin(turn) * w);
			g.stroke();
			for (let i = 0; i <= count; i++) {
				const s = (i / count) * 2 - 1;
				const sag = (1 - s * s) * w * 0.17;
				const x = p.x + Math.cos(turn) * s * w;
				const y = p.y + Math.sin(turn) * s * w + sag;
				const power = off ? 0 : Math.max(this.flash, this.bulb(n, t));
				const rgb = BULBS[(n * 3 + this.seed) % BULBS.length];
				if (power > 0.05) glow(g, x, y, (dark ? 7 : 5) * k * (0.6 + power * 0.5), rgb, power * (dark ? 0.75 : 0.5));
				g.fillStyle = off ? "#5d6d80" : `rgb(${rgb})`;
				g.globalAlpha = off ? 1 : 0.55 + 0.45 * power;
				g.beginPath();
				g.arc(x, y, 1.35 * k, 0, TAU);
				g.fill();
				g.globalAlpha = 1;
				n++;
			}
		}
		const top = this.top(world);
		const size = 5.4 * k * this.shine.x;
		if (!off) glow(g, top.x, top.y, 15 * k, "255,214,110", dark ? 0.6 : 0.35);
		g.fillStyle = off ? "#b59a5a" : "#ffd45c";
		star(g, top.x, top.y - 1.5 * k, size, this.bend.x);
		g.fillStyle = "rgba(255,255,255,0.55)";
		star(g, top.x - 0.6 * k, top.y - 2.1 * k, size * 0.45, this.bend.x);
	}

	private bulb(n: number, t: number): number {
		if (this.mode === "steady") return 0.8;
		if (this.mode === "chase") return ((n + Math.floor(t * 3.2)) % 3 === 0 ? 1 : 0.12);
		return 0.45 + 0.55 * Math.max(0, Math.sin(t * (0.7 + (n % 5) * 0.23) + n * 2.1));
	}

	drawShadow(g: G, world: World): void {
		contactShadow(g, this.x, world.floorAt(this.x) + 0.5, this.tall * 0.2);
	}

	hover(): void {
		this.shine.v += 4;
	}
}
