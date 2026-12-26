/**
 * Autumn as a vignette: a hedgehog with a leaf on his spikes sits by a pumpkin and a toadstool, on
 * the edge of the status bar. The figures live in coordinates of their own, with the floor at y = 0
 * and the right end of the group at x = 0.
 */
import { SubtleHedgehog } from "./autumn-subtle-hedgehog";
import { Glide, type LeafLook, LyingLeaf } from "./autumn-subtle-leaves";
import { Lantern, Toadstools } from "./autumn-subtle-plants";
import { oval, Sprites } from "./autumn-world";
import { between, Bits, clamp } from "./kit";
import type { Cursor, Drag, Point, Scene, Stage } from "./stage";

/** What the figures know of the world around them. */
export interface Scenery {
	readonly sprites: Sprites;
	dark: boolean;
	/** The pointer in the group's coordinates while it is over the stage and not dragging. */
	pointer: Point | null;
	/** The leaf now sailing down, for looking at. */
	falling: Point | null;
	/** Height up to which something may rise. */
	roof: number;
}
export interface Prop {
	step(dt: number): void;
	draw(g: CanvasRenderingContext2D, t: number): void;
	hover(p: Point): Cursor | null;
	press(p: Point): Drag | boolean;
	busy(): boolean;
}

const WIDTH = 180;
const AIR = 11;
/** In the sidebar the group stays clear of the host list. */
const CALM = { size: 0.92, roof: 80 };
const CORNER_ROOF = 140;

const PUMPKIN_X = -33;
const HEDGEHOG_X = -88;
const TOADSTOOL_X = -145;

const FALL_PAUSE: [number, number] = [14, 34];
const LEAF_LIES = 9;

export interface SubtleAutumn {
	scene: Scene;
	hedgehog: SubtleHedgehog;
	lantern: Lantern;
	leaves: LyingLeaf[];
}

export function createSubtleAutumn(stage: Stage): SubtleAutumn {
	const scenery: Scenery = { sprites: new Sprites(), dark: stage.dark, pointer: null, falling: null, roof: CORNER_ROOF };
	const puff = new Bits({ gravity: 6, drag: 1.6, max: 40 });
	const lantern = new Lantern(scenery, PUMPKIN_X, puff);
	const toadstools = new Toadstools(scenery, TOADSTOOL_X, puff);
	const hedgehog = new SubtleHedgehog(scenery, HEDGEHOG_X, puff);
	const leaf = (x: number, turn: number, kind: number, tone: number, size: number, lands: number) => new LyingLeaf(x, turn, { kind, tone, size }, lands);
	const leaves = [leaf(-122, 1.9, 3, 0, 5.6, 0.95), leaf(-66, -1.3, 2, 0, 5.4, 1.1), leaf(-58, 0.7, 0, 2, 6.2, 1.2), leaf(-12, 1.2, 1, 1, 5.8, 1.35)];
	const props: Prop[] = [hedgehog, lantern, toadstools];

	/** A visitor from above, which lies for a while and then is gone. */
	let sailing: { path: Glide; look: LeafLook; lies: number } | null = null;
	let nextFall = between(5, 9);

	const size = () => (stage.calm ? CALM.size : 1) * Math.min(1, (stage.w - AIR - 5) / (WIDTH * (stage.calm ? CALM.size : 1)));
	function place(p: Point): Point {
		const k = size();
		return { x: (p.x - (stage.w - AIR)) / k, y: (p.y - stage.h) / k };
	}
	function sail(dt: number): void {
		if (!sailing) {
			nextFall -= dt;
			if (nextFall > 0) return;
			nextFall = between(...FALL_PAUSE);
			const to = { x: between(-139, -132), y: -4.3 };
			const top = { x: to.x + between(-14, 10), y: 10 - scenery.roof };
			sailing = { path: new Glide(top, top, to, 0.01, scenery.roof / 21), look: { kind: Math.floor(Math.random() * 4), tone: Math.floor(Math.random() * 3), size: 5.8 }, lies: 0 };
		}
		if (sailing.lies > 0 || sailing.path.step(dt)) sailing.lies += dt;
		scenery.falling = sailing.lies > 0 ? null : sailing.path;
		if (sailing.lies > LEAF_LIES) sailing = null;
	}

	const scene: Scene = {
		step(dt) {
			const { pointer } = stage;
			scenery.dark = stage.dark;
			scenery.pointer = pointer.inside && !pointer.down ? place(pointer) : null;
			scenery.roof = stage.calm ? CALM.roof : CORNER_ROOF;
			sail(dt);
			for (const p of props) p.step(dt);
			for (const l of leaves) {
				l.touch(scenery.pointer);
				l.step(dt);
			}
			puff.step(dt);
		},
		press(at) {
			const p = place(at);
			for (const prop of props) {
				const taken = prop.press(p);
				if (taken === true || taken === false) {
					if (taken) return true;
					continue;
				}
				const k = size();
				return { move: (q) => taken.move?.(place(q)), end: (q, v) => taken.end?.(place(q), { x: v.x / k, y: v.y / k }) };
			}
			const touched = leaves.find((l) => l.hit(p));
			touched?.flip();
			return touched ? true : undefined;
		},
		hover(at) {
			const p = place(at);
			for (const prop of props) {
				const cursor = prop.hover(p);
				if (cursor) return cursor;
			}
			return leaves.some((l) => l.hit(p)) ? "pointer" : null;
		},
		resize() {},
		busy: () => props.some((p) => p.busy()) || leaves.some((l) => l.busy),
		draw(g) {
			const { sprites } = scenery;
			const { t } = stage;
			sprites.begin(g);
			g.save();
			g.translate(stage.w - AIR, stage.h);
			g.scale(size(), size());
			drawShadows(g, t, stage.dark);
			lantern.draw(g, t);
			toadstools.draw(g, t);
			hedgehog.draw(g, t);
			for (const l of leaves) l.draw(g, sprites, t);
			if (sailing) {
				g.globalAlpha = clamp(sailing.path.down * 7, 0, 1) * clamp((LEAF_LIES - sailing.lies) * 0.8, 0, 1);
				sailing.path.draw(g, sprites, sailing.look);
				g.globalAlpha = 1;
			}
			puff.draw(g);
			g.restore();
		},
	};
	return { scene, hedgehog, lantern, leaves };
}

/** Thin and right under the feet: the figures stand on the edge of the bar, not on ground of their own. */
function drawShadows(g: CanvasRenderingContext2D, t: number, dark: boolean): void {
	const k = clamp(t * 1.4, 0, 1);
	for (const [x, half] of [
		[PUMPKIN_X, 26],
		[HEDGEHOG_X, 20],
		[TOADSTOOL_X, 9],
		[TOADSTOOL_X - 15.5, 5],
	]) {
		g.fillStyle = dark ? "rgba(0,0,0,0.45)" : "rgba(60,38,20,0.2)";
		oval(g, x, -1.5, half * k, 1.4);
	}
}

export const createAutumnSubtle = (stage: Stage): Scene => createSubtleAutumn(stage).scene;
