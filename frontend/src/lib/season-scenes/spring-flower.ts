/** One flower: how it grows, sways, is pulled, torn off, dropped, watered and wilts. */
import { Spring, TAU, between, clamp, distance, lerp } from "./kit";
import { bloomBox, bloomRise, drawBloom, facesViewer, foliageOf, leafColor, petalColor, type Genome } from "./spring-blooms";
import { bake, eye, glance, stamp, type Sprite, type World } from "./spring-world";
import type { Drag, Point } from "./stage";

/** The tallest anything may stand at rest, in units above the floor. */
const HEADROOM = { calm: 60, wide: 95 };
const GROW_S = 0.6;
const BLOOM_AT = 0.5;
/** A stem tears when it is pulled this much longer than it is. */
const TEAR = 1.6;
const MAX_BOOST = 1.5;
const WILT_S = 3.4;
export const CLOCK_SEEDS = 30;

type State = "rooted" | "held" | "loose" | "wilting" | "gone";

export class Flower {
	state: State = "rooted";
	/** Kept through the narrow layout without being shown there. */
	dormant = false;
	age = 0;
	x: number;
	readonly tip: Point = { x: 0, y: 0 };
	readonly root: Point = { x: 0, y: 0 };
	private mid: Point = { x: 0, y: 0 };
	readonly angle: Spring;
	private nod = new Spring(0, 0, 60, 5);
	private pop = new Spring(1, 1, 260, 11);
	readonly open = new Spring(0, 0, 150, 9);
	private long: Spring;
	private boost = 1;
	private wilt = 0;
	private vx = 0;
	private vy = 0;
	private pull: Point | null = null;
	private stretch = 1;
	private sprite: Sprite | null = null;
	private settled = false;
	/** The sunflower wakes up when it is touched, and dozes off again. */
	private awake = 0;
	/** Seeds still on a dandelion clock; null while it is an ordinary flower. */
	clock: { off: boolean[]; left: number; since: number } | null = null;
	private ripensIn = between(45, 90);

	constructor(
		readonly gene: Genome,
		x: number,
		private world: World,
	) {
		this.x = x;
		this.angle = new Spring(gene.lean, gene.lean, 46, 4.2);
		this.long = new Spring(1, 1, 90, 10);
		this.place();
	}

	get rooted(): boolean {
		return this.state === "rooted";
	}
	/** In full bloom, for whoever is looking for a place to sit. */
	get inviting(): boolean {
		return this.rooted && !this.dormant && !this.pull && this.open.x > 0.8 && !this.clock;
	}
	private get scale(): number {
		return this.world.size * Math.sqrt(this.boost) * Math.max(0.3, this.pop.x) * clamp(this.age / 0.35, 0.1, 1);
	}
	/** Where an insect sits. */
	get perch(): Point {
		const up = facesViewer(this.gene) ? 0.12 : this.gene.species === "bluebell" ? 1 : -bloomBox(this.gene)[1] / this.gene.size - 0.75;
		const a = this.facing;
		const d = up * this.gene.size * this.scale;
		return { x: this.tip.x + Math.sin(a) * d, y: this.tip.y - Math.cos(a) * d };
	}
	private get facing(): number {
		return this.angle.x * 0.85 + this.nod.x + this.gene.tilt;
	}
	private get targetLength(): number {
		const { stage, size } = this.world;
		// Someone watered it: then it may outgrow the rest of the meadow.
		const room = (stage.calm ? HEADROOM.calm : HEADROOM.wide) * (0.4 + 0.6 * this.boost);
		const most = room - (stage.h - this.world.ground(this.x)) - bloomRise(this.gene) * size * Math.sqrt(this.boost);
		return Math.max(5, Math.min(this.gene.height * size * this.boost, most));
	}

	/** A point on the stem, from the ground at 0 to the bloom at 1, and the stem's direction there. */
	along(u: number): Point & { angle: number } {
		const { root, mid, tip } = this;
		const k = 1 - u;
		const dx = k * (mid.x - root.x) + u * (tip.x - mid.x);
		const dy = k * (mid.y - root.y) + u * (tip.y - mid.y);
		return {
			x: k * k * root.x + 2 * k * u * mid.x + u * u * tip.x,
			y: k * k * root.y + 2 * k * u * mid.y + u * u * tip.y,
			angle: Math.atan2(dx, -dy),
		};
	}

	hit(p: Point): boolean {
		if (this.state === "wilting" || this.dormant || this.age < 0.4) return false;
		const reach = Math.max(6, this.gene.size * this.scale * (facesViewer(this.gene) ? 0.95 : 0.8));
		const lift = facesViewer(this.gene) ? 0 : this.gene.size * this.scale * 0.7;
		if (Math.hypot(p.x - this.tip.x, p.y - this.tip.y + lift) < reach) return true;
		if (this.state !== "rooted") return false;
		const u = clamp((this.root.y - p.y) / (this.root.y - this.tip.y || 1), 0, 1);
		return u > 0.3 && u < 1 && Math.abs(this.along(u).x - p.x) < 3.2;
	}

	/** A little jump of the whole flower. */
	nudge(strength = 1): void {
		this.pop.v += 3.2 * strength;
		this.nod.v += between(-2.5, 2.5) * strength;
		if (this.gene.species === "sunflower") this.awake = Math.max(this.awake, 3);
	}
	sway(push: number): void {
		if (this.rooted) this.angle.v += push * (0.6 + this.gene.height / 90);
	}
	water(amount: number): void {
		if (!this.rooted) return;
		if (this.boost < MAX_BOOST) this.boost = Math.min(MAX_BOOST, this.boost + amount);
		this.nod.v += between(-0.5, 0.5);
		if (Math.random() < 0.12) this.world.fx.sparkle(this.tip.x, this.tip.y - 3, 2, 34);
	}
	startWilting(): void {
		if (this.state === "rooted") this.state = "wilting";
	}

	// ---- by hand ----
	press(p: Point): Drag {
		const grab = { x: this.tip.x - p.x, y: this.tip.y - p.y };
		let moved = false;
		this.nudge();
		if (this.clock) this.world.garden.blow(this, { x: between(-60, 60), y: -70 }, CLOCK_SEEDS);
		return {
			move: (q) => {
				if (!moved && distance(p, q) < 4) return;
				moved = true;
				this.pull = { x: q.x + grab.x, y: q.y + grab.y };
				if (this.state === "loose") this.state = "held";
			},
			end: (_, v) => {
				if (!moved) return this.tapped();
				this.pull = null;
				if (this.state !== "held") return;
				this.state = "loose";
				this.vx = clamp(v.x, -700, 700);
				this.vy = clamp(v.y, -700, 700);
			},
		};
	}
	private tapped(): void {
		const { fx } = this.world;
		fx.sparkle(this.perch.x, this.perch.y, 5, 55);
		if (this.clock) return;
		fx.petal(this.perch.x, this.perch.y, 2, petalColor(this.gene), 50);
		if (this.gene.species === "sunflower") {
			this.awake = 7;
			fx.heart(this.tip.x + 6, this.tip.y - 12);
		}
	}
	private tear(): void {
		const { fx, garden } = this.world;
		this.state = "held";
		this.angle.v += between(-5, 5);
		this.pop.v += 6;
		fx.petal(this.tip.x, this.tip.y, 9, petalColor(this.gene), 150);
		fx.dirt(this.root.x, this.root.y - 2, 9, 110);
		if (this.clock) garden.blow(this, { x: 0, y: -90 }, 12);
	}
	private takeRoot(): void {
		const { fx } = this.world;
		this.state = "rooted";
		this.x = clamp(this.root.x, 8, Math.max(8, this.world.stage.w - 8));
		this.angle.v += clamp(this.vx * 0.012, -7, 7);
		this.long.v -= 60;
		this.pop.v -= 4;
		fx.dirt(this.x, this.root.y - 1, 8, 90);
		if (Math.abs(this.vy) > 260) fx.petal(this.tip.x, this.tip.y, 4, petalColor(this.gene), 90);
	}

	// ---- time ----
	step(dt: number): void {
		this.age += dt;
		const { world, gene } = this;
		if (this.age > BLOOM_AT + gene.height * 0.004 && this.open.target === 0) {
			this.open.target = 1;
			if (this.age < 5) world.fx.sparkle(this.tip.x, this.tip.y - 4, 3, 40);
		}
		this.open.step(dt);
		this.pop.step(dt);
		if (this.awake > 0) this.awake -= dt;
		if (gene.species === "dandelion") this.regrow(dt);
		if (this.state === "held") this.dangle(dt);
		else if (this.state === "loose") this.fall(dt);
		else this.stand(dt);
		this.place();
	}

	private stand(dt: number): void {
		const { world, gene, angle } = this;
		const grown = clamp(this.age / GROW_S, 0, 1);
		this.long.target = this.targetLength * grown * grown * (3 - 2 * grown);
		angle.target = gene.lean + world.wind.at(this.x) * 0.05 * (0.6 + gene.height / 50);
		// A shoot comes out curled up and straightens while it climbs.
		this.nod.target = (1 - grown) * 1.9 * gene.side;
		if (this.state === "wilting") {
			this.wilt += dt / WILT_S;
			angle.target += gene.side * 1.25 * Math.min(1, this.wilt * 1.4);
			this.nod.target = gene.side * 1.5 * Math.min(1, this.wilt * 1.6);
			this.long.target *= 1 - this.wilt * 0.5;
			if (Math.random() < 2.4 * dt) world.fx.petal(this.tip.x, this.tip.y, 1, petalColor(gene), 14);
			if (this.wilt >= 1) this.state = "gone";
		} else if (gene.species === "sunflower" && this.awake > 0) {
			this.nod.target = glance(world.stage, this.tip.x, this.tip.y).x * 0.4;
		}
		angle.step(dt);
		angle.x = clamp(angle.x, -1.5, 1.5);
		this.long.step(dt);
		this.nod.v -= angle.v * 1.6 * dt * 6;
		this.nod.step(dt);
		this.stretch = lerp(this.stretch, 1, 1 - Math.exp(-22 * dt));
		if (this.pull && this.state === "rooted") this.resist(this.pull);
	}

	/** A pulled stem gives, more and more unwillingly, until it tears. */
	private resist(pull: Point): void {
		const dx = pull.x - this.root.x;
		const dy = Math.min(-2, pull.y - this.root.y);
		const reach = Math.hypot(dx, dy) / this.long.x;
		const before = this.angle.x;
		this.angle.x = lerp(before, clamp(Math.atan2(dx, -dy), -1.45, 1.45), 0.35);
		this.angle.v = (this.angle.x - before) * 30;
		this.stretch = reach > 1 ? 1 + (reach - 1) * 0.62 : Math.max(0.55, reach);
		if (reach > TEAR && Math.hypot(dx, dy) > this.long.x + 16) this.tear();
	}

	private dangle(dt: number): void {
		const hand = this.pull ?? this.tip;
		const k = 1 - Math.exp(-26 * dt);
		const dx = (hand.x - this.tip.x) * k;
		this.tip.x += dx;
		this.tip.y += (hand.y - this.tip.y) * k;
		this.vx = dx / dt;
		// Held at the bloom, the stem trails behind the hand.
		this.angle.target = clamp(this.vx * 0.0024, -1.2, 1.2);
		this.angle.step(dt);
		this.nod.target = 0;
		this.nod.v -= this.angle.v * 6 * dt;
		this.nod.step(dt);
		this.stretch = lerp(this.stretch, 1, 0.25);
	}

	private fall(dt: number): void {
		const { stage, fx } = this.world;
		this.vy += 640 * dt;
		this.vx *= 1 - 0.7 * dt;
		this.vy *= 1 - 0.7 * dt;
		this.tip.x += this.vx * dt;
		this.tip.y += this.vy * dt;
		if (this.tip.x < 6 || this.tip.x > stage.w - 6) {
			this.tip.x = clamp(this.tip.x, 6, Math.max(6, stage.w - 6));
			this.vx *= -0.5;
			fx.petal(this.tip.x, this.tip.y, 2, petalColor(this.gene), 60);
		}
		this.angle.target = 0;
		this.angle.v += this.vx * 0.05 * dt;
		this.angle.step(dt);
		this.nod.step(dt);
		if (this.root.y >= this.world.ground(this.root.x) + 1) this.takeRoot();
	}

	private place(): void {
		const long = Math.max(1, this.long.x) * this.stretch;
		const a = this.angle.x;
		const { root, mid, tip } = this;
		if (this.state === "held" || this.state === "loose") {
			root.x = tip.x - Math.sin(a) * long;
			root.y = tip.y + Math.cos(a) * long;
		} else {
			root.x = this.x;
			root.y = this.world.ground(this.x) + 2;
			tip.x = root.x + Math.sin(a) * long;
			tip.y = root.y - Math.cos(a) * long;
		}
		// The stem leaves the ground steeper than it ends.
		const bow = -Math.sin(a) * long * 0.22 + this.gene.side * long * 0.05 - this.nod.x * long * 0.08;
		mid.x = (root.x + tip.x) / 2 + Math.cos(a) * bow;
		mid.y = (root.y + tip.y) / 2 + Math.sin(a) * bow;
	}

	private regrow(dt: number): void {
		const { clock } = this;
		if (!clock) {
			this.ripensIn -= dt;
			if (this.ripensIn < 0 && this.rooted) this.ripen();
			return;
		}
		if (clock.left > 0) return;
		clock.since += dt;
		if (clock.since < 9) return;
		this.clock = null;
		this.open.x = 0;
		this.settled = false;
		this.ripensIn = between(45, 90);
	}
	/** A dandelion turns from a flower into a clock. */
	ripen(): void {
		this.clock = { off: Array<boolean>(CLOCK_SEEDS).fill(false), left: CLOCK_SEEDS, since: 0 };
		this.open.x = 0.2;
	}
	/** Where seed i sits on the clock, seen from the middle. */
	seedAt(i: number): Point {
		const a = i * 2.39996 + this.gene.seed;
		const d = (0.42 + 0.58 * Math.sqrt((i + 0.5) / CLOCK_SEEDS)) * this.gene.size * this.scale * clamp(this.open.x, 0, 1.2);
		return { x: Math.cos(a) * d, y: Math.sin(a) * d };
	}

	// ---- drawing ----
	draw(g: CanvasRenderingContext2D): void {
		if (this.dormant) return;
		const fade = this.state === "wilting" ? clamp((1 - this.wilt) * 3, 0, 1) : 1;
		if (fade < 1) g.globalAlpha = fade;
		this.drawStem(g);
		g.save();
		g.translate(this.tip.x, this.tip.y);
		if (this.clock) this.drawClock(g);
		else {
			g.rotate(this.facing);
			const s = this.scale;
			g.scale(this.gene.species === "bluebell" ? s * this.gene.side : s, s);
			this.drawHead(g);
			if (this.gene.species === "sunflower") this.drawFace(g);
		}
		g.restore();
		g.globalAlpha = 1;
	}

	/** While it opens the bloom is drawn petal by petal, and once it is open it is a picture. */
	private drawHead(g: CanvasRenderingContext2D): void {
		const { open } = this;
		if (!this.settled && open.target === 1 && Math.abs(open.x - 1) < 0.015 && Math.abs(open.v) < 0.1) this.settled = true;
		if (!this.settled) return drawBloom(g, this.gene, Math.max(0, open.x));
		this.sprite ??= bake(bloomBox(this.gene), (s) => drawBloom(s, this.gene, 1));
		stamp(g, this.sprite);
	}

	private drawStem(g: CanvasRenderingContext2D): void {
		const { root, mid, tip, gene } = this;
		const thin = this.world.size * gene.girth * clamp(this.long.x / 14, 0.4, 1) * (1 / Math.sqrt(Math.max(0.7, this.stretch)));
		this.drawLeaves(g);
		g.lineCap = "round";
		g.beginPath();
		g.moveTo(root.x, root.y);
		g.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y);
		g.strokeStyle = leafColor(gene, -9);
		g.lineWidth = thin;
		g.stroke();
		const off = thin * 0.2;
		g.beginPath();
		g.moveTo(root.x - off, root.y);
		g.quadraticCurveTo(mid.x - off, mid.y, tip.x - off, tip.y);
		g.strokeStyle = leafColor(gene, 12);
		g.lineWidth = thin * 0.4;
		g.stroke();
	}

	private drawLeaves(g: CanvasRenderingContext2D): void {
		const { gene } = this;
		const unfold = clamp((this.age - 0.2) / 0.7, 0, 1);
		if (unfold === 0) return;
		const size = this.world.size * Math.sqrt(this.boost) * unfold;
		const blade = foliageOf(gene) === "blade";
		for (let i = 0; i < gene.leaves; i++) {
			const side = (i % 2 ? -1 : 1) * gene.side;
			const at = this.along(blade ? 0.02 : 0.16 + (0.5 * i) / gene.leaves);
			g.save();
			g.translate(at.x, at.y);
			g.rotate(at.angle + this.nod.x * 0.12);
			g.scale(side * size, size);
			if (blade) bladeLeaf(g, gene, Math.max(11, Math.min(26, gene.height * (0.66 - i * 0.09))), 0.3 + i * 0.16);
			else ovalLeaf(g, gene, 8.5 + gene.size * 0.45 - i * 1.3, 0.95 - this.angle.v * 0.03);
			g.restore();
		}
	}

	private drawClock(g: CanvasRenderingContext2D): void {
		const { clock } = this;
		if (!clock) return;
		const { dark } = this.world.stage;
		const r = this.gene.size * this.scale;
		g.fillStyle = "#a8935c";
		g.beginPath();
		g.arc(0, 0, r * 0.2, 0, TAU);
		g.fill();
		if (clock.left > 0) {
			g.fillStyle = dark ? "rgba(235, 243, 255, 0.13)" : "rgba(130, 150, 185, 0.16)";
			g.beginPath();
			g.arc(0, 0, r * 0.98 * clamp(this.open.x, 0, 1.2), 0, TAU);
			g.fill();
		}
		g.strokeStyle = dark ? "rgba(240, 246, 255, 0.85)" : "rgba(108, 124, 158, 0.85)";
		g.lineWidth = 0.36;
		g.beginPath();
		for (let i = 0; i < CLOCK_SEEDS; i++) {
			if (clock.off[i]) continue;
			const p = this.seedAt(i);
			g.moveTo(p.x * 0.2, p.y * 0.2);
			tuft(g, p.x, p.y, Math.atan2(p.y, p.x), 2.7 * this.world.size);
		}
		g.stroke();
	}

	private drawFace(g: CanvasRenderingContext2D): void {
		const k = clamp(this.awake * 3, 0, 1);
		if (k === 0) return;
		const look = glance(this.world.stage, this.tip.x, this.tip.y);
		const s = this.gene.size * 0.47;
		g.globalAlpha *= k;
		g.translate(look.x * s * 0.16, look.y * s * 0.12);
		for (const side of [-1, 1]) {
			g.fillStyle = "#fff4dc";
			g.beginPath();
			g.ellipse(side * s * 0.36, -s * 0.14, s * 0.25, s * 0.29 * k, 0, 0, TAU);
			g.fill();
			eye(g, side * s * 0.36 + look.x * s * 0.08, -s * 0.12 + look.y * s * 0.08, s * 0.17, 0, look);
			g.fillStyle = "rgba(255, 130, 110, 0.55)";
			g.beginPath();
			g.ellipse(side * s * 0.62, s * 0.24, s * 0.16, s * 0.1, 0, 0, TAU);
			g.fill();
		}
		g.strokeStyle = "#ffdca0";
		g.lineWidth = s * 0.11;
		g.lineCap = "round";
		g.beginPath();
		g.arc(0, s * 0.16, s * 0.24, 0.12 * Math.PI, 0.88 * Math.PI);
		g.stroke();
		g.globalAlpha /= k;
	}
}

/** A long leaf from the ground, arching over at its end. */
export function bladeLeaf(g: CanvasRenderingContext2D, gene: Genome, long: number, splay: number): void {
	const x = long * splay;
	g.fillStyle = leafColor(gene, -3);
	g.beginPath();
	g.moveTo(-1.6, 1);
	g.quadraticCurveTo(-0.5 + x * 0.1, -long * 0.75, x, -long * 0.9);
	g.quadraticCurveTo(x * 0.75, -long * 0.55, 1.7, 1);
	g.fill();
	g.fillStyle = leafColor(gene, 7);
	g.beginPath();
	g.moveTo(-1.6, 1);
	g.quadraticCurveTo(-0.5 + x * 0.1, -long * 0.75, x, -long * 0.9);
	g.quadraticCurveTo(x * 0.42, -long * 0.6, -0.1, 1);
	g.fill();
}

/** A leaf on the stem, its upper half in the light. */
export function ovalLeaf(g: CanvasRenderingContext2D, gene: Genome, long: number, angle: number): void {
	g.rotate(angle);
	g.fillStyle = leafColor(gene, -5);
	g.beginPath();
	g.moveTo(0, 0);
	g.bezierCurveTo(long * 0.34, -long * 0.2, long * 0.3, -long * 0.75, 0, -long);
	g.bezierCurveTo(-long * 0.3, -long * 0.75, -long * 0.26, -long * 0.2, 0, 0);
	g.fill();
	g.fillStyle = leafColor(gene, 7);
	g.beginPath();
	g.moveTo(0, 0);
	g.bezierCurveTo(-long * 0.26, -long * 0.2, -long * 0.3, -long * 0.75, 0, -long);
	g.quadraticCurveTo(long * 0.05, -long * 0.5, 0, 0);
	g.fill();
}

/** The parachute of a seed at (x, y), opening outwards along a; traced, not stroked. */
export function tuft(g: CanvasRenderingContext2D, x: number, y: number, a: number, s: number): void {
	g.lineTo(x, y);
	for (const spread of [-0.95, -0.45, 0, 0.45, 0.95]) {
		g.moveTo(x, y);
		g.lineTo(x + Math.cos(a + spread) * s, y + Math.sin(a + spread) * s);
	}
}
