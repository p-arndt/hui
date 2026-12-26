/** A snowman's face: where he looks, what he feels, and the snow that hit it. */
import { TAU } from "./kit";
import type { Point } from "./stage";

type G = CanvasRenderingContext2D;

export type Mood = "calm" | "joy" | "cross" | "startled" | "dizzy";

export interface Face {
	mood: Mood;
	/** Where he looks, -1 to 1 in both directions. */
	gaze: Point;
	/** 1 at the start of a blink, 0 when it is over. */
	blink: number;
	age: number;
	/** Drawing breath for a sneeze, eyes shut in it, or tasting a snowflake. */
	inhaling: boolean;
	squeezed: boolean;
	tasting: boolean;
	/** Snow stuck to it, 1 to 0. */
	snow: number;
}

/** Draws f onto a head; the head's own radius is the unit from here on. */
export function drawFace(g: G, head: { x: number; y: number; r: number; turn: number }, f: Face): void {
	g.save();
	g.translate(head.x, head.y);
	g.rotate(head.turn);
	g.scale(head.r, head.r);
	g.translate(f.gaze.x * 0.32, f.gaze.y * 0.2 - 0.02);
	g.fillStyle = `rgba(244,120,124,${f.mood === "joy" ? 0.5 : 0.3})`;
	for (const side of [-1, 1]) {
		g.beginPath();
		g.ellipse(side * 0.52, 0.2, 0.17, 0.12, 0, 0, TAU);
		g.fill();
	}
	for (const side of [-1, 1]) drawEye(g, side, f);
	drawMouth(g, f);
	if (f.snow > 0) drawSnow(g, f.snow);
	g.restore();
}

function drawEye(g: G, side: number, f: Face): void {
	const x = side * 0.34;
	const y = -0.13;
	g.lineCap = "round";
	g.lineJoin = "round";
	g.strokeStyle = "#20242f";
	g.lineWidth = 0.095;
	if (f.mood === "joy" || f.squeezed) {
		g.beginPath();
		g.moveTo(x - 0.14, y + 0.05);
		g.quadraticCurveTo(x, y + (f.squeezed ? 0.02 : -0.17), x + 0.14, y + 0.05);
		g.stroke();
		return;
	}
	if (f.mood === "dizzy") {
		g.lineWidth = 0.06;
		g.beginPath();
		for (let i = 0; i <= 16; i++) {
			const a = i * 0.75 + f.age * 7 * side;
			g.lineTo(x + Math.cos(a) * i * 0.0115, y + Math.sin(a) * i * 0.0115);
		}
		g.stroke();
		return;
	}
	g.save();
	g.translate(x + f.gaze.x * 0.05, y + f.gaze.y * 0.05);
	g.scale(1, 1 - Math.sin(Math.min(1, f.blink) * Math.PI) * 0.9);
	coal(g, 0, 0, f.mood === "startled" ? 0.17 : 0.135);
	g.restore();
	if (f.mood !== "cross") return;
	g.beginPath();
	g.moveTo(x - side * 0.17, y - 0.13);
	g.lineTo(x + side * 0.2, y - 0.3);
	g.stroke();
}

function drawMouth(g: G, f: Face): void {
	g.fillStyle = "#3a1f2b";
	if (f.mood === "joy" || f.tasting) {
		g.beginPath();
		g.moveTo(-0.3, 0.34);
		g.quadraticCurveTo(0, 0.44, 0.3, 0.34);
		g.quadraticCurveTo(0.24, 0.76, 0, 0.76);
		g.quadraticCurveTo(-0.24, 0.76, -0.3, 0.34);
		g.fill();
		g.fillStyle = "#ef7f86";
		g.beginPath();
		g.ellipse(0, f.tasting ? 0.72 : 0.66, 0.14, f.tasting ? 0.17 : 0.09, 0, 0, TAU);
		g.fill();
		return;
	}
	if (f.mood === "startled" || f.inhaling) {
		g.beginPath();
		g.ellipse(0, 0.52, 0.12, f.inhaling ? 0.1 : 0.16, 0, 0, TAU);
		g.fill();
		return;
	}
	const bend = f.mood === "cross" ? -0.12 : f.mood === "dizzy" ? 0 : 0.17;
	const middle = f.mood === "cross" ? 0.52 : 0.56;
	for (let i = -2; i <= 2; i++) {
		const wobble = f.mood === "dizzy" ? Math.sin(i * 2 + f.age * 5) * 0.04 : 0;
		coal(g, i * 0.155, middle - bend * (i / 2) ** 2 + wobble, 0.058);
	}
}

function drawSnow(g: G, left: number): void {
	const s = Math.min(1, left * 1.8);
	const slide = (1 - left) * 0.5;
	g.fillStyle = "#ffffff";
	g.beginPath();
	for (const [x, y, r] of [
		[-0.22, -0.18, 0.36],
		[0.12, -0.05, 0.3],
		[0.3, -0.3, 0.2],
		[-0.05, 0.2, 0.2],
	]) {
		g.moveTo(x + r * s, y + slide);
		g.arc(x, y + slide, r * s, 0, TAU);
	}
	g.fill();
}

export function coal(g: G, x: number, y: number, r: number): void {
	g.fillStyle = "#20242f";
	g.beginPath();
	g.arc(x, y, r, 0, TAU);
	g.fill();
	g.fillStyle = "rgba(255,255,255,0.85)";
	g.beginPath();
	g.arc(x - r * 0.32, y - r * 0.36, r * 0.3, 0, TAU);
	g.fill();
}
