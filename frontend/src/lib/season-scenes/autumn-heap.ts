/**
 * The lying leaves as a picture. Hundreds of them hardly ever move, and drawing each one again for
 * every frame costs the browser more than all the rest of the scene together. The picture is cut
 * into tiles, so that an animal walking through one end does not repaint the other.
 */

const TILE = 48;
/** Tiles reach this high above the ground, in scene units. */
const HEIGHT = 110;
/** How far a leaf can stick out of the tile it belongs to. */
const MARGIN = 14;
/** A leaf has to move by this share of a unit, or turn as much of a radian, to be painted again. */
const NOTICE = 6;

export interface Pose {
	x: number;
	y: number;
	turn: number;
	tilt: number;
	/** Whatever else changes its look, as a small number. */
	look: number;
}

interface Tile<T> {
	canvas: HTMLCanvasElement;
	leaves: T[];
	hash: number;
	painted: number;
	res: number;
}

export class Heap<T extends Pose> {
	private tiles: Tile<T>[] = [];

	/** Draws leaves through paint, which gets a context in scene units, from the picture where it still holds. */
	draw(g: CanvasRenderingContext2D, floor: number, leaves: Iterable<T>, paint: (g: CanvasRenderingContext2D, leaf: T) => void): void {
		const res = g.getTransform().a;
		for (const t of this.tiles) {
			t.leaves.length = 0;
			t.hash = 0;
		}
		for (const l of leaves) {
			const tile = this.tile(Math.max(0, Math.floor(l.x / TILE)));
			tile.leaves.push(l);
			tile.hash = mix(tile.hash, l);
		}
		const top = floor - HEIGHT;
		const width = TILE + 2 * MARGIN;
		this.tiles.forEach((t, i) => {
			if (!t.leaves.length) return;
			const left = i * TILE - MARGIN;
			if (t.painted !== t.hash || t.res !== res) this.repaint(t, res, left, top, paint);
			g.drawImage(t.canvas, left, top, Math.ceil(width * res) / res, Math.ceil((HEIGHT + MARGIN) * res) / res);
		});
	}
	private tile(i: number): Tile<T> {
		while (this.tiles.length <= i) this.tiles.push({ canvas: document.createElement("canvas"), leaves: [], hash: 0, painted: Number.NaN, res: 0 });
		return this.tiles[i];
	}
	private repaint(t: Tile<T>, res: number, left: number, top: number, paint: (g: CanvasRenderingContext2D, leaf: T) => void): void {
		if (t.res !== res) {
			t.canvas.width = Math.ceil((TILE + 2 * MARGIN) * res);
			t.canvas.height = Math.ceil((HEIGHT + MARGIN) * res);
		}
		t.res = res;
		t.painted = t.hash;
		const g = t.canvas.getContext("2d");
		if (!g) return;
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.clearRect(0, 0, t.canvas.width, t.canvas.height);
		for (const l of t.leaves) {
			g.setTransform(res, 0, 0, res, -left * res, -top * res);
			paint(g, l);
		}
	}
}

/** Order counts too: a leaf that changes its place in the pile covers other ones. */
function mix(hash: number, l: Pose): number {
	let h = hash;
	for (const v of [l.x * NOTICE, l.y * NOTICE, l.turn * NOTICE, l.tilt * NOTICE, l.look]) h = (Math.imul(h, 31) + Math.round(v)) | 0;
	return h;
}
