/** A firework rocket stuck in the sand: light it with a tap or flick it into the sky. */
import { TAU, between, clamp, lerp, pick } from "./kit";
import type { Drag, Point } from "./stage";
import { glow, line, linear, oval, tone, type G } from "./summer-art";
import { groundShadow } from "./summer-shore-art";
import { Entrance, Hop, Thing, carry, type Toy, type World } from "./summer-world";

const NIGHT_COLORS = [["#ff6b6b", "#ffd36b"], ["#6bd8ff", "#e8fbff"], ["#c08bff", "#ff9be0"], ["#7dffb0", "#fff7a8"], ["#ffb347", "#ff6b6b"]];
const DAY_COLORS = [["#f0443e", "#ff9d1f"], ["#0f8fd8", "#23c2c9"], ["#9b4dea", "#ee4fa0"], ["#18a85c", "#e9ae00"], ["#ff7a1a", "#e8315b"]];
const LETTERS = ["#.......#", "#........", "###.#.#.#", "#.#.#.#.#", "#.#.###.#"];
const MOST_STARS = 260;
const STAR_DRAG = 1.9;

type Shape = "peony" | "ring" | "heart" | "willow" | "hui";
const SHOW: Shape[] = ["peony", "heart", "hui", "ring", "willow"];

interface Star extends Point {
	vx: number;
	vy: number;
	life: number;
	span: number;
	color: string;
	fall: number;
}

/** Where the stars of a shape end up, in units of its radius. */
export function outline(shape: Shape): Point[] {
	const around = (n: number, at: (a: number, i: number) => Point) => Array.from({ length: n }, (_, i) => at((i / n) * TAU, i));
	switch (shape) {
		case "ring":
			return [...around(34, (a) => ({ x: Math.cos(a), y: Math.sin(a) * 0.94 })), ...around(14, (a) => ({ x: Math.cos(a) * 0.45, y: Math.sin(a) * 0.45 }))];
		case "heart":
			return around(46, (a) => ({ x: (16 * Math.sin(a) ** 3) / 17, y: -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17 }));
		case "hui": {
			const lit = (x: number, y: number) => LETTERS[y]?.[x] === "#";
			const at = (x: number, y: number) => ({ x: (x / (LETTERS[0].length - 1) - 0.5) * 2.5, y: (y / (LETTERS.length - 1) - 0.5) * 1.15 });
			// Between two neighbouring dots goes another one, or the letters fall apart.
			return LETTERS.flatMap((row, y) =>
				[...row].flatMap((_, x) => (lit(x, y) ? [at(x, y), ...(lit(x + 1, y) ? [at(x + 0.5, y)] : []), ...(lit(x, y + 1) ? [at(x, y + 0.5)] : [])] : [])),
			);
		}
		default:
			return around(shape === "willow" ? 44 : 64, (a, i) => {
				const r = Math.sqrt(((i * 7) % 11) / 11) * 0.85 + 0.15;
				return { x: Math.cos(a) * r, y: Math.sin(a) * r };
			});
	}
}

export class Fireworks {
	readonly stars: Star[] = [];
	private shown = 0;
	constructor(private world: World) {}

	get busy(): boolean {
		return this.stars.length > 0;
	}
	burst(at: Point, shape: Shape = SHOW[this.shown++ % SHOW.length]): void {
		const { world: w } = this;
		const [main, second] = pick(w.dark ? NIGHT_COLORS : DAY_COLORS);
		const r = clamp(w.w * 0.15, 32, 72);
		const exact = shape !== "peony" && shape !== "willow";
		const x = shape === "hui" ? clamp(at.x, r * 1.4, Math.max(r * 1.4, w.w - r * 1.4)) : at.x;
		outline(shape).forEach((p, i) => {
			// Drag stops a star exactly where the picture needs it.
			const k = r * STAR_DRAG * (exact ? 1 : between(0.9, 1.25));
			const span = shape === "willow" ? between(2, 2.8) : between(1.5, 2.1) + (shape === "hui" ? 0.9 : 0);
			this.add({ x, y: at.y, vx: p.x * k, vy: p.y * k, life: span, span, color: shape === "willow" ? "#ffd27a" : i % 3 ? main : second, fall: shape === "willow" ? 62 : exact ? 7 : 34 });
		});
		w.flash = { color: main, power: 1 };
	}
	private add(s: Star): void {
		if (this.stars.length < MOST_STARS) this.stars.push(s);
	}
	step(dt: number): void {
		if (!this.stars.length) return;
		let kept = 0;
		for (const s of this.stars) {
			s.vy += s.fall * dt;
			s.vx *= 1 - STAR_DRAG * dt;
			s.vy *= 1 - STAR_DRAG * dt;
			s.x += s.vx * dt;
			s.y += s.vy * dt;
			s.life -= dt;
			if (s.life > 0) this.stars[kept++] = s;
		}
		this.stars.length = kept;
	}
	draw(g: G): void {
		if (!this.stars.length) return;
		const { dark, t } = this.world;
		g.save();
		if (dark) g.globalCompositeOperation = "lighter";
		g.lineCap = "round";
		this.stars.forEach((s, i) => {
			const k = s.life / s.span;
			const twinkle = k < 0.45 ? 0.55 + 0.45 * Math.sin(t * 24 + i * 2.4) : 1;
			g.globalAlpha = clamp(k * 2.2, 0, 1) * twinkle;
			g.strokeStyle = s.color;
			g.lineWidth = 1.1 + 1.9 * k;
			g.beginPath();
			g.moveTo(s.x, s.y);
			g.lineTo(s.x - s.vx * 0.13, s.y - s.vy * 0.13 - (s.fall > 50 ? 9 * (1 - k) : 0) - 0.01);
			g.stroke();
			if (dark && i % 2 === 0) glow(g, s.x, s.y, 9 * k + 3, s.color, 0.6 * k);
		});
		g.restore();
	}
	/** The sky's light on the sea. */
	drawReflection(g: G): void {
		const { flash, shore, dark } = this.world;
		if (flash.power < 0.02) return;
		g.save();
		if (dark) g.globalCompositeOperation = "lighter";
		g.fillStyle = flash.color;
		for (let i = 0; i < 16; i++) {
			const x = lerp(shore.edge + 12, this.world.w, (i + 0.5) / 16);
			g.globalAlpha = flash.power * 0.32 * (0.5 + 0.5 * Math.sin(i * 2.3 + this.world.t * 7));
			oval(g, x, this.world.surfaceY(x) + 3 + (i % 4) * 3.5, 7 + (i % 3) * 3, 0.9);
			g.fill();
		}
		g.restore();
	}
}

type State = "ready" | "loose" | "fuse" | "flying" | "gone";
const LENGTH = 16;

export class Rocket extends Thing implements Toy {
	readonly cursor = "grab";
	state: State = "ready";
	private timer = 0;
	private idle = 0;
	private hop = new Hop();
	private entrance = new Entrance(0.7);

	constructor(
		world: World,
		public home: number,
		private fireworks: Fireworks,
		/** Something blew up here, for whoever stands near. */
		private onBang: (at: Point) => void,
	) {
		super(world, home, 0, 6, { bounce: 0.25, friction: 3, density: 0.6, rolls: false });
	}
	private upright(): Point {
		return { x: this.home, y: this.world.groundY(this.home) - LENGTH };
	}
	get moving(): boolean {
		return this.state === "flying" || this.state === "fuse" || (this.state === "loose" && super.moving);
	}

	step(dt: number): void {
		this.entrance.step(dt);
		const { world: w } = this;
		switch (this.state) {
			case "gone":
				this.timer -= dt;
				if (this.timer > 0) return;
				this.state = "ready";
				this.entrance.restart();
				return;
			case "flying":
				return this.fly(dt);
			case "ready":
			case "fuse": {
				if (this.held) {
					this.state = "loose";
					w.dust(this.x, w.groundY(this.x), 4, 70);
					return;
				}
				const at = this.upright();
				this.x = at.x;
				this.y = at.y;
				this.angle = 0.13;
				if (this.state === "ready") return;
				this.timer -= dt;
				this.angle += Math.sin(w.t * 60) * 0.05;
				this.trail(1, 26);
				if (this.timer <= 0) this.launch(0.1);
				return;
			}
			default:
				return this.tumble(dt);
		}
	}
	private tumble(dt: number): void {
		if (this.hop.active) {
			if (this.hop.step(this, dt)) this.state = "ready";
			return;
		}
		super.step(dt);
		if (this.held) {
			this.trail(Math.random() < 0.3 ? 1 : 0, 20);
			return;
		}
		this.idle = Math.hypot(this.vx, this.vy) < 30 && (this.grounded || this.sunk) ? this.idle + dt : 0;
		if (this.idle < 0.5) return;
		this.idle = 0;
		this.hop.start(this, this.upright());
	}
	/** angle 0 is straight up. */
	launch(angle: number): void {
		this.state = "flying";
		this.angle = angle;
		this.timer = between(0.75, 0.95);
		this.held = null;
		this.vx = Math.sin(angle) * 150;
		this.vy = -Math.cos(angle) * 150;
		this.world.dust(this.x, this.y + LENGTH, 8, 120);
	}
	private fly(dt: number): void {
		const { world: w } = this;
		this.timer -= dt;
		const speed = Math.min(560, Math.hypot(this.vx, this.vy) + 700 * dt);
		// It rights itself a little, so that a sideways flick still ends in the sky.
		this.angle += (-this.angle * 0.8 + Math.sin(w.t * 21) * 1.3) * dt;
		if (this.x < 40) this.angle += 3 * dt;
		if (this.x > w.w - 40) this.angle -= 3 * dt;
		this.vx = Math.sin(this.angle) * speed;
		this.vy = -Math.cos(this.angle) * speed;
		this.x += this.vx * dt;
		this.y += this.vy * dt;
		this.trail(2, 40);
		if (this.timer <= 0 || this.y < -w.h + 62 || this.x < 4 || this.x > w.w - 4 || this.y > w.surfaceY(this.x) + 4) this.explode();
	}
	private explode(): void {
		const { world: w } = this;
		this.state = "gone";
		this.timer = between(7, 12);
		this.onBang(this);
		if (this.y > w.surfaceY(this.x) - 14) {
			if (w.shore.water(this.x) > 2) w.splash(this.x, 460, 24);
			else {
				w.shore.dig(this.x, w.groundY(this.x), 15, 12);
				w.dust(this.x, w.groundY(this.x) - 2, 40, 260);
			}
		}
		this.fireworks.burst({ x: this.x, y: Math.min(this.y, w.surfaceY(this.x) - 30) });
	}
	private trail(n: number, speed: number): void {
		const back = { x: this.x - Math.sin(this.angle) * 9, y: this.y + Math.cos(this.angle) * 9 };
		for (let i = 0; i < n; i++) {
			this.world.sparks.add({
				x: back.x,
				y: back.y,
				vx: between(-1, 1) * speed - this.vx * 0.1,
				vy: between(0.2, 1) * speed - this.vy * 0.1,
				size: between(0.6, 1.3),
				color: pick(["#ffd98a", "#ff9a40", "#ffcf5c"]),
				life: between(0.25, 0.7),
			});
		}
	}

	hit(p: Point): boolean {
		return (this.state === "ready" || this.state === "loose") && this.entrance.open && Math.abs(p.x - this.x) < 9 && Math.abs(p.y - this.y - 2) < 19;
	}
	greet(): void {
		this.trail(5, 50);
	}
	press(p: Point): Drag {
		return carry(
			this.world,
			this,
			p,
			() => {
				if (this.state !== "ready") return;
				this.state = "fuse";
				this.timer = 0.85;
			},
			(v) => {
				if (v.y < -170 || Math.hypot(v.x, v.y) > 420) this.launch(Math.atan2(v.x, -v.y));
			},
		);
	}

	draw(g: G): void {
		if (this.state === "gone" || !this.entrance.size) return;
		const { world: w } = this;
		const c = (hex: string) => tone(hex, w.dark);
		if (this.state === "ready") groundShadow(g, w, this.x, 6);
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.angle);
		g.scale(this.entrance.size, this.entrance.size);
		if (this.state === "flying") glow(g, 0, 11, 20, "#ffb050", 0.9);
		if (this.state === "fuse") glow(g, -1, 9, 11, "#ffcf70", 0.8);
		line(g, c("#b98552"), 1.3, () => {
			g.moveTo(1.6, -4);
			g.lineTo(1.6, LENGTH + 4);
		});
		g.fillStyle = linear(g, -3.6, 0, 3.6, 0, c("#a5283e"), c("#ee4f55"), c("#ff9a86"));
		g.fillRect(-3.4, -9, 6.8, 15);
		g.fillStyle = c("#fff1d6");
		for (const y of [-6.5, -1.5, 3.5]) {
			g.beginPath();
			g.moveTo(-3.4, y + 1.6);
			g.lineTo(3.4, y - 0.8);
			g.lineTo(3.4, y + 0.8);
			g.lineTo(-3.4, y + 3.2);
			g.fill();
		}
		g.beginPath();
		g.moveTo(-4.8, -8.6);
		g.quadraticCurveTo(-1.4, -13, 0, -18);
		g.quadraticCurveTo(1.4, -13, 4.8, -8.6);
		g.closePath();
		g.fillStyle = linear(g, -4, 0, 4, 0, c("#2a62a8"), c("#3f9be0"), c("#a6dcff"));
		g.fill();
		line(g, c("#7d6a5a"), 0.8, () => {
			g.moveTo(-1, 6);
			g.quadraticCurveTo(-3.6, 8, -2, 10.5);
		});
		g.restore();
	}
}
