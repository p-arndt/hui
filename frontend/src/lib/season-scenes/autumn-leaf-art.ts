/** The four kinds of leaves, painted once into an atlas. */
import type { Sprites } from "./autumn-world";
import { blob } from "./autumn-world";

export const LEAF_KINDS = 4;
export const LEAF_TONES = 3;
const MAPLE = 0;
const OAK = 1;
const BEECH = 2;

/** Leaf colours: body, lit side, veins; one row per kind. */
const TONES: readonly (readonly [string, string, string])[][] = [
	[
		["#cf3a22", "#f0663a", "#8c1f1a"],
		["#e2611f", "#fb9140", "#a83a12"],
		["#a92a30", "#d64d42", "#6f1822"],
	],
	[
		["#bd6d22", "#e09a45", "#7c4212"],
		["#d98a2b", "#f3b55a", "#96540f"],
		["#9a5524", "#c57f42", "#643211"],
	],
	[
		["#e3a631", "#f9cf66", "#a56c12"],
		["#d5752a", "#f2a050", "#95460f"],
		["#c29a34", "#e4c766", "#836213"],
	],
	[
		["#f3c433", "#ffe580", "#bd8a12"],
		["#eab32a", "#fbd968", "#b17c0f"],
		["#d8c04c", "#f1e08a", "#97831f"],
	],
];

/** Right halves of the outlines, tip up, in a square from -1 to 1. */
const MAPLE_HALF = [0, -1, 0.12, -0.7, 0.3, -0.77, 0.25, -0.4, 0.45, -0.5, 0.53, -0.66, 0.64, -0.43, 0.96, -0.42, 0.78, -0.2, 0.88, -0.04, 0.48, 0.1, 0.56, 0.32, 0.17, 0.27, 0.04, 0.36];
const OAK_HALF = [0.12, -1, 0.3, -0.86, 0.12, -0.62, 0.5, -0.56, 0.5, -0.24, 0.16, -0.18, 0.6, 0, 0.56, 0.3, 0.16, 0.26, 0.38, 0.54, 0.16, 0.7, 0.03, 0.62];

function mirrored(half: readonly number[]): number[] {
	const all = [...half];
	for (let i = half.length - 2; i >= 0; i -= 2) if (half[i] !== 0) all.push(-half[i], half[i + 1]);
	return all;
}
const MAPLE_OUTLINE = mirrored(MAPLE_HALF);
const OAK_OUTLINE = mirrored(OAK_HALF);

function outline(g: CanvasRenderingContext2D, kind: number): void {
	if (kind === MAPLE) {
		g.beginPath();
		for (let i = 0; i < MAPLE_OUTLINE.length; i += 2) g.lineTo(MAPLE_OUTLINE[i], MAPLE_OUTLINE[i + 1]);
		g.closePath();
	} else if (kind === OAK) {
		blob(g, OAK_OUTLINE);
	} else if (kind === BEECH) {
		g.beginPath();
		g.moveTo(0, -1);
		g.bezierCurveTo(0.34, -0.72, 0.62, -0.4, 0.58, 0.02);
		g.bezierCurveTo(0.55, 0.4, 0.26, 0.6, 0, 0.7);
		g.bezierCurveTo(-0.26, 0.6, -0.55, 0.4, -0.58, 0.02);
		g.bezierCurveTo(-0.62, -0.4, -0.34, -0.72, 0, -1);
	} else {
		g.beginPath();
		g.moveTo(0, 0.42);
		g.bezierCurveTo(-0.2, 0.1, -0.6, 0.12, -0.98, 0);
		g.bezierCurveTo(-0.98, -0.42, -0.7, -0.7, -0.4, -0.74);
		g.quadraticCurveTo(-0.24, -0.88, -0.08, -0.78);
		g.lineTo(0, -0.36);
		g.lineTo(0.1, -0.8);
		g.quadraticCurveTo(0.3, -0.88, 0.44, -0.72);
		g.bezierCurveTo(0.74, -0.66, 0.98, -0.42, 0.98, 0);
		g.bezierCurveTo(0.6, 0.12, 0.2, 0.1, 0, 0.42);
	}
}

/** Side veins as lines: from x, y to x, y. */
const VEINS: readonly (readonly number[])[] = [
	[0, 0.3, 0.7, -0.36, 0, 0.3, -0.7, -0.36, 0, 0.3, 0.42, 0.2, 0, 0.3, -0.42, 0.2],
	[0, -0.3, 0.32, -0.46, 0, -0.3, -0.32, -0.46, 0, 0.24, 0.38, 0.08, 0, 0.24, -0.38, 0.08],
	[0, -0.4, 0.26, -0.6, 0, -0.4, -0.26, -0.6, 0, -0.1, 0.42, -0.34, 0, -0.1, -0.42, -0.34, 0, 0.22, 0.44, 0, 0, 0.22, -0.44, 0],
	[0, 0.4, 0.5, -0.5, 0, 0.4, -0.5, -0.5, 0, 0.4, 0.8, -0.2, 0, 0.4, -0.8, -0.2, 0, 0.4, 0.24, -0.66, 0, 0.4, -0.24, -0.66],
];

/** Paints a leaf of half-length 1. shade darkens it, for undersides and the depth of a heap. */
export function paintLeaf(g: CanvasRenderingContext2D, kind: number, tone: number, shade: number): void {
	const [body, lit, vein] = TONES[kind][tone];
	const fill = g.createLinearGradient(-0.7, -0.8, 0.7, 0.7);
	fill.addColorStop(0, lit);
	fill.addColorStop(0.5, body);
	fill.addColorStop(1, vein);
	g.lineCap = "round";
	g.lineJoin = "round";
	g.strokeStyle = vein;
	g.lineWidth = 0.13;
	g.beginPath();
	g.moveTo(0, 0.3);
	g.quadraticCurveTo(0, 0.7, 0.12, 1);
	g.stroke();
	outline(g, kind);
	g.fillStyle = fill;
	g.fill();
	g.lineWidth = 0.07;
	g.globalAlpha = 0.45;
	g.beginPath();
	if (kind <= BEECH) {
		g.moveTo(0, -0.75);
		g.lineTo(0, 0.6);
	}
	const lines = VEINS[kind];
	for (let i = 0; i < lines.length; i += 4) {
		g.moveTo(lines[i], lines[i + 1]);
		g.lineTo(lines[i + 2], lines[i + 3]);
	}
	g.stroke();
	g.globalAlpha = 1;
	if (shade > 0) {
		outline(g, kind);
		g.fillStyle = `rgba(98,26,8,${shade * 1.15})`;
		g.fill();
	}
}

/** Half a cell in leaf half-lengths: leaves room for the stem and a smooth edge. */
const REACH = 1.15;
/** The cell holds the largest leaf, in scene units. */
const CELL = 12;

/** The atlas for this frame. */
export function leafAtlas(sprites: Sprites): HTMLCanvasElement {
	const w = CELL * LEAF_TONES * 2;
	const h = CELL * LEAF_KINDS;
	return sprites.get("leaves", w, h, (g) => {
		for (let kind = 0; kind < LEAF_KINDS; kind++) {
			for (let col = 0; col < LEAF_TONES * 2; col++) {
				g.save();
				g.translate(-w / 2 + (col + 0.5) * CELL, -h / 2 + (kind + 0.5) * CELL);
				g.scale(CELL / 2 / REACH, CELL / 2 / REACH);
				paintLeaf(g, kind, col % LEAF_TONES, col >= LEAF_TONES ? 0.34 : 0);
				g.restore();
			}
		}
	}).canvas;
}

/** Draws one leaf from the atlas around the origin of the current transform. */
export function drawLeaf(g: CanvasRenderingContext2D, atlas: HTMLCanvasElement, kind: number, tone: number, shaded: boolean, size: number): void {
	const cw = atlas.width / (LEAF_TONES * 2);
	const ch = atlas.height / LEAF_KINDS;
	const half = size * REACH;
	g.drawImage(atlas, (tone + (shaded ? LEAF_TONES : 0)) * cw, kind * ch, cw, ch, -half, -half, half * 2, half * 2);
}
