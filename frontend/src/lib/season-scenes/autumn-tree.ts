/** The tree: shaking it rains leaves and nuts, and its crown grows back over the next minutes. */
import type { LooseKind } from "./autumn-loose";
import { carry, paintItem } from "./autumn-loose";
import { paintLeaf } from "./autumn-leaf-art";
import type { Actor, World } from "./autumn-world";
import { contactShadow, oval, ribbon, seeded } from "./autumn-world";
import { between, clamp, easeOutBack, Spring, TAU } from "./kit";
import type { Cursor, Drag, Point } from "./stage";

/** Height of the full tree in its own units, before layout.tree.size. */
const HEIGHT = 100;
const FORK = 44;
export const HOLLOW = { x: 0.5, y: 25 };
/** How far the top moves at a lean of 1. */
const SWING = 30;
/** The crown's clumps are painted at this radius and scaled. */
const CLUMP = 22;
/** Each clump is four layers of leaves; that many fly for each layer lost. */
const LAYERS = 4;
const LEAVES_PER_LAYER = 5;
/** Time in which one layer grows back. */
const REGROW_SECONDS = 26;
const FRUIT_REGROW: [number, number] = [14, 40];
/** Speed of the lean from which leaves come off. */
const LOOSENS = 1.1;

interface Clump {
	x: number;
	y: number;
	r: number;
	hue: number;
	/** Layers of leaves it still has, 0..4. */
	full: number;
	dx: Spring;
	dy: Spring;
}
interface Fruit {
	x: number;
	y: number;
	kind: LooseKind;
	/** Hangs there from 1; below it is still growing. */
	ripe: number;
}

/** x, height, radius, hue from gold to red; from the back of the crown to its front. */
const CROWN: readonly (readonly [number, number, number, number])[] = [
	[-31, 56, 19, 2],
	[31, 57, 19, 2],
	[0, 62, 22, 2],
	[-17, 76, 19, 1],
	[18, 75, 19, 2],
	[-38, 66, 15, 1],
	[39, 65, 15, 2],
	[-22, 63, 19, 0],
	[23, 62, 19, 1],
	[1, 80, 18, 0],
	[-27, 50, 14, 1],
	[28, 49, 14, 2],
	[-9, 86, 12, 0],
	[2, 63, 19, 1],
];
const FRUITS: readonly (readonly [number, number, LooseKind])[] = [
	[-33, 38, "acorn"],
	[-20, 40, "burr"],
	[19, 41, "acorn"],
	[34, 37, "burr"],
	[-41, 48, "acorn"],
];

export class Tree implements Actor {
	readonly lean = new Spring(0, 0, 85, 3.4);
	private clumps: Clump[] = CROWN.map(([x, y, r, hue]) => ({ x, y, r, hue, full: LAYERS, dx: new Spring(0, 0, between(110, 170), 5), dy: new Spring(0, 0, 150, 7) }));
	private fruits: Fruit[] = FRUITS.map(([x, y, kind]) => ({ x, y, kind, ripe: 1 }));
	private pulled = false;
	private nextLeaf = between(3, 6);
	/** Seconds it has been shaken lately; the squirrel has a limit. */
	private anger = 0;

	constructor(private world: World) {}

	get x(): number {
		return this.world.layout.tree.x;
	}
	get size(): number {
		return this.world.layout.tree.size;
	}
	/** Sideways shift of the wood at a height, in the tree's own units. */
	private bend(height: number): number {
		return this.lean.x * SWING * Math.pow(Math.max(0, height) / HEIGHT, 1.6);
	}
	/** Where a point of the tree is on the stage. */
	place(x: number, height: number): Point {
		return { x: this.x + (x + this.bend(height)) * this.size, y: this.world.ground - height * this.size };
	}
	private spot(c: Clump): Point {
		return this.place(c.x + c.dx.x, c.y - c.dy.x);
	}

	step(dt: number): void {
		const { stage, weather } = this.world;
		if (!this.pulled) this.lean.target = weather.at(this.x) * 0.0011;
		const before = this.lean.v;
		this.lean.step(dt);
		const jerk = this.lean.v - before;
		const force = Math.abs(this.lean.v);
		const { pointer: p } = stage;
		for (const c of this.clumps) {
			c.dx.v -= jerk * c.y * 0.16;
			c.dy.v += force * between(-1, 1) * 3;
			const at = this.spot(c);
			if (p.inside && !p.down && Math.hypot(at.x - p.x, at.y - p.y) < c.r * this.size) {
				c.dx.v += clamp(p.vx * 0.05, -26, 26) * dt * 8;
				c.dy.v += clamp(p.vy * 0.05, -26, 26) * dt * 8;
			}
			c.dx.step(dt);
			c.dy.step(dt);
			c.dx.x = clamp(c.dx.x, -14, 14);
			c.dy.x = clamp(c.dy.x, -10, 10);
			c.full = Math.min(LAYERS, c.full + dt / REGROW_SECONDS);
			if (force > LOOSENS && Math.random() < (force - LOOSENS) * 3.2 * dt) this.shed(c, this.lean.v * 14);
		}
		this.stepFruits(dt, force);
		this.anger = Math.max(0, this.anger + (force > 2.2 ? dt : -dt * 0.4));
		if (this.anger > 0.5) {
			this.anger = -1.5;
			this.world.squirrel.scold();
		}
		this.nextLeaf -= dt * (1 + Math.abs(weather.gust) * 0.12);
		if (this.nextLeaf > 0) return;
		this.nextLeaf = between(3, 8);
		this.shed(this.clumps[Math.floor(Math.random() * this.clumps.length)], 0);
	}
	private stepFruits(dt: number, force: number): void {
		for (const f of this.fruits) {
			f.ripe = Math.min(1, f.ripe + dt / 6);
			if (f.ripe < 1 || force < 2.6 || Math.random() > force * 0.55 * dt) continue;
			const p = this.place(f.x, f.y);
			// Without a basket the apples have to come from somewhere.
			const kind = this.world.layout.basket === null && Math.random() < 0.35 ? "apple" : f.kind;
			this.world.loose.add(kind, p.x, p.y, this.lean.v * 16, -20);
			f.ripe = -between(...FRUIT_REGROW) / 6;
		}
	}
	private shed(c: Clump, vx: number): void {
		if (c.full < 0.25) return;
		c.full -= 1 / LEAVES_PER_LAYER;
		const p = this.spot(c);
		const r = c.r * this.size * 0.8;
		this.world.leaves.spawn(p.x + between(-r, r), p.y + between(-r, r), vx + between(-25, 25), between(-30, 20));
	}

	private hitsWood(p: Point): boolean {
		const h = (this.world.ground - p.y) / this.size;
		return h > 0 && h < FORK + 6 && Math.abs((p.x - this.x) / this.size - this.bend(h)) < 11;
	}
	private clumpAt(p: Point): Clump | undefined {
		return this.clumps.findLast((c) => {
			const at = this.spot(c);
			return Math.hypot(at.x - p.x, at.y - p.y) < c.r * this.size * 0.95;
		});
	}
	private fruitAt(p: Point): Fruit | undefined {
		return this.fruits.find((f) => {
			const at = this.place(f.x, f.y);
			return f.ripe >= 1 && Math.hypot(at.x - p.x, at.y - p.y) < 7 * Math.max(0.7, this.size);
		});
	}
	hover(p: Point): Cursor | null {
		return this.fruitAt(p) || this.hitsWood(p) || this.clumpAt(p) ? "grab" : null;
	}
	/** A nut comes off into the hand; anything else of the tree can be shaken. */
	press(p: Point): Drag | undefined {
		const fruit = this.fruitAt(p);
		if (fruit) {
			fruit.ripe = -between(...FRUIT_REGROW) / 6;
			this.lean.v += 0.8;
			const item = this.world.loose.add(fruit.kind, p.x, p.y);
			return carry(this.world, item, p, () => {});
		}
		const clump = this.clumpAt(p);
		if (!clump && !this.hitsWood(p)) return undefined;
		this.pulled = true;
		const hold = this.lean.x;
		let far = 0;
		return {
			move: (q) => {
				far = Math.max(far, Math.hypot(q.x - p.x, q.y - p.y));
				this.lean.target = clamp(hold + (q.x - p.x) / (48 * this.size), -1.25, 1.25);
			},
			end: () => {
				this.pulled = false;
				this.lean.target = 0;
				if (far > 3) return;
				this.lean.v += (p.x < this.x ? 1 : -1) * 3.4;
				if (!clump) return;
				clump.dy.v += 90;
				for (let i = 0; i < 4; i++) this.shed(clump, 0);
			},
		};
	}
	busy(): boolean {
		return this.pulled || Math.abs(this.lean.v) > 0.4;
	}

	private grown(): number {
		return easeOutBack(clamp(this.world.stage.t / 1.1, 0, 1));
	}
	drawTrunk(g: CanvasRenderingContext2D): void {
		const { ground, stage } = this.world;
		const s = this.size * this.grown();
		contactShadow(g, this.x, ground + 1.2, 26 * s);
		g.save();
		g.translate(this.x, ground + 1.5);
		g.scale(s, s);
		const wood = g.createLinearGradient(-11, 0, 11, 0);
		wood.addColorStop(0, "#a8764f");
		wood.addColorStop(0.35, "#7d5135");
		wood.addColorStop(1, "#40271a");
		const b = (h: number) => this.bend(h);
		g.fillStyle = "#4d3021";
		for (const c of this.clumps.slice(0, 9)) {
			const ex = c.x + b(c.y);
			const h = FORK - 6;
			ribbon(g, [b(h), -h, c.x * 0.4 + b(h + 8), -h - 9, ex * 0.8, -c.y * 0.92, ex, -c.y - 6], [4.4, 3, 1.7, 0.5]);
			g.fill();
		}
		g.fillStyle = wood;
		g.beginPath();
		g.moveTo(-19, 1);
		g.quadraticCurveTo(-10, -2.5, -8.6 + b(12), -12);
		g.quadraticCurveTo(-6.6 + b(26), -26, -8 + b(40), -40);
		g.lineTo(-10 + b(48), -48);
		g.lineTo(-3 + b(50), -50);
		g.lineTo(b(44), -43);
		g.lineTo(4 + b(50), -50);
		g.lineTo(10 + b(48), -48);
		g.quadraticCurveTo(6.6 + b(30), -30, 8.4 + b(12), -12);
		g.quadraticCurveTo(10, -3, 20, 1);
		g.quadraticCurveTo(12, 0, 7, 2);
		g.quadraticCurveTo(0, -1, -6, 2);
		g.quadraticCurveTo(-12, 0, -19, 1);
		g.fill();
		g.strokeStyle = "rgba(38,20,11,0.55)";
		g.lineWidth = 0.9;
		g.lineCap = "round";
		g.beginPath();
		for (const [x, from, to] of [
			[-4.6, 4, 15],
			[-5, 21, 38],
			[5.4, 6, 17],
			[5, 34, 44],
			[-1, 3, 11],
			[2, 36, 41],
		]) {
			g.moveTo(x + b(from), -from);
			g.quadraticCurveTo(x * 0.75 + b((from + to) / 2), -(from + to) / 2, x + b(to), -to);
		}
		g.stroke();
		g.strokeStyle = stage.dark ? "rgba(255,206,150,0.4)" : "rgba(255,226,186,0.5)";
		g.lineWidth = 0.8;
		g.beginPath();
		g.moveTo(-8 + b(12), -12);
		g.quadraticCurveTo(-6 + b(26), -26, -7.4 + b(40), -40);
		g.stroke();
		const hx = HOLLOW.x + b(HOLLOW.y);
		g.fillStyle = "#9a6b46";
		oval(g, hx, -HOLLOW.y, 6.5, 7.6);
		g.fillStyle = "#1d100a";
		oval(g, hx + 0.3, -HOLLOW.y + 0.4, 5.2, 6.3);
		g.restore();
	}
	drawCrown(g: CanvasRenderingContext2D): void {
		const { sprites, ground } = this.world;
		const grown = this.grown();
		const k = this.size * grown;
		const box = (CLUMP + 8) * 2;
		for (const f of this.fruits) this.drawFruit(g, f, grown);
		for (const c of this.clumps) {
			const at = this.spot(c);
			const scale = (c.r / CLUMP) * k;
			g.save();
			g.translate(this.x + (at.x - this.x) * grown, ground - (ground - at.y) * grown);
			g.rotate((c.dx.x - c.dy.x * 0.4) * 0.02);
			for (let layer = 0; layer < LAYERS; layer++) {
				const there = clamp(c.full - layer, 0, 1);
				if (there <= 0) break;
				const s = scale * (0.86 + 0.14 * there);
				g.globalAlpha = Math.min(1, there * 1.6);
				g.save();
				g.scale(s, s);
				// The outer layers lag behind the inner ones, which gives the crown its depth.
				g.translate(c.dx.x * 0.12 * layer, c.dy.x * 0.1 * layer);
				sprites.draw(g, `clump-${c.hue}-${layer}`, box, box, (q) => paintClump(q, c.hue, layer));
				g.restore();
			}
			g.restore();
		}
	}
	private drawFruit(g: CanvasRenderingContext2D, f: Fruit, grown: number): void {
		if (f.ripe <= 0) return;
		const p = this.place(f.x, f.y);
		const size = this.size * grown * f.ripe;
		g.save();
		g.translate(this.x + (p.x - this.x) * grown, this.world.ground - (this.world.ground - p.y) * grown);
		g.rotate(clamp(-this.lean.v * 0.12, -0.8, 0.8) + Math.sin(this.world.stage.t * 0.9 + f.x) * 0.06);
		g.strokeStyle = "#5b3a20";
		g.lineWidth = 0.9 * size;
		g.beginPath();
		g.moveTo(0, -12 * size);
		g.lineTo(0, 0);
		g.stroke();
		g.translate(0, 3 * size);
		g.scale(size, size);
		paintItem(g, this.world, f.kind);
		g.restore();
	}
}

/** Kind and tone of the leaves of each hue, from the shaded ones to those in the light. */
const FOLIAGE: readonly (readonly (readonly [number, number])[])[] = [
	[
		[1, 1],
		[2, 0],
		[3, 1],
		[3, 0],
	],
	[
		[0, 2],
		[0, 1],
		[2, 1],
		[2, 0],
	],
	[
		[0, 2],
		[0, 0],
		[0, 1],
		[2, 1],
	],
];
const UNDERSIDE = ["#7a4212", "#74260f", "#5e1518"];

function paintClump(g: CanvasRenderingContext2D, hue: number, layer: number): void {
	const random = seeded(100 + hue * 17 + layer * 5);
	if (layer === 0) {
		g.fillStyle = UNDERSIDE[hue];
		for (let i = 0; i < 9; i++) {
			const a = (i / 9) * TAU;
			oval(g, Math.cos(a) * CLUMP * 0.45, Math.sin(a) * CLUMP * 0.42, CLUMP * 0.46, CLUMP * 0.44);
		}
	}
	const count = [54, 44, 34, 22][layer];
	// Each layer covers less and sits further up to the left, where the light comes from.
	const reach = CLUMP * [1, 0.94, 0.8, 0.6][layer];
	const shift = -layer * 1.9;
	for (let i = 0; i < count; i++) {
		const a = random() * TAU;
		const d = Math.sqrt(random());
		const x = Math.cos(a) * d * reach + shift;
		const y = Math.sin(a) * d * reach * 0.92 + shift;
		const light = clamp(0.5 - (x + y * 1.3) / (CLUMP * 2.6), 0, 1);
		const [kind, tone] = FOLIAGE[hue][clamp(Math.floor(light * 2.2 + layer * 0.55 + random() * 0.9), 0, 3)];
		g.save();
		g.translate(x, y);
		// The tips hang outwards and down, as foliage does.
		g.rotate(Math.atan2(y + 9, x) + Math.PI / 2 + (random() - 0.5) * 1.3);
		const s = 4.1 + random() * 1.7;
		g.scale(s, s);
		paintLeaf(g, kind, tone, clamp(0.5 - layer * 0.12 - light * 0.34, 0, 0.5));
		g.restore();
	}
}
