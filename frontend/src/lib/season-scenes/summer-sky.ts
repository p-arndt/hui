/** What is above the beach: the moon or the sun on the horizon. */
import { Spring, TAU, between, clamp, lerp } from "./kit";
import type { Drag, Point } from "./stage";
import { gaze, glow, line, linear, oval, type G } from "./summer-art";
import { LEVEL } from "./summer-shore";
import { drawGlade } from "./summer-shore-art";
import { tug, type Toy, type World } from "./summer-world";

const ORB = 17;

/** Dozes on the horizon until somebody wakes it. */
export class Orb implements Toy {
	readonly cursor = "grab";
	private lift = new Spring(-26, 0, 60, 6.5);
	private slide = new Spring(0, 0, 60, 6.5);
	private squash = new Spring(1, 1, 170, 7);
	private awake = 0;
	private shades = new Spring(0, 0, 150, 10);
	private blink = 3;
	private taps = 0;
	private held = false;

	constructor(readonly world: World) {}
	get x(): number {
		const { w, shore } = this.world;
		return lerp(shore.edge, w, w - shore.edge < 150 ? 0.62 : 0.8) + this.slide.x;
	}
	get y(): number {
		return -LEVEL - 19 - this.lift.x;
	}
	step(dt: number): void {
		this.lift.step(dt);
		this.slide.step(dt);
		this.squash.step(dt);
		this.shades.step(dt);
		this.awake = Math.max(0, this.awake - dt);
		if (!this.awake) this.taps = this.shades.target = 0;
		this.blink -= dt;
		if (this.blink < -0.14) this.blink = between(2, 6);
	}
	hit(p: Point): boolean {
		return p.y < -LEVEL - 9 && Math.hypot(p.x - this.x, p.y - this.y) < ORB + 2;
	}
	greet(): void {
		this.squash.v += 1.3;
		this.awake = Math.max(this.awake, 1.2);
	}
	press(p: Point): Drag {
		return tug(
			this.world,
			p,
			() => {
				this.taps++;
				this.awake = 9;
				this.squash.v -= 6;
				this.lift.v += 90;
				if (this.taps > 1) this.shades.target = 1;
			},
			(q) => {
				this.held = true;
				this.awake = 4;
				// Pulling gets harder and harder, as on a rubber band.
				const pull = (d: number) => (Math.sign(d) * 46 * Math.abs(d)) / (60 + Math.abs(d));
				this.lift.target = Math.max(-16, pull(p.y - q.y));
				this.slide.target = pull(q.x - p.x);
			},
			() => {
				this.held = false;
				this.lift.target = this.slide.target = 0;
				this.squash.v -= 4;
			},
		);
	}

	draw(g: G): void {
		const { world: w } = this;
		const { dark, t } = w;
		const s = clamp(this.squash.x, 0.75, 1.25);
		g.save();
		g.translate(this.x, this.y);
		if (dark) {
			glow(g, 0, 0, 62, "#ffe9b8", 0.34);
			glow(g, 0, 0, 30, "#fff3d2", 0.4);
		} else {
			glow(g, 0, 0, 58, "#ffc531", 0.42);
			this.drawRays(g, t);
		}
		const stretch = 1 + clamp(Math.abs(this.lift.v) * 0.0009, 0, 0.12);
		g.scale(1 / (s * stretch), s * stretch);
		oval(g, 0, 0, ORB);
		g.fillStyle = dark ? linear(g, -12, -12, 10, 14, "#fffbea", "#ffeec4", "#e9c890") : linear(g, -10, -14, 8, 14, "#fff2a0", "#ffd23c", "#ffa728");
		g.fill();
		if (dark) {
			g.fillStyle = "rgba(205,164,108,0.32)";
			for (const [x, y, r] of [[-9.5, -6.5, 3], [10, 4, 2.4], [8.5, -10, 1.8], [-3, -13, 1.3]]) {
				oval(g, x, y, r, r * 0.9);
				g.fill();
			}
		}
		this.drawFace(g);
		g.restore();
	}
	private drawRays(g: G, t: number): void {
		g.strokeStyle = "#ffc02e";
		g.lineCap = "round";
		g.lineWidth = 2.4;
		const excited = this.awake > 2 ? 1.6 : 0;
		for (let i = 0; i < 14; i++) {
			const a = (i / 14) * TAU + t * 0.05;
			const from = ORB + 4;
			const to = from + 4 + Math.sin(t * 1.3 + i * 2.4) * 1.2 + (i % 2) * 2.4 + excited;
			g.globalAlpha = 0.9;
			g.beginPath();
			g.moveTo(Math.cos(a) * from, Math.sin(a) * from);
			g.lineTo(Math.cos(a) * to, Math.sin(a) * to);
			g.stroke();
		}
		g.globalAlpha = 1;
	}
	private drawFace(g: G): void {
		const { pointer: p, dark, t } = this.world;
		const ink = dark ? "#7a5a3c" : "#a4541c";
		g.fillStyle = dark ? "rgba(255,150,130,0.45)" : "rgba(255,110,70,0.5)";
		for (const x of [-9, 9]) {
			oval(g, x, -0.2, 2.6, 1.6);
			g.fill();
		}
		const open = this.awake > 0 && this.blink > 0;
		const [gx, gy] = gaze(this.x, this.y, p.x, p.y, 1);
		for (const x of [-5.4, 5.4]) {
			if (open) {
				oval(g, x + gx, -4 + gy, 1.7, 2.1);
				g.fillStyle = ink;
				g.fill();
				oval(g, x + gx + 0.6, -4.8 + gy, 0.6);
				g.fillStyle = "#fff";
				g.fill();
			} else {
				line(g, ink, 1.2, () => {
					g.moveTo(x - 2.4, -4);
					g.quadraticCurveTo(x, -2, x + 2.4, -4);
				});
			}
		}
		if (this.awake > 1.5 || this.held) {
			g.beginPath();
			g.moveTo(-4, 1);
			g.quadraticCurveTo(0, this.held ? 8 : 6.6, 4, 1);
			g.quadraticCurveTo(0, 2.2, -4, 1);
			g.fillStyle = ink;
			g.fill();
		} else {
			oval(g, 0, 2 + Math.sin(t * 1.1) * 0.2, 1.1 + Math.sin(t * 1.1) * 0.35, 1 + Math.sin(t * 1.1) * 0.5);
			g.fillStyle = ink;
			g.fill();
		}
		if (this.shades.x > 0.02) this.drawShades(g);
	}
	private drawShades(g: G): void {
		const k = clamp(this.shades.x, 0, 1.2);
		g.save();
		g.translate(0, -4 - (1 - k) * 30);
		g.globalAlpha = Math.min(1, k * 1.5);
		line(g, "#1d1a2b", 1.6, () => {
			g.moveTo(-15, -2.4);
			g.lineTo(15, -2.4);
		});
		for (const x of [-5.9, 5.9]) {
			g.beginPath();
			g.moveTo(x - 5, -2.8);
			g.lineTo(x + 5, -2.8);
			g.quadraticCurveTo(x + 4.6, 3.8, x, 3.8);
			g.quadraticCurveTo(x - 4.6, 3.8, x - 5, -2.8);
			g.fillStyle = linear(g, x - 4, -3, x + 4, 4, "#1d1a2b", "#3b3557", "#7b5fa8");
			g.fill();
			line(g, "rgba(255,255,255,0.6)", 0.8, () => {
				g.moveTo(x - 2.8, -1);
				g.lineTo(x - 1.2, 1.6);
			});
		}
		g.restore();
	}
	drawLight(g: G, part: "far" | "near"): void {
		const risen = clamp(1 + this.lift.x / 26, 0, 1);
		drawGlade(g, this.world, this, this.world.dark ? "#ffe9b4" : "#fff3b0", risen * 0.9, part);
	}
}
