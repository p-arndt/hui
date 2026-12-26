/** The flowers' looks: a genome per flower and the art that turns it into a bloom. */
import { TAU, between, clamp, pick } from "./kit";
import type { Box } from "./spring-world";

export type Species =
	| "tulip"
	| "daisy"
	| "poppy"
	| "bluebell"
	| "crocus"
	| "sunflower"
	| "daffodil"
	| "allium"
	| "lupin"
	| "cosmos"
	| "dandelion";

export type Hsl = readonly [h: number, s: number, l: number];

export interface Genome {
	species: Species;
	/** Fixes every small irregularity of this one flower. */
	seed: number;
	color: Hsl;
	/** A second colour: edges, trumpets, tips. */
	accent: Hsl;
	petals: number;
	/** Radius of the open bloom. */
	size: number;
	height: number;
	girth: number;
	leaf: Hsl;
	leaves: number;
	lean: number;
	/** Which way it curls and hangs. */
	side: 1 | -1;
	tilt: number;
}

interface Plan {
	height: [number, number];
	size: [number, number];
	petals: [number, number];
	girth: number;
	foliage: "blade" | "oval";
	leaves: [number, number];
	colors: readonly (readonly [Hsl, Hsl])[];
	/** The bloom's extent in units of its size. */
	box: Box;
	/** Whether it faces the viewer, so that insects sit in its middle, not on its top. */
	open: boolean;
	draw(g: CanvasRenderingContext2D, gene: Genome, open: number): void;
}

const hsl = ([h, s, l]: Hsl, light = 0, sat = 0): string => `hsl(${h} ${clamp(s + sat, 0, 100)}% ${clamp(l + light, 0, 100)}%)`;
const smooth = (k: number): number => k * k * (3 - 2 * k);
const noise = (seed: number, i: number): number => {
	const s = Math.sin(seed * 91.7 + i * 12.9898) * 43758.5453;
	return s - Math.floor(s);
};

type G = CanvasRenderingContext2D;
type Tip = "round" | "point" | "notch" | "ruffle";

/** One petal from the origin upwards. */
function petal(g: G, len: number, w: number, tip: Tip): void {
	g.beginPath();
	g.moveTo(0, 0);
	if (tip === "round") {
		g.bezierCurveTo(-w * 0.35, -len * 0.2, -w * 0.85, -len * 0.98, 0, -len);
		g.bezierCurveTo(w * 0.85, -len * 0.98, w * 0.35, -len * 0.2, 0, 0);
	} else if (tip === "point") {
		g.bezierCurveTo(-w * 0.75, -len * 0.3, -w * 0.5, -len * 0.72, 0, -len);
		g.bezierCurveTo(w * 0.5, -len * 0.72, w * 0.75, -len * 0.3, 0, 0);
	} else if (tip === "notch") {
		g.bezierCurveTo(-w * 0.3, -len * 0.25, -w * 0.8, -len * 0.8, -w * 0.38, -len * 0.97);
		g.quadraticCurveTo(-w * 0.26, -len * 1.03, -w * 0.13, -len * 0.95);
		g.quadraticCurveTo(0, -len * 1.06, w * 0.13, -len * 0.95);
		g.quadraticCurveTo(w * 0.26, -len * 1.03, w * 0.38, -len * 0.97);
		g.bezierCurveTo(w * 0.8, -len * 0.8, w * 0.3, -len * 0.25, 0, 0);
	} else {
		g.bezierCurveTo(-w * 0.55, -len * 0.1, -w * 0.78, -len * 0.72, -w * 0.42, -len * 0.9);
		g.quadraticCurveTo(-w * 0.24, -len * 1.06, -w * 0.1, -len * 0.95);
		g.quadraticCurveTo(w * 0.08, -len * 0.9, w * 0.2, -len * 1.01);
		g.quadraticCurveTo(w * 0.36, -len * 1.02, w * 0.45, -len * 0.86);
		g.bezierCurveTo(w * 0.78, -len * 0.7, w * 0.55, -len * 0.1, 0, 0);
	}
}

/** The light comes from the upper left; a petal turned away from it lies in shade. */
function relight(g: G, angle: number): void {
	const lit = Math.cos(angle + 0.7);
	g.fillStyle = lit < 0 ? `rgba(50, 10, 70, ${-lit * 0.2})` : `rgba(255, 255, 255, ${lit * 0.14})`;
	g.fill();
}

interface Row {
	n: number;
	len: number;
	wide: number;
	tip: Tip;
	/** From the middle outwards. */
	colors: readonly string[];
	twist?: number;
	vein?: string;
}

/** A ring of petals. Closed they all point up as a bud, and they fan out as open goes to 1. */
function ring(g: G, gene: Genome, open: number, row: Row): void {
	const fill = g.createRadialGradient(0, 0, 0.08, 0, 0, row.len);
	row.colors.forEach((c, i) => fill.addColorStop(i / (row.colors.length - 1), c));
	const fan = smooth(clamp(open, 0, 1));
	const spread = 0.45 + 0.55 * open;
	g.lineWidth = 0.045;
	for (let i = 0; i < row.n; i++) {
		const j = noise(gene.seed, i + row.n * 3);
		let a = ((i + (row.twist ?? 0)) / row.n) * TAU + (j - 0.5) * (1.1 / row.n);
		if (a > Math.PI) a -= TAU;
		a *= fan;
		const len = row.len * spread * (0.9 + 0.18 * noise(gene.seed + 1, i));
		g.save();
		g.rotate(a);
		petal(g, len, row.wide * spread, row.tip);
		g.fillStyle = fill;
		g.fill();
		relight(g, a);
		g.strokeStyle = "rgba(60, 10, 60, 0.2)";
		g.stroke();
		if (row.vein) {
			g.strokeStyle = row.vein;
			g.beginPath();
			g.moveTo(0, -len * 0.3);
			g.lineTo(0, -len * 0.82);
			g.stroke();
		}
		g.restore();
	}
}

/** The domed middle of a flower, dotted in the spiral that real florets stand in. */
function dome(g: G, r: number, colors: readonly [string, string, string], dots: number, dot: string): void {
	const fill = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 1.05);
	colors.forEach((c, i) => fill.addColorStop(i / 2, c));
	g.fillStyle = "rgba(60, 20, 20, 0.25)";
	g.beginPath();
	g.arc(0.03, 0.06, r * 1.1, 0, TAU);
	g.fill();
	g.fillStyle = fill;
	g.beginPath();
	g.arc(0, 0, r, 0, TAU);
	g.fill();
	g.fillStyle = dot;
	g.beginPath();
	for (let i = 1; i < dots; i++) {
		const d = r * 0.93 * Math.sqrt(i / dots);
		const a = i * 2.39996;
		const s = r * (0.05 + 0.04 * (i / dots));
		g.moveTo(Math.cos(a) * d + s, Math.sin(a) * d);
		g.arc(Math.cos(a) * d, Math.sin(a) * d, s, 0, TAU);
	}
	g.fill();
}

function sepals(g: G, gene: Genome, w: number): void {
	g.fillStyle = hsl(gene.leaf, -2);
	g.beginPath();
	g.moveTo(-w, -0.32);
	g.quadraticCurveTo(-w * 0.7, 0.22, 0, 0.24);
	g.quadraticCurveTo(w * 0.7, 0.22, w, -0.32);
	g.quadraticCurveTo(0, 0.08, -w, -0.32);
	g.fill();
}

function drawDaisy(g: G, gene: Genome, open: number): void {
	const c = gene.color;
	const n = gene.petals;
	ring(g, gene, open, { n, len: 1, wide: 0.5, tip: "round", colors: [hsl(c, -16), hsl(c, -5), hsl(gene.accent)], twist: 0.5 });
	ring(g, gene, open, { n: n - 2, len: 0.88, wide: 0.46, tip: "round", colors: [hsl(c, -12), hsl(c), hsl(c, 6)], vein: "rgba(120, 90, 140, 0.13)" });
	dome(g, 0.34 * Math.min(1, 0.4 + open * 0.6), ["#fff0a0", "#ffc833", "#d98a12"], 26, "rgba(170, 90, 0, 0.45)");
}

function drawSunflower(g: G, gene: Genome, open: number): void {
	const c = gene.color;
	ring(g, gene, open, { n: gene.petals, len: 1.05, wide: 0.42, tip: "point", colors: [hsl(gene.accent, -16), hsl(c, -10), hsl(c, -2)], twist: 0.5 });
	ring(g, gene, open, { n: gene.petals, len: 0.95, wide: 0.4, tip: "point", colors: [hsl(gene.accent), hsl(c), hsl(c, 10)], vein: "rgba(180, 80, 0, 0.22)" });
	dome(g, 0.47 * Math.min(1, 0.4 + open * 0.6), ["#9a6236", "#5f3719", "#38200f"], 60, "rgba(235, 170, 80, 0.4)");
}

function drawCosmos(g: G, gene: Genome, open: number): void {
	const c = gene.color;
	ring(g, gene, open, { n: gene.petals, len: 1, wide: 0.82, tip: "notch", colors: [hsl(gene.accent, -12), hsl(c, -3), hsl(c, 9)], vein: hsl(c, -13) });
	dome(g, 0.2, ["#ffe98a", "#f7b52c", "#c5760e"], 16, "rgba(150, 70, 0, 0.5)");
}

function drawPoppy(g: G, gene: Genome, open: number): void {
	const c = gene.color;
	const colors = ["#2a1020", hsl(c, -22), hsl(c, -4), hsl(c, 9)];
	ring(g, gene, open, { n: 3, len: 1, wide: 1.55, tip: "ruffle", colors, twist: 0.5 });
	ring(g, gene, open, { n: 3, len: 0.9, wide: 1.45, tip: "ruffle", colors, twist: 0.02 });
	if (open < 0.4) return;
	g.fillStyle = "#24121f";
	g.beginPath();
	for (let i = 0; i < 22; i++) {
		const a = (i / 22) * TAU;
		const d = 0.24 + 0.12 * noise(gene.seed, i);
		g.moveTo(Math.cos(a) * d + 0.045, Math.sin(a) * d);
		g.arc(Math.cos(a) * d, Math.sin(a) * d, 0.045, 0, TAU);
	}
	g.fill();
	dome(g, 0.15, ["#dbe8a0", "#9db35c", "#5f7a35"], 0, "#000");
}

function drawDaffodil(g: G, gene: Genome, open: number): void {
	const c = gene.color;
	const colors = [hsl(c, -20), hsl(c, -4), hsl(c, 6)];
	ring(g, gene, open, { n: 3, len: 1, wide: 0.8, tip: "point", colors, twist: 0.5, vein: hsl(c, -12) });
	ring(g, gene, open, { n: 3, len: 0.98, wide: 0.8, tip: "point", colors, vein: hsl(c, -12) });
	const r = 0.44 * Math.min(1.1, 0.35 + open * 0.65);
	const trumpet = g.createRadialGradient(-0.12, -0.14, 0.03, 0, 0, r * 1.05);
	trumpet.addColorStop(0, hsl(gene.accent, -24));
	trumpet.addColorStop(0.55, hsl(gene.accent, -8));
	trumpet.addColorStop(0.8, hsl(gene.accent, 4));
	trumpet.addColorStop(1, hsl(gene.accent, 14));
	g.fillStyle = "rgba(90, 40, 0, 0.25)";
	g.beginPath();
	g.arc(0.05, 0.08, r * 1.08, 0, TAU);
	g.fill();
	g.fillStyle = trumpet;
	g.beginPath();
	for (let i = 0; i <= 40; i++) {
		const a = (i / 40) * TAU;
		const d = r * (1 + 0.07 * Math.sin(a * 10));
		g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
	}
	g.fill();
	g.fillStyle = "#ffe27a";
	g.beginPath();
	for (let i = 0; i < 3; i++) {
		const a = (i / 3) * TAU - 0.5;
		g.moveTo(Math.cos(a) * 0.08 + 0.05, Math.sin(a) * 0.08);
		g.arc(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0.05, 0, TAU);
	}
	g.fill();
}

/** Tulips and crocuses: petals standing up around a cup. */
function drawCup(g: G, gene: Genome, open: number, tall: number, sharp: number): void {
	const c = gene.color;
	const o = clamp(open, 0, 1.35);
	const wide = 0.5 + 0.42 * o;
	const top = -tall * (0.72 + 0.28 * o);
	const splay = 0.62 * wide + 0.2 * (o - 0.5);
	const body = g.createLinearGradient(-wide, top, wide * 0.7, 0);
	body.addColorStop(0, hsl(gene.accent, 6));
	body.addColorStop(0.45, hsl(c, 2));
	body.addColorStop(1, hsl(c, -13));
	const inside = g.createLinearGradient(0, top, 0, 0);
	inside.addColorStop(0, hsl(c, -8));
	inside.addColorStop(1, hsl(c, -26));

	g.fillStyle = inside;
	g.beginPath();
	g.moveTo(-wide * 0.6, top * 0.4);
	g.quadraticCurveTo(-wide * 0.55, top * 0.9, -splay * 0.42, top * 0.99);
	g.quadraticCurveTo(-splay * 0.12, top * 0.9, 0, top * 0.72);
	g.quadraticCurveTo(splay * 0.12, top * 0.9, splay * 0.42, top * 0.99);
	g.quadraticCurveTo(wide * 0.55, top * 0.9, wide * 0.6, top * 0.4);
	g.fill();

	if (gene.species === "crocus" && o > 0.5) {
		g.strokeStyle = "#ff9a1f";
		g.lineWidth = 0.13;
		g.lineCap = "round";
		g.beginPath();
		for (const x of [-0.14, 0.02, 0.17]) {
			g.moveTo(0, top * 0.4);
			g.quadraticCurveTo(x * 0.5, top * 0.7, x * 1.5, top * (0.93 + x * 0.2));
		}
		g.stroke();
	}

	for (const s of [1, -1]) {
		g.beginPath();
		g.moveTo(0, 0);
		g.bezierCurveTo(s * wide * 1.02, -0.02, s * wide * 1.12, top * 0.52, s * splay, top * 1.04);
		g.bezierCurveTo(s * splay * (0.6 - sharp * 0.2), top * 0.8, s * 0.12, top * 0.42, 0, 0);
		g.fillStyle = body;
		g.fill();
		g.fillStyle = s > 0 ? "rgba(60, 0, 60, 0.18)" : "rgba(255, 255, 255, 0.1)";
		g.fill();
	}
	g.beginPath();
	g.moveTo(0, 0.02);
	g.bezierCurveTo(-wide * 0.78, -0.04, -wide * 0.72, top * 0.62, 0, top * 0.93);
	g.bezierCurveTo(wide * 0.72, top * 0.62, wide * 0.78, -0.04, 0, 0.02);
	g.fillStyle = body;
	g.fill();
	g.strokeStyle = "rgba(60, 0, 50, 0.16)";
	g.lineWidth = 0.05;
	g.stroke();
	g.strokeStyle = gene.species === "crocus" ? hsl(c, -20) : hsl(c, -9);
	g.globalAlpha *= 0.5;
	g.beginPath();
	for (const x of [-0.2, 0, 0.2]) {
		g.moveTo(x * wide * 0.6, top * 0.14);
		g.quadraticCurveTo(x * wide * 1.5, top * 0.45, x * wide * 0.7, top * (0.76 - Math.abs(x) * 0.5));
	}
	g.stroke();
	g.globalAlpha /= 0.5;
	g.fillStyle = "rgba(255, 255, 255, 0.28)";
	g.beginPath();
	g.ellipse(-wide * 0.3, top * 0.5, wide * 0.08, -top * 0.22, 0.12, 0, TAU);
	g.fill();
}

function drawTulip(g: G, gene: Genome, open: number): void {
	drawCup(g, gene, open, 1.75, 0);
}
function drawCrocus(g: G, gene: Genome, open: number): void {
	drawCup(g, gene, open, 1.95, 1);
}

/** One hanging bell from its stalk at the origin downwards. */
export function bell(g: G, gene: Genome, s: number): void {
	const c = gene.color;
	const fill = g.createLinearGradient(-s * 0.5, 0, s * 0.6, s);
	fill.addColorStop(0, hsl(gene.accent, 10));
	fill.addColorStop(0.5, hsl(c));
	fill.addColorStop(1, hsl(c, -13));
	g.fillStyle = hsl(c, -24);
	g.beginPath();
	g.ellipse(0, s * 0.93, s * 0.46, s * 0.14, 0, 0, TAU);
	g.fill();
	g.fillStyle = "#fff3b8";
	g.beginPath();
	g.arc(0, s * 1.05, s * 0.1, 0, TAU);
	g.fill();
	g.fillStyle = fill;
	g.beginPath();
	g.moveTo(0, 0);
	g.bezierCurveTo(-s * 0.62, s * 0.05, -s * 0.36, s * 0.66, -s * 0.72, s * 1.02);
	g.quadraticCurveTo(-s * 0.42, s * 1.08, -s * 0.28, s * 0.88);
	g.quadraticCurveTo(0, s * 1.24, s * 0.28, s * 0.88);
	g.quadraticCurveTo(s * 0.42, s * 1.08, s * 0.72, s * 1.02);
	g.bezierCurveTo(s * 0.36, s * 0.66, s * 0.62, s * 0.05, 0, 0);
	g.fill();
	g.fillStyle = hsl(gene.leaf, 2);
	g.beginPath();
	g.ellipse(0, s * 0.05, s * 0.24, s * 0.13, 0, 0, TAU);
	g.fill();
}

function drawBluebell(g: G, gene: Genome, open: number): void {
	const o = clamp(open, 0, 1.3);
	// The top of the stem arches over, with the bells hanging from it.
	const at = (u: number) => ({ x: 1.05 * u * u, y: -1.05 * Math.sin(u * 2.1) });
	g.strokeStyle = hsl(gene.leaf, 2);
	g.lineWidth = 0.13;
	g.lineCap = "round";
	g.beginPath();
	g.moveTo(0, 0);
	for (let u = 0.1; u <= 1; u += 0.1) g.lineTo(at(u).x, at(u).y);
	g.stroke();
	const n = gene.petals;
	for (let i = 0; i < n; i++) {
		const u = i / (n - 1);
		const p = at(0.12 + 0.88 * u);
		const s = (0.62 - 0.3 * u) * clamp(o * 1.6 - u * 0.6, 0.12, 1.2);
		g.save();
		g.translate(p.x, p.y);
		g.rotate((i % 2 ? -0.35 : 0.5) * (1 - u * 0.6));
		bell(g, gene, s);
		g.restore();
	}
}

function drawAllium(g: G, gene: Genome, open: number): void {
	const o = clamp(open, 0.15, 1.25);
	const n = 78;
	const ball = g.createRadialGradient(-0.3, -0.4, 0.05, 0, 0, 1);
	ball.addColorStop(0, hsl(gene.color, -4));
	ball.addColorStop(1, hsl(gene.color, -26));
	g.fillStyle = ball;
	g.beginPath();
	g.arc(0, 0, 0.8 * o, 0, TAU);
	g.fill();
	for (let i = 0; i < n; i++) {
		const d = Math.sqrt((n - i) / n) * 0.95 * o;
		const a = i * 2.39996;
		const x = Math.cos(a) * d;
		const y = Math.sin(a) * d;
		const lit = -(x * 0.6 + y * 0.8);
		const s = 0.15 * (0.8 + 0.4 * noise(gene.seed, i)) * Math.min(1, 0.3 + o * 0.7);
		g.fillStyle = hsl(noise(gene.seed, i + 99) > 0.6 ? gene.accent : gene.color, lit * 17 + 4);
		g.beginPath();
		for (let k = 0; k < 5; k++) {
			const b = a + (k / 5) * TAU;
			g.moveTo(x, y);
			g.ellipse(x + Math.cos(b) * s * 0.6, y + Math.sin(b) * s * 0.6, s * 0.62, s * 0.34, b, 0, TAU);
		}
		g.fill();
		g.fillStyle = "rgba(255, 246, 205, 0.75)";
		g.beginPath();
		g.arc(x, y, s * 0.2, 0, TAU);
		g.fill();
	}
}

function drawLupin(g: G, gene: Genome, open: number): void {
	const o = clamp(open, 0, 1.2);
	const rows = 9;
	const tall = 3.2 * (0.55 + 0.45 * o);
	g.strokeStyle = hsl(gene.leaf, 2);
	g.lineWidth = 0.2;
	g.beginPath();
	g.moveTo(0, 0.1);
	g.lineTo(0, -tall);
	g.stroke();
	for (let r = rows - 1; r >= 0; r--) {
		const u = r / (rows - 1);
		const y = -tall * u;
		const wide = (0.74 - 0.56 * u ** 1.3) * (0.45 + 0.55 * o);
		const n = u > 0.85 ? 1 : 4;
		for (let i = 0; i < n; i++) {
			const x = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * wide * 0.82;
			const s = 0.42 * (1 - 0.55 * u) * (0.5 + 0.5 * o);
			const mix = u > 0.45 + 0.2 * noise(gene.seed, r * 5 + i) ? gene.accent : gene.color;
			const up = y - (1 - Math.abs(x) / (wide + 0.01)) * 0.1;
			g.fillStyle = hsl(mix, -x * 14 - 5);
			g.beginPath();
			g.ellipse(x, up, s * 0.62, s * 0.72, x * 0.8, 0, TAU);
			g.fill();
			g.fillStyle = hsl(mix, -x * 12 + 13);
			g.beginPath();
			g.ellipse(x * 1.02 - 0.03, up - s * 0.28, s * 0.42, s * 0.34, x * 0.8, 0, TAU);
			g.fill();
		}
	}
}

/** The yellow flower; the clock it turns into loses its seeds one by one and is drawn live. */
function drawDandelion(g: G, gene: Genome, open: number): void {
	const c = gene.color;
	for (const [len, light, n] of [
		[0.95, -7, 20],
		[0.74, 0, 17],
		[0.5, 7, 13],
	] as const)
		ring(g, gene, open, { n, len, wide: 0.24, tip: "notch", colors: [hsl(c, light - 10), hsl(c, light), hsl(c, light + 7)], twist: len });
}

const FACING: Box = [-1.35, -1.35, 1.35, 1.35];
const LEAF: Hsl = [118, 40, 38];

const PLANS: Record<Species, Plan> = {
	tulip: {
		height: [27, 42],
		size: [7.6, 9.4],
		petals: [6, 6],
		girth: 2.1,
		foliage: "blade",
		leaves: [2, 3],
		open: false,
		box: [-1.4, -2.5, 1.4, 0.4],
		colors: [
			[[350, 78, 58], [12, 92, 70]],
			[[330, 72, 66], [340, 92, 84]],
			[[44, 95, 58], [18, 95, 60]],
			[[280, 45, 52], [300, 60, 74]],
			[[20, 90, 60], [44, 100, 70]],
			[[340, 25, 92], [345, 80, 80]],
		],
		draw: drawTulip,
	},
	daisy: {
		height: [15, 29],
		size: [7, 9],
		petals: [13, 18],
		girth: 1.5,
		foliage: "oval",
		leaves: [2, 3],
		open: true,
		box: FACING,
		colors: [
			[[50, 30, 94], [330, 70, 86]],
			[[210, 30, 95], [215, 50, 92]],
			[[335, 75, 82], [335, 80, 70]],
		],
		draw: drawDaisy,
	},
	poppy: {
		height: [28, 46],
		size: [9, 11.5],
		petals: [6, 6],
		girth: 1.4,
		foliage: "oval",
		leaves: [2, 3],
		open: true,
		box: FACING,
		colors: [
			[[6, 86, 56], [6, 86, 56]],
			[[18, 92, 60], [18, 92, 60]],
			[[350, 80, 66], [350, 80, 66]],
		],
		draw: drawPoppy,
	},
	bluebell: {
		height: [20, 30],
		size: [11, 13.5],
		petals: [5, 7],
		girth: 1.6,
		foliage: "blade",
		leaves: [2, 4],
		open: false,
		box: [-1, -1.5, 1.7, 0.7],
		colors: [
			[[228, 68, 64], [235, 85, 76]],
			[[255, 58, 66], [270, 75, 78]],
			[[325, 60, 74], [330, 80, 84]],
		],
		draw: drawBluebell,
	},
	crocus: {
		height: [6, 11],
		size: [5.4, 7],
		petals: [6, 6],
		girth: 2,
		foliage: "blade",
		leaves: [3, 5],
		open: false,
		box: [-1.4, -2.7, 1.4, 0.4],
		colors: [
			[[272, 55, 60], [280, 72, 80]],
			[[44, 96, 58], [48, 100, 72]],
			[[270, 35, 88], [275, 60, 95]],
		],
		draw: drawCrocus,
	},
	sunflower: {
		height: [48, 62],
		size: [13, 15.5],
		petals: [15, 19],
		girth: 2.7,
		foliage: "oval",
		leaves: [3, 4],
		open: true,
		box: FACING,
		colors: [
			[[44, 98, 56], [28, 96, 48]],
			[[38, 96, 54], [18, 90, 42]],
		],
		draw: drawSunflower,
	},
	daffodil: {
		height: [25, 37],
		size: [9, 11],
		petals: [6, 6],
		girth: 1.9,
		foliage: "blade",
		leaves: [2, 4],
		open: true,
		box: FACING,
		colors: [
			[[52, 96, 66], [32, 98, 56]],
			[[50, 40, 93], [24, 96, 60]],
			[[54, 90, 76], [46, 98, 56]],
		],
		draw: drawDaffodil,
	},
	allium: {
		height: [46, 62],
		size: [8.5, 11],
		petals: [5, 5],
		girth: 1.8,
		foliage: "blade",
		leaves: [2, 3],
		open: true,
		box: FACING,
		colors: [
			[[285, 52, 62], [310, 65, 74]],
			[[262, 50, 66], [285, 60, 78]],
		],
		draw: drawAllium,
	},
	lupin: {
		height: [26, 40],
		size: [8, 9.6],
		petals: [5, 5],
		girth: 2,
		foliage: "oval",
		leaves: [3, 5],
		open: false,
		box: [-1.3, -4.6, 1.3, 0.6],
		colors: [
			[[325, 68, 64], [350, 80, 82]],
			[[250, 58, 62], [285, 60, 78]],
			[[14, 84, 66], [44, 92, 76]],
		],
		draw: drawLupin,
	},
	cosmos: {
		height: [32, 50],
		size: [8.8, 11],
		petals: [8, 8],
		girth: 1.4,
		foliage: "oval",
		leaves: [2, 4],
		open: true,
		box: FACING,
		colors: [
			[[322, 72, 68], [320, 75, 46]],
			[[300, 45, 86], [315, 60, 62]],
			[[338, 78, 58], [340, 80, 38]],
		],
		draw: drawCosmos,
	},
	dandelion: {
		height: [24, 37],
		size: [8, 9.5],
		petals: [20, 20],
		girth: 1.5,
		foliage: "oval",
		leaves: [2, 3],
		open: true,
		box: FACING,
		colors: [[[49, 98, 56], [40, 98, 50]]],
		draw: drawDandelion,
	},
};

export const SPECIES = Object.keys(PLANS) as Species[];

/** A new flower that no other one looks exactly like. */
export function newGenome(species: Species = pick(SPECIES)): Genome {
	const plan = PLANS[species];
	const [color, accent] = pick(plan.colors);
	const vary = ([h, s, l]: Hsl, by: number): Hsl => [h + between(-by, by), s + between(-5, 5), l + between(-3, 3)];
	return {
		species,
		seed: Math.random() * 100,
		color: vary(color, 7),
		accent: vary(accent, 7),
		petals: Math.round(between(...plan.petals)),
		size: between(...plan.size),
		height: between(...plan.height),
		girth: plan.girth * between(0.88, 1.12),
		leaf: vary(LEAF, 17),
		leaves: Math.round(between(...plan.leaves)),
		lean: between(-0.13, 0.13),
		side: Math.random() < 0.5 ? 1 : -1,
		tilt: between(-0.2, 0.2),
	};
}

export const facesViewer = (gene: Genome): boolean => PLANS[gene.species].open;
export const foliageOf = (gene: Genome): Plan["foliage"] => PLANS[gene.species].foliage;
export const petalColor = (gene: Genome): string => hsl(gene.color, 4);
export const leafColor = (gene: Genome, light = 0): string => hsl(gene.leaf, light);

export function bloomBox(gene: Genome): Box {
	const [x0, y0, x1, y1] = PLANS[gene.species].box;
	return [x0 * gene.size, y0 * gene.size, x1 * gene.size, y1 * gene.size];
}
/** How far the bloom reaches above the tip of the stem. */
export const bloomRise = (gene: Genome): number => -bloomBox(gene)[1] * 0.8;

/** Draws the bloom with the tip of its stem at the origin. open runs from a bud at 0 to 1 and may overshoot. */
export function drawBloom(g: G, gene: Genome, open: number): void {
	g.save();
	g.scale(gene.size, gene.size);
	if (open < 0.9 || !PLANS[gene.species].open) sepals(g, gene, gene.species === "lupin" ? 0.2 : 0.34);
	PLANS[gene.species].draw(g, gene, open);
	g.restore();
}
