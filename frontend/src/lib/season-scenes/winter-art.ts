/** Drawings the winter scene shares. Light always falls from the upper left. */
import { TAU } from "./kit";

type G = CanvasRenderingContext2D;

export type HatStyle = "top" | "beanie" | "santa" | "pot";

export interface Shade {
	light: string;
	base: string;
	deep: string;
}

export const WOOLS: readonly Shade[] = [
	{ light: "#f0655a", base: "#cf3a36", deep: "#8f2230" },
	{ light: "#5fb98a", base: "#2f8f66", deep: "#1c5c48" },
	{ light: "#f3b95a", base: "#dd8f2b", deep: "#9a5a1c" },
	{ light: "#8a86e6", base: "#5f59c4", deep: "#3c3788" },
	{ light: "#5cb7d6", base: "#2f8db4", deep: "#1d5c7d" },
];

/** Repeatable randomness, so a drawing looks the same on every frame. */
export function seeded(seed: number): () => number {
	let s = seed * 7919 + 17;
	return () => {
		s = (s * 16807 + 11) % 2147483647;
		return s / 2147483647;
	};
}

// ---- snow ----

interface Speck {
	x: number;
	y: number;
	r: number;
	turn: number;
	light: boolean;
}

const LUMPS = [0, 1, 2, 3].map((seed) => {
	const next = seeded(seed + 3);
	const outline = Array.from({ length: 14 }, () => 0.985 + next() * 0.05);
	const specks: Speck[] = Array.from({ length: 9 }, (_, i) => {
		const a = (i / 9) * TAU + next();
		const d = 0.3 + next() * 0.55;
		return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.06 + next() * 0.12, turn: a + next() * 2, light: next() > 0.5 };
	});
	return { outline, specks };
});

const roundFill: { dark?: CanvasGradient; light?: CanvasGradient } = {};

function snowGradient(g: G, dark: boolean): CanvasGradient {
	const key = dark ? "dark" : "light";
	const known = roundFill[key];
	if (known) return known;
	const fill = g.createRadialGradient(-0.36, -0.42, 0.04, -0.12, -0.14, 1.13);
	fill.addColorStop(0, "#ffffff");
	fill.addColorStop(0.42, dark ? "#f0f5fd" : "#f7fafe");
	fill.addColorStop(0.72, dark ? "#cddaf0" : "#d5e2f3");
	fill.addColorStop(0.93, dark ? "#97aed6" : "#9db6d8");
	fill.addColorStop(1, dark ? "#a9bde0" : "#adc3e0");
	return (roundFill[key] = fill);
}

/** A ball of packed snow. Its lumps turn with it, its light does not. */
export function snowball(
	g: G,
	at: { x: number; y: number; r: number; turn: number; seed: number },
	dark: boolean,
	sx = 1,
	sy = 1,
	/** Without the lumps on it, for a ball that is all there is to look at. */
	smooth = false,
): void {
	const { outline, specks } = LUMPS[at.seed % LUMPS.length];
	g.save();
	g.translate(at.x, at.y);
	g.scale(at.r * sx, at.r * sy);
	g.save();
	g.rotate(at.turn);
	g.fillStyle = dark ? "#93a9d1" : "#93add1";
	g.beginPath();
	const point = (i: number) => {
		const a = (i / outline.length) * TAU;
		const d = outline[i % outline.length];
		return [Math.cos(a) * d, Math.sin(a) * d] as const;
	};
	for (let i = 0; i <= outline.length; i++) {
		const [ax, ay] = point(i);
		const [bx, by] = point(i + 1);
		if (i === 0) g.moveTo((ax + bx) / 2, (ay + by) / 2);
		else g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
	}
	g.fill();
	g.restore();
	g.fillStyle = snowGradient(g, dark);
	g.beginPath();
	g.arc(0, 0, 0.985, 0, TAU);
	g.fill();
	if (smooth) return g.restore();
	g.rotate(at.turn);
	for (const s of specks) {
		g.fillStyle = s.light ? "rgba(255,255,255,0.6)" : "rgba(112,142,192,0.17)";
		g.beginPath();
		g.ellipse(s.x, s.y, s.r * 1.7, s.r * 0.7, s.turn, 0, TAU);
		g.fill();
	}
	g.restore();
}

/** The dark a thing throws on the snow just below it; fades as it lifts off. */
export function contactShadow(g: G, x: number, y: number, half: number, height = 0): void {
	const near = 1 - Math.min(1, height / 90);
	if (near <= 0 || half <= 0) return;
	g.save();
	g.translate(x + half * 0.14, y + half * 0.07);
	g.scale(1, 0.2);
	glow(g, 0, 0, half * (1.05 + 0.35 * near), "44,70,124", 0.62 * near);
	g.restore();
}

// ---- clothes; the unit is the radius of the head they fit, the origin where they sit on it ----

function crown(g: G, half: number, top: number, height: number): void {
	g.beginPath();
	g.moveTo(-half, 0);
	g.lineTo(-top, -height);
	g.quadraticCurveTo(0, -height - 0.14, top, -height);
	g.lineTo(half, 0);
	g.quadraticCurveTo(0, 0.2, -half, 0);
	g.closePath();
}

function topHat(g: G, wool: Shade): void {
	const felt = g.createLinearGradient(-0.8, 0, 0.8, 0);
	felt.addColorStop(0, "#6b7694");
	felt.addColorStop(0.3, "#454e69");
	felt.addColorStop(1, "#23283a");
	g.fillStyle = "#1c2030";
	g.beginPath();
	g.ellipse(0, 0.1, 1.12, 0.24, 0, 0, TAU);
	g.fill();
	g.fillStyle = felt;
	g.beginPath();
	g.ellipse(0, 0.03, 1.12, 0.22, 0, 0, TAU);
	g.fill();
	crown(g, 0.66, 0.74, 1.18);
	g.fill();
	g.fillStyle = "#59637f";
	g.beginPath();
	g.ellipse(0, -1.18, 0.74, 0.11, 0, 0, TAU);
	g.fill();
	g.fillStyle = wool.base;
	g.beginPath();
	g.moveTo(-0.665, -0.04);
	g.quadraticCurveTo(0, 0.16, 0.665, -0.04);
	g.lineTo(0.69, -0.34);
	g.quadraticCurveTo(0, -0.14, -0.69, -0.34);
	g.closePath();
	g.fill();
	g.fillStyle = "rgba(255,255,255,0.2)";
	g.beginPath();
	g.moveTo(-0.5, 0.03);
	g.lineTo(-0.36, 0.06);
	g.lineTo(-0.42, -1.1);
	g.lineTo(-0.58, -1.1);
	g.closePath();
	g.fill();
	g.strokeStyle = "rgba(176,196,238,0.55)";
	g.lineWidth = 0.05;
	g.beginPath();
	g.moveTo(-0.68, -0.05);
	g.lineTo(-0.75, -1.16);
	g.stroke();
}

function beanie(g: G, wool: Shade): void {
	const knit = g.createRadialGradient(-0.35, -0.75, 0.05, -0.1, -0.3, 1.15);
	knit.addColorStop(0, wool.light);
	knit.addColorStop(0.5, wool.base);
	knit.addColorStop(1, wool.deep);
	g.fillStyle = knit;
	g.beginPath();
	g.moveTo(-0.92, 0);
	g.bezierCurveTo(-0.95, -1.25, 0.95, -1.25, 0.92, 0);
	g.closePath();
	g.fill();
	g.strokeStyle = "rgba(255,255,255,0.22)";
	g.lineWidth = 0.07;
	g.beginPath();
	for (const x of [-0.45, 0, 0.45]) {
		g.moveTo(x * 1.25, -0.1);
		g.quadraticCurveTo(x * 1.2, -0.65, x * 0.4, -0.93);
	}
	g.stroke();
	g.fillStyle = wool.light;
	g.beginPath();
	g.roundRect(-1.02, -0.22, 2.04, 0.42, 0.2);
	g.fill();
	g.strokeStyle = wool.deep;
	g.globalAlpha *= 0.45;
	g.lineWidth = 0.05;
	g.beginPath();
	for (let x = -0.8; x < 0.95; x += 0.2) {
		g.moveTo(x, -0.18);
		g.lineTo(x, 0.16);
	}
	g.stroke();
	g.globalAlpha /= 0.45;
	pompom(g, 0, -1.08, 0.3);
}

function pompom(g: G, x: number, y: number, r: number): void {
	g.fillStyle = "#c9d6ea";
	for (let i = 0; i < 7; i++) {
		const a = (i / 7) * TAU;
		g.beginPath();
		g.arc(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.48, 0, TAU);
		g.fill();
	}
	g.fillStyle = "#ffffff";
	g.beginPath();
	g.arc(x - r * 0.18, y - r * 0.2, r * 0.72, 0, TAU);
	g.fill();
}

function santaHat(g: G, sway: number): void {
	const tip = { x: 1.12 + sway, y: -0.42 };
	const felt = g.createLinearGradient(-0.8, -0.4, 0.9, -0.2);
	felt.addColorStop(0, "#f2584f");
	felt.addColorStop(0.55, "#cf302f");
	felt.addColorStop(1, "#8c1c29");
	g.fillStyle = felt;
	g.beginPath();
	g.moveTo(-0.88, 0);
	g.bezierCurveTo(-0.85, -0.9, -0.1, -1.55, 0.62, -1.2);
	g.bezierCurveTo(1.05, -1, 1.2, -0.7, tip.x + 0.06, tip.y);
	g.bezierCurveTo(0.92, -0.72, 0.75, -0.78, 0.62, -0.72);
	g.bezierCurveTo(0.8, -0.5, 0.88, -0.2, 0.88, 0);
	g.closePath();
	g.fill();
	g.strokeStyle = "rgba(90,12,26,0.45)";
	g.lineWidth = 0.06;
	g.beginPath();
	g.moveTo(0.62, -0.72);
	g.quadraticCurveTo(0.4, -0.85, 0.12, -0.8);
	g.stroke();
	pompom(g, tip.x, tip.y + 0.1, 0.25);
	g.fillStyle = "#cdd9ec";
	g.beginPath();
	g.roundRect(-1.04, -0.2, 2.08, 0.46, 0.23);
	g.fill();
	g.fillStyle = "#ffffff";
	g.beginPath();
	g.roundRect(-1.04, -0.22, 2.04, 0.36, 0.18);
	g.fill();
}

function saucepan(g: G): void {
	const steel = g.createLinearGradient(-0.9, 0, 0.9, 0);
	steel.addColorStop(0, "#d3dcea");
	steel.addColorStop(0.25, "#f6f9ff");
	steel.addColorStop(0.55, "#9aa8c0");
	steel.addColorStop(1, "#5d6a85");
	g.strokeStyle = "#39415a";
	g.lineCap = "round";
	g.lineWidth = 0.2;
	g.beginPath();
	g.moveTo(0.85, -0.2);
	g.lineTo(1.9, -0.34);
	g.stroke();
	g.fillStyle = steel;
	g.beginPath();
	g.moveTo(-0.92, 0.06);
	g.lineTo(-0.86, -0.78);
	g.quadraticCurveTo(-0.84, -0.92, -0.68, -0.93);
	g.lineTo(0.68, -0.93);
	g.quadraticCurveTo(0.84, -0.92, 0.86, -0.78);
	g.lineTo(0.92, 0.06);
	g.quadraticCurveTo(0, 0.26, -0.92, 0.06);
	g.fill();
	g.strokeStyle = "#eef3fc";
	g.lineWidth = 0.09;
	g.beginPath();
	g.moveTo(-0.95, 0.05);
	g.quadraticCurveTo(0, 0.26, 0.95, 0.05);
	g.stroke();
	g.fillStyle = "rgba(40,48,72,0.25)";
	g.beginPath();
	g.ellipse(0.12, -0.9, 0.62, 0.07, 0, 0, TAU);
	g.fill();
}

/** How high each hat is, in head radii: where snow settles on it and birds sit. */
export const HAT_HEIGHT: Record<HatStyle, number> = { top: 1.2, beanie: 1.25, santa: 1.2, pot: 0.95 };
const SNOW_HALF: Record<HatStyle, number> = { top: 0.72, beanie: 0.3, santa: 0.4, pot: 0.72 };

export function hat(g: G, style: HatStyle, wool: Shade, snow: number, sway: number): void {
	if (style === "top") topHat(g, wool);
	else if (style === "beanie") beanie(g, wool);
	else if (style === "santa") santaHat(g, sway);
	else saucepan(g);
	if (snow < 0.05) return;
	const x = style === "santa" ? 0.15 : 0;
	const y = -HAT_HEIGHT[style] - (style === "beanie" ? 0.1 : 0);
	const half = SNOW_HALF[style];
	g.fillStyle = "#ffffff";
	g.beginPath();
	g.moveTo(x - half, y + 0.06);
	g.bezierCurveTo(x - half, y - 0.42 * snow, x + half, y - 0.42 * snow, x + half, y + 0.06);
	g.quadraticCurveTo(x + half * 0.5, y + 0.2, x, y + 0.08);
	g.quadraticCurveTo(x - half * 0.5, y + 0.2, x - half, y + 0.06);
	g.fill();
}

/** Points along +x from its thick end; reach shortens it when it points at the viewer. */
export function carrot(g: G, reach: number): void {
	const skin = g.createLinearGradient(0, -0.22, 0, 0.22);
	skin.addColorStop(0, "#ffb057");
	skin.addColorStop(0.5, "#f5822a");
	skin.addColorStop(1, "#bd4f17");
	g.fillStyle = skin;
	g.beginPath();
	g.moveTo(0, -0.2);
	g.quadraticCurveTo(reach * 0.55, -0.17, reach, 0.03);
	g.quadraticCurveTo(reach * 0.5, 0.2, 0, 0.21);
	g.bezierCurveTo(-0.17, 0.2, -0.17, -0.19, 0, -0.2);
	g.fill();
	g.strokeStyle = "rgba(140,52,12,0.5)";
	g.lineWidth = 0.045;
	g.beginPath();
	for (const [k, side] of [
		[0.2, -1],
		[0.42, 1],
		[0.6, -1],
	]) {
		const half = 0.19 * (1 - k * 0.8);
		g.moveTo(reach * k, side * half);
		g.lineTo(reach * k + 0.03, side * half * 0.2);
	}
	g.stroke();
}

/** The part around the neck. */
export function scarfBand(g: G, wool: Shade): void {
	const knit = g.createLinearGradient(-0.9, 0, 0.9, 0);
	knit.addColorStop(0, wool.light);
	knit.addColorStop(0.45, wool.base);
	knit.addColorStop(1, wool.deep);
	g.fillStyle = knit;
	g.beginPath();
	g.moveTo(-0.92, -0.22);
	g.quadraticCurveTo(0, 0.2, 0.92, -0.22);
	g.quadraticCurveTo(1.1, 0, 0.92, 0.22);
	g.quadraticCurveTo(0, 0.68, -0.92, 0.22);
	g.quadraticCurveTo(-1.1, 0, -0.92, -0.22);
	g.fill();
	g.strokeStyle = "rgba(255,255,255,0.3)";
	g.lineWidth = 0.08;
	g.beginPath();
	for (const x of [-0.72, -0.4, -0.05, 0.62]) {
		const sag = 0.2 * (1 - (x / 0.92) ** 2);
		g.moveTo(x, -0.18 + sag);
		g.lineTo(x + 0.06, 0.26 + sag);
	}
	g.stroke();
}

/** The loose end, hanging from the origin; bend swings its lower half. */
export function scarfTail(g: G, wool: Shade, bend: number, length = 1.35): void {
	const x = (k: number) => Math.sin(bend * k) * length * k;
	const y = (k: number) => Math.cos(bend * k) * length * k;
	const half = 0.24;
	g.lineCap = "butt";
	g.lineJoin = "round";
	const band = (from: number, to: number, color: string, width: number) => {
		g.strokeStyle = color;
		g.lineWidth = width;
		g.beginPath();
		g.moveTo(x(from), y(from));
		g.quadraticCurveTo(x((from + to) / 2), y((from + to) / 2), x(to), y(to));
		g.stroke();
	};
	band(0, 1, wool.base, half * 2);
	band(0.55, 0.66, wool.light, half * 2);
	band(0.76, 0.87, "#fff4e4", half * 2);
	g.strokeStyle = wool.light;
	g.lineWidth = 0.07;
	g.beginPath();
	const a = bend;
	for (const s of [-0.18, -0.06, 0.06, 0.18]) {
		const ex = x(1) + Math.cos(a) * s;
		const ey = y(1) - Math.sin(a) * s;
		g.moveTo(ex, ey);
		g.lineTo(ex + Math.sin(a) * 0.2, ey + Math.cos(a) * 0.2);
	}
	g.stroke();
	g.fillStyle = wool.deep;
	g.beginPath();
	g.ellipse(0, 0.04, 0.3, 0.24, 0, 0, TAU);
	g.fill();
	g.fillStyle = wool.base;
	g.beginPath();
	g.ellipse(-0.04, 0, 0.26, 0.2, 0, 0, TAU);
	g.fill();
}

export function star(g: G, x: number, y: number, r: number, turn: number): void {
	g.beginPath();
	for (let i = 0; i < 10; i++) {
		const a = turn - Math.PI / 2 + (i / 10) * TAU;
		const d = i % 2 ? r * 0.45 : r;
		g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
	}
	g.closePath();
	g.fill();
}

/** One picture per colour: a gradient is dear to fill for every bulb in every frame. */
const glows = new Map<string, HTMLCanvasElement>();
const GLOW_SIZE = 96;
const LIGHT = { name: "light", middle: 0.9, half: 0.35, at: 0.3 };
const MIST = { name: "mist", middle: 0.5, half: 0.3, at: 0.5 };

/** A soft light, bright in the middle. */
export function glow(g: G, x: number, y: number, r: number, rgb: string, alpha: number): void {
	soft(g, x, y, r, rgb, alpha, LIGHT);
}

/** A puff of smoke, even in the middle. */
export function mist(g: G, x: number, y: number, r: number, rgb: string, alpha: number): void {
	soft(g, x, y, r, rgb, alpha, MIST);
}

function soft(g: G, x: number, y: number, r: number, rgb: string, alpha: number, kind: typeof LIGHT): void {
	if (alpha <= 0.01) return;
	const key = kind.name + rgb;
	let picture = glows.get(key);
	if (!picture) glows.set(key, (picture = softOf(rgb, kind)));
	const before = g.globalAlpha;
	g.globalAlpha = before * alpha;
	g.drawImage(picture, x - r, y - r, r * 2, r * 2);
	g.globalAlpha = before;
}
function softOf(rgb: string, kind: typeof LIGHT): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = GLOW_SIZE;
	const g = canvas.getContext("2d");
	if (!g) return canvas;
	const half = GLOW_SIZE / 2;
	const fill = g.createRadialGradient(half, half, 0, half, half, half);
	fill.addColorStop(0, `rgba(${rgb},${kind.middle})`);
	fill.addColorStop(kind.at, `rgba(${rgb},${kind.half})`);
	fill.addColorStop(1, `rgba(${rgb},0)`);
	g.fillStyle = fill;
	g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
	return canvas;
}

interface Blot {
	x: number;
	y: number;
	r: number;
	seed: number;
	left: number;
	span: number;
}

/** The blot of a snowball that hit the glass, its lower drops running down. */
export function splat(g: G, s: Blot, dark: boolean): void {
	const age = 1 - s.left / s.span;
	const open = 1 - (1 - Math.min(1, age * 16)) ** 2;
	g.save();
	g.globalAlpha *= Math.min(1, s.left * 2.2);
	g.translate(s.x, s.y);
	g.scale(s.r * open, s.r * open);
	for (const [shift, color] of [
		[0.1, dark ? "#8ea6d0" : "#8fabd2"],
		[0, dark ? "#f4f8ff" : "#ffffff"],
	] as const) {
		g.fillStyle = color;
		g.beginPath();
		blotch(g, seeded(s.seed), shift, age);
		g.fill();
	}
	g.fillStyle = dark ? "rgba(168,190,228,0.45)" : "rgba(168,194,226,0.5)";
	const next = seeded(s.seed + 1);
	g.beginPath();
	for (let i = 0; i < 5; i++) {
		const x = (next() - 0.4) * 1.1;
		const y = (next() - 0.4) * 1.1;
		const r = 0.07 + next() * 0.12;
		g.moveTo(x + r, y);
		g.arc(x, y, r, 0, TAU);
	}
	g.fill();
	g.restore();
}

function blotch(g: G, next: () => number, shift: number, age: number): void {
	const dot = (x: number, y: number, r: number) => {
		g.moveTo(x + shift + r, y + shift);
		g.arc(x + shift, y + shift, r, 0, TAU);
	};
	dot(0, 0, 0.86);
	const lobes = 9;
	for (let i = 0; i < lobes; i++) {
		const a = (i / lobes) * TAU + next() * 0.4;
		const far = 0.62 + next() * 0.38;
		const r = 0.2 + next() * 0.24;
		dot(Math.cos(a) * far, Math.sin(a) * far, r);
		const flung = next();
		if (flung > 0.35) dot(Math.cos(a) * (1.25 + flung * 0.6), Math.sin(a) * (1.25 + flung * 0.6), 0.05 + next() * 0.12);
		if (Math.sin(a) < 0.45 || Math.abs(Math.cos(a)) > 0.85) continue;
		const run = age * (0.5 + next() * 0.9);
		const x = Math.cos(a) * far + shift;
		g.rect(x - r * 0.4, Math.sin(a) * far + shift, r * 0.8, run);
		dot(x - shift, Math.sin(a) * far + run, r * 0.5);
	}
}
