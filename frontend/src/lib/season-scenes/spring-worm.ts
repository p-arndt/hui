/** The worm. It peeks out of the ground and can be pulled up, carried around and fed to somebody. */
import { Spring, TAU, between, clamp, distance, lerp, type Body } from "./kit";
import { carry, eye, type Toy, type World } from "./spring-world";
import type { Drag, Point } from "./stage";

const WORM_LONG = 17;
/** Pulled this far, the worm comes out of the ground. */
const WORM_GIVES = 34;

export class Worm implements Toy {
	readonly cursor = "grab";
	mode: "under" | "peek" | "held" | "loose" = "under";
	/** Its hole while it peeks out, its middle once it is out. */
	private body: Body = { x: 0, y: 0, vx: 0, vy: 0, r: 3 };
	private out = new Spring(0, 0, 70, 8);
	private timer = between(5, 10);
	/** Who has hold of its head. */
	private tug: Point | null = null;

	constructor(private world: World) {}

	get peeking(): boolean {
		return this.mode === "peek";
	}
	get x(): number {
		return this.body.x;
	}
	/** Lying or dangling in the open, there for the taking. */
	get free(): Point | null {
		return this.mode === "held" || this.mode === "loose" ? this.body : null;
	}
	hit(p: Point): boolean {
		if (this.mode === "under") return false;
		const lift = this.mode === "peek" ? 5 * this.world.size : 0;
		return Math.abs(p.x - this.body.x) < 7 && Math.abs(p.y - this.body.y + lift) < 9;
	}
	peekAt(x: number, seconds: number): void {
		this.mode = "peek";
		this.body.x = clamp(x, 10, Math.max(10, this.world.stage.w - 10));
		this.body.y = this.world.ground(this.body.x);
		this.out.target = 1;
		this.timer = seconds;
		this.world.fx.dirt(this.body.x, this.body.y, 4, 45);
	}
	vanish(pause: number): void {
		this.mode = "under";
		this.tug = null;
		this.out.x = this.out.target = this.out.v = 0;
		this.timer = pause;
	}
	/** The bird pulls at its head. */
	pullTo(p: Point | null): void {
		this.tug = p;
	}
	press(p: Point): Drag {
		const wasOut = this.mode !== "peek";
		if (wasOut) this.mode = "held";
		this.tug = { x: p.x, y: p.y };
		return {
			move: (q) => {
				this.tug = { x: q.x, y: q.y };
				if (this.mode === "peek" && Math.hypot(q.x - this.body.x, q.y - this.body.y) > WORM_GIVES) {
					this.mode = "held";
					this.world.fx.dirt(this.body.x, this.body.y, 9, 100);
				}
			},
			end: (_, v) => {
				this.tug = null;
				if (this.mode !== "held") return;
				this.mode = "loose";
				this.timer = 3.2;
				this.body.vx = clamp(v.x, -400, 400);
				this.body.vy = clamp(v.y, -400, 400);
			},
		};
	}
	resize(): void {
		this.vanish(8);
	}

	step(dt: number): void {
		const { world, body } = this;
		this.timer -= dt;
		this.out.step(dt);
		if (this.mode === "under") {
			if (this.timer < 0) this.peekAt(between(0.1, 0.9) * world.stage.w, between(8, 13));
		} else if (this.mode === "peek") {
			if (this.timer < 0) this.out.target = 0;
			if (this.timer < -0.7 && !this.tug) this.vanish(between(14, 34));
		} else if (this.mode === "held") {
			if (this.tug) carry(body, this.tug, dt);
			this.feed();
		} else {
			body.vy += 600 * dt;
			body.x = clamp(body.x + body.vx * dt, 4, Math.max(4, world.stage.w - 4));
			body.y += body.vy * dt;
			const floor = world.ground(body.x) - 1;
			if (body.y > floor) {
				body.y = floor;
				body.vy = body.vy > 80 ? -body.vy * 0.3 : 0;
				body.vx *= 0.9;
			}
			this.feed();
			if (this.timer < 0) {
				world.fx.dirt(body.x, floor, 6, 60);
				this.vanish(between(14, 30));
			}
		}
	}
	private feed(): void {
		for (const one of this.world.eaters) {
			const mouth = one.mouth();
			if (!mouth || distance(mouth, this.body) > 13) continue;
			one.eat();
			return this.vanish(between(12, 26));
		}
	}

	draw(g: CanvasRenderingContext2D): void {
		if (this.mode === "under") return;
		const { stage, size: k } = this.world;
		const { body } = this;
		const t = stage.t;
		const points: Point[] = [];
		if (this.mode === "peek") {
			const long = 11 * k * clamp(this.out.x, 0, 1.3);
			const root = { x: body.x, y: body.y + 3 };
			const top = this.tug ? { x: this.tug.x, y: Math.min(this.tug.y, root.y - 4) } : { x: body.x + Math.sin(t * 2.2) * 3 * k, y: root.y - long };
			for (let i = 0; i <= 5; i++) {
				const u = i / 5;
				const slack = this.tug ? 0 : Math.sin(u * Math.PI) * Math.sin(t * 1.7) * 2.4;
				points.push({ x: lerp(root.x, top.x, u) + slack, y: lerp(root.y, top.y, u) });
			}
			g.fillStyle = "rgba(45, 28, 20, 0.7)";
			g.beginPath();
			g.ellipse(body.x, body.y + 2, 4 * k, 1.5 * k, 0, 0, TAU);
			g.fill();
		} else {
			const hangs = this.mode === "held";
			for (let i = 0; i <= 6; i++) {
				const u = i / 6;
				const wave = Math.sin(t * 13 - i * 1.1) * 2.6 * k;
				points.push(
					hangs
						? { x: body.x + wave * (1 - u) - body.vx * 0.02 * (1 - u), y: body.y + (1 - u) * WORM_LONG * 0.9 * k }
						: { x: body.x + (u - 0.5) * WORM_LONG * k, y: body.y - Math.abs(wave) },
				);
			}
		}
		this.paint(g, points, k);
	}
	private paint(g: CanvasRenderingContext2D, points: Point[], k: number): void {
		const head = points[points.length - 1];
		const thin = this.tug && this.mode === "peek" ? 0.75 : 1;
		const trace = (off: number) => {
			g.beginPath();
			g.moveTo(points[0].x + off, points[0].y + off);
			for (let i = 1; i < points.length - 1; i++)
				g.quadraticCurveTo(points[i].x + off, points[i].y + off, (points[i].x + points[i + 1].x) / 2 + off, (points[i].y + points[i + 1].y) / 2 + off);
			g.lineTo(head.x + off, head.y + off);
			g.stroke();
		};
		g.lineCap = g.lineJoin = "round";
		g.strokeStyle = "#c9617a";
		g.lineWidth = 4.4 * k * thin;
		trace(0);
		g.strokeStyle = "#f59aa6";
		g.lineWidth = 2.6 * k * thin;
		trace(-0.4 * k);
		g.fillStyle = "#f59aa6";
		g.beginPath();
		g.arc(head.x, head.y, 2.7 * k, 0, TAU);
		g.fill();
		const worried = !!this.tug || this.mode !== "peek";
		eye(g, head.x - 1.1 * k, head.y - 0.5 * k, 0.75 * k, 0, { x: 0, y: 0 });
		eye(g, head.x + 1.2 * k, head.y - 0.5 * k, 0.75 * k, 0, { x: 0, y: 0 });
		g.strokeStyle = "#8a3048";
		g.lineWidth = 0.45 * k;
		g.beginPath();
		if (worried) g.ellipse(head.x, head.y + 1.1 * k, 0.5 * k, 0.65 * k, 0, 0, TAU);
		else g.arc(head.x, head.y + 0.4 * k, 0.8 * k, 0.15 * Math.PI, 0.85 * Math.PI);
		g.stroke();
	}
}
