/** The two that stay where they are: a pumpkin that can be a lantern, and a toadstool with a little one. */
import { paintGhost } from "./autumn-ghost";
import { paintMushroom } from "./autumn-ground";
import type { Carving } from "./autumn-pumpkins";
import { drawCarving, isGhostSeason, paintDusk, paintGlow, paintPumpkin, paintVineLeaf, TONES } from "./autumn-pumpkins";
import type { Prop, Scenery } from "./autumn-subtle";
import { between, type Bits, clamp, easeOutBack, Spring, TAU } from "./kit";
import type { Cursor, Drag, Point } from "./stage";

/** The pumpkin is painted as a ball of 18, 1.2 times as wide and 0.95 times as tall. */
const HALF = 21.6;
const TALL = 17.1;
const SIZE = 1.44;
const MIDDLE = -TALL * SIZE - 0.6;
/** Between two visits of the ghost, and how long he stays. */
const GHOST_PAUSE: [number, number] = [22, 50];
const GHOST_STAYS = 6;

function ring(cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): number[] {
	const xy: number[] = [];
	for (let i = 0; i <= n; i++) {
		const a = from + ((to - from) * i) / n;
		xy.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
	}
	return xy;
}
/** A broad smile with one tooth; the ends turn up into the cheeks. */
function smile(cx: number): number[] {
	const upper = ring(cx, 0.1, 0.52, 0.27, Math.PI, 0, 18);
	const xy: number[] = [];
	for (let i = 0; i < upper.length; i += 2) {
		const tooth = Math.abs(upper[i] - cx - 0.13) < 0.075;
		xy.push(upper[i], upper[i + 1] + (tooth ? 0.13 : 0));
	}
	return [...xy, ...ring(cx, 0.08, 0.56, 0.62, 0.02, Math.PI - 0.02, 18)];
}
/** Right of the middle, because the hedgehog sits in front of the left side. */
const FACE_X = 0.13;
const FACE: number[][] = [ring(FACE_X - 0.3, -0.27, 0.115, 0.185, 0, TAU, 18), ring(FACE_X + 0.3, -0.27, 0.115, 0.185, 0, TAU, 18), [FACE_X, -0.1, FACE_X + 0.075, 0.03, FACE_X - 0.075, 0.03], smile(FACE_X)];

export class Lantern implements Prop {
	private squash = new Spring(1, 1, 230, 10);
	private warmth = new Spring(0, 0, 40, 11);
	private carving: Carving = { cuts: FACE.map((outline) => ({ outline, open: new Spring(0, 0, 190, 14) })), strokes: [], lit: false, flame: 1 };
	private since = 0;
	private hot = false;
	private ghost = new Spring(0, 0, 34, 9);
	private ghostIn = between(5, 12);
	private haunted = isGhostSeason(new Date());

	constructor(
		private scenery: Scenery,
		readonly x: number,
		private puff: Bits,
	) {}

	get lit(): boolean {
		return this.carving.lit;
	}
	step(dt: number): void {
		const { pointer } = this.scenery;
		const c = this.carving;
		this.since += dt;
		this.squash.step(dt);
		this.warmth.target = c.lit ? 1 : 0;
		this.warmth.step(dt);
		c.flame += (between(0.75, 1.15) - c.flame) * Math.min(1, dt * 5);
		// The face opens part by part: eyes, nose, smile.
		c.cuts.forEach((cut, i) => {
			cut.open.target = c.lit && this.since > i * 0.13 ? 1 : 0;
			cut.open.step(dt);
		});
		const hot = pointer !== null && this.hit(pointer);
		if (hot && !this.hot) this.squash.v -= 0.9;
		this.hot = hot;
		this.haunt(dt);
	}
	/** Late in October somebody lives behind the pumpkin. */
	private haunt(dt: number): void {
		this.ghost.step(dt);
		if (!this.haunted) return;
		this.ghostIn -= dt;
		if (this.ghostIn < 0) this.ghost.target = 1;
		if (this.ghostIn > -GHOST_STAYS && !(this.hot && this.ghost.x > 0.4)) return;
		this.ghost.target = 0;
		this.ghostIn = between(...GHOST_PAUSE);
	}
	private hit(p: Point): boolean {
		const x = (p.x - this.x) / (HALF * SIZE);
		const y = (p.y - MIDDLE) / (TALL * SIZE);
		return Math.hypot(x, y) < 1.04 || (Math.abs(x) < 0.25 && y < 0 && y > -1.45);
	}
	hover(p: Point): Cursor | null {
		return this.hit(p) ? "pointer" : null;
	}
	/** Lights the candle, or blows it out. */
	press(p: Point): boolean {
		if (!this.hit(p)) return false;
		const c = this.carving;
		c.lit = !c.lit;
		c.flame = 1.6;
		this.since = 0;
		this.squash.v = c.lit ? 1.7 : -1.7;
		if (c.lit) return true;
		for (let i = 0; i < 4; i++) this.puff.add({ x: this.x + 1 + i * 0.8, y: MIDDLE - TALL * SIZE - 9, vx: between(-5, 5), vy: -between(9, 20), size: between(1.1, 2.1), color: this.scenery.dark ? "rgba(200,206,218,0.4)" : "rgba(120,128,142,0.35)", life: between(1, 1.7) });
		return true;
	}
	busy(): boolean {
		return this.since < 1.1 && Math.abs(this.squash.v) + Math.abs(this.warmth.v) > 0.05;
	}

	draw(g: CanvasRenderingContext2D, t: number): void {
		const { sprites, dark } = this.scenery;
		const grown = easeOutBack(t / 0.6);
		if (grown <= 0) return;
		this.drawGhost(g, t);
		const warm = clamp(this.warmth.x, 0, 1) * (0.86 + this.carving.flame * 0.14);
		if (warm > 0.01) {
			g.save();
			g.globalAlpha = warm * (dark ? 0.7 : 0.55);
			g.translate(this.x, MIDDLE);
			g.scale(1.34, 1.45);
			sprites.draw(g, "glow", 60, 60, paintHalo);
			g.restore();
		}
		g.save();
		g.translate(this.x, -0.6);
		g.scale(grown * SIZE * (2 - this.squash.x), grown * SIZE * this.squash.x);
		g.translate(0, -TALL);
		sprites.draw(g, "pumpkin", 62, 62, paintFinePumpkin);
		if (warm > 0.01) {
			g.globalAlpha = warm * (dark ? 0.36 : 0.24);
			sprites.draw(g, "dusk", 56, 56, paintDusk);
			g.globalAlpha = 1;
		}
		if (this.carving.cuts.some((c) => c.open.x > 0.06)) {
			g.scale(HALF, TALL);
			drawCarving(g, this.carving, t);
		}
		g.restore();
	}
	private drawGhost(g: CanvasRenderingContext2D, t: number): void {
		const k = clamp(this.ghost.x, 0, 1.1);
		if (k < 0.02) return;
		g.save();
		g.translate(this.x + 21, -30 - k * 22 + Math.sin(t * 1.7));
		g.rotate(0.16);
		g.scale(-1.25, 1.25);
		g.globalAlpha = Math.min(1, k * 2) * 0.94;
		paintGhost(g, t, this.scenery.dark, 0, false);
		g.restore();
	}
}

/** A glow that has faded out above the floor, where the canvas ends. */
function paintHalo(g: CanvasRenderingContext2D): void {
	paintGlow(g);
	const fade = g.createLinearGradient(0, 0, 0, 16);
	fade.addColorStop(0, "#000");
	fade.addColorStop(1, "transparent");
	g.globalCompositeOperation = "destination-in";
	g.fillStyle = fade;
	g.fillRect(-30, -30, 60, 60);
}

/** The pumpkin of the big scene, with a leaf and a curl of its vine still on the stem. */
function paintFinePumpkin(g: CanvasRenderingContext2D): void {
	g.strokeStyle = "#7d9a3d";
	g.lineWidth = 1;
	g.lineCap = "round";
	g.beginPath();
	g.moveTo(2, -TALL - 3.4);
	g.bezierCurveTo(8, -TALL - 9, 14, -TALL - 5, 12.4, -TALL - 0.6);
	g.bezierCurveTo(11.2, -TALL + 2.4, 7.8, -TALL + 0.8, 9.4, -TALL - 1.2);
	g.stroke();
	paintPumpkin(g, TONES[0]);
	g.save();
	g.translate(-6.6, -TALL - 0.6);
	g.rotate(-1.2);
	g.scale(0.62, 0.62);
	paintVineLeaf(g);
	g.restore();
}

interface Cap {
	x: number;
	size: number;
	lean: number;
	born: number;
	stretch: Spring;
	sway: Spring;
}
const CAP_HALF = 11.4;
const CAP_TOP = 23;

export class Toadstools implements Prop {
	private caps: Cap[];
	private hot: Cap | undefined;

	constructor(
		private scenery: Scenery,
		x: number,
		private puff: Bits,
	) {
		const cap = (dx: number, size: number, lean: number, born: number): Cap => ({ x: x + dx, size, lean, born, stretch: new Spring(1, 1, 250, 8), sway: new Spring(0, 0, 90, 5) });
		this.caps = [cap(-15.5, 0.82, -0.13, 0.42), cap(0, 1.62, 0.035, 0.24)];
	}
	step(dt: number): void {
		const { pointer } = this.scenery;
		for (const c of this.caps) {
			c.stretch.step(dt);
			c.sway.step(dt);
		}
		const hot = pointer ? this.find(pointer) : undefined;
		if (hot && hot !== this.hot) {
			hot.stretch.v -= 1.1;
			hot.sway.v += 0.7;
		}
		this.hot = hot;
	}
	private find(p: Point): Cap | undefined {
		return this.caps.findLast((c) => Math.abs(p.x - c.x) < CAP_HALF * c.size && p.y < 0 && p.y > -CAP_TOP * c.size - 2);
	}
	hover(p: Point): Cursor | null {
		return this.find(p) ? "grab" : null;
	}
	/** Squashes under the finger and puffs when let go; it can be pulled long, too. */
	press(p: Point): Drag | false {
		const c = this.find(p);
		if (!c) return false;
		c.stretch.target = 0.76;
		return {
			move: (q) => {
				c.stretch.target = clamp(0.76 + (p.y - q.y) / 50, 0.55, 1.4);
				c.sway.target = clamp((q.x - p.x) / 90, -0.35, 0.35);
			},
			end: () => {
				c.stretch.target = 1;
				c.sway.target = 0;
				c.stretch.v += 4;
				this.spores(c);
			},
		};
	}
	private spores(c: Cap): void {
		for (let i = 0; i < 9; i++) {
			this.puff.add({ x: c.x + between(-8, 8) * c.size, y: -12 * c.size, vx: between(-15, 15), vy: -between(16, 52), size: between(0.7, 1.5), color: this.scenery.dark ? "#ffdfae" : "#d99c54", life: between(0.9, 1.8) });
		}
	}
	busy(): boolean {
		return this.caps.some((c) => Math.abs(c.stretch.v) > 0.25);
	}
	draw(g: CanvasRenderingContext2D, t: number): void {
		for (const c of this.caps) {
			const size = c.size * easeOutBack((t - c.born) / 0.5);
			if (size <= 0) continue;
			const tall = clamp(c.stretch.x, 0.45, 1.6);
			g.save();
			g.translate(c.x, -0.4);
			g.rotate(c.lean + Math.sin(t * 0.8 + c.x) * 0.008);
			g.transform(1, 0, -c.sway.x, 1, 0, 0);
			g.scale(size / Math.sqrt(tall), size * tall);
			g.translate(0, -12.4);
			this.scenery.sprites.draw(g, "toadstool", 28, 28, (s) => paintMushroom(s, true));
			g.restore();
		}
	}
}
