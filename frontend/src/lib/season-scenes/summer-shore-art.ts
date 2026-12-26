/** Draws the shore: sand, sea, and the moon or the sun on the horizon. */
import { TAU, clamp } from "./kit";
import type { Point } from "./stage";
import { contact, glow, hash, heart, line, linear, oval, type G } from "./summer-art";
import { DX, FILM, LEVEL } from "./summer-shore";
import { RING_LIFE, type World } from "./summer-world";

/** How far the sea reaches up behind the water in front. */
const HORIZON = LEVEL + 12;

const FAR = [
	{ lift: 12, wave: 0.7, length: 0.05, speed: 0.35, color: "farBack" },
	{ lift: 8, wave: 1.1, length: 0.036, speed: -0.5, color: "farMid" },
	{ lift: 3.6, wave: 1.5, length: 0.027, speed: 0.62, color: "farNear" },
] as const;

/** 0 on the beach to 1 on the open sea, so that far waves run out where the sand begins. */
function offshore(x: number, edge: number): number {
	const k = clamp((x - edge + 26) / 70, 0, 1);
	return k * k * (3 - 2 * k);
}

function farTop(world: World, layer: (typeof FAR)[number], x: number): number {
	const { t, shore } = world;
	const echo = clamp(shore.surface(x) - LEVEL, -8, 14) * 0.22;
	const wave = Math.sin(x * layer.length + t * layer.speed) + Math.sin(x * layer.length * 2.3 - t * layer.speed * 1.4) * 0.45;
	return -(LEVEL - 3 + (layer.lift + 3 + wave * layer.wave + echo) * offshore(x, shore.edge));
}

export function drawFarSea(g: G, world: World, layer: 0 | 1 | 2): void {
	const { pal, shore, w } = world;
	const from = shore.edge - 26;
	const f = FAR[layer];
	const trace = () => {
		g.beginPath();
		g.moveTo(from, farTop(world, f, from));
		for (let x = from + 8; x < w + 8; x += 8) g.lineTo(x, farTop(world, f, x));
	};
	trace();
	g.lineTo(w + 8, 0);
	g.lineTo(from, 0);
	g.fillStyle = pal[f.color];
	g.fill();
	trace();
	g.strokeStyle = pal.farLine;
	g.lineWidth = 0.7;
	g.globalAlpha = 0.45 - layer * 0.1;
	g.stroke();
	g.globalAlpha = 1;
}

const GLADE_ROWS = 11;

/** The path of light the moon or the sun lays over the water, broken up by the waves; near is the part in front. */
export function drawGlade(g: G, world: World, at: Point, color: string, strength: number, part: "far" | "near"): void {
	const { t, shore } = world;
	g.fillStyle = color;
	const rough = clamp(shore.energy, 0, 8);
	for (let i = 0; i < GLADE_ROWS; i++) {
		const near = i / (GLADE_ROWS - 1);
		if (near > 0.55 !== (part === "near")) continue;
		const y = -HORIZON + 2 + near * near * 16 + near * 7;
		const half = 9 + near * 17 + rough * (1 + near * 2);
		for (let j = 0; j < 4; j++) {
			const flicker = Math.sin(t * (0.9 + hash(i * 4 + j) * 1.7) + hash(i + j * 9) * TAU);
			const x = at.x + (hash(i * 5 + j * 17) - 0.5) * half * 1.7 + Math.sin(t * 0.6 + i) * 2;
			const len = (2.5 + near * 5) * (0.55 + 0.45 * flicker);
			if (len < 0.6 || x > world.w + 10) continue;
			const sag = part === "near" ? clamp(LEVEL - shore.surface(x), -14, 8) * near : 0;
			g.globalAlpha = strength * (0.55 + 0.4 * flicker) * (1 - near * 0.45);
			oval(g, x, y + sag, len, 0.55 + near * 0.35);
			g.fill();
		}
	}
	g.globalAlpha = 1;
}

/** The sand's upper line from left to right, softened between the columns; the path must have begun. */
function traceSand(g: G, world: World, lift = 0): void {
	const { sand, n } = world.shore;
	g.lineTo(-2, -sand[0] - lift);
	for (let i = 0; i < n - 1; i++) {
		const x = i * DX;
		g.quadraticCurveTo(x, -sand[i] - lift, x + DX / 2, -(sand[i] + sand[i + 1]) / 2 - lift);
	}
	g.lineTo(world.w + 4, -sand[n - 1] - lift);
}

export function drawDune(g: G, world: World): void {
	const { pal, shore } = world;
	const end = shore.edge + 6;
	g.beginPath();
	g.moveTo(-2, 0);
	for (let x = -2; x <= end; x += 6) {
		const fade = clamp((end - x) / 90, 0, 1);
		g.lineTo(x, -(LEVEL - 4 + (17 + Math.sin(x * 0.03 + 2) * 2.4 + Math.sin(x * 0.083) * 0.9) * Math.sqrt(fade)));
	}
	g.lineTo(end, 0);
	g.fillStyle = linear(g, 0, -50, 0, -20, pal.dune, pal.duneDeep);
	g.fill();
}

const SPECKS = 150;

export function drawSand(g: G, world: World): void {
	const { pal, shore, w } = world;
	g.beginPath();
	g.moveTo(-2, 2);
	traceSand(g, world);
	g.lineTo(w + 4, 2);
	g.closePath();
	g.fillStyle = linear(g, 0, -46, 0, 0, pal.sandTop, pal.sandMid, pal.sandDeep);
	g.fill();

	drawWetness(g, world);

	const reach = shore.edge + 20;
	const count = Math.min(SPECKS, Math.round(reach * 0.62));
	for (const light of [false, true]) {
		g.fillStyle = light ? pal.speckLight : pal.speckDark;
		g.globalAlpha = light ? 0.5 : 0.38;
		for (let i = light ? 1 : 0; i < count; i += 2) {
			const x = hash(i) * reach;
			const top = shore.ground(x);
			const y = -top + 3 + hash(i + 500) ** 1.5 * 34;
			if (y > -1) continue;
			const size = 0.6 + hash(i + 900) * 0.9;
			g.fillRect(x, y, size * 1.3, size);
		}
	}
	g.globalAlpha = 1;

	// The rim that catches the light.
	g.beginPath();
	traceSand(g, world, -0.8);
	g.strokeStyle = pal.sandLit;
	g.lineWidth = 1.7;
	g.globalAlpha = 0.85;
	g.stroke();
	g.globalAlpha = 1;
}

/** Wet sand is dark and shines; one gradient across the beach carries the wetness of every column. */
function drawWetness(g: G, world: World): void {
	const { pal, shore, w } = world;
	const stops = 48;
	const wash = g.createLinearGradient(0, 0, w, 0);
	for (let i = 0; i <= stops; i++) {
		const wet = shore.wet[shore.column((i / stops) * w)];
		wash.addColorStop(i / stops, `${pal.sandWet}${Math.round(clamp(wet, 0, 1) * 200).toString(16).padStart(2, "0")}`);
	}
	g.beginPath();
	g.moveTo(-2, -shore.sand[0]);
	traceSand(g, world);
	for (let i = shore.n - 1; i >= 0; i--) g.lineTo(i * DX, -shore.sand[i] + 8 + Math.sin(i * 0.7) * 1.3);
	g.closePath();
	g.fillStyle = wash;
	g.fill();
}

/** Calls draw for every stretch of columns that holds water. */
function stretches(world: World, draw: (from: number, to: number) => void): void {
	const { depth, n } = world.shore;
	let from = -1;
	for (let i = 0; i <= n; i++) {
		const wet = i < n && depth[i] > FILM;
		if (wet && from < 0) from = i;
		if (!wet && from >= 0) {
			draw(from, i - 1);
			from = -1;
		}
	}
}

function traceSurface(g: G, world: World, from: number, to: number): void {
	const { sand, depth, n } = world.shore;
	const { t } = world;
	const y = (i: number) => {
		const chop = depth[i] > 6 ? Math.sin(i * 0.9 + t * 2.1) * 0.28 + Math.sin(i * 0.37 - t * 1.3) * 0.35 : 0;
		return -(sand[i] + depth[i]) + chop;
	};
	if (from > 0) {
		g.moveTo((from - 1) * DX, -sand[from - 1] + 0.4);
		g.lineTo(from * DX, y(from));
	} else g.moveTo(-2, y(0));
	for (let i = from; i < to; i++) g.quadraticCurveTo(i * DX, y(i), (i + 0.5) * DX, (y(i) + y(i + 1)) / 2);
	g.lineTo(to * DX, y(to));
	if (to < n - 1) g.lineTo((to + 1) * DX, -sand[to + 1] + 0.4);
	else g.lineTo(world.w + 6, y(to));
}

export function drawWater(g: G, world: World): void {
	const { pal, shore } = world;
	const { sand, n } = shore;
	g.fillStyle = linear(g, 0, -LEVEL - 8, 0, 0, pal.seaTop, pal.seaMid, pal.seaDeep);
	stretches(world, (from, to) => {
		g.beginPath();
		traceSurface(g, world, from, to);
		for (let i = Math.min(n - 1, to + 1); i >= Math.max(0, from - 1); i--) g.lineTo(i * DX + (i === n - 1 ? 6 : 0), -sand[i] + 0.8);
		g.closePath();
		g.fill();
	});
	drawShafts(g, world);
	drawMotes(g, world);
	line(g, pal.seaLine, 1.1, () => stretches(world, (from, to) => traceSurface(g, world, from, to)));
	drawRings(g, world);

	g.fillStyle = pal.foamShade;
	g.globalAlpha = 0.8;
	traceFoam(g, world, 1.5);
	g.fill();
	g.globalAlpha = 1;
	g.fillStyle = pal.foam;
	traceFoam(g, world, 1);
	g.fill();
}

/** A ragged white band along the surface with bubbles breaking off below it. */
function traceFoam(g: G, world: World, scale: number): void {
	const { sand, depth, foam, n } = world.shore;
	const y = (i: number) => -(sand[i] + depth[i]);
	const thick = (i: number) => (depth[i] < FILM || foam[i] < 0.05 ? 0 : foam[i]);
	g.beginPath();
	for (let i = 1; i < n - 1; i++) {
		if (!thick(i) && !thick(i - 1) && !thick(i + 1)) continue;
		// One closed lens per column; neighbours overlap into a band.
		const f = thick(i) * scale;
		const x = i * DX;
		const up = f * 1.5;
		const down = f * (1.6 + 2.6 * hash(i));
		if (!f) continue;
		g.moveTo(x - DX, y(i - 1));
		g.quadraticCurveTo(x, y(i) - up, x + DX, y(i + 1));
		g.quadraticCurveTo(x, y(i) + down, x - DX, y(i - 1));
		if (hash(i + 60) < 0.72 || f < 0.3) continue;
		const r = f * (0.6 + hash(i + 9) * 0.7);
		const by = y(i) + down * 0.8 + r + 0.6;
		g.moveTo(x + r, by);
		g.ellipse(x, by, r, r * 0.8, 0, 0, TAU);
	}
}

/** Light that falls through the surface and wanders over the seabed. */
function drawShafts(g: G, world: World): void {
	const { shore, t, w, dark } = world;
	g.strokeStyle = dark ? "#9fe8e4" : "#ffffff";
	g.lineCap = "round";
	g.lineWidth = 1.1;
	const gap = 23;
	for (let i = 0; i * gap < w - shore.edge; i++) {
		const x = shore.edge + 24 + i * gap + Math.sin(t * 0.31 + i * 2) * 7;
		const deep = shore.water(x);
		if (deep < 9) continue;
		g.globalAlpha = (dark ? 0.1 : 0.2) * (0.6 + 0.4 * Math.sin(t * 0.7 + i * 1.7));
		const y = -shore.ground(x) - 2.5 - hash(i) * 5;
		const len = 5 + hash(i + 3) * 6;
		g.beginPath();
		g.moveTo(x - len, y);
		g.quadraticCurveTo(x - len / 2, y - 2.4, x, y);
		g.quadraticCurveTo(x + len / 2, y + 2, x + len, y - 0.6);
		g.stroke();
	}
	g.globalAlpha = 1;
}

function drawMotes(g: G, world: World): void {
	if (!world.motes.length) return;
	g.save();
	g.globalCompositeOperation = "lighter";
	for (const m of world.motes) {
		const top = world.surfaceY(m.x);
		const y = Math.min(top + m.depth, world.groundY(m.x) - 1);
		if (y < top) continue;
		const k = m.life / m.span;
		glow(g, m.x, y, 6 * k + 2, "#35e6d8", 0.5 * k);
		g.fillStyle = "#c9fff6";
		g.globalAlpha = k;
		oval(g, m.x, y, 0.75);
		g.fill();
		g.globalAlpha = 1;
	}
	g.restore();
}

function drawRings(g: G, world: World): void {
	const { pal, rings } = world;
	g.strokeStyle = pal.foam;
	for (const r of rings) {
		if (r.life <= 0 || world.shore.water(r.x) < 1) continue;
		const k = 1 - r.life / RING_LIFE;
		g.globalAlpha = (1 - k) * 0.7;
		g.lineWidth = 1.2 * (1 - k) + 0.3;
		oval(g, r.x, world.surfaceY(r.x) + 1.6, r.size * (0.7 + k * 2.4), r.size * (0.12 + k * 0.42));
		g.stroke();
	}
	g.globalAlpha = 1;
}

export function drawBits(g: G, world: World): void {
	const { pal, drops, grains, puffs, sparks, hearts } = world;
	g.save();
	g.fillStyle = pal.drop;
	for (const d of drops.list) {
		g.globalAlpha = clamp((d.life / d.span) * 2, 0, 0.95);
		// Drops stretch along their flight.
		const speed = Math.hypot(d.vx, d.vy);
		oval(g, d.x, d.y, d.size * (1 + Math.min(0.9, speed / 420)), d.size, Math.atan2(d.vy, d.vx));
		g.fill();
	}
	g.fillStyle = pal.foam;
	for (const d of drops.list) if (d.size > 1.3) g.fillRect(d.x - d.size * 0.1, d.y - d.size * 0.55, d.size * 0.5, d.size * 0.5);
	for (const b of grains.list) {
		g.globalAlpha = clamp((b.life / b.span) * 2, 0, 1);
		g.fillStyle = b.color;
		g.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
	}
	g.restore();
	for (const p of puffs.list) glow(g, p.x, p.y, p.size * (1.6 - p.life / p.span), p.color, (p.life / p.span) * 0.5);
	if (sparks.list.length) {
		g.save();
		if (world.dark) g.globalCompositeOperation = "lighter";
		for (const s of sparks.list) {
			const k = clamp((s.life / s.span) * 1.5, 0, 1);
			if (world.dark) glow(g, s.x, s.y, s.size * 4, s.color, 0.4 * k);
			g.globalAlpha = k;
			g.fillStyle = s.color;
			oval(g, s.x, s.y, s.size);
			g.fill();
			g.globalAlpha = 1;
		}
		g.restore();
	}
	hearts.draw(g, (_, b) => {
		g.rotate(Math.sin(b.life * 5) * 0.3);
		heart(g, b.size);
	});
}

/** Shadow of something standing at x, on the sand only. */
export function groundShadow(g: G, world: World, x: number, rx: number, alpha = 0.45): void {
	if (world.shore.water(x) > 2) return;
	contact(g, x, world.groundY(x) + 1.4, rx, world.pal.sandShade, alpha);
}
