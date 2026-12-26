/** The bouquet: flowers on stalks, the bough of bells, and the grass at their foot. */
import { Spring, clamp, easeOutBack } from "./kit";
import { bell, bloomBox, drawBloom, facesViewer, foliageOf, leafColor, type Genome, type Hsl } from "./spring-blooms";
import { bladeLeaf, ovalLeaf } from "./spring-flower";
import { bake, stamp, type Box, type Sprite } from "./spring-world";
import type { Point } from "./stage";

type G = CanvasRenderingContext2D;
type Dye = readonly [color: Hsl, accent: Hsl];

/** Sprites are baked for the scale they are shown at: shrinking a sharper one looks grainy. */
const OVERSAMPLE = 1.4;

/** Keeps pictures until the canvas shows them at another scale. */
export class Album {
	private pictures = new Map<string, Sprite>();
	private scale = 0;

	/** To be called at the start of a frame, with the scene's own transform set. */
	open(g: G): void {
		const { a } = g.getTransform();
		if (Math.abs(a - this.scale) < 0.01) return;
		this.scale = a;
		this.pictures.clear();
	}
	show(g: G, name: string, box: Box, draw: (g: G) => void): void {
		let picture = this.pictures.get(name);
		if (!picture) this.pictures.set(name, (picture = bake(box, draw, this.scale * OVERSAMPLE)));
		stamp(g, picture);
	}
}

const LEAF: Hsl = [122, 40, 40];
const gene = (own: Pick<Genome, "species" | "petals" | "size" | "girth" | "leaves"> & Partial<Genome>): Genome => ({
	seed: 3,
	color: [0, 0, 0],
	accent: [0, 0, 0],
	height: 0,
	leaf: LEAF,
	lean: 0,
	side: 1,
	tilt: 0,
	...own,
});

export interface StalkPlan {
	gene: Genome;
	/** Where the stem leaves the ground, and where the bloom sits. */
	foot: number;
	tip: Point;
	/** How far the stem bows out sideways on its way. */
	bow: number;
	dyes: readonly Dye[];
	/** Seconds after which it starts to grow. */
	from: number;
	/** How far it is open once it has grown; less than 1 leaves a bud for later. */
	open: number;
}

const GROW_S = 0.5;
const CLOSE_S = 0.55;

/** One flower. The stalk is a picture that sways about its foot, and the bloom follows a little late. */
export class Stalk {
	/** Radians around the foot. */
	readonly sway = new Spring(0, 0, 55, 5);
	private nod = new Spring(0, 0, 70, 5.5);
	private pop = new Spring(1, 1, 220, 11);
	readonly open: Spring;
	private age: number;
	private dye = 0;
	/** While closing for a new colour. */
	private closing = 0;
	/** How far it wants to be open when nothing else is going on. */
	rest: number;

	constructor(
		private name: string,
		readonly plan: StalkPlan,
	) {
		this.age = -plan.from;
		this.open = new Spring(0, 0, 130, 10);
		this.rest = plan.open;
	}

	get busy(): boolean {
		return this.closing > 0 || this.age < 1.4 || Math.abs(this.sway.v) > 0.35 || Math.abs(this.open.v) > 0.25;
	}
	/** Its present colours. */
	get dyes(): Dye {
		return this.plan.dyes[this.dye];
	}
	/** Whether it can carry a butterfly. */
	get inviting(): boolean {
		return this.closing <= 0 && this.age > GROW_S && this.open.x > 0.85;
	}
	private get size(): number {
		return this.plan.gene.size;
	}
	/** A point given relative to the tip, brought to where the swaying flower has it. */
	private place(x: number, y: number): Point {
		const { foot, tip } = this.plan;
		const a = this.sway.x;
		const dx = tip.x + x - foot;
		const dy = tip.y + y;
		return { x: foot + dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
	}
	get heart(): Point {
		return this.place(0, facesViewer(this.plan.gene) ? 0 : -this.size * 0.85);
	}
	/** Where a butterfly sits. */
	get perch(): Point {
		return this.place(0, facesViewer(this.plan.gene) ? -this.size * 0.45 : -this.size * 1.6);
	}
	hit(p: Point): boolean {
		const { heart } = this;
		return Math.hypot(p.x - heart.x, p.y - heart.y) < this.size * 0.95 + 1;
	}
	greet(side: number): void {
		this.nod.v += side * 1.9;
		this.pop.v += 1.1;
	}
	push(v: number): void {
		this.sway.v += v;
	}
	/** Folds up, to open again in the next colour. */
	change(): void {
		if (this.closing > 0) return;
		this.closing = CLOSE_S;
		this.pop.v -= 2;
	}

	/** True in the moment it starts to open in its new colour. */
	step(dt: number, breeze: number, pull: number | null): boolean {
		this.age += dt;
		let turned = false;
		if (this.closing > 0 && (this.closing -= dt) <= 0) {
			this.dye = (this.dye + 1) % this.plan.dyes.length;
			this.pop.v += 5;
			turned = true;
		}
		this.open.target = this.closing > 0 ? 0 : this.age > GROW_S * 0.6 ? this.rest : 0;
		// It folds quickly but without swinging past its bud.
		this.open.damping = this.closing > 0 ? 19 : this.rest < 1 ? 14 : 10;
		this.sway.target = pull ?? breeze;
		this.sway.step(dt);
		this.nod.target = 0;
		this.nod.v -= this.sway.v * 8 * dt;
		this.nod.step(dt);
		this.pop.step(dt);
		this.open.step(dt);
		return turned;
	}

	draw(g: G, album: Album): void {
		const { plan, name } = this;
		if (this.age <= 0) return;
		const grown = easeOutBack(this.age / GROW_S);
		const { foot, tip } = plan;
		g.save();
		g.translate(foot, 0);
		g.rotate(this.sway.x + (1 - Math.min(1, grown)) * 0.5 * plan.gene.side);
		g.scale(0.5 + 0.5 * grown, Math.max(0.02, grown));
		const wide = 17 + Math.abs(tip.x - foot);
		album.show(g, name, [-wide, tip.y - 4, wide, 2], (s) => paintStalk(s, plan));
		g.translate(tip.x - foot, tip.y);
		g.rotate(plan.gene.tilt + this.nod.x);
		const s = Math.max(0.2, this.pop.x);
		g.scale(s, s);
		this.drawBloom(g, album);
		g.restore();
	}
	private drawBloom(g: G, album: Album): void {
		const [color, accent] = this.dyes;
		const own = { ...this.plan.gene, color, accent };
		const open = clamp(this.open.x, 0, 1.3);
		const settled = Math.abs(open - this.rest) < 0.02 && Math.abs(this.open.v) < 0.15 && this.closing <= 0;
		if (settled) album.show(g, `${this.name} ${this.dye} ${this.rest}`, bloomBox(own), (s) => drawBloom(s, own, this.rest));
		else drawBloom(g, own, open);
	}
}

/** A stem that thins towards its bloom, with light on its left. */
function paintStem(g: G, at: Genome, width: number, trace: (off: number) => void): void {
	g.lineCap = "round";
	g.strokeStyle = leafColor(at, -10);
	g.lineWidth = width;
	trace(0);
	g.strokeStyle = leafColor(at, 13);
	g.lineWidth = width * 0.36;
	trace(-width * 0.2);
}

function paintStalk(g: G, { gene: own, foot, tip, bow }: StalkPlan): void {
	const x = tip.x - foot;
	const mid = { x: x * 0.42 + bow, y: tip.y * 0.55 };
	const at = (u: number): Point & { angle: number } => ({
		x: 2 * (1 - u) * u * mid.x + u * u * x,
		y: 2 * (1 - u) * u * mid.y + u * u * tip.y,
		angle: Math.atan2((1 - u) * mid.x + u * (x - mid.x), -((1 - u) * mid.y + u * (tip.y - mid.y))),
	});
	for (let i = 0; i < own.leaves; i++) {
		const side = (i % 2 ? -1 : 1) * own.side;
		const blade = foliageOf(own) === "blade";
		const from = at(blade ? 0.01 : 0.3 + 0.24 * i);
		g.save();
		g.translate(from.x, from.y);
		g.rotate(blade ? from.angle * 0.5 : from.angle);
		g.scale(side, 1);
		if (blade) bladeLeaf(g, own, -tip.y * (0.66 - i * 0.14), 0.3 + i * 0.16);
		else ovalLeaf(g, own, 12.5 - i * 2, 0.9);
		g.restore();
	}
	paintStem(g, own, own.girth, (off) => {
		g.beginPath();
		g.moveTo(off, 1);
		g.quadraticCurveTo(mid.x + off, mid.y, x + off, tip.y);
		g.stroke();
	});
}

/** The flowers behind and beside the bough, the tallest first. */
export const BOUQUET: readonly StalkPlan[] = [
	{
		gene: gene({ species: "poppy", petals: 6, size: 12.4, girth: 1.9, leaves: 1, side: 1, seed: 8, tilt: 0.12 }),
		foot: 5,
		tip: { x: 25, y: -52 },
		bow: -3,
		dyes: [
			[[10, 88, 62], [10, 88, 62]],
			[[340, 78, 68], [340, 78, 68]],
			[[32, 95, 64], [32, 95, 64]],
		],
		from: 0.2,
		open: 1,
	},
	{
		gene: gene({ species: "tulip", petals: 6, size: 9.2, girth: 2.3, leaves: 2, side: 1, tilt: 0.2 }),
		foot: 10,
		tip: { x: 40, y: -26 },
		bow: 5,
		dyes: [
			[[46, 96, 62], [38, 100, 74]],
			[[335, 74, 70], [340, 92, 86]],
			[[276, 52, 66], [296, 66, 82]],
		],
		from: 0.34,
		open: 1,
	},
	{
		gene: gene({ species: "daisy", petals: 13, size: 8.4, girth: 1.7, leaves: 1, side: -1, seed: 5, tilt: -0.1 }),
		foot: 3,
		tip: { x: 9, y: -25 },
		bow: 1,
		dyes: [
			[[45, 40, 96], [335, 70, 87]],
			[[335, 78, 84], [335, 80, 72]],
			[[212, 70, 88], [220, 72, 76]],
		],
		from: 0.46,
		open: 1,
	},
];

/** The little one on its own, still a bud when the others are open. */
export const LONER: StalkPlan = {
	gene: gene({ species: "crocus", petals: 6, size: 6.6, girth: 2.4, leaves: 3, side: -1, tilt: -0.08 }),
	foot: -80,
	tip: { x: -81, y: -9.5 },
	bow: 0,
	dyes: [
		[[270, 58, 66], [282, 78, 84]],
		[[42, 96, 60], [48, 100, 76]],
		[[325, 62, 74], [330, 85, 88]],
	],
	from: 0.75,
	open: 0.3,
};

// ---- the bough ----

/** Where along the bough the bird stands: on the level part, just past its highest point. */
const PERCH_AT = 0.64;
const BELLS = [
	{ at: 0.81, size: 8.4 },
	{ at: 0.91, size: 7.6 },
	{ at: 1, size: 6.2 },
];
/** The little stalk each one hangs from, in tenths of its size. */
const PEDICEL = 2.6;
const BELL_DYES: readonly Dye[] = [
	[[255, 60, 68], [268, 82, 82]],
	[[325, 66, 72], [330, 88, 86]],
	[[212, 76, 64], [205, 92, 80]],
];
const BELL_GENE = gene({ species: "bluebell", petals: 4, size: 1, girth: 2.7, leaves: 2, side: -1 });
/** The next bell rings this much later than the one before it. */
const CHIME_S = 0.13;

/** The arching stem that carries the bird and gives under it. */
export class Bough {
	/** How far its end hangs down from where it would be with nobody on it. */
	readonly sag = new Spring(0, 0, 95, 6);
	private age = -0.05;
	private bells = BELLS.map(() => ({ swing: new Spring(0, 0, 60, 3.2), dye: 0 }));
	private chime = -1;

	get busy(): boolean {
		return this.age < 1.2 || this.chime >= 0 || Math.abs(this.sag.v) > 5;
	}
	private along(u: number): Point & { angle: number } {
		const s = this.sag.x;
		const p1 = { x: 10, y: -31 };
		const p2 = { x: -6, y: -60 + s * 0.75 };
		const p3 = { x: -53 + s * 0.2, y: -38 + s * 1.5 };
		const k = 1 - u;
		const [b, c, d] = [3 * k * k * u, 3 * k * u * u, u * u * u];
		const dx = k * k * p1.x + 2 * k * u * (p2.x - p1.x) + u * u * (p3.x - p2.x);
		const dy = k * k * p1.y + 2 * k * u * (p2.y - p1.y) + u * u * (p3.y - p2.y);
		return { x: b * p1.x + c * p2.x + d * p3.x, y: b * p1.y + c * p2.y + d * p3.y, angle: Math.atan2(dy, dx) };
	}
	/** The stem's place and slope under the bird; the slope is 0 where it is level. */
	get perch(): Point & { slope: number } {
		const at = this.along(PERCH_AT);
		return { x: at.x, y: at.y - 1, slope: Math.atan2(-Math.sin(at.angle), -Math.cos(at.angle)) };
	}
	get bellAt(): Point {
		const at = this.along(0.93);
		return { x: at.x, y: at.y + 7 };
	}
	hit(p: Point): boolean {
		const at = this.bellAt;
		return Math.hypot((p.x - at.x) / 1.35, p.y - at.y) < 10.5;
	}
	greet(side: number): void {
		for (const b of this.bells) b.swing.v += side * 1.6;
	}
	/** The bells ring one after the other, and each changes its colour as it does. */
	ring(): void {
		if (this.chime < 0) this.chime = 0;
	}
	/** Touches the first bell only. */
	tap(): void {
		this.bells[0].swing.v += 4;
	}

	/** Calls rung with the place of each bell that rings in this step. */
	step(dt: number, breeze: number, load: number, rung: (p: Point) => void): void {
		this.age += dt;
		this.sag.target = load;
		this.sag.step(dt);
		this.bells.forEach((b, i) => {
			b.swing.target = breeze * 2.2;
			b.swing.v -= this.sag.v * 0.12 * dt * (i + 1);
			b.swing.step(dt);
			b.swing.x = clamp(b.swing.x, -0.8, 0.8);
		});
		if (this.chime < 0) return;
		const before = Math.floor(this.chime / CHIME_S);
		this.chime += dt;
		const now = Math.floor(this.chime / CHIME_S);
		if (now !== before || this.chime === dt) {
			const b = this.bells[this.chime === dt ? 0 : now];
			if (!b) {
				this.chime = -1;
				return;
			}
			b.swing.v += now % 2 ? -5.5 : 5.5;
			b.dye = (b.dye + 1) % BELL_DYES.length;
			const at = this.along(BELLS[now].at);
			rung({ x: at.x, y: at.y + BELLS[now].size });
		}
	}

	draw(g: G, album: Album): void {
		const grown = easeOutBack(this.age / GROW_S);
		if (grown <= 0) return;
		g.save();
		g.scale(grown, grown);
		const points = [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.85, 1].map((u) => this.along(u));
		paintStem(g, BELL_GENE, BELL_GENE.girth, (off) => {
			g.beginPath();
			g.moveTo(points[0].x + off, 1);
			for (let i = 1; i < points.length - 1; i++) g.quadraticCurveTo(points[i].x + off, points[i].y + off * 0.8, (points[i].x + points[i + 1].x) / 2 + off, (points[i].y + points[i + 1].y) / 2 + off * 0.8);
			g.lineTo(points[7].x + off, points[7].y + off * 0.8);
			g.stroke();
		});
		for (let i = this.bells.length - 1; i >= 0; i--) {
			const { swing, dye } = this.bells[i];
			const { at, size } = BELLS[i];
			const hang = this.along(at);
			const open = easeOutBack((this.age - 0.35 - i * 0.08) / 0.4);
			if (open <= 0) continue;
			g.save();
			g.translate(hang.x, hang.y);
			g.rotate(swing.x + 0.04 + i * 0.07);
			g.scale(size * 0.1 * open, size * 0.1 * open);
			const [color, accent] = BELL_DYES[dye];
			album.show(g, `bell ${dye}`, [-8.5, -1, 8.5, 13 + PEDICEL], (s) => paintBell(s, { ...BELL_GENE, color, accent }));
			g.restore();
		}
		g.restore();
	}
}

function paintBell(g: G, own: Genome): void {
	g.strokeStyle = leafColor(own, 2);
	g.lineWidth = 1.7;
	g.lineCap = "round";
	g.beginPath();
	g.moveTo(0, 0);
	g.lineTo(0, PEDICEL + 1);
	g.stroke();
	g.translate(0, PEDICEL);
	bell(g, own, 10);
}

// ---- the grass ----

/** x at the foot, length, lean of the tip and tone of a blade. Set by hand: the outline is the drawing. */
type Blade = readonly [x: number, long: number, lean: number, tone: number];
const BEHIND: readonly Blade[] = [
	[-15, 9, -7, 1],
	[-11, 17, -9, 0],
	[-7, 13, -2, 1],
	[-3, 23, -7, 0],
	[2, 15, 2, 1],
	[7, 21, 4, 0],
	[12, 14, 5, 1],
	[16, 19, 9, 0],
	[21, 10, 8, 1],
];
const BEFORE: readonly Blade[] = [
	[-18, 5, -5, 2],
	[-13, 9, -4, 3],
	[-9, 12, -6, 2],
	[-4, 8, 1, 3],
	[0, 12, -2, 2],
	[4, 7, 2, 3],
	[9, 11, 3, 2],
	[14, 8, 2, 3],
	[18, 11, 7, 2],
	[23, 5, 5, 3],
];
const BY_THE_LONER: readonly Blade[] = [
	[-86.5, 6, -4, 2],
	[-83.5, 10.5, -3, 0],
	[-76.5, 8.5, 3, 2],
	[-73.5, 5.5, 4, 3],
];
const TONES = {
	dark: [
		["#4f9455", "#28623c"],
		["#5fa75a", "#2c6b3d"],
		["#a4d76c", "#3f8a42"],
		["#83c25e", "#357c3e"],
	],
	light: [
		["#5fa861", "#3b8449"],
		["#74b965", "#438d4b"],
		["#a5d86a", "#4f9f47"],
		["#8acb62", "#479545"],
	],
} as const;

interface Tuft {
	blades: readonly Blade[];
	box: Box;
	middle: number;
	/** Half its width at the ground. */
	reach: number;
	/** Whether the cushion it grows from is drawn with it. */
	cushion: boolean;
	from: number;
}

/** A cushion of moss that runs out into nothing on both sides, so the tuft has a root but no edge. */
function paintCushion(g: G, { middle, reach }: Tuft, dark: boolean): void {
	const tones = TONES[dark ? "dark" : "light"];
	const high = 2.2 + reach * 0.1;
	const fill = g.createLinearGradient(0, -high, 0, 0);
	fill.addColorStop(0, tones[3][1]);
	fill.addColorStop(1, tones[0][1]);
	g.fillStyle = fill;
	g.beginPath();
	g.moveTo(middle - reach * 1.25, -0.9);
	g.quadraticCurveTo(middle - reach * 0.6, -high * 1.25, middle, -high);
	g.quadraticCurveTo(middle + reach * 0.7, -high * 1.1, middle + reach * 1.25, -0.9);
	g.quadraticCurveTo(middle, 0.9, middle - reach * 1.25, -0.9);
	g.fill();
}
function paintTuft(g: G, tuft: Tuft, dark: boolean): void {
	const tones = TONES[dark ? "dark" : "light"];
	if (tuft.cushion) paintCushion(g, tuft, dark);
	for (const [x, long, lean, tone] of tuft.blades) {
		const fill = g.createLinearGradient(0, -long, 0, 0);
		fill.addColorStop(0, tones[tone][0]);
		fill.addColorStop(1, tones[tone][1]);
		g.fillStyle = fill;
		const half = 1 + long * 0.05;
		// All blades come from one root: they start closer together than they end, and in a point.
		const out = (x - tuft.middle) / tuft.reach;
		const root = x - out * 2.5;
		const low = -0.2 - out * out * 1.3;
		g.beginPath();
		g.moveTo(root, low);
		g.bezierCurveTo(x - half * 1.5, -long * 0.3, x - half * 0.6, -long * 0.65, x + lean, -long);
		g.bezierCurveTo(x + half * 1.1 + lean * 0.3, -long * 0.6, x + half * 1.5, -long * 0.25, root, low);
		g.fill();
	}
}

const TUFTS = {
	behind: { blades: BEHIND, box: [-26, -26, 34, 1], middle: 3, reach: 20, cushion: false, from: 0 },
	before: { blades: BEFORE, box: [-26, -15, 34, 1], middle: 3, reach: 21, cushion: true, from: 0.1 },
	loner: { blades: BY_THE_LONER, box: [-94, -13, -66, 1], middle: -80, reach: 8, cushion: true, from: 0.65 },
} satisfies Record<string, Tuft>;

/** A tuft leans as a whole: single blades moving at this size only flicker. */
export function drawTuft(g: G, album: Album, which: keyof typeof TUFTS, lean: number, t: number, dark: boolean): void {
	const { box, middle, from } = TUFTS[which];
	const grown = easeOutBack((t - from) / 0.45);
	if (grown <= 0) return;
	g.save();
	g.translate(middle, 0);
	g.transform(grown, 0, -lean, grown, 0, 0);
	g.translate(-middle, 0);
	album.show(g, `${which} ${dark}`, box, (s) => paintTuft(s, TUFTS[which], dark));
	g.restore();
}
