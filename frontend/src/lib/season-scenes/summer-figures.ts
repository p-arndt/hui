/** The summer figures' looks, apart from what they do, for both of the season's scenes. */
import { TAU, clamp, lerp } from "./kit";
import { hash, line, linear, mix, oval, rounded, tone, type G } from "./summer-art";

const BALL_COLORS = ["#f2553d", "#fff6e6", "#ffc83d", "#fff6e6", "#2f9fd6", "#fff6e6"];

/** A beach ball around (0, 0). The light stays where it is while the ball turns. */
export function drawBeachBall(g: G, r: number, angle: number, dark: boolean): void {
	g.save();
	g.rotate(angle);
	const pole = { x: r * 0.22, y: -r * 0.34 };
	BALL_COLORS.forEach((color, i) => {
		const a = (i / 6) * TAU;
		const b = ((i + 1) / 6) * TAU;
		g.beginPath();
		g.moveTo(pole.x, pole.y);
		g.quadraticCurveTo(Math.cos(a - 0.22) * r * 0.72, Math.sin(a - 0.22) * r * 0.72, Math.cos(a) * r, Math.sin(a) * r);
		g.arc(0, 0, r, a, b);
		g.quadraticCurveTo(Math.cos(b - 0.22) * r * 0.72, Math.sin(b - 0.22) * r * 0.72, pole.x, pole.y);
		g.fillStyle = tone(color, dark);
		g.fill();
	});
	oval(g, pole.x, pole.y, r * 0.17);
	g.fillStyle = tone("#fff6e6", dark);
	g.fill();
	g.restore();
	const shade = g.createRadialGradient(r * 0.32, -r * 0.42, r * 0.15, 0, 0, r * 1.02);
	shade.addColorStop(0, "rgba(255,255,255,0.34)");
	shade.addColorStop(0.4, "rgba(255,255,255,0)");
	shade.addColorStop(1, "rgba(38,16,66,0.5)");
	oval(g, 0, 0, r);
	g.fillStyle = shade;
	g.fill();
	oval(g, r * 0.42, -r * 0.5, r * 0.2, r * 0.11, 0.7);
	g.fillStyle = "rgba(255,255,255,0.85)";
	g.fill();
}

/** From the foot of the parasol's pole to its top. */
export const PARASOL_TOP = 49;
export interface Cloth {
	/** Colours of the panels in turn. */
	panels: readonly [string, string];
	/** What shows of its inside below the rim. */
	inside: string;
}
const CORAL: Cloth = { panels: ["#f2604c", "#fff3e0"], inside: "#8d3040" };

/** A parasol whose pole stands at (0, 0); open goes from 0 to 1, and a little further when it snaps. */
export function drawParasol(g: G, open: number, dark: boolean, cloth = CORAL): void {
	const c = (hex: string) => tone(hex, dark);
	line(g, c("#7b4c30"), 2.5, () => {
		g.moveTo(0, 0);
		g.lineTo(0, -PARASOL_TOP + 1);
	});
	line(g, c("#e6bd87"), 1, () => {
		g.moveTo(0.5, 0);
		g.lineTo(0.5, -PARASOL_TOP + 1);
	});
	drawCanopy(g, c, open, cloth);
}
function drawCanopy(g: G, c: (hex: string) => string, open: number, { panels, inside }: Cloth): void {
	const o = clamp(open, 0, 1.25);
	const half = 3.4 + 27.5 * o;
	const top = -PARASOL_TOP;
	const rim = top + 14 + 15 * (1 - Math.min(1, o));
	const n = 6;
	const x = (i: number) => -Math.cos((Math.PI * i) / n) * half;
	oval(g, 0, rim, half * 0.97, 3.4 * o);
	g.fillStyle = c(inside);
	g.fill();
	for (let i = 0; i < n; i++) {
		const [a, b] = [x(i), x(i + 1)];
		g.beginPath();
		g.moveTo(0, top);
		g.quadraticCurveTo(a * 0.8, top + 1.5, a, rim);
		g.quadraticCurveTo((a + b) / 2, rim + 3.2 * Math.min(1, o + 0.2), b, rim);
		g.quadraticCurveTo(b * 0.8, top + 1.5, 0, top);
		g.fillStyle = c(panels[i % 2]);
		g.fill();
	}
	// One shade over all panels keeps it a dome instead of a fan of stripes.
	g.beginPath();
	g.moveTo(0, top);
	g.quadraticCurveTo(-half * 0.8, top + 1.5, -half, rim);
	g.quadraticCurveTo(0, rim + 2, half, rim);
	g.quadraticCurveTo(half * 0.8, top + 1.5, 0, top);
	g.fillStyle = linear(g, -half, rim, half, top, "rgba(66,18,72,0.45)", "rgba(66,18,72,0.06)", "rgba(255,250,225,0.32)");
	g.fill();
	oval(g, 0, top - 1, 1.9);
	g.fillStyle = c("#ffc94d");
	g.fill();
}

export interface Scoop {
	color: string;
	mass: number;
	/** Height above its place while it still falls, and its speed. */
	drop: { x: number; v: number };
}

/** A cone with its rim just above (0, 0); wobble leans the tower of scoops. */
export function drawIceCream(g: G, scoops: readonly Scoop[], wobble: number, dark: boolean): void {
	const c = (hex: string) => tone(hex, dark);
	g.beginPath();
	g.moveTo(-5.6, -2.4);
	g.lineTo(5.6, -2.4);
	g.quadraticCurveTo(2, 9, 0.5, 12);
	g.quadraticCurveTo(0, 12.8, -0.5, 12);
	g.quadraticCurveTo(-2, 9, -5.6, -2.4);
	g.fillStyle = linear(g, -5, 0, 5, 0, c("#a86a33"), c("#e2a458"), c("#ffd08a"));
	g.fill();
	line(g, c("#a5672f"), 0.55, () => {
		g.moveTo(-3.6, -2);
		g.lineTo(1.8, 7.4);
		g.moveTo(0.4, -2);
		g.lineTo(3, 3.6);
		g.moveTo(3.6, -2);
		g.lineTo(-1.8, 7.4);
		g.moveTo(-0.4, -2);
		g.lineTo(-3, 3.6);
	});
	let up = -4.4;
	scoops.forEach((s, i) => {
		const r = 5.7 * Math.sqrt(s.mass);
		const x = Math.sin(wobble) * (i + 1) * 2.4;
		g.save();
		g.translate(x, up - s.drop.x);
		g.scale(1, 1 + clamp(s.drop.v * 0.001, -0.2, 0.25));
		g.fillStyle = rounded(g, r, s.color, dark);
		oval(g, 0, -1.2, r, r * 0.95);
		g.fill();
		g.beginPath();
		for (let k = 0; k < 5; k++) {
			const at = -r + (k + 0.5) * ((2 * r) / 5);
			const bump = r * (0.25 + hash(k + i * 7) * 0.12);
			g.moveTo(at + bump, 1.8);
			g.arc(at, 1.8, bump, 0, TAU);
		}
		g.fill();
		oval(g, r * 0.36, -r * 0.6, r * 0.26, r * 0.15, 0.6);
		g.fillStyle = "rgba(255,255,255,0.75)";
		g.fill();
		g.restore();
		up -= 6.6 * Math.sqrt(s.mass);
	});
}

export type PartKind = "tower" | "spire" | "wall" | "gate";

export interface CastlePart {
	kind: PartKind;
	/** Offset of its middle from the castle's. */
	x: number;
	w: number;
	h: number;
	/** Height above the sand it stands at. */
	base: number;
	grow: { x: number };
	/** 0 is crisp, 1 is a lump. */
	melt: number;
}

/** One tower, wall or gate; its middle stands at (0, 0) of whoever draws the castle. */
export function drawCastlePart(g: G, p: CastlePart, dark: boolean, seed: number): void {
	const { melt } = p;
	const grow = Math.max(0, p.grow.x);
	const w = (p.w / 2) * (1 + melt * 0.55) * (0.75 + 0.25 * grow);
	const h = (p.h + 3) * grow * (1 - melt * 0.86);
	if (h < 0.5) return;
	const sand = tone(p.kind === "gate" ? "#f3cf90" : "#e9bf7f", dark);
	g.save();
	g.translate(p.x, -p.base * grow);
	g.fillStyle = linear(g, -w, 0, w, 0, mix(sand, "#6b3f3c", 0.42), sand, mix(sand, "#fff6da", 0.55));
	const soft = clamp(melt * 1.6, 0, 1);
	const crisp = 1 - clamp(melt * 5, 0, 1);
	const shoulder = lerp(0.6, w * 0.95, soft);
	g.beginPath();
	g.moveTo(-w - 1.2, 1);
	g.quadraticCurveTo(-w, -h * 0.4, -w + shoulder * 0.12, -h + shoulder * 0.7);
	g.quadraticCurveTo(-w + shoulder * 0.3, -h, -w + shoulder, -h);
	g.lineTo(w - shoulder, -h);
	g.quadraticCurveTo(w - shoulder * 0.3, -h, w - shoulder * 0.12, -h + shoulder * 0.7);
	g.quadraticCurveTo(w, -h * 0.4, w + 1.2, 1);
	g.closePath();
	g.fill();
	if (crisp > 0) {
		if (p.kind === "spire") drawSpire(g, w, h, crisp, sand);
		else drawBattlements(g, w, h, crisp);
	}
	drawTexture(g, p, w, h, dark, seed);
	g.globalAlpha *= crisp;
	if (p.kind === "gate") drawGate(g, h, dark);
	else if (p.kind !== "wall" && grow > 0.7) drawWindow(g, w, h, dark);
	g.restore();
}
function drawBattlements(g: G, w: number, h: number, crisp: number): void {
	const teeth = Math.max(3, Math.round(w / 2.4));
	const step = (2 * w + 1.6) / (teeth * 2 - 1);
	g.fillRect(-w - 0.8, -h - 0.6, 2 * w + 1.6, 2.4);
	for (let i = 0; i < teeth; i++) g.fillRect(-w - 0.8 + i * 2 * step, -h - 0.4 - 2.8 * crisp, step, 3);
}
function drawSpire(g: G, w: number, h: number, crisp: number, sand: string): void {
	const tall = (w * 1.5 + 4) * crisp;
	g.fillStyle = linear(g, -w, 0, w, 0, mix(sand, "#7a3a35", 0.5), mix(sand, "#c4714c", 0.3), mix(sand, "#fff0d0", 0.4));
	g.beginPath();
	g.moveTo(-w - 1.6, -h + 1);
	g.quadraticCurveTo(-w * 0.35, -h - tall * 0.35, 0, -h - tall);
	g.quadraticCurveTo(w * 0.35, -h - tall * 0.35, w + 1.6, -h + 1);
	g.quadraticCurveTo(0, -h + 3, -w - 1.6, -h + 1);
	g.fill();
}
function drawWindow(g: G, w: number, h: number, lit: boolean): void {
	const size = Math.min(1.9, w * 0.32);
	g.fillStyle = lit ? "#ffcf70" : tone("#8d5a3b", false);
	g.beginPath();
	g.moveTo(-size, -h * 0.58);
	g.lineTo(-size, -h * 0.58 - size * 1.4);
	g.arc(0, -h * 0.58 - size * 1.4, size, Math.PI, 0);
	g.lineTo(size, -h * 0.58);
	g.closePath();
	g.fill();
}
function drawGate(g: G, h: number, dark: boolean): void {
	g.fillStyle = dark ? "#33212f" : "#7e4c33";
	g.beginPath();
	g.moveTo(-3, 0);
	g.lineTo(-3, -h * 0.42);
	g.arc(0, -h * 0.42, 3, Math.PI, 0);
	g.lineTo(3, 0);
	g.closePath();
	g.fill();
	if (!dark) return;
	g.fillStyle = "rgba(255,190,90,0.55)";
	g.fillRect(-1.6, -h * 0.4, 3.2, h * 0.4);
}
function drawTexture(g: G, p: CastlePart, w: number, h: number, dark: boolean, seed: number): void {
	g.fillStyle = dark ? "rgba(60,38,58,0.5)" : "rgba(170,110,60,0.5)";
	const n = Math.min(9, Math.round((w * h) / 20));
	for (let i = 0; i < n; i++) {
		const k = seed + p.x + i * 3;
		g.fillRect((hash(k) - 0.5) * w * 1.7, -hash(k + 1) * h * 0.92, 0.9, 0.7);
	}
}
