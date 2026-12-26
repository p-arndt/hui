/** Who lives in the sea: small fish, a dolphin that likes big waves, and somebody shy. */
import { Spring, TAU, between, clamp, pick } from "./kit";
import type { Point } from "./stage";
import { gaze, glow, hash, line, linear, mix, oval, tone, type G } from "./summer-art";
import { LEVEL } from "./summer-shore";
import type { Ball } from "./summer-things";
import type { Toy, World } from "./summer-world";

interface Fish {
	x: number;
	y: number;
	vx: number;
	vy: number;
	way: number;
	color: string;
	/** Which depth it keeps to, 0 near the surface to 1 at the bottom. */
	lane: number;
	size: number;
	leaping: boolean;
	next: number;
}
const FISH_COLORS = ["#ff9a4d", "#ffd15c", "#ff7d86", "#8be0c8"];

export class Shoal implements Toy {
	readonly fish: Fish[] = [];
	constructor(
		readonly world: World,
		n: number,
	) {
		for (let i = 0; i < n; i++) {
			this.fish.push({ x: between(world.shore.edge + 50, world.w), y: -between(8, LEVEL - 9), vx: 0, vy: 0, way: pick([-1, 1]), color: FISH_COLORS[i % FISH_COLORS.length], lane: (i + 0.5) / n, size: between(0.75, 1.1), leaping: false, next: between(9, 50) });
		}
	}
	step(dt: number): void {
		for (const f of this.fish) this.swim(f, dt);
	}
	private swim(f: Fish, dt: number): void {
		const { world: w } = this;
		const top = w.surfaceY(f.x) + 4;
		if (f.leaping) {
			f.vy += 520 * dt;
			f.x += f.vx * dt;
			f.y += f.vy * dt;
			if (f.vy < 0 || f.y < top) return;
			f.leaping = false;
			w.shore.ripple(f.x, 2);
			w.spray(f.x, 3, 80);
			w.ring(f.x, 4);
			f.vy *= 0.3;
			return;
		}
		const { pointer: p } = w;
		const dx = f.x - p.x;
		const d = Math.hypot(dx, f.y - p.y);
		const scared = p.inside && d < 48;
		if (scared) f.way = Math.sign(dx) || 1;
		const near = w.shore.edge + 46;
		if (f.x < near) f.way = 1;
		if (f.x > w.w - 8) f.way = -1;
		else if (Math.random() < dt * 0.05) f.way = -f.way;
		const speed = scared ? 120 : 9 + 6 * Math.sin(w.t * 0.7 + f.size * 20);
		f.vx += (f.way * speed + w.shore.flowAt(f.x) * 0.5 - f.vx) * (scared ? 6 : 1.6) * dt;
		const lane = top + (w.groundY(f.x) - 5 - top) * f.lane;
		f.vy += ((lane - f.y) * 0.8 + Math.sin(w.t * 0.9 + f.size * 40) * 3 - f.vy) * 2 * dt;
		f.x += f.vx * dt;
		f.y += f.vy * dt;
		f.y = clamp(f.y, Math.min(top, w.groundY(f.x) - 4), w.groundY(f.x) - 4);
		f.next -= dt;
		if (f.next > 0 || f.x < near + 10) return;
		f.next = between(25, 80);
		f.leaping = true;
		f.y = top - 3;
		f.vy = -between(120, 165);
		f.vx = f.way * 45;
		w.spray(f.x, 3, 70);
	}
	draw(g: G): void {
		const { dark, t } = this.world;
		for (const f of this.fish) {
			g.save();
			g.translate(f.x, f.y);
			g.globalAlpha = f.leaping ? 1 : 0.72;
			if (dark) glow(g, 0, 0, 8, f.color, 0.35);
			g.rotate(f.leaping ? Math.atan2(f.vy, f.vx) : 0);
			g.scale(f.size * (f.leaping || f.way > 0 ? 1 : -1), f.size);
			const wag = Math.sin(t * (7 + Math.abs(f.vx) * 0.12) + f.size * 30) * 1.4;
			g.fillStyle = tone(f.color, dark);
			g.beginPath();
			g.moveTo(5, 0);
			g.quadraticCurveTo(1, -3.4, -4, wag * 0.2);
			g.lineTo(-7.4, -2.6 + wag * 0.5);
			g.quadraticCurveTo(-6, wag * 0.5, -7.4, 2.6 + wag * 0.5);
			g.lineTo(-4, wag * 0.2);
			g.quadraticCurveTo(1, 3.4, 5, 0);
			g.fill();
			oval(g, 2.6, -0.7, 0.6);
			g.fillStyle = "#1d1420";
			g.fill();
			g.restore();
		}
	}
}

const LEAP_GRAVITY = 560;
const EXCITED = 3.4;

export class Dolphin implements Toy {
	readonly cursor = "pointer";
	private x = 0;
	private y = 0;
	private vx = 0;
	private vy = 0;
	private flip = 0;
	private flipping = 0;
	private rest = 4;
	private solo = between(50, 110);
	private out = false;
	active = false;

	constructor(
		readonly world: World,
		private ball: Ball,
	) {}
	step(dt: number): void {
		if (this.active) return this.fly(dt);
		this.rest -= dt;
		this.solo -= dt;
		if (this.world.shore.energy > EXCITED && this.rest < 0) this.leap();
		else if (this.solo < 0) this.leap();
	}
	leap(): void {
		const { world: w, ball } = this;
		const near = w.shore.edge + 40;
		const room = w.w - near;
		if (room < 50) return;
		this.solo = between(70, 160);
		this.rest = between(4, 8);
		const speed = Math.min(105, room * 0.5);
		this.vy = -between(275, 330);
		const air = (-2 * this.vy) / LEAP_GRAVITY;
		// It goes for the ball if there is one to play with.
		const playful = ball.sunk > 0 && !ball.held && ball.x > near;
		const middle = playful ? ball.x : between(near + 30, w.w - 30);
		const way = middle > near + room / 2 ? -1 : 1;
		this.vx = way * speed;
		this.x = clamp(middle - (this.vx * air) / 2, near, w.w - 16);
		if (playful) {
			this.x = clamp(ball.x - this.vx * 0.12, near, w.w - 16);
		}
		this.y = w.surfaceY(this.x) + 18;
		this.active = true;
		this.out = false;
		this.flip = this.flipping = 0;
	}
	private fly(dt: number): void {
		const { world: w, ball } = this;
		this.vy += LEAP_GRAVITY * dt;
		this.x += this.vx * dt;
		this.y += this.vy * dt;
		if (this.flipping > 0) {
			const turn = Math.min(this.flipping, 13 * dt);
			this.flipping -= turn;
			this.flip += turn;
		}
		const under = this.y > w.surfaceY(this.x);
		if (under === this.out) {
			this.out = !under;
			const quiet = w.quiet;
			w.splash(this.x, 210, 11);
			// Its own splash does not count as somebody playing.
			w.quiet = quiet;
		}
		const nose = { x: this.x + Math.sign(this.vx) * 14, y: this.y - 6 };
		if (!ball.held && this.vy < 0 && Math.hypot(ball.x - nose.x, ball.y - nose.y) < 24) {
			ball.vy = Math.min(ball.vy, -430);
			ball.vx = this.vx * 0.7;
			ball.spin = 8 * Math.sign(this.vx);
			ball.squash.v -= 5;
		}
		if (this.y > w.surfaceY(this.x) + 26 && this.vy > 0) this.active = false;
	}
	hit(p: Point): boolean {
		return this.active && Math.hypot(p.x - this.x, p.y - this.y) < 24;
	}
	press(): true {
		this.flipping += TAU;
		this.vy = Math.min(this.vy, -170);
		this.world.love(this.x, this.y - 14, 3);
		return true;
	}
	draw(g: G): void {
		if (!this.active) return;
		const { world: w } = this;
		const c = (hex: string) => tone(hex, w.dark);
		const way = Math.sign(this.vx);
		g.save();
		g.globalAlpha = clamp((w.surfaceY(this.x) + 28 - this.y) / 14, 0, 1);
		g.translate(this.x, this.y);
		g.scale(way, 1);
		g.rotate(Math.atan2(this.vy, Math.abs(this.vx) * 1.6) * 0.8 - this.flip);
		const tail = Math.sin(w.t * 13) * 2.5;
		g.fillStyle = c("#3f6f9c");
		g.beginPath();
		g.moveTo(-17, 1);
		g.quadraticCurveTo(-23, -3 + tail, -26, -6 + tail);
		g.quadraticCurveTo(-23.5, 0 + tail, -26, 6 + tail);
		g.quadraticCurveTo(-21, 4 + tail, -16, 3);
		g.fill();
		g.beginPath();
		g.moveTo(-3, -6);
		g.quadraticCurveTo(-7, -14, -11.5, -14.5);
		g.quadraticCurveTo(-9, -8, -10, -4);
		g.fill();
		g.beginPath();
		g.moveTo(-19, 1.6);
		g.bezierCurveTo(-10, -8.5, 6, -9.5, 13.5, -4.4);
		g.quadraticCurveTo(16, -2.6, 21.5, -1.6);
		g.quadraticCurveTo(22.6, 0.2, 19.6, 0.9);
		g.bezierCurveTo(12, 8, -4, 8, -19, 1.6);
		g.fillStyle = linear(g, 0, -8, 0, 7, c("#7db4dc"), c("#5790bf"), c("#3f6f9c"));
		g.fill();
		g.beginPath();
		g.moveTo(19.6, 0.9);
		g.bezierCurveTo(12, 8, -2, 7.8, -12, 3.6);
		g.bezierCurveTo(-2, 4.6, 9, 3.4, 13, 0.4);
		g.closePath();
		g.fillStyle = c("#eaf5fb");
		g.fill();
		g.beginPath();
		g.moveTo(5, 3.4);
		g.quadraticCurveTo(2, 10.5, -3.6, 11.4);
		g.quadraticCurveTo(-2, 7, -0.6, 3.6);
		g.fillStyle = c("#47789f");
		g.fill();
		oval(g, 11.6, -1.9, 1.15);
		g.fillStyle = "#16202e";
		g.fill();
		oval(g, 12, -2.3, 0.4);
		g.fillStyle = "#fff";
		g.fill();
		line(g, c("#33597d"), 0.7, () => {
			g.moveTo(20.4, 0.1);
			g.quadraticCurveTo(15.6, 2.6, 12.6, 0.9);
		});
		g.restore();
	}
}

const SHY_SECONDS = [38, 60] as const;
const HEAD = 15;

/** Leave the sea alone for long enough and it comes up to see where everybody went. */
export class Monster implements Toy {
	readonly cursor = "pointer";
	private x = 0;
	private up = new Spring(-1.3, -1.3, 14, 5.5);
	private patience = between(...SHY_SECONDS);
	private stay = 0;
	private blink = 1;
	private joy = 0;
	private pats = 0;
	private squash = new Spring(1, 1, 220, 9);
	private spout = 0;

	constructor(
		readonly world: World,
		/** The one on the horizon; it would be rude to sit in front of it. */
		private neighbour: { readonly x: number },
	) {}
	get visible(): boolean {
		return this.up.x > -1.2;
	}
	/** Waits less long from now on; for the impatient and for tests. */
	summon(): void {
		this.patience = 0;
	}
	step(dt: number): void {
		const { world: w } = this;
		this.up.step(dt);
		this.squash.step(dt);
		this.joy = Math.max(0, this.joy - dt);
		this.blink -= dt;
		if (this.blink < -0.16) this.blink = between(1.2, 5);
		if (this.stay <= 0) {
			if (w.quiet < this.patience || this.visible) return;
			const near = w.shore.edge + (w.w - w.shore.edge) * 0.32;
			this.x = between(near, Math.max(near, this.neighbour.x - 44));
			this.stay = between(24, 34);
			this.patience = between(...SHY_SECONDS);
			this.pats = 0;
			this.up.target = -0.3;
			return;
		}
		this.stay -= dt;
		// First only the eye, and the smile once it feels safe.
		if (this.stay < 20 && this.up.target < 0.5 && this.up.target > -1) this.up.target = 1;
		if (Math.random() < 1.2 * dt) w.ring(this.x + between(-6, 6), 11);
		const { pointer: p } = w;
		const rude = p.inside && Math.hypot(p.x - this.x, p.y - w.surfaceY(this.x)) < 70 && Math.hypot(p.vx, p.vy) > 520;
		if (rude || w.shore.energy > 5 || this.stay <= 0) this.dive(rude);
		if (this.spout > 0) this.squirt(dt);
	}
	private dive(scared: boolean): void {
		this.stay = 0;
		this.up.target = -1.4;
		if (!scared) return;
		this.up.v = -5;
		this.world.spray(this.x, 9, 130);
		this.world.ring(this.x, 14);
	}
	private squirt(dt: number): void {
		this.spout -= dt;
		const { world: w } = this;
		for (let i = 0; i < 2; i++) {
			w.drops.add({ x: this.x + between(-1, 1), y: this.top.y - 14, vx: between(-46, 46), vy: -between(230, 300), size: between(0.9, 2), life: 1.6 });
		}
	}
	private get top(): Point {
		return { x: this.x, y: this.world.surfaceY(this.x) + 3 - this.up.x * HEAD * 1.35 + Math.sin(this.world.t * 1.2) * 0.8 };
	}
	hit(p: Point): boolean {
		const c = this.top;
		return this.up.x > -0.7 && Math.hypot(p.x - c.x, p.y - c.y) < HEAD + 5 && p.y < this.world.surfaceY(this.x) + 4;
	}
	greet(): void {
		this.squash.v += 1.4;
	}
	press(): true {
		const { world: w } = this;
		this.joy = 2.2;
		this.pats++;
		this.stay = Math.max(this.stay, 8);
		this.up.target = 1.05;
		this.squash.v -= 5;
		w.love(this.x, this.top.y - 16, 3);
		if (this.pats % 3 === 0) this.spout = 1.1;
		return true;
	}

	draw(g: G): void {
		if (!this.visible) return;
		const { world: w } = this;
		const c = (hex: string) => tone(hex, w.dark);
		const skin = "#4fb88f";
		const at = this.top;
		const s = clamp(this.squash.x, 0.75, 1.2);
		// The humps follow the head out of the water.
		g.fillStyle = linear(g, 0, -LEVEL - 14, 0, -LEVEL + 8, c("#5cc79c"), c("#256b66"));
		const back = this.x > (w.shore.edge + w.w) / 2 ? -1 : 1;
		for (const [i, r] of [11, 8, 5].entries()) {
			const x = this.x + back * (27 + i * 18);
			const y = w.surfaceY(x) + 8 - (this.up.x + 0.4) * (r - 1) + Math.sin(w.t * 1.2 - i - 1) * 1.6;
			oval(g, x, y, r * 1.15, r);
			g.fill();
		}
		g.save();
		g.translate(at.x, at.y + HEAD);
		g.scale(1 / s, s);
		g.translate(0, -HEAD);
		if (w.dark) glow(g, 0, 0, 34, "#4fe0b0", 0.16);
		for (const side of [-1, 1]) {
			line(g, c(mix(skin, "#143c4a", 0.35)), 2.4, () => {
				g.moveTo(side * 6, -11);
				g.quadraticCurveTo(side * 8, -16, side * (9.5 + Math.sin(w.t * 1.7 + side) * 0.8), -19);
			});
			oval(g, side * (9.6 + Math.sin(w.t * 1.7 + side) * 0.8), -20, 2.5);
			g.fillStyle = c("#ffcf6b");
			g.fill();
			g.beginPath();
			g.moveTo(side * 13, -3);
			g.quadraticCurveTo(side * 22, -8 + Math.sin(w.t * 2) * 1.5, side * 20, 3);
			g.quadraticCurveTo(side * 17, 4, side * 13, 5);
			g.fillStyle = c("#3b9a80");
			g.fill();
		}
		g.beginPath();
		g.moveTo(-15, 60);
		g.bezierCurveTo(-11, 24, -16, 10, -16, 0);
		g.bezierCurveTo(-16, -18, 16, -18, 16, 0);
		g.bezierCurveTo(16, 10, 11, 24, 15, 60);
		g.closePath();
		g.fillStyle = linear(g, -14, 10, 13, -13, c("#27766c"), c(skin), c("#a0ecc0"));
		g.fill();
		g.fillStyle = c("#38937b");
		for (let i = 0; i < 5; i++) {
			oval(g, (hash(i) - 0.5) * 22, -10 + hash(i + 9) * 4, 0.8 + hash(i + 4));
			g.fill();
		}
		this.drawFace(g, c, at);
		g.restore();
	}
	private drawFace(g: G, c: (hex: string) => string, at: Point): void {
		const { pointer: p, t } = this.world;
		if (this.joy > 0) {
			line(g, "#173a3c", 1.7, () => {
				g.moveTo(-6.5, -1.5);
				g.quadraticCurveTo(0, -10.5, 6.5, -1.5);
				g.moveTo(-5.2, -4);
				g.lineTo(-7.4, -5.6);
				g.moveTo(5.2, -4);
				g.lineTo(7.4, -5.6);
			});
			g.fillStyle = "rgba(255,126,150,0.75)";
			for (const x of [-10.5, 10.5]) {
				oval(g, x, 4, 2.7, 1.7);
				g.fill();
			}
		} else {
			oval(g, 0, -3, 7.8, 8.2);
			g.fillStyle = "#fbfff4";
			g.fill();
			const target = p.inside ? p : { x: at.x + Math.sin(t * 0.8) * 60, y: at.y - 10 };
			const [x, y] = gaze(at.x, at.y - 3, target.x, target.y, 3);
			oval(g, x, y - 3, 4.4);
			g.fillStyle = c("#f0a33c");
			g.fill();
			oval(g, x, y - 3, 2.8);
			g.fillStyle = "#1b1624";
			g.fill();
			oval(g, x + 1.3, y - 4.5, 1.1);
			g.fillStyle = "#fff";
			g.fill();
			const lid = this.blink < 0 ? 1 : 0.16;
			g.save();
			oval(g, 0, -3, 8.2, 8.6);
			g.clip();
			g.fillStyle = c("#43a583");
			g.fillRect(-9, -12, 18, 17.5 * lid);
			g.restore();
		}
		line(g, "#1f5a55", 1.2, () => {
			g.moveTo(-5, 9);
			g.quadraticCurveTo(0, 13, 5, 9);
		});
		g.fillStyle = "#fffdf0";
		g.beginPath();
		g.moveTo(-3.2, 10.4);
		g.lineTo(-1.8, 13);
		g.lineTo(-0.8, 11.1);
		g.fill();
	}
}
