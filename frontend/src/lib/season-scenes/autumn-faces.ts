/** Faces for pumpkins: outlines to cut out, no two alike. Coordinates run from -1 to 1 across the skin. */
import { between, pick, TAU } from "./kit";

export type Outline = number[];

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Outline => {
	const xy: Outline = [];
	for (let i = 0; i <= n; i++) {
		const a = from + ((to - from) * i) / n;
		xy.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
	}
	return xy;
};
const mirror = (xy: Outline): Outline => xy.map((v, i) => (i % 2 ? v : -v));

/** Eyes are drawn for the left side and mirrored for the right one. */
const EYES: (() => Outline)[] = [
	() => [-0.56, -0.08, -0.36, -0.52, -0.14, -0.08],
	() => [-0.62, -0.46, -0.14, -0.2, -0.2, -0.02, -0.5, -0.08],
	() => arc(-0.36, -0.24, 0.17, 0.23, 0, TAU, 16),
	() => [...arc(-0.36, -0.1, 0.23, 0.32, Math.PI, TAU, 10), -0.24, -0.16, -0.48, -0.16],
	() => [-0.36, -0.54, -0.27, -0.33, -0.12, -0.27, -0.27, -0.19, -0.36, 0, -0.45, -0.19, -0.6, -0.27, -0.45, -0.33],
	() => [-0.6, -0.2, -0.36, -0.46, -0.12, -0.2, -0.2, -0.12, -0.36, -0.28, -0.52, -0.12],
];
const NOSES: (() => Outline)[] = [
	() => [0, -0.06, 0.1, 0.12, -0.1, 0.12],
	() => [0, 0.14, 0.12, -0.02, 0.06, -0.08, 0, -0.02, -0.06, -0.08, -0.12, -0.02],
	() => arc(0, 0.06, 0.08, 0.1, 0, TAU, 10),
	() => [0, -0.06, 0.08, 0.05, 0, 0.16, -0.08, 0.05],
];

/** A grin between two curves, with square teeth left standing from above and below. */
function toothy(): Outline {
	const w = between(0.56, 0.7);
	const deep = between(0.36, 0.5);
	const top = (x: number) => 0.24 + (1 - (x / w) ** 2) * 0.1;
	const bottom = (x: number) => 0.24 + (1 - (x / w) ** 2) * deep;
	const tooth = 0.075;
	const uppers = pick([[-0.26, 0.2], [0.05], [-0.3, 0, 0.3]]);
	const lowers = pick([[-0.04], [-0.18, 0.2], [0.14]]);
	const xy: Outline = [];
	for (let x = -w; x <= w + 0.001; x += w / 20) {
		const notch = uppers.some((t) => Math.abs(t - x) < tooth);
		xy.push(x, top(x) + (notch ? Math.min(0.13, (bottom(x) - top(x)) * 0.5) : 0));
	}
	for (let x = w; x >= -w - 0.001; x -= w / 20) {
		const notch = lowers.some((t) => Math.abs(t - x) < tooth);
		xy.push(x, bottom(x) - (notch ? Math.min(0.13, (bottom(x) - top(x)) * 0.5) : 0));
	}
	return xy;
}
function zigzag(): Outline {
	const w = between(0.58, 0.7);
	const n = pick([5, 6, 7]);
	const xy: Outline = [];
	const mid = (x: number) => 0.3 + (1 - (x / w) ** 2) * 0.16;
	for (let i = 0; i <= n; i++) {
		const x = -w + (2 * w * i) / n;
		const end = i === 0 || i === n;
		xy.push(x, end ? 0.2 : mid(x) + (i % 2 ? 0.02 : -0.1));
	}
	for (let i = n - 1; i > 0; i--) {
		const x = -w + (2 * w * i) / n;
		xy.push(x, mid(x) + (i % 2 ? 0.22 : 0.09));
	}
	return xy;
}
const gasp = (): Outline => arc(0, 0.46, 0.18, 0.22, 0, TAU, 18);
function smirk(): Outline {
	const side = pick([-1, 1]);
	const xy = [...arc(0, 0.22, 0.54, 0.34, 0.1, Math.PI - 0.1, 14), -0.4, 0.33, -0.12, 0.42, -0.11, 0.3, 0.06, 0.3, 0.07, 0.42, 0.38, 0.35];
	return side > 0 ? xy : mirror(xy);
}

/** The cuts of a new face in the order they are made: eye, eye, nose, mouth. */
export function newFace(): Outline[] {
	const eye = pick(EYES);
	const left = eye();
	// Now and then the two eyes do not match, which gives the silliest faces.
	const right = mirror(Math.random() < 0.25 ? pick(EYES)() : left);
	return [left, right, pick(NOSES)(), pick([toothy, toothy, zigzag, smirk, gasp])()];
}
