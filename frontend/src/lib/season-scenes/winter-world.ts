/** What everything in the winter scene shares: the snow, loose balls, powder and falling clumps. */
import { between, Bits, clamp, distance, moveBody, Spring, TAU, type Body } from "./kit";
import type { Point, Stage } from "./stage";
import type { Wearer } from "./winter-items";
import { Snow } from "./winter-snow";

export const GRAVITY = 900;
const MAX_CLUMPS = 60;
const MAX_SPLATS = 5;
const MAX_THROW = 1300;

/** Anything a hand can hold: it is pulled towards the held point, and thrown from there. */
export interface Loose extends Body {
	held: Point | null;
}

export interface Ball extends Loose {
	turn: number;
	seed: number;
	squash: Spring;
	/** Rolled along the ground by the hand, rather than carried. */
	rolling: boolean;
	resting: boolean;
	/** The ball it was set on, and the one that was set on it. */
	on: Ball | null;
	top: Ball | null;
	/** Which way it leans on the ball under it. */
	sway: Spring;
	/** Direction of a ball that grew too big to hold, 0 for all others. */
	run: number;
	/** Seconds until a ball aimed at someone arrives, and who threw it. */
	fuse: number;
	by: object | null;
	/** Thrown at the player: it touches nothing until it hits the glass. */
	glass: boolean;
	/** Scenery it was let go in front of, which it must not burst on. */
	spares: object | null;
}

export interface Clump extends Body {
	r: number;
}

export interface Splat extends Point {
	r: number;
	seed: number;
	left: number;
	span: number;
}

export class World {
	k = 1;
	snow: Snow;
	balls: Ball[] = [];
	clumps: Clump[] = [];
	splats: Splat[] = [];
	powder = new Bits({ gravity: 260, drag: 1.6, max: 260 });
	/** Every head there is to put something on. */
	wearers: Wearer[] = [];
	/** The runaway ball, for everyone to be afraid of. */
	peril: Ball | null = null;

	constructor(public stage: Stage) {
		this.k = sizeFor(stage);
		this.snow = new Snow(stage.w, this.k);
	}

	/** Adapts to the stage's new size; returns the factor by which everything drawn changes size. */
	fit(): number {
		const before = this.k;
		this.k = sizeFor(this.stage);
		this.snow.resize(this.stage.w, this.k);
		return this.k / before;
	}

	/** Biggest ball a hand can roll before it takes off on its own. */
	get giant(): number {
		return 28 * this.k;
	}

	floorAt(x: number): number {
		return this.stage.h - this.snow.at(x);
	}

	addBall(x: number, y: number, r: number): Ball {
		const ball: Ball = {
			x,
			y,
			r,
			vx: 0,
			vy: 0,
			held: null,
			turn: Math.random() * TAU,
			seed: Math.floor(Math.random() * 4),
			squash: new Spring(0, 0, 260, 13),
			rolling: false,
			resting: false,
			on: null,
			top: null,
			sway: new Spring(0, 0, 130, 7),
			run: 0,
			fuse: 0,
			by: null,
			glass: false,
			spares: null,
		};
		this.balls.push(ball);
		return ball;
	}

	/** Takes a ball off the stage and out of its stack. */
	removeBall(ball: Ball): void {
		this.unstack(ball);
		this.balls = this.balls.filter((b) => b !== ball);
	}

	unstack(ball: Ball): void {
		if (ball.on) ball.on.top = null;
		if (ball.top) ball.top.on = null;
		ball.on = ball.top = null;
	}

	/** A ball breaks up: powder in the air and most of its snow on the floor below. */
	burst(ball: Ball, vx = 0, vy = 0): void {
		this.removeBall(ball);
		this.puff(ball.x, ball.y, 10 + ball.r * 1.5, 60 + ball.r * 5, vx * 0.25, vy * 0.2 - 30);
		const crumbs = Math.round(clamp(ball.r * 0.45, 2, 8));
		const share = Math.sqrt((ball.r * ball.r * 0.75) / crumbs);
		for (let i = 0; i < crumbs; i++) {
			this.clump(
				ball.x + between(-0.6, 0.6) * ball.r,
				ball.y + between(-0.6, 0.4) * ball.r,
				share,
				vx * 0.15 + between(-60, 60),
				between(-110, -20),
			);
		}
	}

	puff(x: number, y: number, n: number, speed: number, vx = 0, vy = 0): void {
		const color = this.stage.dark ? "#eef4ff" : "#b7cde8";
		for (let i = 0; i < n; i++) {
			const a = Math.random() * TAU;
			const s = speed * between(0.2, 1);
			this.powder.add({
				x,
				y,
				vx: Math.cos(a) * s + vx,
				vy: Math.sin(a) * s + vy,
				size: between(0.6, 2) * Math.sqrt(this.k),
				color,
				life: between(0.4, 1),
			});
		}
	}

	clump(x: number, y: number, r: number, vx = 0, vy = 0): void {
		if (this.clumps.length >= MAX_CLUMPS) this.clumps.shift();
		this.clumps.push({ x, y, r, vx, vy });
	}

	/** A snowball lands on the glass in front of the scene and slides down. */
	splat(x: number, y: number, r: number): void {
		if (this.splats.length >= MAX_SPLATS) this.splats.shift();
		const span = between(1.7, 2.3);
		this.splats.push({ x, y, r, seed: Math.floor(Math.random() * 1000), left: span, span });
		this.puff(x, y, 16, 120);
	}

	/** Throws a small ball so that it passes through target. */
	throwAt(from: Point, target: Point, r: number, by: object, glass: boolean): Ball {
		const time = clamp(distance(from, target) / 430, 0.34, 0.85);
		const ball = this.addBall(from.x, from.y, r);
		ball.vx = (target.x - from.x) / time;
		ball.vy = (target.y - from.y) / time - 0.5 * GRAVITY * time;
		ball.fuse = time;
		ball.by = by;
		ball.glass = glass;
		return ball;
	}

	step(dt: number): void {
		this.snow.step(dt);
		this.powder.step(dt);
		for (const c of this.clumps) moveBody(c, this.stage, dt, { gravity: 520, bounce: 0, floor: this.floorAt(c.x) + c.r });
		const landed = this.clumps.filter((c) => c.vy === 0);
		if (landed.length) {
			this.clumps = this.clumps.filter((c) => c.vy !== 0);
			for (const c of landed) {
				this.snow.add(c.x, c.r * c.r * 2.6, c.r * 1.6 + 2);
				this.puff(c.x, c.y, 3, 34, 0, -18);
			}
		}
		for (const s of this.splats) {
			s.left -= dt;
			s.y += (6 + 26 * (1 - s.left / s.span)) * dt;
			if (Math.random() < dt * 5) this.puff(s.x + between(-0.6, 0.6) * s.r, s.y + s.r * 0.7, 1, 6);
		}
		if (this.splats.some((s) => s.left <= 0)) this.splats = this.splats.filter((s) => s.left > 0);
	}
}

/** How big everything is drawn: full size on the start panel, small in the sidebar. */
function sizeFor(stage: Stage): number {
	return stage.calm ? clamp(stage.w / 320, 0.46, 0.6) : clamp(stage.w / 420, 0.5, 1);
}

/** Moves a held body towards the hand, heavier ones slower. */
export function carry(b: Loose, dt: number, grip = 24): void {
	if (!b.held) return;
	b.vx = (b.held.x - b.x) * grip;
	b.vy = (b.held.y - b.y) * grip;
	b.x += b.vx * dt;
	b.y += b.vy * dt;
}

export function release(b: Loose, v: Point): void {
	b.held = null;
	const fast = Math.hypot(v.x, v.y);
	const k = fast > MAX_THROW ? MAX_THROW / fast : 1;
	b.vx = v.x * k;
	b.vy = v.y * k;
}
