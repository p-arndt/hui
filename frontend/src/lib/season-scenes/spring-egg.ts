/** The egg in the grass, and who is in it. */
import { Bits, Spring, TAU, between, clamp, moveBody, pick, type Body } from "./kit";
import { bake, carry, grip, shadow, stamp, type Rollable, type Sprite, type Toy, type World } from "./spring-world";
import type { Drag, Point } from "./stage";

const EGG_R = 10.5;
const TAPS_TO_HATCH = 4;
/** A landing this hard cracks it like a tap does. */
const CRACKS_AT = 330;
const HATCH_S = 1.1;

type Paint = readonly [shell: string, shade: string, band: string, dots: string];
const PAINTS: readonly Paint[] = [
	["#d9c8ff", "#9c80de", "#ffe27a", "#ff8fb4"],
	["#bdeedd", "#62bfa6", "#ff9d8a", "#fff3c4"],
	["#ffd0dc", "#ee8aa8", "#8fd0f5", "#fff6d6"],
	["#ffe9a8", "#eebb4e", "#a78bea", "#ff8a78"],
];

export class Egg implements Toy, Rollable {
	readonly cursor = "grab";
	readonly mass = 1.4;
	readonly body: Body;
	hatched = false;
	private cracks = 0;
	private angle = 0;
	private spin = 0;
	private squash = new Spring(1, 1, 320, 11);
	private hand: Point | null = null;
	private hatching = 0;
	private fidget = between(3, 7);
	private sprite: Sprite | null = null;
	private paint = pick(PAINTS);

	constructor(
		x: number,
		private world: World,
	) {
		this.body = { x, y: world.ground(x) - 70 * world.size, vx: between(-12, 12), vy: 0, r: EGG_R * world.size };
	}
	get loose(): boolean {
		return !this.hand;
	}
	get lively(): boolean {
		return !!this.hand || this.hatching > 0 || Math.abs(this.body.vx) > 6 || Math.abs(this.body.vy) > 15 || Math.abs(this.spin) > 0.6;
	}
	hit(p: Point): boolean {
		const k = this.world.size;
		return Math.hypot((p.x - this.body.x) / 1.05, (p.y - this.body.y + 2 * k) / 1.35) < 11 * k;
	}
	greet(): void {
		this.spin += between(1.6, 2.6) * (Math.random() < 0.5 ? -1 : 1);
	}
	bumped(speed: number): void {
		this.squash.v -= Math.min(5, speed * 0.012);
	}
	press(p: Point): Drag {
		const grab = { x: this.body.x - p.x, y: this.body.y - p.y };
		const follow = (q: Point) => (this.hand = { x: q.x + grab.x, y: q.y + grab.y });
		this.squash.v -= 5;
		return grip(p, {
			lift: follow,
			move: follow,
			drop: (v) => {
				this.hand = null;
				this.body.vx = v.x;
				this.body.vy = v.y;
			},
			tap: () => {
				this.spin += (p.x < this.body.x ? 1 : -1) * 6;
				this.crack();
			},
		});
	}
	private crack(): void {
		if (this.hatching > 0) return;
		this.cracks++;
		const { fx, size } = this.world;
		fx.sparkle(this.body.x, this.body.y - 8 * size, 3 + this.cracks, 60);
		this.body.vy = Math.min(this.body.vy, -60);
		if (this.cracks >= TAPS_TO_HATCH) this.hatching = 0.001;
	}
	resize(wider: number): void {
		const { body, world } = this;
		this.hand = null;
		body.r = EGG_R * world.size;
		body.x = clamp(body.x * wider, body.r, Math.max(body.r, world.stage.w - body.r));
		body.y = Math.min(body.y, world.ground(body.x) - body.r);
	}

	step(dt: number): void {
		const { body, world } = this;
		this.squash.step(dt);
		if (this.hand) {
			carry(body, { x: this.hand.x, y: Math.min(this.hand.y, world.ground(body.x) - body.r) }, dt);
			this.spin += (clamp(body.vx * 0.003, -0.7, 0.7) - this.angle) * 60 * dt;
		} else {
			const floor = world.ground(body.x);
			const slope = world.ground(body.x + 5) - world.ground(body.x - 5);
			const hit = moveBody(body, world.stage, dt, { gravity: 860, bounce: 0.42, friction: 1.7, floor });
			if (Math.abs(body.vx) > 14) body.vx += slope * 24 * dt;
			if (hit > 80) {
				this.squash.v -= Math.min(9, hit * 0.02);
				world.fx.dirt(body.x, floor, 3, 55);
				if (hit > CRACKS_AT) {
					this.crack();
					world.startle(body, 70);
				}
			}
			if (Math.abs(body.vx) > 10) world.brush(body.x, body.y, 16, body.vx * 0.006);
			// It rolls with its speed, and rights itself like a tumbler once it is slow.
			const speed = Math.abs(body.vx);
			const rolls = clamp((speed - 20) / 60, 0, 1);
			this.spin += (body.vx / body.r - this.spin) * rolls * 0.3;
			const upright = Math.round(this.angle / TAU) * TAU;
			this.spin += ((upright - this.angle) * 62 - this.spin * 3.4) * dt * (1 - rolls);
		}
		this.angle += this.spin * dt;
		this.stir(dt);
	}
	private stir(dt: number): void {
		this.fidget -= dt;
		if (this.fidget < 0) {
			// Something in there is awake.
			this.fidget = Math.random() < 0.4 ? 0.35 : between(5, 13);
			this.spin += between(1.4, 3.2) * (Math.random() < 0.5 ? -1 : 1);
			if (this.cracks > 1) this.world.fx.dirt(this.body.x, this.world.ground(this.body.x), 1, 30);
		}
		if (this.hatching === 0) return;
		this.hatching += dt;
		this.spin += Math.sin(this.hatching * 46) * 190 * dt;
		if (this.hatching > HATCH_S && !this.hand) this.hatched = true;
	}
	/** The colour of the piece the chick keeps on its head: one that shows against its down. */
	get cap(): string {
		return this.paint[0] === "#ffe9a8" ? this.paint[2] : this.paint[0];
	}
	/** The colours of the shell that flies apart. */
	get shell(): readonly string[] {
		return [this.paint[0], this.paint[1], this.paint[2], "#fffaf0"];
	}

	draw(g: CanvasRenderingContext2D): void {
		const { body, world } = this;
		const k = world.size;
		const floor = world.ground(body.x);
		const high = clamp((floor - body.y - body.r) / 90, 0, 1);
		shadow(g, body.x, floor + 1, 11 * k * (1 - high * 0.5), 0.38 * (1 - high * 0.8));
		this.sprite ??= bake([-11, -17, 11, 12], (s) => paintEgg(s, this.paint));
		g.save();
		g.translate(body.x, body.y + body.r);
		g.scale(k * (2 - this.squash.x), k * this.squash.x);
		g.translate(0, -EGG_R);
		g.rotate(this.angle);
		stamp(g, this.sprite);
		if (this.cracks > 0) this.drawCracks(g);
		g.restore();
		if (this.hatching > 0.25) this.peep(g);
	}
	private drawCracks(g: CanvasRenderingContext2D): void {
		const n = Math.min(this.cracks, 4);
		g.lineJoin = "round";
		for (const [color, width, off] of [
			["rgba(255, 255, 255, 0.75)", 1.1, 0.5],
			["#54375c", 0.75, 0],
		] as const) {
			g.strokeStyle = color;
			g.lineWidth = width;
			g.beginPath();
			g.moveTo(-0.5, -7.6 + off);
			g.lineTo(1.6, -5 + off);
			g.lineTo(-0.8, -3.4 + off);
			g.lineTo(1, -1.6 + off);
			if (n > 1) {
				g.moveTo(1.6, -5 + off);
				g.lineTo(4.4, -4.4 + off);
				g.lineTo(6, -6 + off);
				g.lineTo(8.4, -3.8 + off);
			}
			if (n > 2) {
				g.moveTo(-0.8, -3.4 + off);
				g.lineTo(-3.4, -4.8 + off);
				g.lineTo(-5.4, -2.6 + off);
				g.lineTo(-9, -4.2 + off);
			}
			g.stroke();
		}
	}
	/** Two eyes in the dark behind the crack. */
	private peep(g: CanvasRenderingContext2D): void {
		const k = this.world.size;
		g.save();
		g.translate(this.body.x, this.body.y - 3.4 * k);
		g.rotate(this.angle);
		g.scale(k, k);
		g.fillStyle = "#3a2340";
		g.beginPath();
		g.ellipse(0, 0, 5.4, 2.7, 0, 0, TAU);
		g.fill();
		g.fillStyle = "#fff";
		g.beginPath();
		g.arc(-1.9, 0, 1.25, 0, TAU);
		g.arc(1.9, 0, 1.25, 0, TAU);
		g.fill();
		g.fillStyle = "#231c2b";
		g.beginPath();
		g.arc(-1.7, 0.1, 0.7, 0, TAU);
		g.arc(2.1, 0.1, 0.7, 0, TAU);
		g.fill();
		g.restore();
	}
}

function eggPath(g: CanvasRenderingContext2D): void {
	g.beginPath();
	g.moveTo(0, EGG_R);
	g.bezierCurveTo(-7.4, EGG_R, -10, 4.6, -9.6, 0);
	g.bezierCurveTo(-9, -8.4, -4.4, -15.6, 0, -15.6);
	g.bezierCurveTo(4.4, -15.6, 9, -8.4, 9.6, 0);
	g.bezierCurveTo(10, 4.6, 7.4, EGG_R, 0, EGG_R);
}
function paintEgg(g: CanvasRenderingContext2D, [shell, shade, band, dots]: Paint): void {
	const base = g.createRadialGradient(-3.4, -7, 1, 0, -2, 15);
	base.addColorStop(0, "#fffdf6");
	base.addColorStop(0.35, shell);
	base.addColorStop(1, shade);
	eggPath(g);
	g.fillStyle = base;
	g.fill();
	g.save();
	g.clip();
	g.fillStyle = band;
	g.beginPath();
	g.moveTo(-11, -5);
	for (let i = 0; i <= 8; i++) g.lineTo(-11 + i * 2.75, (i % 2 ? -7 : -3.8) + Math.sin((i / 8) * Math.PI) * 1.4);
	for (let i = 8; i >= 0; i--) g.lineTo(-11 + i * 2.75, (i % 2 ? -4.2 : -1) + Math.sin((i / 8) * Math.PI) * 1.4);
	g.fill();
	g.strokeStyle = "rgba(255, 255, 255, 0.85)";
	g.lineWidth = 1.1;
	g.beginPath();
	g.moveTo(-11, 1.6);
	g.quadraticCurveTo(0, 4.4, 11, 1.6);
	g.moveTo(-11, 7.4);
	g.quadraticCurveTo(0, 10, 11, 7.4);
	g.stroke();
	g.fillStyle = dots;
	g.beginPath();
	for (const [x, y] of [[-6.8, 5], [-2.4, 6.1], [2.4, 6.1], [6.8, 5], [-2.2, -10.6], [2.6, -10.4], [0.2, -13.4]]) {
		g.moveTo(x + 1.35, y);
		g.arc(x, y, 1.35, 0, TAU);
	}
	g.fill();
	const dusk = g.createLinearGradient(-6, -8, 9, 9);
	dusk.addColorStop(0.45, "rgba(60, 20, 90, 0)");
	dusk.addColorStop(1, "rgba(60, 20, 90, 0.36)");
	g.fillStyle = dusk;
	g.fillRect(-11, -17, 22, 29);
	g.restore();
	g.fillStyle = "rgba(255, 255, 255, 0.62)";
	g.beginPath();
	g.ellipse(-4.3, -8.4, 1.7, 3.3, 0.42, 0, TAU);
	g.fill();
}

/** Pieces of eggshell. */
export class Shards {
	private bits = new Bits({ gravity: 560, drag: 0.7, max: 40 });
	burst(x: number, y: number, colors: readonly string[]): void {
		for (let i = 0; i < 16; i++)
			this.bits.add({
				x: x + between(-5, 5),
				y: y + between(-8, 6),
				vx: between(-130, 130),
				vy: between(-230, -50),
				size: between(1.8, 4.2),
				color: pick(colors),
				turn: between(0, TAU),
				spin: between(-12, 12),
				life: between(0.7, 1.4),
			});
	}
	step(dt: number): void {
		if (this.bits.list.length) this.bits.step(dt);
	}
	draw(g: CanvasRenderingContext2D): void {
		this.bits.draw(g, (c, b) => {
			c.beginPath();
			c.moveTo(-b.size, b.size * 0.4);
			c.quadraticCurveTo(-b.size * 0.4, -b.size, b.size * 0.8, -b.size * 0.5);
			c.lineTo(b.size * 0.3, b.size * 0.1);
			c.lineTo(b.size * 0.6, b.size * 0.6);
			c.fill();
		});
	}
}
