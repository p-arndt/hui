/** A basket that never runs out of apples. */
import { carry } from "./autumn-loose";
import type { Actor, World } from "./autumn-world";
import { contactShadow, oval } from "./autumn-world";
import { easeOutBack, Spring } from "./kit";
import type { Cursor, Drag, Point } from "./stage";

const HALF = 17;
const HEIGHT = 27;

export class Basket implements Actor {
	private tip = new Spring(0, 0, 190, 7);
	private squash = new Spring(1, 1, 260, 10);
	private hot = false;

	constructor(private world: World) {}

	private get size(): number {
		return this.world.layout.figure;
	}
	private hit(p: Point): boolean {
		const x = this.world.layout.basket;
		return x !== null && Math.abs(p.x - x) < HALF * this.size && p.y > this.world.ground - HEIGHT * this.size && p.y < this.world.ground;
	}
	step(dt: number): void {
		const { pointer } = this.world.stage;
		const hot = pointer.inside && !pointer.down && this.hit(pointer);
		if (hot && !this.hot) this.tip.v += pointer.vx > 0 ? 1.3 : -1.3;
		this.hot = hot;
		this.tip.target = this.world.weather.gust * 0.0002;
		this.tip.step(dt);
		this.squash.step(dt);
	}
	hover(p: Point): Cursor | null {
		return this.hit(p) ? "grab" : null;
	}
	/** Every press takes out another apple, straight into the hand. */
	press(p: Point): Drag | undefined {
		if (!this.hit(p)) return undefined;
		this.squash.v -= 4;
		this.tip.v += 1.6;
		const apple = this.world.loose.add("apple", p.x, p.y);
		return carry(this.world, apple, p, () => {
			apple.vy = -230;
			apple.vx = 70;
		});
	}
	draw(g: CanvasRenderingContext2D): void {
		const { layout, ground, stage, sprites } = this.world;
		if (layout.basket === null) return;
		const grown = easeOutBack((stage.t - 0.45) / 0.6);
		if (grown <= 0) return;
		contactShadow(g, layout.basket, ground + 0.8, HALF * this.size * grown);
		g.save();
		g.translate(layout.basket, ground + 1);
		g.scale((this.size * grown) / this.squash.x, this.size * grown * this.squash.x);
		g.rotate(this.tip.x);
		g.translate(0, -20);
		sprites.draw(g, "basket", 50, 46, paintBasket);
		g.restore();
	}
}

/** The bottom of the basket is at y = 20. */
function paintBasket(g: CanvasRenderingContext2D): void {
	g.lineCap = "round";
	g.lineWidth = 2.6;
	g.strokeStyle = "#7a4c26";
	g.beginPath();
	g.ellipse(0, 4, 13, 21, 0, Math.PI, 0);
	g.stroke();
	g.lineWidth = 0.9;
	g.strokeStyle = "#c08a50";
	g.beginPath();
	g.ellipse(0, 3.6, 13.4, 21, 0, Math.PI * 1.03, Math.PI * 1.7);
	g.stroke();
	for (const [x, y, light, mid] of [
		[-7.5, 1, "#ffb45e", "#d64a26"],
		[7.6, 1.4, "#ff9d74", "#cf2c2a"],
		[0, -2, "#ff9a78", "#dc332b"],
	] as const) {
		const fill = g.createRadialGradient(x - 2, y - 2.6, 0.5, x, y, 6.6);
		fill.addColorStop(0, light);
		fill.addColorStop(0.5, mid);
		fill.addColorStop(1, "#7e1220");
		g.fillStyle = fill;
		oval(g, x, y, 5.6, 5.3);
		g.fillStyle = "rgba(255,255,255,0.55)";
		oval(g, x - 2.2, y - 2.2, 0.8, 1.4, 0.6);
		g.strokeStyle = "#5b3a20";
		g.lineWidth = 1;
		g.beginPath();
		g.moveTo(x, y - 4.6);
		g.lineTo(x + 0.8, y - 7);
		g.stroke();
	}
	const body = g.createLinearGradient(-15, 0, 15, 8);
	body.addColorStop(0, "#d9a464");
	body.addColorStop(0.5, "#ad733a");
	body.addColorStop(1, "#6b411e");
	g.beginPath();
	g.moveTo(-15.5, 4);
	g.quadraticCurveTo(-14, 16, -10.5, 20);
	g.lineTo(10.5, 20);
	g.quadraticCurveTo(14, 16, 15.5, 4);
	g.closePath();
	g.fillStyle = body;
	g.fill();
	g.save();
	g.clip();
	for (let row = 0; row < 5; row++) {
		for (let i = -5; i <= 5; i++) {
			const x = i * 4 + (row % 2) * 2;
			g.fillStyle = "rgba(60,30,10,0.38)";
			oval(g, x, 7.4 + row * 3.2, 2.3, 1.7);
			g.fillStyle = "rgba(244,199,133,0.6)";
			oval(g, x - 0.3, 7 + row * 3.2, 1.8, 0.95);
		}
	}
	const shade = g.createLinearGradient(-15, 0, 16, 0);
	shade.addColorStop(0, "rgba(255,220,160,0.18)");
	shade.addColorStop(0.55, "rgba(60,28,8,0)");
	shade.addColorStop(1, "rgba(50,22,6,0.55)");
	g.fillStyle = shade;
	g.fillRect(-18, 0, 36, 22);
	g.restore();
	g.strokeStyle = "#8a5a2d";
	g.lineWidth = 3.4;
	g.beginPath();
	g.moveTo(-15, 4.4);
	g.quadraticCurveTo(0, 8, 15, 4.4);
	g.stroke();
	g.strokeStyle = "#dcaa6c";
	g.lineWidth = 1.1;
	g.setLineDash([2.2, 1.8]);
	g.beginPath();
	g.moveTo(-15, 3.8);
	g.quadraticCurveTo(0, 7.2, 14, 3.8);
	g.stroke();
	g.setLineDash([]);
}
