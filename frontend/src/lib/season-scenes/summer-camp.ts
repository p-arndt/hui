/** Next to the castle: a campfire at night, a pinwheel by day. */
import { Spring, TAU, between, clamp, distance, pick } from "./kit";
import type { Point } from "./stage";
import { glow, line, linear, mix, oval, tone, type G } from "./summer-art";
import { groundShadow } from "./summer-shore-art";
import { Driftwood } from "./summer-things";
import { Entrance, type Toy, type World } from "./summer-world";

const TONGUES = [
	{ x: 0, w: 11, h: 31, color: "#ff4f2b", a: 0.8 },
	{ x: -5.5, w: 6, h: 20, color: "#ff6a2c", a: 0.85 },
	{ x: 5.8, w: 6, h: 18, color: "#ff6a2c", a: 0.85 },
	{ x: 0.4, w: 8, h: 23, color: "#ff9a30", a: 0.95 },
	{ x: -0.8, w: 5.4, h: 15, color: "#ffd257", a: 1 },
	{ x: 0.2, w: 3, h: 8.5, color: "#fff5cf", a: 1 },
];

/** Left alone, a drowned fire finds its way back after this. */
const EMBER_SECONDS = 30;

export class Campfire implements Toy {
	readonly cursor = "pointer";
	/** 0.55 at rest; wood and stoking push it up to 1.6. */
	private fuel = 0.55;
	private flame = new Spring(0, 0, 60, 6);
	private lit = true;
	/** How long the embers have been dry since a wave put the fire out. */
	private embers = 0;
	private entrance = new Entrance(0.55);

	constructor(
		readonly world: World,
		public x: number,
	) {}
	private get y(): number {
		return this.world.groundY(this.x);
	}
	step(dt: number): void {
		const { world: w } = this;
		this.entrance.step(dt);
		if (!this.entrance.open) return;
		const depth = w.shore.water(this.x);
		if (this.lit && depth > 1.8) this.drown();
		this.embers = this.lit || depth > 0.5 ? 0 : this.embers + dt;
		if (this.embers > EMBER_SECONDS) this.press();
		this.fuel += (0.55 - this.fuel) * 0.07 * dt;
		this.flame.target = this.lit ? this.fuel : 0;
		this.flame.step(dt);
		if (this.flame.x < 0) this.flame.x = this.flame.v = 0;
		w.fire.x = this.x;
		w.fire.power = this.flame.x * (0.93 + 0.07 * Math.sin(w.t * 9 + Math.sin(w.t * 5.7) * 2));
		if (this.lit && Math.random() < this.flame.x * 3.2 * dt) this.spark(1, 45);
		if (!this.lit && Math.random() < 1.5 * dt) w.puffs.add({ x: this.x + between(-3, 3), y: this.y - 8, vy: -14, size: between(4, 7), color: "#9aa3b8", life: 2 });
		this.eat();
	}
	private eat(): void {
		const { world: w } = this;
		for (const t of w.things) {
			if (t.held || t.gone || Math.abs(t.x - this.x) > 11 || Math.abs(t.y - this.y + 6) > 13) continue;
			if (t instanceof Driftwood) {
				t.gone = true;
				this.lit = true;
				this.stoke(0.55, 20);
			} else if (this.lit && t.vy >= 0) {
				// Too hot to land in.
				t.vy = -between(260, 340);
				t.vx += pick([-1, 1]) * 60;
				this.spark(8, 90);
			}
		}
	}
	private drown(): void {
		const { world: w } = this;
		this.lit = false;
		for (let i = 0; i < 16; i++) w.puffs.add({ x: this.x + between(-9, 9), y: this.y - between(2, 14), vx: between(-14, 14), vy: between(-55, -20), size: between(6, 12), color: "#c4d0e0", life: between(1.2, 2.6) });
	}
	stoke(fuel: number, sparks: number): void {
		this.fuel = Math.min(1.6, this.fuel + fuel);
		this.flame.v += 3.4;
		this.spark(sparks, 120);
	}
	private spark(n: number, speed: number): void {
		for (let i = 0; i < n; i++) {
			this.world.sparks.add({
				x: this.x + between(-6, 6),
				y: this.y - between(8, 18),
				vx: between(-0.35, 0.35) * speed,
				vy: -speed * between(0.5, 1.2),
				size: between(0.5, 1.1),
				color: pick(["#ffb347", "#ffd98a", "#ff7a3a"]),
				life: between(0.7, 2),
			});
		}
	}
	hit(p: Point): boolean {
		return Math.abs(p.x - this.x) < 14 && p.y < this.y + 5 && p.y > this.y - 12 - 24 * this.flame.x;
	}
	greet(): void {
		if (this.lit) this.flame.v += 1;
	}
	press(): true {
		if (!this.lit && this.world.shore.water(this.x) > 1) return true;
		const relit = !this.lit;
		this.lit = true;
		this.stoke(relit ? 0.1 : 0.22, relit ? 8 : 14);
		return true;
	}

	/** The warm light on sand, sea and everything near. */
	drawLight(g: G): void {
		const p = this.world.fire.power * this.entrance.size;
		if (p <= 0.02) return;
		g.save();
		g.globalCompositeOperation = "lighter";
		glow(g, this.x, this.y - 6, 58 + 34 * p, "#ff8a3c", 0.24 * Math.min(1.5, p + 0.35));
		g.restore();
	}
	draw(g: G): void {
		const size = this.entrance.size;
		if (!size) return;
		const { world: w } = this;
		const { y } = this;
		groundShadow(g, w, this.x, 15 * size, 0.55);
		g.save();
		g.translate(this.x, y);
		g.scale(size, size);
		for (const [x, r] of [[-11, 3], [11, 2.8]]) this.drawStone(g, x, 0, r);
		this.drawLog(g, -8, 1, 7.5, -8.5);
		this.drawLog(g, 8, 1, -7.5, -8);
		if (this.flame.x > 0.02) this.drawFlames(g);
		this.drawLog(g, -9, 1.2, 9, -1.2);
		for (const [x, r] of [[-6.5, 3.2], [0, 3], [6.4, 3.3]]) this.drawStone(g, x, 2.2, r);
		g.restore();
	}
	private drawFlames(g: G): void {
		const { t } = this.world;
		const f = this.flame.x / 0.75;
		const wind = clamp(this.world.wind(this.x, this.y - 14) * 0.05, -9, 9);
		for (const [i, k] of TONGUES.entries()) {
			const flick = 0.86 + 0.14 * Math.sin(t * (7 + i * 1.3) + i * 2.1) + 0.08 * Math.sin(t * 17.3 + i);
			const h = k.h * f * flick;
			const half = k.w * Math.min(1.35, 0.55 + f * 0.45);
			const tip = k.x * 0.4 + Math.sin(t * 4.3 + i * 1.7) * 2.2 * f + wind * (h / 20);
			g.beginPath();
			g.moveTo(k.x, 0.5);
			g.bezierCurveTo(k.x - half * 1.35, -h * 0.12, k.x - half * 0.75, -h * 0.5, tip, -h);
			g.bezierCurveTo(k.x + half * 0.55, -h * 0.62, k.x + half * 1.35, -h * 0.2, k.x, 0.5);
			g.globalAlpha = k.a;
			g.fillStyle = k.color;
			g.fill();
		}
		g.globalAlpha = 1;
	}
	private drawLog(g: G, x0: number, y0: number, x1: number, y1: number): void {
		const { dark } = this.world;
		line(g, tone("#54301f", dark), 4.6, () => {
			g.moveTo(x0, y0);
			g.lineTo(x1, y1);
		});
		line(g, this.lit ? "#d97a3c" : tone("#8a5f41", dark), 1.1, () => {
			g.moveTo(x0, y0 - 1.3);
			g.lineTo(x1, y1 - 1.3);
		});
		oval(g, x1, y1, 1.7);
		g.fillStyle = tone("#d8a873", dark);
		g.fill();
	}
	private drawStone(g: G, x: number, y: number, r: number): void {
		oval(g, x, y, r * 1.15, r * 0.85);
		g.fillStyle = linear(g, x, y - r, x, y + r, this.lit ? "#c79683" : "#8f93a6", "#6b6478", "#3c3650");
		g.fill();
	}
}

const VANES = ["#f2604c", "#ffc83d", "#34a4d8", "#7ac46a"];
/** Spun faster than this the pinwheel takes off. */
const TAKE_OFF = 30;

export class Pinwheel implements Toy {
	readonly cursor = "pointer";
	private angle = 0;
	private speed = 1;
	private lift = 0;
	private rise = 0;
	private lean = new Spring(0, 0, 120, 6);
	private entrance = new Entrance(0.55);

	constructor(
		readonly world: World,
		public x: number,
	) {}
	private get hub(): Point {
		return { x: this.x + this.lean.x * 24, y: this.world.groundY(this.x) - 29 - this.lift };
	}
	step(dt: number): void {
		const { world: w } = this;
		this.entrance.step(dt);
		const wind = w.wind(this.x, this.hub.y);
		this.speed += (-wind * 0.09 + 0.8 - this.speed) * Math.min(1, (Math.abs(this.speed) > 12 ? 0.55 : 1.3) * dt);
		this.angle += this.speed * dt;
		this.lean.target = clamp(wind * 0.0012, -0.3, 0.3);
		this.lean.step(dt);
		const thrust = Math.max(0, Math.abs(this.speed) - TAKE_OFF * 0.55) * 24;
		if (!this.lift && Math.abs(this.speed) < TAKE_OFF) return;
		if (!this.lift) w.dust(this.x, w.groundY(this.x), 8, 110);
		this.rise += (thrust - 300 - this.rise * 1.4) * dt;
		this.lift = Math.min(w.h - 80, this.lift + this.rise * dt);
		if (this.lift > 0) return;
		this.lift = this.rise = 0;
		this.lean.v = 2;
		w.dust(this.x, w.groundY(this.x), 6, 80);
	}
	hit(p: Point): boolean {
		const h = this.hub;
		return distance(p, h) < 15 || (Math.abs(p.x - this.x) < 5 && p.y > h.y && p.y < h.y + 30);
	}
	greet(): void {
		this.speed += 3;
	}
	press(): true {
		this.speed = Math.min(56, Math.abs(this.speed) + 14);
		this.lean.v += between(-1.5, 1.5);
		return true;
	}
	draw(g: G): void {
		const size = this.entrance.size;
		if (!size) return;
		const { dark } = this.world;
		g.save();
		g.translate(this.x, this.world.groundY(this.x) + 4 - this.lift);
		g.rotate(this.lean.x);
		g.scale(size, size);
		line(g, tone("#c9a27a", dark), 2.6, () => {
			g.moveTo(0, 0);
			g.lineTo(0, -33);
		});
		line(g, tone("#fff7ea", dark), 1.7, () => {
			g.moveTo(0.3, 0);
			g.lineTo(0.3, -33);
		});
		line(g, tone("#e8604f", dark), 1.7, () => {
			for (let y = -3; y > -30; y -= 6) {
				g.moveTo(-0.3, y);
				g.lineTo(0.3, y - 2);
			}
		});
		g.translate(0, -33);
		g.rotate(this.angle);
		const blur = clamp((Math.abs(this.speed) - 14) / 20, 0, 1);
		VANES.forEach((color) => {
			g.rotate(TAU / 4);
			g.globalAlpha = 1 - blur * 0.45;
			g.beginPath();
			g.moveTo(0, 0);
			g.quadraticCurveTo(1, -9, 12, -12);
			g.quadraticCurveTo(12.5, -3, 0, 0);
			g.fillStyle = tone(color, dark);
			g.fill();
			g.beginPath();
			g.moveTo(0, 0);
			g.quadraticCurveTo(7, -3.4, 12, -12);
			g.quadraticCurveTo(12.5, -3, 0, 0);
			g.fillStyle = tone(mix(color, "#3a1430", 0.28), dark);
			g.fill();
		});
		g.globalAlpha = blur * 0.35;
		g.lineWidth = 3;
		VANES.forEach((color, i) => {
			g.strokeStyle = color;
			oval(g, 0, 0, 3 + i * 3);
			g.stroke();
		});
		g.globalAlpha = 1;
		oval(g, 0, 0, 1.8);
		g.fillStyle = "#fff6e0";
		g.fill();
		g.restore();
	}
}
