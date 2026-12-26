/** The chick from the egg. It takes the pointer for its mother. */
import { Spring, TAU, between, clamp, moveBody, type Body } from "./kit";
import { Blink, carry, eye, glance, grip, linear, radial, shadow, type Eater, type Rollable, type Toy, type World } from "./spring-world";
import type { Drag, Point } from "./stage";

const CHICK_R = 8;
/** It dozes off when nobody has been around for this long. */
const SLEEPY_AFTER = 24;

export class Chick implements Toy, Rollable, Eater {
	readonly cursor = "grab";
	readonly mass = 0.8;
	readonly body: Body;
	private face = new Spring(1, 1, 150, 14);
	private squash = new Spring(1, 1, 300, 11);
	private wing = new Spring(0, 0, 200, 9);
	private hand: Point | null = null;
	private lonely = 0;
	private next = 0.8;
	private walk = 0;
	private happy = 1.2;
	private cap: string | null;
	private capOff = between(9, 15);
	private blink = new Blink();
	private snore = 0;
	private roll = 0;

	constructor(
		x: number,
		y: number,
		/** Its place in the line behind the pointer. */
		private rank: number,
		cap: string,
		private world: World,
	) {
		this.cap = cap;
		this.body = { x, y, vx: 0, vy: -210, r: CHICK_R * world.size };
	}
	get x(): number {
		return this.body.x;
	}
	get y(): number {
		return this.body.y;
	}
	get loose(): boolean {
		return !this.hand;
	}
	get asleep(): boolean {
		return this.lonely > SLEEPY_AFTER;
	}
	get lively(): boolean {
		return !!this.hand || Math.abs(this.body.vy) > 10 || Math.abs(this.body.vx) > 10;
	}
	hit(p: Point): boolean {
		return Math.hypot(p.x - this.body.x, p.y - this.body.y) < 11 * this.world.size + 1;
	}
	greet(): void {
		this.wing.v += 8;
		this.wake();
	}
	bumped(speed: number): void {
		this.wake();
		this.squash.v -= Math.min(5, speed * 0.014);
		this.wing.v += 6;
	}
	private wake(): void {
		this.lonely = 0;
	}
	press(p: Point): Drag {
		const grab = { x: this.body.x - p.x, y: this.body.y - p.y };
		const follow = (q: Point) => (this.hand = { x: q.x + grab.x, y: q.y + grab.y });
		this.wake();
		this.squash.v -= 7;
		return grip(p, {
			lift: follow,
			move: follow,
			drop: (v) => {
				this.hand = null;
				this.body.vx = v.x;
				this.body.vy = v.y;
			},
			tap: () => {
				this.happy = 1.5;
				this.body.vy = -170;
				this.wing.v += 14;
				this.world.fx.heart(this.x, this.y - 12 * this.world.size);
				this.world.fx.note(this.x + 8 * this.face.target, this.y - 10);
			},
		});
	}
	mouth(): Point | null {
		return { x: this.x + this.face.target * 7 * this.world.size, y: this.y };
	}
	eat(): void {
		this.happy = 2.6;
		this.squash.v -= 7;
		this.body.vy = -120;
		for (let i = 0; i < 3; i++) this.world.fx.heart(this.x + between(-5, 5), this.y - 12);
	}
	resize(wider: number): void {
		const { body, world } = this;
		this.hand = null;
		body.r = CHICK_R * world.size;
		body.x = clamp(body.x * wider, body.r, Math.max(body.r, world.stage.w - body.r));
		body.y = Math.min(body.y, world.ground(body.x) - body.r);
	}

	step(dt: number): void {
		const { body, world } = this;
		for (const s of [this.face, this.squash, this.wing]) s.step(dt);
		this.blink.step(dt);
		this.happy -= dt;
		this.next -= dt;
		if (this.cap && (this.capOff -= dt) < 0) {
			world.fx.petal(this.x, this.y - 9, 3, this.cap, 60);
			this.cap = null;
		}
		if (this.hand) {
			carry(body, { x: this.hand.x, y: Math.min(this.hand.y, world.ground(body.x) - body.r) }, dt);
			this.wing.target = Math.sin(world.stage.t * 34) * 3 + 3;
			this.roll = clamp(body.vx * 0.0015, -0.6, 0.6);
			return;
		}
		const floor = world.ground(body.x);
		const flying = body.y < floor - body.r - 2;
		// Those stubs of wings slow a fall and nothing more.
		const falling = flying && body.vy > 0;
		const hit = moveBody(body, world.stage, dt, { gravity: falling ? 330 : 720, bounce: 0.2, friction: 8, floor });
		this.wing.target = falling && body.vy > 40 ? Math.sin(world.stage.t * 40) * 3 + 3 : 0;
		this.roll *= 0.9;
		if (hit > 90) {
			this.squash.v -= Math.min(8, hit * 0.03);
			world.fx.dirt(body.x, floor, 3, 45);
		}
		if (!flying) this.follow(dt);
	}

	private follow(dt: number): void {
		const { body, world } = this;
		const { pointer: q, t, w } = world.stage;
		const worm = world.wormAt();
		if (q.inside) this.wake();
		else this.lonely += dt;
		if (this.asleep) {
			this.snore -= dt;
			if (this.snore < 0) {
				this.snore = between(1.6, 2.6);
				world.fx.snooze(this.x + 5 * this.face.target, this.y - 10);
			}
			return;
		}
		const lead = q.inside ? q.x : w * (0.5 + 0.3 * Math.sin(t * 0.09 + this.rank));
		const side = body.x < lead ? -1 : 1;
		const goal = clamp(worm ? worm.x : lead + side * (13 + this.rank * 19) * world.size, body.r, Math.max(body.r, w - body.r));
		const gap = goal - body.x;
		const far = Math.abs(gap);
		if (q.inside && far < 30 && Math.abs(q.x - body.x) > 4) this.face.target = Math.sign(q.x - body.x);
		if (far < 5) {
			if (this.next < 0) {
				this.next = between(1.4, 4.5);
				if (Math.random() < 0.5) body.vy = -between(50, 90);
				else this.wing.v += 7;
			}
			return;
		}
		this.face.target = Math.sign(gap);
		const speed = Math.min(q.inside ? 78 : 16, far * 2.6) * world.size;
		body.x += Math.sign(gap) * speed * dt;
		this.walk += speed * dt * 0.42;
		if (far > 70 && this.next < 0) {
			this.next = between(0.4, 1.1);
			body.vy = -95;
			this.wing.v += 9;
		}
	}

	draw(g: CanvasRenderingContext2D): void {
		const { body, world } = this;
		const k = world.size;
		const floor = world.ground(body.x);
		const high = clamp((floor - body.y - body.r) / 90, 0, 1);
		const waddle = Math.sin(this.walk);
		const breath = this.asleep ? Math.sin(world.stage.t * 1.9) * 0.04 : 0;
		shadow(g, body.x, floor + 1, 8.6 * k * (1 - high * 0.5), 0.36 * (1 - high * 0.8));
		g.save();
		g.translate(body.x, body.y + body.r);
		g.scale(this.face.x * k * (2 - this.squash.x - breath), k * (this.squash.x + breath));
		g.rotate(waddle * 0.1 + this.roll);
		this.feet(g, waddle, high > 0.05);
		g.translate(0, -CHICK_R - (this.asleep ? 0 : 1.4) - Math.abs(waddle) * 0.8);
		fluffPath(g);
		g.fillStyle = down(g);
		g.fill();
		g.strokeStyle = "rgba(200, 130, 20, 0.35)";
		g.lineWidth = 0.5;
		g.stroke();
		g.fillStyle = "rgba(255, 252, 214, 0.65)";
		g.beginPath();
		g.ellipse(1.5, 3.6, 4.6, 3, 0, 0, TAU);
		g.fill();
		this.drawFace(g);
		g.save();
		g.translate(-3.2, 0.6);
		g.rotate(clamp(this.wing.x * 0.22, -0.3, 2.1));
		g.fillStyle = wingDown(g);
		g.beginPath();
		g.moveTo(1.6, -1.6);
		g.bezierCurveTo(1.4, 3.4, -3, 4.2, -5.4, 2.4);
		g.quadraticCurveTo(-3.6, -2, 1.6, -1.6);
		g.fill();
		g.restore();
		if (this.cap) this.drawCap(g);
		g.restore();
	}
	private feet(g: CanvasRenderingContext2D, waddle: number, aloft: boolean): void {
		if (this.asleep) return;
		g.strokeStyle = "#ef8a34";
		g.lineWidth = 1.05;
		g.lineCap = g.lineJoin = "round";
		g.beginPath();
		for (const [x, lift] of [
			[-2, Math.max(0, waddle)],
			[2.2, Math.max(0, -waddle)],
		]) {
			const y = aloft ? 1.8 + Math.sin(this.world.stage.t * 22 + x) * 1.1 : 0.4 - lift * 1.6;
			g.moveTo(x, -2.6);
			g.lineTo(x + 0.4, y);
			g.moveTo(x - 1.2, y + 0.5);
			g.lineTo(x + 0.4, y);
			g.lineTo(x + 2.5, y + 0.5);
		}
		g.stroke();
	}
	private drawFace(g: CanvasRenderingContext2D): void {
		const look = glance(this.world.stage, this.x, this.y);
		const lx = look.x * this.face.target;
		const lid = this.asleep || this.happy > 0 ? 1 : this.blink.lid;
		g.save();
		g.translate(2.4 + lx * 0.9, -2 + look.y * 1.1);
		eye(g, -2.4, 0, 1.3, lid, look);
		eye(g, 3, 0, 1.25, lid, look);
		g.fillStyle = "rgba(255, 110, 90, 0.42)";
		g.beginPath();
		g.ellipse(-3.8, 2.3, 1.4, 0.9, 0, 0, TAU);
		g.ellipse(4.1, 2.3, 1.1, 0.8, 0, 0, TAU);
		g.fill();
		const open = this.hand || this.happy > 0 ? 1.1 : 0;
		g.fillStyle = "#e0701f";
		g.beginPath();
		g.moveTo(-1, 1.5);
		g.quadraticCurveTo(0.6, 3.5 + open * 1.6, 2.2, 1.5);
		g.fill();
		g.fillStyle = "#ff9d3c";
		g.beginPath();
		g.moveTo(-1.3, 1.5);
		g.quadraticCurveTo(0.5, -0.9 - open * 0.3, 2.5, 1.5);
		g.quadraticCurveTo(0.6, 2.4 - open * 0.5, -1.3, 1.5);
		g.fill();
		g.restore();
	}
	private drawCap(g: CanvasRenderingContext2D): void {
		g.save();
		g.translate(-0.8, -6.2);
		g.rotate(-0.2 + this.wing.x * 0.012);
		g.scale(0.86, 0.72);
		g.fillStyle = this.cap ?? "#fff";
		g.beginPath();
		g.moveTo(-6, 0.4);
		g.bezierCurveTo(-5.4, -5.4, -2.6, -7.4, 0, -7.4);
		g.bezierCurveTo(2.6, -7.4, 5.4, -5.4, 6, 0.4);
		g.lineTo(4, -1.2);
		g.lineTo(2, 0.8);
		g.lineTo(0, -1.1);
		g.lineTo(-2.2, 0.8);
		g.lineTo(-4.1, -1);
		g.closePath();
		g.fill();
		g.strokeStyle = "rgba(90, 50, 110, 0.4)";
		g.lineWidth = 0.6;
		g.stroke();
		g.fillStyle = "rgba(255, 255, 255, 0.5)";
		g.beginPath();
		g.ellipse(-2.4, -4.6, 0.9, 1.7, 0.6, 0, TAU);
		g.fill();
		g.restore();
	}
}
const down = radial(-2.4, -3.6, 13.5, "#fffbd0", "#ffe05a", "#f0a92a");
const wingDown = linear(0, -2, -3, 4, "#ffd54a", "#e8a128");

/** A ball of down with a tuft on top. */
function fluffPath(g: CanvasRenderingContext2D): void {
	const n = 22;
	g.beginPath();
	for (let i = 0; i <= n; i++) {
		const a = (i / n) * TAU - Math.PI / 2;
		const r = CHICK_R * (1 + 0.035 * Math.sin(i * 2.4));
		const mid = a - TAU / n / 2;
		if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
		else g.quadraticCurveTo(Math.cos(mid) * r * 1.09, Math.sin(mid) * r * 1.09, Math.cos(a) * r, Math.sin(a) * r);
	}
	g.moveTo(-1.6, -7.6);
	g.quadraticCurveTo(-2.6, -10.6, -4.2, -11);
	g.quadraticCurveTo(-1.4, -11.2, -0.2, -9.4);
	g.quadraticCurveTo(0.6, -11.6, 2.4, -12);
	g.quadraticCurveTo(0.8, -10, 1.6, -7.6);
}
