/** The round blue bird's looks. */
import { TAU } from "./kit";
import { eye, linear, radial } from "./spring-world";
import type { Point } from "./stage";

type G = CanvasRenderingContext2D;

export interface BirdPose {
	/** Legs drawn up, as in flight. */
	tucked: boolean;
	/** Wings spread for a flight, not only lifted. */
	gliding: boolean;
	/** How far it leans forward from the hips, in radians. */
	bow: number;
	/** The wing behind the body; null while it lies against it, out of sight. */
	farWing: number | null;
	nearWing: number;
	/** 0 shut, 1 wide open. */
	beak: number;
	/** The head, tilted in radians. */
	tilt: number;
	/** 0 open eye, 1 closed. */
	lid: number;
	/** Where it looks, as glance() gives it. */
	look: Point;
	/** How much of that look goes forward, as seen by the bird. */
	ahead: number;
}

/** The bird facing right, its feet at the origin, about 26 units tall. */
export function paintBird(g: G, pose: BirdPose): void {
	g.save();
	legs(g, pose.tucked);
	// It bows from the hips.
	g.translate(0, -6);
	g.rotate(pose.bow);
	g.translate(0, 6);
	if (pose.farWing !== null) wing(g, pose.farWing, farWing(g), 3, pose.gliding);
	g.fillStyle = tail(g);
	g.beginPath();
	g.moveTo(-7, -13);
	g.quadraticCurveTo(-13, -15, -20.5, -19);
	g.quadraticCurveTo(-21.4, -15.6, -19.4, -14);
	g.quadraticCurveTo(-13, -8.4, -7, -7.6);
	g.fill();
	g.fillStyle = plumage(g);
	g.beginPath();
	g.moveTo(-10.4, -11);
	g.bezierCurveTo(-11, -20, -4.6, -25.8, 2.4, -25.8);
	g.bezierCurveTo(9.4, -25.8, 13.2, -20.6, 12.8, -14.6);
	g.bezierCurveTo(12.3, -7, 6.6, -2.8, 0.6, -2.8);
	g.bezierCurveTo(-5.6, -2.8, -9.8, -6, -10.4, -11);
	g.fill();
	g.fillStyle = belly(g);
	g.beginPath();
	g.moveTo(12.8, -15);
	g.bezierCurveTo(12.3, -7, 6.6, -2.8, 0.6, -2.8);
	g.bezierCurveTo(-3, -2.8, -5.6, -4, -7.4, -5.8);
	g.bezierCurveTo(-1, -5.8, 0.6, -15.6, 12.8, -15);
	g.fill();
	face(g, pose);
	wing(g, pose.nearWing, nearWing(g), 0, pose.gliding);
	g.restore();
}
function legs(g: G, tucked: boolean): void {
	g.strokeStyle = "#d98a4e";
	g.lineWidth = 1.05;
	g.lineCap = g.lineJoin = "round";
	g.beginPath();
	for (const x of [-1.6, 3]) {
		if (tucked) {
			g.moveTo(x - 1, -4);
			g.lineTo(x - 4, -1.6);
			g.lineTo(x - 6, -2);
		} else {
			g.moveTo(x, -4.6);
			g.lineTo(x + 0.4, 0.2);
			g.moveTo(x - 1.5, 0.7);
			g.lineTo(x + 0.4, 0.1);
			g.lineTo(x + 3, 0.7);
		}
	}
	g.stroke();
}
function wing(g: G, angle: number, fill: CanvasGradient, x: number, gliding: boolean): void {
	const spread = angle < -0.3 || gliding ? 1.15 : 1;
	g.save();
	g.translate(1.6 + x, -15.6);
	g.rotate(angle);
	g.scale(spread, spread);
	g.fillStyle = fill;
	g.beginPath();
	g.moveTo(0.6, -2.6);
	g.bezierCurveTo(3.4, 1.4, 0.6, 7.6, -5.6, 8.2);
	g.quadraticCurveTo(-10.4, 8.4, -14, 5.2);
	g.bezierCurveTo(-9, 2.6, -7, -3.6, 0.6, -2.6);
	g.fill();
	g.strokeStyle = "rgba(20, 45, 95, 0.32)";
	g.lineWidth = 0.6;
	g.lineCap = "round";
	g.beginPath();
	g.moveTo(-10.6, 5.6);
	g.quadraticCurveTo(-7, 5.4, -4.6, 3);
	g.moveTo(-6.4, 7);
	g.quadraticCurveTo(-3.4, 6.2, -1.8, 3.4);
	g.stroke();
	g.restore();
}

function face(g: G, { look, ahead, beak, tilt, lid }: BirdPose): void {
	const open = beak * 2.6;
	g.save();
	g.translate(6 + ahead * 0.9, -17.6 + look.y * 1.3);
	g.rotate(tilt);
	g.fillStyle = "#fffaf0";
	g.beginPath();
	g.ellipse(1, 0.8, 4.6, 3.8, 0.1, 0, TAU);
	g.fill();
	g.fillStyle = "#f7a83a";
	g.beginPath();
	g.moveTo(4.8, -1.4);
	g.quadraticCurveTo(8.4, -1.6 - open * 0.35, 11, 0.4 - open * 0.55);
	g.quadraticCurveTo(7.6, 1.2 - open * 0.2, 4.8, 1);
	g.fill();
	g.fillStyle = "#dd7f24";
	g.beginPath();
	g.moveTo(4.8, 0.7);
	g.quadraticCurveTo(7.4, 1 + open * 0.3, 9.6, 0.9 + open);
	g.quadraticCurveTo(6.6, 3 + open * 0.6, 4.6, 2.2);
	g.fill();
	eye(g, 1.6 + ahead * 0.4, -0.9, 1.75, lid, look);
	g.fillStyle = "rgba(255, 120, 120, 0.5)";
	g.beginPath();
	g.ellipse(0.2, 2.6, 1.7, 1.1, 0, 0, TAU);
	g.fill();
	g.restore();
}

const plumage = radial(-1, -21, 24, "#a9ddfb", "#5fb0ea", "#2d6cb6");
const belly = linear(2, -15, -1, -2, "#ffd9a0", "#ffb06b", "#e9814f");
const tail = linear(-20, -18, -7, -9, "#2a5fa5", "#4b97d8");
const nearWing = linear(0, -3, -9, 8, "#62aee8", "#2f6cb4", "#24528f");
const farWing = linear(0, -3, -9, 8, "#3d7cc0", "#214a84");
