/** The palm at the end of the beach: bends like a spring and sheds coconuts. */
import { Spring, between, clamp, lerp } from "./kit";
import type { Drag, Point } from "./stage";
import { hash, line, linear, mix, tone, type G } from "./summer-art";
import { Coconut, drawCoconut } from "./summer-things";
import { Entrance, tug, type Toy, type World } from "./summer-world";

const TRUNK = 46;
const NUTS = [
	{ x: -3.5, y: 3.5 },
	{ x: 4, y: 4.5 },
];
/** Angle, length and droop of the palm's leaves, back to front. */
const FRONDS = [
	{ a: -2.5, l: 27, d: 9, back: true },
	{ a: -0.75, l: 28, d: 9, back: true },
	{ a: -1.5, l: 22, d: 2, back: true },
	{ a: 2.95, l: 27, d: 14, back: false },
	{ a: 0.02, l: 31, d: 15, back: false },
	{ a: -2.05, l: 25, d: 10, back: false },
	{ a: -1.15, l: 26, d: 8, back: false },
];

export class Palm implements Toy {
	readonly cursor = "grab";
	private bend = new Spring(0, 0, 85, 3.4);
	private entrance = new Entrance(0.1, 0.8);
	/** Seconds until each coconut has grown back; ripe at 0. */
	private nuts = NUTS.map(() => 0);
	private pulled = 0;

	constructor(
		readonly world: World,
		public x: number,
		private drop: (nut: Coconut) => void,
	) {}

	/** Swings fast enough to need every frame. */
	get lively(): boolean {
		return !!this.pulled || Math.abs(this.bend.v) > 8 || this.entrance.size !== 1;
	}
	private get crown(): Point {
		const b = this.bend.x;
		return { x: this.x + 11 + b, y: this.world.groundY(this.x) + 3 - TRUNK + Math.abs(b) * 0.16 };
	}
	step(dt: number): void {
		this.entrance.step(dt);
		this.bend.target = this.pulled || this.world.wind(this.x, this.world.groundY(this.x) - TRUNK) * 0.06;
		this.bend.step(dt);
		this.nuts = this.nuts.map((n) => Math.max(0, n - dt));
		if (!this.pulled && Math.abs(this.bend.v) > 210) this.shed(Math.abs(this.bend.v) * 0.3);
	}
	private shed(speed: number): void {
		const i = this.nuts.indexOf(0);
		if (i < 0) return;
		this.nuts[i] = between(24, 40);
		const c = this.crown;
		const nut = new Coconut(this.world, c.x + NUTS[i].x, c.y + NUTS[i].y);
		nut.vx = Math.sign(this.bend.v) * speed + between(-25, 25);
		nut.vy = -speed * 0.6;
		nut.spin = between(-6, 6);
		this.drop(nut);
	}
	hit(p: Point): boolean {
		const c = this.crown;
		if (Math.hypot((p.x - c.x) / 1.25, p.y - c.y - 2) < 21) return true;
		const k = (this.world.groundY(this.x) - p.y) / TRUNK;
		return k > 0 && k < 1 && Math.abs(p.x - lerp(this.x, c.x, k * k)) < 6;
	}
	greet(): void {
		this.bend.v += 26;
	}
	press(p: Point): Drag {
		return tug(
			this.world,
			p,
			() => {
				this.bend.v += p.x < this.x + 8 ? 190 : -190;
				this.shed(40);
			},
			(q) => (this.pulled = clamp((q.x - p.x) * 0.75, -34, 34) || 0.01),
			() => (this.pulled = 0),
		);
	}
	draw(g: G): void {
		const size = this.entrance.size;
		if (!size) return;
		const { world: w } = this;
		const c = (hex: string) => tone(hex, w.dark);
		const foot = w.groundY(this.x) + 4;
		const top = { x: 11 + this.bend.x, y: this.crown.y - foot };
		g.save();
		g.translate(this.x, foot);
		g.scale(size, size);
		const mid = { x: top.x * 0.12 - 2, y: top.y * 0.55 };
		const at = (k: number) => ({
			x: 2 * (1 - k) * k * mid.x + k * k * top.x,
			y: 2 * (1 - k) * k * mid.y + k * k * top.y,
		});
		g.beginPath();
		g.moveTo(-4.4, 0);
		g.quadraticCurveTo(mid.x - 2.6, mid.y, top.x - 1.6, top.y);
		g.lineTo(top.x + 1.6, top.y);
		g.quadraticCurveTo(mid.x + 2.6, mid.y, 4.4, 0);
		g.closePath();
		g.fillStyle = linear(g, -4, 0, 8, 0, c("#5f3b2a"), c("#a2734b"), c("#d6a672"));
		g.fill();
		line(g, c("#6b432d"), 0.9, () => {
			for (let i = 1; i < 9; i++) {
				const q = at(i / 9);
				const half = lerp(3.6, 1.7, i / 9);
				g.moveTo(q.x - half, q.y - 0.8);
				g.quadraticCurveTo(q.x, q.y + 1.3, q.x + half, q.y - 0.8);
			}
		});
		g.translate(top.x, top.y);
		const lag = clamp(this.bend.v * 0.0016, -0.4, 0.4);
		FRONDS.forEach((f, i) => this.drawFrond(g, f, i, lag));
		NUTS.forEach((n, i) => {
			const ripe = clamp(1 - this.nuts[i] / 5, 0, 1);
			if (!ripe) return;
			g.save();
			g.translate(n.x - lag * 8, n.y);
			drawCoconut(g, 4.6 * ripe, 0.4 + i, w.dark);
			g.restore();
		});
		g.restore();
	}
	private drawFrond(g: G, f: (typeof FRONDS)[number], i: number, lag: number): void {
		const { world: w } = this;
		const sway = Math.sin(w.t * (0.8 + hash(i) * 0.5) + i * 2) * 0.045 - lag;
		const a = f.a + sway;
		const tip = { x: Math.cos(a) * f.l, y: Math.sin(a) * f.l + f.d };
		const rib = { x: Math.cos(a) * f.l * 0.55, y: Math.sin(a) * f.l * 0.75 - 6 };
		const along = (k: number) => ({
			x: 2 * (1 - k) * k * rib.x + k * k * tip.x,
			y: 2 * (1 - k) * k * rib.y + k * k * tip.y,
		});
		const [deep, light] = f.back ? ["#22694a", "#358c55"] : ["#2f8a50", "#7bc65c"];
		g.beginPath();
		g.moveTo(0, 0);
		g.quadraticCurveTo(rib.x * 1.02, rib.y - 3, tip.x, tip.y);
		const notches = 6;
		for (let n = notches; n > 0; n--) {
			const q = along((n - 0.35) / notches);
			const inner = along((n - 0.9) / notches);
			const hang = 7.5 * Math.sin(((n - 0.2) / notches) * Math.PI * 0.86) + 1.5;
			g.lineTo(q.x, q.y + hang);
			g.lineTo(inner.x, inner.y + hang * 0.35);
		}
		g.closePath();
		g.fillStyle = linear(g, 0, -10, tip.x, tip.y + 5, tone(light, w.dark), tone(deep, w.dark));
		g.fill();
		line(g, tone(mix(light, "#f4ffc0", 0.35), w.dark), 0.7, () => {
			g.moveTo(0, 0);
			g.quadraticCurveTo(rib.x, rib.y, tip.x, tip.y);
		});
	}
}
