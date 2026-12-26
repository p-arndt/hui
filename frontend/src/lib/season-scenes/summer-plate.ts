/**
 * A part of the picture kept as an image. The sand and the palm hardly change, yet drawing them anew
 * sixty times a second cost more than the whole sea.
 */
import type { G } from "./summer-art";

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

export class Plate {
	private own: G | null = null;
	private key = "";

	/** Draws what paint paints inside box, and calls it again only if stale or if size or look changed. */
	draw(g: G, box: Box, look: string, stale: boolean, paint: (g: G) => void): void {
		const m = g.getTransform();
		const key = `${m.a} ${box.x} ${box.y} ${box.w} ${box.h} ${look}`;
		const fresh = key !== this.key;
		this.own ??= document.createElement("canvas").getContext("2d");
		const { own } = this;
		if (!own) return paint(g);
		if (fresh) {
			own.canvas.width = Math.ceil(box.w * m.a);
			own.canvas.height = Math.ceil(box.h * m.a);
			this.key = key;
		}
		if (fresh || stale) {
			own.setTransform(1, 0, 0, 1, 0, 0);
			own.clearRect(0, 0, own.canvas.width, own.canvas.height);
			own.setTransform(m.a, 0, 0, m.a, -box.x * m.a, -box.y * m.a);
			paint(own);
		}
		// On whole pixels, or the picture goes soft.
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.drawImage(own.canvas, Math.round(m.e + box.x * m.a), Math.round(m.f + box.y * m.a));
		g.setTransform(m);
	}
}
