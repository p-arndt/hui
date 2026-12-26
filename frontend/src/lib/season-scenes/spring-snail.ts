/** The snail: it crawls, hides when touched, and its shell rolls like a ball. */
import { Spring, TAU, between, clamp, moveBody, type Body } from "./kit";
import { Blink, carry, glance, grip, linear, radial, shadow, type Rollable, type Toy, type World } from "./spring-world";
import type { Drag, Point } from "./stage";

const SHELL_R = 9;
const HIDES_S = 2.4;

export class Snail implements Toy, Rollable {
	readonly cursor = "grab";
	readonly mass = 1;
	readonly body: Body;
	/** 1 all the way out, 0 inside the shell. */
	private out = new Spring(0, 0, 60, 9);
	private squash = new Spring(1, 1, 300, 11);
	private dir = new Spring(1, 1, 60, 12);
	private angle = 0;
	private hidden = 1.1;
	private hand: Point | null = null;
	private rolling = false;
	private stride = 0;
	private blink = new Blink();
	private stalk = new Spring(0, 0, 50, 5);

	constructor(
		x: number,
		private world: World,
	) {
		const r = SHELL_R * world.size;
		this.body = { x, y: world.ground(x) - r, vx: 0, vy: 0, r };
	}
	get loose(): boolean {
		return !this.hand;
	}
	get lively(): boolean {
		return !!this.hand || this.rolling;
	}
	get sheltered(): boolean {
		return this.out.x < 0.25;
	}
	hit(p: Point): boolean {
		const k = this.world.size;
		const dx = (p.x - this.body.x) * this.dir.target;
		return dx > -11 * k && dx < (11 + 9 * clamp(this.out.x, 0, 1)) * k && Math.abs(p.y - this.body.y) < 12 * k;
	}
	/** The horns draw back before anything has touched it. */
	greet(): void {
		this.stalk.v -= 8;
	}
	bumped(speed: number): void {
		this.hide();
		this.squash.v -= Math.min(6, speed * 0.015);
	}
	private hide(): void {
		this.hidden = HIDES_S + between(0, 1);
	}
	press(p: Point): Drag {
		const grab = { x: this.body.x - p.x, y: this.body.y - p.y };
		const follow = (q: Point) => (this.hand = { x: q.x + grab.x, y: q.y + grab.y });
		this.hide();
		this.squash.v -= 5;
		return grip(p, {
			lift: follow,
			move: follow,
			drop: (v) => {
				this.hand = null;
				this.rolling = true;
				this.body.vx = v.x;
				this.body.vy = v.y;
			},
			tap: () => {
				this.body.vy = -70;
			},
		});
	}
	resize(wider: number): void {
		this.hand = null;
		const { body, world } = this;
		body.r = SHELL_R * world.size;
		body.x = clamp(body.x * wider, body.r, Math.max(body.r, world.stage.w - body.r));
		body.y = Math.min(body.y, world.ground(body.x) - body.r);
	}

	step(dt: number): void {
		const { body, world } = this;
		this.squash.step(dt);
		this.dir.step(dt);
		this.stalk.step(dt);
		this.blink.step(dt);
		if (this.hand) {
			this.hide();
			carry(body, { x: this.hand.x, y: Math.min(this.hand.y, world.ground(body.x) - body.r) }, dt);
			this.angle += body.vx * 0.0006;
		} else {
			const hit = moveBody(body, world.stage, dt, { gravity: 820, bounce: 0.45, friction: this.rolling ? 0.9 : 5, floor: world.ground(body.x) });
			if (hit > 80) {
				this.squash.v -= Math.min(8, hit * 0.02);
				world.fx.dirt(body.x, body.y + body.r, 4, 60);
				if (hit > 240) world.startle(body, 60);
			}
			if (Math.abs(body.vx) > 30) this.rolling = true;
			if (this.rolling) this.roll(dt);
			else this.crawl(dt);
		}
		this.out.target = this.hidden > 0 ? 0 : 1;
		this.out.step(dt);
	}

	private roll(dt: number): void {
		const { body, world } = this;
		this.hide();
		this.angle += (body.vx / body.r) * dt;
		// The ground is not even: a slow shell runs downhill.
		const slope = world.ground(body.x + 4) - world.ground(body.x - 4);
		body.vx += slope * 34 * dt;
		world.brush(body.x, body.y, 16, body.vx * 0.006);
		if (Math.abs(body.vx) > 9 || Math.abs(body.vy) > 5) return;
		this.rolling = false;
		this.angle -= Math.round(this.angle / TAU) * TAU;
	}
	private crawl(dt: number): void {
		const { body, world } = this;
		this.angle += (0 - this.angle) * Math.min(1, dt * 5);
		this.hidden -= dt;
		if (this.out.x < 0.85) return;
		this.stride += dt * 2.4;
		// The foot pulls in waves: it goes and rests and goes.
		body.x += this.dir.target * Math.max(0, Math.sin(this.stride)) * 4.2 * world.size * dt;
		const edge = 26 * world.size;
		if (body.x < edge) this.dir.target = 1;
		else if (body.x > world.stage.w - edge) this.dir.target = -1;
	}

	draw(g: CanvasRenderingContext2D): void {
		const { body, world, stride } = this;
		const k = world.size;
		const out = clamp(this.out.x, 0, 1.15);
		const floor = world.ground(body.x);
		const high = clamp((floor - body.y - body.r) / 90, 0, 1);
		shadow(g, body.x + 3 * out * this.dir.x * k, floor + 1, (11 + 5 * out) * k * (1 - high * 0.4), 0.36 * (1 - high * 0.8));
		g.save();
		g.translate(body.x, body.y + body.r);
		g.scale(this.dir.x * k * (2 - this.squash.x), k * this.squash.x);
		if (out > 0.04) this.drawBody(g, out, stride);
		g.translate(0, -SHELL_R - 1.2 * out);
		g.rotate(this.angle * Math.sign(this.dir.x || 1) - 0.12 * out + Math.sin(stride) * 0.025 * out);
		paintShell(g);
		g.restore();
	}

	private drawBody(g: CanvasRenderingContext2D, out: number, stride: number): void {
		const reach = 6 + 9 * out + Math.sin(stride) * 0.9 * out;
		const look = glance(this.world.stage, this.body.x, this.body.y - 10);
		g.fillStyle = skin(g);
		g.beginPath();
		g.moveTo(-6 - 7 * out, 0.6);
		g.quadraticCurveTo(-6, -4 * out, 2, -4);
		g.quadraticCurveTo(reach - 4, -5, reach - 3.4, -9 * out - 2);
		g.bezierCurveTo(reach - 3, -14.6 * out, reach + 4, -14 * out, reach + 3.9, -9 * out);
		g.bezierCurveTo(reach + 3.8, -5, reach + 2, 0.6, reach - 2, 0.6);
		g.fill();
		g.fillStyle = "rgba(120, 80, 60, 0.22)";
		g.beginPath();
		g.moveTo(-6 - 7 * out, 0.6);
		g.quadraticCurveTo(2, -1.8, reach + 1.6, -1.6);
		g.quadraticCurveTo(reach + 0.6, 0.6, reach - 2, 0.6);
		g.fill();
		const drawn = clamp(this.stalk.x * 0.3, -0.6, 0.15);
		const face = this.dir.target;
		for (const [x, long] of [
			[reach - 1.2, 7.4],
			[reach + 2, 6.2],
		]) {
			const top = -12 * out;
			const ex = x + 1.3 + look.x * face * 2.6;
			const ey = top - long * out * (1 + drawn) + look.y * 1.8;
			g.strokeStyle = "#f0c9a0";
			g.lineWidth = 1.5;
			g.lineCap = "round";
			g.beginPath();
			g.moveTo(x, top + 1.5);
			g.quadraticCurveTo(x, ey + 3, ex, ey);
			g.stroke();
			g.fillStyle = "#fffaf0";
			g.beginPath();
			g.arc(ex, ey, 1.9, 0, TAU);
			g.fill();
			g.strokeStyle = "rgba(110, 70, 50, 0.35)";
			g.lineWidth = 0.3;
			g.stroke();
			g.fillStyle = "#2c2028";
			g.beginPath();
			g.ellipse(ex + 0.5 + look.x * face * 0.6, ey + look.y * 0.6, 0.95, this.blink.lid ? 0.2 : 1.05, 0, 0, TAU);
			g.fill();
		}
		g.strokeStyle = "#8a5444";
		g.lineWidth = 0.65;
		g.beginPath();
		g.arc(reach + 1.4, -9 * out, 1.5, 0.15 * Math.PI, 0.8 * Math.PI);
		g.stroke();
		g.fillStyle = "rgba(255, 120, 110, 0.42)";
		g.beginPath();
		g.ellipse(reach - 1.5, -7.6 * out, 1.25, 0.85, 0, 0, TAU);
		g.fill();
	}
}

const skin = linear(0, -14, 0, 1, "#ffe3bd", "#efc296", "#d69e78");
const shellFill = radial(-3, -4, 14, "#ffc7a8", "#e98b78", "#a9486a");

function paintShell(g: CanvasRenderingContext2D): void {
	const r = SHELL_R;
	g.fillStyle = shellFill(g);
	g.beginPath();
	g.arc(0, 0, r, 0, TAU);
	g.fill();
	for (const [color, width, off] of [
		["rgba(110, 30, 70, 0.55)", 1.5, 0],
		["rgba(255, 222, 200, 0.55)", 0.7, -0.75],
	] as const) {
		g.strokeStyle = color;
		g.lineWidth = width;
		g.lineCap = "round";
		g.beginPath();
		for (let a = 0.4; a < 13.6; a += 0.35) {
			const d = 0.35 + a * 0.6;
			g.lineTo(Math.cos(a) * d + off * 0.6, Math.sin(a) * d + off);
		}
		g.stroke();
	}
	g.strokeStyle = "rgba(110, 30, 70, 0.25)";
	g.lineWidth = 0.7;
	g.beginPath();
	for (let i = 0; i < 11; i++) {
		const a = (i / 11) * TAU;
		g.moveTo(Math.cos(a) * 6.3, Math.sin(a) * 6.3);
		g.quadraticCurveTo(Math.cos(a + 0.1) * 7.6, Math.sin(a + 0.1) * 7.6, Math.cos(a + 0.05) * 8.9, Math.sin(a + 0.05) * 8.9);
	}
	g.stroke();
	g.fillStyle = "rgba(255, 255, 255, 0.45)";
	g.beginPath();
	g.ellipse(-3.8, -5.2, 2.5, 1.2, -0.7, 0, TAU);
	g.fill();
}
