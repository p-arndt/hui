/** What is above the beach: the moon or the sun on the horizon, a thieving gull, and fireflies. */
import { Spring, TAU, between, clamp, distance, lerp } from "./kit";
import type { Drag, Point } from "./stage";
import { gaze, glow, line, linear, oval, tone, type G } from "./summer-art";
import { LEVEL } from "./summer-shore";
import { drawGlade } from "./summer-shore-art";
import type { IceCream } from "./summer-props";
import { Entrance, tug, type Toy, type World } from "./summer-world";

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

type Plan = "away" | "coming" | "strutting" | "leaving";

/** Has an eye on the ice cream. */
export class Gull implements Toy {
	readonly cursor = "pointer";
	plan: Plan = "away";
	x = 0;
	y = -400;
	private vx = 0;
	private vy = 0;
	private way = 1;
	private timer = between(22, 40);
	private loot = false;
	private stride = 0;
	private peck = new Spring(0, 0, 190, 11);
	private hop = new Spring(1, 1, 260, 11);
	private squawk = 0;
	private flap = 0;

	constructor(
		readonly world: World,
		private ice: IceCream | null,
		private feather: (p: Point) => void,
	) {}
	get active(): boolean {
		return this.plan !== "away";
	}
	/** Which ice cream it is after, if there is any. */
	eye(ice: IceCream | null): void {
		if (ice === this.ice) return;
		this.ice = ice;
		this.loot = false;
	}
	come(): void {
		const { world: w } = this;
		this.plan = "coming";
		this.x = -20;
		this.y = -Math.min(w.h - 20, 170);
		this.vx = 90;
		this.vy = 0;
		this.loot = false;
	}
	private get target(): Point {
		const x = (this.ice?.available ? this.ice.x : this.world.shore.edge * 0.6) + 24;
		const at = Math.min(x, this.world.shore.edge - 6);
		return { x: at, y: this.world.surfaceY(at) - 7 };
	}

	step(dt: number): void {
		const { world: w } = this;
		this.timer -= dt;
		this.squawk = Math.max(0, this.squawk - dt);
		this.peck.step(dt);
		this.hop.step(dt);
		switch (this.plan) {
			case "away":
				if (this.timer < 0) this.come();
				return;
			case "coming": {
				const to = this.target;
				const d = distance(this, to);
				const speed = clamp(d * 1.5, 34, 135);
				const k = Math.min(1, 2.6 * dt);
				this.vx += (((to.x - this.x) / d) * speed - this.vx) * k;
				this.vy += (((to.y - this.y) / d) * speed - this.vy) * k;
				this.move(dt, 9 + (d < 50 ? 8 : 0));
				if (d > 5) return;
				this.plan = "strutting";
				this.timer = between(4, 7);
				this.hop.v = -4;
				return;
			}
			case "strutting":
				return this.strut(dt);
			case "leaving":
				this.vx += this.way * 130 * dt;
				this.vy += (-90 - this.vy) * 1.8 * dt;
				this.move(dt, 15);
				if (this.loot && this.ice) {
					const at = this.beak;
					this.ice.x = at.x;
					this.ice.y = at.y;
				}
				if (this.x > -40 && this.x < w.w + 40 && this.y > -w.h - 40) return;
				if (this.loot) this.ice?.replace();
				this.loot = false;
				this.plan = "away";
				this.timer = between(50, 110);
				return;
		}
	}
	private move(dt: number, beat: number): void {
		this.x += this.vx * dt;
		this.y += this.vy * dt;
		if (Math.abs(this.vx) > 8) this.way = Math.sign(this.vx);
		// It glides on its way down and beats its wings on the way up.
		this.flap += dt * (this.vy > 25 && beat < 12 ? 2.5 : beat);
	}
	private strut(dt: number): void {
		const { world: w, ice } = this;
		const { pointer: p } = w;
		this.y = lerp(this.y, w.surfaceY(this.x) - 7, Math.min(1, 12 * dt));
		if (w.shore.water(this.x) > 5) return this.leave();
		if (p.inside && distance(p, this) < 62 && Math.hypot(p.vx, p.vy) > 330) {
			this.squawk = 0.7;
			return this.leave();
		}
		if (Math.random() < 0.5 * dt) this.peck.v = 12;
		if (!ice?.available) {
			this.way = Math.sin(w.t * 0.5) > 0 ? 1 : -1;
			if (Math.sin(w.t * 1.3) > 0.2) this.walk(this.way * 13, dt);
			if (this.timer < 0) this.leave();
			return;
		}
		// Whistling innocently, it gets closer.
		const left = ice.x + 13 - this.x;
		this.way = -1;
		if (Math.abs(left) > 1 && Math.sin(w.t * 1.9) > -0.25) this.walk(Math.sign(left) * 11, dt);
		if (Math.abs(left) > 2 || this.timer > 0) return;
		ice.snatch();
		this.loot = true;
		this.leave();
	}
	private walk(speed: number, dt: number): void {
		this.x += speed * dt;
		this.stride += Math.abs(speed) * dt * 0.7;
	}
	private leave(): void {
		this.plan = "leaving";
		this.way = this.world.pointer.x < this.x || this.x < 40 ? 1 : -1;
		this.vx = this.way * 45;
		this.vy = -150;
		this.hop.v = 5;
		this.world.dust(this.x, this.world.groundY(this.x), 5, 90);
	}
	private get beak(): Point {
		return { x: this.x + this.way * 13, y: this.y - 1 };
	}
	hit(p: Point): boolean {
		return this.active && Math.hypot((p.x - this.x) / 1.3, p.y - this.y + 2) < 13;
	}
	greet(): void {
		if (this.plan === "strutting") this.hop.v += 3;
	}
	press(): true {
		this.squawk = 0.8;
		for (let i = 0; i < 4; i++) this.feather({ x: this.x + between(-6, 6), y: this.y + between(-5, 3) });
		if (this.loot) {
			this.ice?.release(this.beak, this.vx * 0.4);
			this.loot = false;
		}
		this.leave();
		return true;
	}

	draw(g: G): void {
		if (!this.active) return;
		const { world: w } = this;
		const c = (hex: string) => tone(hex, w.dark);
		const flying = this.plan !== "strutting";
		if (this.loot && this.ice) this.ice.drawAt(g, this.beak.x + this.way * 2, this.beak.y + 5, this.way * 0.5, 0.95);
		const s = clamp(this.hop.x, 0.75, 1.25);
		g.save();
		g.translate(this.x, this.y);
		g.scale(this.way / s, s);
		g.rotate(flying ? clamp(this.vy * 0.0022, -0.4, 0.35) : 0);
		const beat = Math.sin(this.flap);
		if (flying) this.drawWing(g, c("#8f9fb3"), beat, 0.85, 2);
		else {
			const step = Math.sin(this.stride);
			line(g, c("#f0913a"), 1.1, () => {
				for (const k of [-1, 1]) {
					g.moveTo(k * 1.4 - 1, 3);
					g.lineTo(k * 1.4 - 1 + step * k * 1.6, 7);
					g.lineTo(k * 1.4 + 1.2 + step * k * 1.6, 7);
				}
			});
		}
		g.beginPath();
		g.moveTo(-13.5, 0.4);
		g.bezierCurveTo(-7, -5, 1, -5.4, 5.6, -5.2);
		g.bezierCurveTo(8.6, 1, 2, 5.4, -4, 4);
		g.quadraticCurveTo(-9, 3, -13.5, 0.4);
		g.fillStyle = linear(g, 0, -6, 0, 5, c("#ffffff"), c("#f4f3f2"), c("#bfc6d4"));
		g.fill();
		g.save();
		g.translate(6.4 + this.peck.x * 2, -6.4 + this.peck.x * 6);
		g.rotate(this.peck.x * 0.6 + (this.squawk ? -0.35 : 0));
		oval(g, 0, 0, 4.2, 3.9);
		g.fillStyle = c("#ffffff");
		g.fill();
		const gape = this.squawk ? 0.42 + Math.sin(w.t * 40) * 0.12 : 0.03;
		for (const jaw of [-1, 1]) {
			g.save();
			g.translate(3, 0.5);
			g.rotate(jaw * gape);
			g.beginPath();
			g.moveTo(0, jaw > 0 ? 0 : -1.5);
			g.quadraticCurveTo(4.4, jaw > 0 ? 0.2 : -1.3, 6.3, jaw > 0 ? 0.6 : 0.9);
			g.lineTo(0, jaw > 0 ? 1.4 : 0.1);
			g.fillStyle = c(jaw > 0 ? "#e58a26" : "#ffb636");
			g.fill();
			g.restore();
		}
		oval(g, 1.4, -0.9, 0.95);
		g.fillStyle = "#20202c";
		g.fill();
		line(g, "#3a3a4a", 0.6, () => {
			g.moveTo(0.1, -2.4);
			g.lineTo(2.5, -1.7);
		});
		g.restore();
		if (flying) this.drawWing(g, c("#b4c1d1"), beat, 1, 0);
		else {
			g.beginPath();
			g.moveTo(3, -2.6);
			g.bezierCurveTo(-3, -5.4, -9, -2.6, -16, 0.2);
			g.quadraticCurveTo(-5, 4.4, 3, -2.6);
			g.fillStyle = linear(g, 0, -4, -15, 2, c("#c3cedb"), c("#93a3b8"), c("#3d4356"));
			g.fill();
		}
		g.restore();
	}
	private drawWing(g: G, color: string, beat: number, size: number, shift: number): void {
		const mid = -9 * beat * size;
		const tip = -17 * beat * size + 4 * Math.cos(this.flap);
		g.beginPath();
		g.moveTo(4 + shift, -3);
		g.quadraticCurveTo(3 + shift, mid - 5, -4 + shift, tip - 4);
		g.lineTo(-9 + shift, tip - 3);
		g.quadraticCurveTo(-5 + shift, mid + 1, -6 + shift, -1.4);
		g.closePath();
		g.fillStyle = color;
		g.fill();
		g.beginPath();
		g.moveTo(-4 + shift, tip - 4);
		g.lineTo(-9 + shift, tip - 3);
		g.lineTo(-6.2 + shift, tip * 0.75 + mid * 0.25 - 2.4);
		g.lineTo(-1.4 + shift, tip * 0.75 + mid * 0.25 - 3.4);
		g.fillStyle = "#3d4356";
		g.fill();
	}
}

interface Fly extends Point {
	vx: number;
	vy: number;
	seed: number;
}

/** They come to a pointer that keeps still, and scatter when it moves. */
export class Fireflies implements Toy {
	private flies: Fly[] = [];
	private entrance = new Entrance(1);
	constructor(
		readonly world: World,
		n: number,
	) {
		for (let i = 0; i < n; i++) this.flies.push({ x: between(0, world.shore.edge * 1.15), y: -between(50, 92), vx: 0, vy: 0, seed: i * 7.3 + between(0, 3) });
	}
	step(dt: number): void {
		const { world: w } = this;
		if (!w.dark) return;
		this.entrance.step(dt);
		const { pointer: p } = w;
		const speed = Math.hypot(p.vx, p.vy);
		// Not up where the start screen has its text.
		const drawn = p.inside && p.still > 0.9 && !p.down && p.y > -Math.max(120, w.h * 0.5);
		for (const [i, f] of this.flies.entries()) {
			const s = f.seed;
			let tx = (0.5 + 0.5 * Math.sin(w.t * 0.11 + s)) * w.shore.edge * 1.15;
			let ty = -68 + Math.sin(w.t * 0.23 + s * 2) * 21;
			if (drawn) {
				const a = w.t * (0.9 + (i % 3) * 0.22) + s;
				tx = p.x + Math.cos(a) * (13 + (i % 4) * 4);
				ty = p.y + Math.sin(a * 1.3) * (11 + (i % 3) * 4);
			}
			const pull = drawn ? 3.2 : 0.7;
			f.vx += ((tx - f.x) * pull - f.vx * 2.4 + Math.sin(w.t * 3 + s * 5) * 26) * dt;
			f.vy += ((ty - f.y) * pull - f.vy * 2.4 + Math.cos(w.t * 2.7 + s * 3) * 26) * dt;
			const d = distance(f, p);
			if (p.inside && speed > 260 && d < 55) {
				f.vx += ((f.x - p.x) / (d || 1)) * 900 * dt;
				f.vy += ((f.y - p.y) / (d || 1)) * 900 * dt;
			}
			const top = Math.hypot(f.vx, f.vy);
			const k = top > 170 ? 170 / top : 1;
			f.x = clamp(f.x + f.vx * k * dt, 2, w.w - 2);
			f.y = Math.min(f.y + f.vy * k * dt, w.surfaceY(f.x) - 5);
		}
	}
	draw(g: G): void {
		const { t, dark } = this.world;
		if (!dark) return;
		const size = Math.min(1, this.entrance.size);
		g.save();
		g.globalCompositeOperation = "lighter";
		for (const f of this.flies) {
			const pulse = clamp(0.55 + 0.6 * Math.sin(t * 1.7 + f.seed * 4), 0.08, 1) * size;
			glow(g, f.x, f.y, 9, "#d8ff6a", 0.6 * pulse);
			g.globalAlpha = 0.35 + 0.65 * pulse;
			g.fillStyle = "#f6ffc4";
			oval(g, f.x, f.y, 1.05 * size);
			g.fill();
			g.globalAlpha = 1;
		}
		g.restore();
	}
}
