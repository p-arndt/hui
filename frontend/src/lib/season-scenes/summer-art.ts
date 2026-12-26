/** Colours and drawing helpers of the summer scene. */
import { TAU } from "./kit";

export type G = CanvasRenderingContext2D;

export interface Palette {
	sandLit: string;
	sandTop: string;
	sandMid: string;
	sandDeep: string;
	sandWet: string;
	sandShade: string;
	dune: string;
	duneDeep: string;
	speckDark: string;
	speckLight: string;
	seaTop: string;
	seaMid: string;
	seaDeep: string;
	seaLine: string;
	farNear: string;
	farMid: string;
	farBack: string;
	farLine: string;
	foam: string;
	foamShade: string;
	drop: string;
	glint: string;
	ink: string;
}

const NIGHT: Palette = {
	sandLit: "#e6c9a2",
	sandTop: "#b9977b",
	sandMid: "#8b6f69",
	sandDeep: "#51445a",
	sandWet: "#4d4256",
	sandShade: "#4a3d50",
	dune: "#7d6569",
	duneDeep: "#4b4058",
	speckDark: "#594a58",
	speckLight: "#dcbf9d",
	seaTop: "rgba(58,160,180,0.82)",
	seaMid: "rgba(24,92,134,0.86)",
	seaDeep: "rgba(12,38,82,0.93)",
	seaLine: "#a5eee9",
	farNear: "#1d6484",
	farMid: "#194f74",
	farBack: "#163f63",
	farLine: "#4fa5b8",
	foam: "#e4fbf7",
	foamShade: "#8fd3da",
	drop: "#a9efec",
	glint: "#fff1c9",
	ink: "#2a2233",
};

const DAY: Palette = {
	sandLit: "#fff3cf",
	sandTop: "#fbe0a4",
	sandMid: "#f0c784",
	sandDeep: "#d9a263",
	sandWet: "#b98a58",
	sandShade: "#a87443",
	dune: "#f4d79f",
	duneDeep: "#e3b777",
	speckDark: "#cf9d60",
	speckLight: "#fff6da",
	seaTop: "rgba(88,212,218,0.82)",
	seaMid: "rgba(38,164,204,0.85)",
	seaDeep: "rgba(22,104,176,0.92)",
	seaLine: "#ffffff",
	farNear: "#5cc9da",
	farMid: "#7bd4e2",
	farBack: "#9adfea",
	farLine: "#e9fbfd",
	foam: "#ffffff",
	foamShade: "#a4dfe9",
	drop: "#58c2dc",
	glint: "#ffffff",
	ink: "#4a2f22",
};

export const paletteOf = (dark: boolean): Palette => (dark ? NIGHT : DAY);

const channels = (hex: string): [number, number, number] => {
	const n = parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function mix(a: string, b: string, k: number): string {
	const [p, q] = [channels(a), channels(b)];
	const c = p.map((v, i) => Math.round(v + (q[i] - v) * k));
	return `#${((1 << 24) | (c[0] << 16) | (c[1] << 8) | c[2]).toString(16).slice(1)}`;
}

const NIGHT_AIR = "#2b3563";
const toned = new Map<string, string>();

/** An object's colour as it looks in this light: moonlit things lose some of their own colour. */
export function tone(hex: string, dark: boolean): string {
	if (!dark) return hex;
	let c = toned.get(hex);
	if (!c) toned.set(hex, (c = mix(hex, NIGHT_AIR, 0.2)));
	return c;
}

/** A gradient with its colours spread evenly from one point to the other. */
export function linear(g: G, x0: number, y0: number, x1: number, y1: number, ...colors: string[]): CanvasGradient {
	const fill = g.createLinearGradient(x0, y0, x1, y1);
	colors.forEach((c, i) => fill.addColorStop(i / (colors.length - 1), c));
	return fill;
}

/** Left to right shading of a rounded body lit from the right, where sun and moon stand. */
export const rounded = (g: G, half: number, color: string, dark: boolean): CanvasGradient =>
	linear(g, -half, 0, half, 0, mix(tone(color, dark), "#2a1838", 0.32), tone(color, dark), mix(tone(color, dark), "#fff4d6", 0.38));

const GLOW_SIZE = 128;
const glows = new Map<string, HTMLCanvasElement>();

function glowOf(color: string): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = GLOW_SIZE;
	const g = canvas.getContext("2d");
	if (!g) return canvas;
	const [cr, cg, cb] = channels(color);
	const half = GLOW_SIZE / 2;
	const fill = g.createRadialGradient(half, half, 0, half, half, half);
	for (const [at, a] of [[0, 1], [0.25, 0.55], [0.55, 0.18], [1, 0]]) fill.addColorStop(at, `rgba(${cr},${cg},${cb},${a})`);
	g.fillStyle = fill;
	g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
	return canvas;
}

/** A soft round light, one picture per colour: a gradient over a large area is dear to fill every frame. */
export function glow(g: G, x: number, y: number, r: number, color: string, alpha: number): void {
	if (alpha <= 0.004 || r <= 0) return;
	let picture = glows.get(color);
	if (!picture) glows.set(color, (picture = glowOf(color)));
	const before = g.globalAlpha;
	g.globalAlpha = before * Math.min(1, alpha);
	g.drawImage(picture, x - r, y - r, r * 2, r * 2);
	g.globalAlpha = before;
}

export function oval(g: G, x: number, y: number, rx: number, ry = rx, turn = 0): void {
	g.beginPath();
	g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), turn, 0, TAU);
}

/** The dark spot where something touches the ground. */
export function contact(g: G, x: number, y: number, rx: number, color: string, alpha = 0.4): void {
	const before = g.globalAlpha;
	g.fillStyle = color;
	g.globalAlpha = before * alpha * 0.5;
	oval(g, x, y, rx, rx * 0.2);
	g.fill();
	g.globalAlpha = before * alpha;
	oval(g, x, y, rx * 0.68, rx * 0.13);
	g.fill();
	g.globalAlpha = before;
}

export function line(g: G, color: string, width: number, draw: (g: G) => void): void {
	g.strokeStyle = color;
	g.lineWidth = width;
	g.lineCap = "round";
	g.lineJoin = "round";
	g.beginPath();
	draw(g);
	g.stroke();
}

/** A closed shape through its points with soft corners. */
export function smooth(g: G, pts: readonly (readonly [number, number])[]): void {
	const n = pts.length;
	g.beginPath();
	g.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
	for (let i = 0; i < n; i++) {
		const [x, y] = pts[i];
		const [nx, ny] = pts[(i + 1) % n];
		g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
	}
	g.closePath();
}

/** A pupil's offset inside an eye that looks from (x, y) at a target. */
export function gaze(x: number, y: number, tx: number, ty: number, reach: number): [number, number] {
	const dx = tx - x;
	const dy = ty - y;
	const d = Math.hypot(dx, dy) || 1;
	const k = (Math.min(1, d / 30) * reach) / d;
	return [dx * k, dy * k];
}

export function heart(g: G, s: number): void {
	g.beginPath();
	g.moveTo(0, s * 0.9);
	g.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.8, -s * 1.1, 0, -s * 0.35);
	g.bezierCurveTo(s * 0.8, -s * 1.1, s * 1.5, -s * 0.1, 0, s * 0.9);
	g.fill();
}

/** A repeatable random number in 0..1 for the nth detail of something. */
export function hash(n: number): number {
	const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
	return s - Math.floor(s);
}
