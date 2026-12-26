/**
 * The hedgehog of the vignette, sitting up and seen from the front, turned a little to the left.
 * Feet on y = 0, about 56 units tall; his head is drawn around its own middle, so that it can move.
 */
import { blob, oval, seeded } from "./autumn-world";
import { TAU } from "./kit";

/** Where the middle of the head is while he sits still. */
export const HEAD = { x: -5, y: -34 };
/** Middle of the ball he curls into. */
export const BALL = { x: 2, y: -20.5, r: 20.5 };

const CREAM = "#fff0d4";
const TAN = "#e9bd8c";
const INK = "#24130d";

/** Rows of spikes from the outside in: distance from the middle, count, length, root and tip colour. */
const ROWS: readonly (readonly [number, number, number, string, string])[] = [
	[0.93, 34, 9.5, "#4b3224", "#c7a37a"],
	[0.8, 30, 9.5, "#5d402d", "#dcbc90"],
	[0.63, 24, 9, "#6f4d36", "#ecd3aa"],
	[0.45, 17, 8.5, "#7f5a3f", "#f4e0bb"],
	[0.26, 10, 8, "#8b6446", "#f8e8c8"],
	[0.07, 6, 7, "#957050", "#f8e8c8"],
];

/**
 * A coat of spikes on an ellipse; comb turns them away from the middle line, as if stroked back,
 * and lowest (of the height, 1 for all) leaves out those that would point into the floor. */
function paintSpikes(g: CanvasRenderingContext2D, rx: number, ry: number, comb: number, lowest = 1): void {
	const random = seeded(23);
	const under = g.createRadialGradient(-rx * 0.2, -ry * 0.4, 2, 0, 0, rx * 1.15);
	under.addColorStop(0, "#7d583d");
	under.addColorStop(1, "#3d281c");
	g.fillStyle = under;
	oval(g, 0, 0, rx * 0.97, ry * 0.97);
	for (const [distance, count, length, root, tip] of ROWS) {
		const spikes: number[][] = [];
		for (let i = 0; i < count; i++) {
			const a = ((i + (random() - 0.5) * 0.55) / count) * TAU;
			const nx = Math.cos(a);
			const ny = Math.sin(a);
			if (ny * distance > lowest) continue;
			const lean = comb * (nx < 0 ? -1 : 1) * Math.max(0, -ny + 0.4);
			const turn = Math.atan2(ny, nx) + lean;
			spikes.push([nx * distance * rx, ny * distance * ry, Math.cos(turn), Math.sin(turn), length * (0.82 + random() * 0.36)]);
		}
		g.fillStyle = root;
		g.beginPath();
		for (const s of spikes) thorn(g, s, -2, 2);
		g.fill();
		g.fillStyle = tip;
		g.beginPath();
		for (const s of spikes) thorn(g, s, s[4] * 0.42, 1);
		g.fill();
	}
}
/** One spike from a distance along its line to its point, slightly bellied. */
function thorn(g: CanvasRenderingContext2D, [x, y, dx, dy, length]: number[], from: number, half: number): void {
	const middle = from + (length - from) * 0.45;
	g.moveTo(x + dx * from - dy * half, y + dy * from + dx * half);
	g.quadraticCurveTo(x + dx * middle - dy * half * 0.8, y + dy * middle + dx * half * 0.8, x + dx * length, y + dy * length);
	g.quadraticCurveTo(x + dx * middle + dy * half * 0.8, y + dy * middle - dx * half * 0.8, x + dx * from + dy * half, y + dy * from - dx * half);
	g.closePath();
}

/** Coat, tummy and feet: all that stands still under the head and the paws. */
export function paintSitting(g: CanvasRenderingContext2D): void {
	g.save();
	g.translate(3, -28);
	paintSpikes(g, 22.5, 24, 0.3, 0.62);
	g.restore();
	const fur = g.createRadialGradient(-7, -20, 2, -3, -14, 21);
	fur.addColorStop(0, "#fff6e2");
	fur.addColorStop(0.6, "#fae0b9");
	fur.addColorStop(1, "#d9a672");
	g.fillStyle = fur;
	blob(g, [-15, -27, 8, -28, 15, -17, 13, -3, 0, -0.6, -14, -1, -20, -8, -19, -20]);
	g.fill();
	for (const [x, turn] of [
		[-12.5, -0.16],
		[8.5, 0.16],
	]) {
		g.save();
		g.translate(x, -4.4);
		g.rotate(turn);
		const sole = g.createLinearGradient(0, -5, 0, 5);
		sole.addColorStop(0, "#e2ab79");
		sole.addColorStop(1, "#b57c50");
		g.fillStyle = sole;
		oval(g, 0, 0, 6, 4.4);
		g.fillStyle = "#f6cdb0";
		oval(g, 0, 0.9, 2.9, 1.8);
		for (const toe of [-3.2, 0, 3.2]) oval(g, toe, -2.3 + Math.abs(toe) * 0.12, 1.05, 0.95);
		g.restore();
	}
}

/** Ears, cheeks and muzzle around the origin, without what moves in them. */
export function paintHead(g: CanvasRenderingContext2D): void {
	for (const [x, y, turn] of [
		[-14.6, -6.6, -0.7],
		[13.8, -7, 0.7],
	]) {
		g.fillStyle = "#b67d52";
		oval(g, x, y, 3.3, 4.2, turn);
		g.fillStyle = "#f3b9a0";
		oval(g, x * 0.96, y + 0.6, 1.9, 2.6, turn);
	}
	const fur = g.createRadialGradient(-4, -3, 2, 0, 0, 20);
	fur.addColorStop(0, "#fff6e4");
	fur.addColorStop(0.55, "#fbe3c0");
	fur.addColorStop(1, TAN);
	g.fillStyle = fur;
	// Two lobes over the eyes and a peak of spikes between them, like the top of a heart.
	g.beginPath();
	g.moveTo(-0.6, -5.4);
	g.bezierCurveTo(3, -12, 13.4, -11.4, 14.8, -3.4);
	g.bezierCurveTo(16.4, 4.4, 8, 10.6, -2.4, 11.8);
	g.bezierCurveTo(-12, 11.2, -17.8, 4.8, -16.8, -3);
	g.bezierCurveTo(-15.6, -11, -4.6, -12, -0.6, -5.4);
	g.fill();
	paintFringe(g);
	const cheek = "rgba(240,122,98,0.38)";
	g.fillStyle = cheek;
	oval(g, -13.2, 3.6, 2.9, 2, 0.2);
	oval(g, 9.4, 3.8, 3.3, 2.1, -0.2);
	const muzzle = g.createRadialGradient(-4.5, 0.6, 1, -3, 4, 9);
	muzzle.addColorStop(0, "#fffdf6");
	muzzle.addColorStop(1, CREAM);
	g.fillStyle = muzzle;
	oval(g, -3.6, 5, 7.6, 5.6);
}
/** The spikes that grow into his forehead: they make the face a hedgehog's. */
function paintFringe(g: CanvasRenderingContext2D): void {
	const tufts = [
		[-13.4, -8.8, -2.5, 6.5],
		[-10.4, -10.8, -2.2, 7.6],
		[-6.8, -10.6, -1.95, 8.6],
		[11, -9.8, -0.62, 7],
		[7.4, -10.8, -0.92, 8.2],
		[3.6, -9.8, -1.2, 9],
		[-3.6, -8, -1.78, 9.4],
		[0.8, -7.4, -1.42, 9.8],
		[-1, -5, -1.6, 9.6],
	].map(([x, y, turn, length]) => [x, y, Math.cos(turn), Math.sin(turn), length]);
	g.fillStyle = "#6a4932";
	g.beginPath();
	for (const s of tufts) thorn(g, s, -2.4, 2);
	g.fill();
	g.fillStyle = "#ecd3aa";
	g.beginPath();
	for (const s of tufts) thorn(g, s, s[4] * 0.42, 1);
	g.fill();
}

export interface Look {
	/** 0 open to 1 closed. */
	lids: number;
	/** Eyes shut with delight, bent upwards. */
	glad: boolean;
	/** Bigger eyes, for surprise. */
	wide: number;
	/** Where he looks, -1..1 each way. */
	x: number;
	y: number;
	/** How far the nose is lifted, in units. */
	nose: number;
	/** 0 a smile, 1 an open mouth. */
	mouth: number;
}

/** Eyes, nose and mouth on the head at the origin. */
export function drawFeatures(g: CanvasRenderingContext2D, look: Look): void {
	const x = look.x * 1.3;
	const y = look.y * 0.9;
	g.lineCap = "round";
	g.lineJoin = "round";
	g.strokeStyle = INK;
	for (const [ex, side] of [
		[-10.4, -1],
		[4.2, 1],
	]) {
		const cx = ex + x * 0.6;
		const cy = -0.6 + y * 0.5;
		if (look.lids > 0.55) {
			g.lineWidth = 1.25;
			g.beginPath();
			if (look.glad) g.arc(cx, cy + 1.3, 2.7, Math.PI + 0.35, -0.35);
			else g.arc(cx, cy - 0.9, 2.7, 0.35, Math.PI - 0.35);
			g.stroke();
			continue;
		}
		const open = (1 - look.lids) * (1 + look.wide * 0.14);
		g.fillStyle = INK;
		oval(g, cx, cy, 2.6 * (1 + look.wide * 0.1), 3.1 * open);
		g.fillStyle = "#6a3b22";
		oval(g, cx + x * 0.3, cy + 1.5 * open, 1.7, 1.1 * open);
		g.fillStyle = "#ffffff";
		oval(g, cx - 0.8 + x * 0.55, cy - 1.2 * open + y * 0.4, 1.05 * Math.min(1, open), 1.15 * open);
		oval(g, cx + 1 + x * 0.3, cy + 1.1 * open, 0.5, 0.5 * open);
		if (look.wide < 0.2) continue;
		g.lineWidth = 0.8;
		g.globalAlpha = Math.min(1, look.wide) * 0.7;
		g.beginPath();
		g.arc(cx + side * 0.5, cy - 1.6 - look.wide * 0.8, 3.6, -Math.PI / 2 - 0.42 + side * 0.2, -Math.PI / 2 + 0.42 + side * 0.2);
		g.stroke();
		g.globalAlpha = 1;
	}
	const nx = -4 + x;
	const ny = 2.4 + y - look.nose;
	g.lineWidth = 1;
	g.strokeStyle = "#6b3f28";
	g.beginPath();
	g.moveTo(nx, ny + 1.6);
	g.lineTo(nx + 0.1, ny + 3.6);
	g.stroke();
	if (look.mouth > 0.05) {
		g.fillStyle = "#7c2c24";
		oval(g, nx + 0.2, ny + 4.9 + look.mouth * 0.4, 1.5 + look.mouth * 0.7, 0.6 + look.mouth * 2.1);
		g.fillStyle = "#ee8f7e";
		oval(g, nx + 0.2, ny + 5.6 + look.mouth * 1.3, 1.2, look.mouth * 0.9);
	} else {
		g.beginPath();
		g.moveTo(nx - 3.6, ny + 3.3);
		g.quadraticCurveTo(nx - 2.4, ny + 5.4, nx + 0.1, ny + 3.6);
		g.quadraticCurveTo(nx + 2.6, ny + 5.4, nx + 3.8, ny + 3.3);
		g.stroke();
	}
	g.fillStyle = INK;
	blob(g, [nx - 3.6, ny - 1.7, nx, ny - 2.9, nx + 3.6, ny - 1.7, nx + 1.8, ny + 2.1, nx - 1.8, ny + 2.1]);
	g.fill();
	g.fillStyle = "rgba(255,255,255,0.85)";
	oval(g, nx - 0.9, ny - 1, 0.95, 0.55, -0.2);
}

/** A forearm ending in a paw at x, y; from the shoulder on the same side. */
export function drawArm(g: CanvasRenderingContext2D, shoulder: number, x: number, y: number): void {
	g.lineCap = "round";
	g.strokeStyle = "#c58d60";
	g.lineWidth = 5.6;
	g.beginPath();
	g.moveTo(shoulder, -21.5);
	g.quadraticCurveTo(shoulder * 1.12, y + 3, x, y);
	g.stroke();
	g.strokeStyle = "#e2ab79";
	g.lineWidth = 4;
	g.beginPath();
	g.moveTo(shoulder, -22);
	g.quadraticCurveTo(shoulder * 1.1, y + 2.2, x, y - 0.3);
	g.stroke();
	g.fillStyle = "#eab98a";
	oval(g, x, y, 3, 2.7);
}

/** Rolled up, around the origin. */
export function paintBall(g: CanvasRenderingContext2D): void {
	paintSpikes(g, BALL.r, BALL.r - 1, 0.22, 0.6);
}
