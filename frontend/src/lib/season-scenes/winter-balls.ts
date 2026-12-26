/** The core toy: snowballs that grow as they roll, fly, burst, stack up and, too big, run away. */
import { between, clamp, distance, lerp, moveBody } from "./kit";
import type { Drag, Point } from "./stage";
import type { Cabin } from "./winter-cabin";
import type { Penguin } from "./winter-critters";
import type { Item } from "./winter-items";
import type { Pine } from "./winter-pines";
import type { Snowman } from "./winter-snowman";
import { carry, release, type Ball, type World } from "./winter-world";

const MOST = { calm: 7, wide: 14 };
/** Speed from which a ball hurts what it hits, and from which it breaks on the ground. */
const HURTS = 190;
const BREAKS = 460;
/** How deep a ball lies in the snow, in radii. */
const SUNK = 0.14;
/** Seconds the third ball wobbles on top before they come alive. */
const SUSPENSE = 0.32;
const TREMBLE = 0.75;

/** Everything a ball can run into, and what happens once three of them make a snowman. */
export interface Cast {
	men: Snowman[];
	pines: Pine[];
	cabin: Cabin | null;
	penguin: Penguin;
	items: () => Item[];
	/** A tree was shaken from outside. */
	rustle: (pine: Pine) => void;
	alive: (x: number, radii: [number, number, number]) => void;
}

export class Balls {
	private birth: { stack: [Ball, Ball, Ball]; left: number } | null = null;

	constructor(
		private world: World,
		private cast: Cast,
	) {}

	private get most(): number {
		return this.world.stage.calm ? MOST.calm : MOST.wide;
	}

	get moving(): boolean {
		return !!this.birth || this.world.balls.some((b) => !b.resting || !!b.held);
	}

	/** Under p, the one in front first. */
	at(p: Point): Ball | undefined {
		return this.world.balls.findLast((b) => !b.run && distance(p, b) < b.r + 2);
	}

	/** A press on the snow: a ball forms under the hand and follows it. */
	scoop(p: Point): Drag {
		const { world } = this;
		const { k } = world;
		if (world.balls.length >= this.most) this.melt();
		const r = 4.2 * k;
		const ball = world.addBall(p.x, world.floorAt(p.x) - r * 0.5, r);
		world.snow.carve(p.x, 5 * k, 3 * k);
		world.puff(p.x, ball.y, 8, 55, 0, -45);
		ball.squash.v = -7;
		return this.hold(ball, p, true);
	}

	/** The oldest ball nobody built anything with sinks back into the snow. */
	private melt(): void {
		const { world } = this;
		const old = world.balls.find((b) => b.resting && !b.on && !b.top) ?? world.balls.find((b) => !b.held && !b.run);
		if (!old) return;
		world.snow.add(old.x, old.r * old.r * 1.5, old.r * 1.6);
		world.puff(old.x, old.y, 10, 45);
		world.removeBall(old);
	}

	hold(ball: Ball, p: Point, fresh = false): Drag {
		const { world } = this;
		const from = { ...p };
		const grip = fresh ? { x: 0, y: 0 } : { x: ball.x - p.x, y: ball.y - p.y };
		let moved = false;
		ball.squash.v -= 3;
		return {
			move: (q) => {
				if (ball.run || !world.balls.includes(ball)) return;
				if (!moved && distance(q, from) < 2.5) return;
				if (!moved) {
					moved = true;
					this.pickUp(ball);
				}
				grip.x *= 0.9;
				grip.y *= 0.9;
				ball.held = { x: q.x + grip.x, y: q.y + grip.y };
			},
			end: (_, v) => {
				if (ball.run || !world.balls.includes(ball)) return;
				if (!moved) return this.nudge(ball);
				release(ball, v);
				ball.rolling = false;
				ball.resting = false;
				ball.spares = this.behind(ball);
				if (Math.hypot(v.x, v.y) < 420) this.settleOn(ball);
			},
		};
	}

	private pickUp(ball: Ball): void {
		if (ball.top) this.topple(ball.top, between(-40, 40));
		if (this.birth?.stack.includes(ball)) this.birth = null;
		if (ball.on) {
			ball.on.top = null;
			ball.on = null;
		} else ball.rolling = true;
		ball.resting = false;
	}

	/** A click: it hops. */
	private nudge(ball: Ball): void {
		ball.squash.v = 5;
		if (ball.on || ball.top) {
			ball.sway.v += between(4, 7) * (Math.random() < 0.5 ? -1 : 1);
			return;
		}
		ball.resting = false;
		ball.vy = -between(170, 230);
		ball.vx = between(-34, 34);
		this.world.puff(ball.x, ball.y + ball.r, 6, 45);
	}

	private behind(p: Point): object | null {
		const { cabin, pines } = this.cast;
		return pines.find((t) => t.contains(p, this.world)) ?? (cabin?.part(p, this.world) ? cabin : null);
	}

	private topple(ball: Ball, vx: number): void {
		if (ball.top) this.topple(ball.top, vx * 1.5);
		if (ball.on) ball.on.top = null;
		ball.on = null;
		ball.resting = false;
		ball.vx = vx;
		ball.vy = -60;
	}

	// ---- stacking ----

	/** The ball this one could be set on from here. */
	private bed(ball: Ball, reach: number): Ball | undefined {
		return this.world.balls.find(
			(b) =>
				b !== ball &&
				!b.top &&
				!b.held &&
				!b.run &&
				!b.on?.on &&
				(b.resting || !!b.on) &&
				ball.r <= b.r * 1.3 &&
				Math.abs(ball.x - b.x) < b.r * reach &&
				ball.y < b.y &&
				ball.y > b.y - (b.r + ball.r) * 1.55,
		);
	}

	private settleOn(ball: Ball): boolean {
		const bed = ball.top ? undefined : this.bed(ball, 0.95);
		if (!bed) return false;
		ball.on = bed;
		bed.top = ball;
		ball.vx = ball.vy = 0;
		ball.fuse = 0;
		ball.resting = true;
		ball.sway.x = clamp((ball.x - bed.x) / (bed.r + ball.r), -0.6, 0.6);
		ball.squash.v += 4;
		bed.squash.v += 4;
		this.world.puff(ball.x, ball.y + ball.r, 7, 50);
		if (bed.on) this.birth = { stack: [bed.on, bed, ball], left: SUSPENSE };
		return true;
	}

	private quicken(dt: number): void {
		const { birth, world } = this;
		if (!birth) return;
		birth.left -= dt;
		if (birth.left > 0) return;
		this.birth = null;
		const [base, torso, head] = birth.stack;
		if (birth.stack.some((b) => !world.balls.includes(b))) return;
		for (const b of birth.stack) {
			world.puff(b.x, b.y, 14, 60 + b.r * 6);
			world.removeBall(b);
		}
		this.cast.alive(base.x, [base.r, torso.r, head.r]);
	}

	// ---- moving ----

	step(dt: number): void {
		this.quicken(dt);
		// Snowmen throw balls too, so the hand's own limit is not enough.
		if (this.world.balls.length > this.most + 4) this.melt();
		for (const ball of [...this.world.balls]) {
			if (!this.world.balls.includes(ball)) continue;
			ball.squash.step(dt);
			ball.squash.x = clamp(ball.squash.x, -0.35, 0.35);
			if (ball.on) this.perch(ball, ball.on, dt);
			else if (ball.run) this.runAway(ball, dt);
			else if (ball.held) this.follow(ball, dt);
			else this.free(ball, dt);
		}
	}

	private perch(ball: Ball, on: Ball, dt: number): void {
		ball.sway.step(dt);
		const d = (on.r + ball.r) * 0.8;
		ball.x = on.x + Math.sin(ball.sway.x) * d;
		ball.y = on.y - Math.cos(ball.sway.x) * d;
	}

	private follow(ball: Ball, dt: number): void {
		const { world } = this;
		const hand = ball.held!;
		const floor = world.floorAt(hand.x);
		const high = floor - ball.r * 2 - 9 * world.k;
		if (ball.rolling && hand.y < high) {
			ball.rolling = false;
			world.puff(ball.x, ball.y + ball.r, 7, 40, 0, -20);
		} else if (!ball.rolling && hand.y > floor - ball.r * 1.15) ball.rolling = true;
		if (!ball.rolling) {
			const bed = this.bed(ball, 0.9);
			// Close to another ball it is drawn onto it, so that stacking takes no precision.
			const held = bed ? { x: lerp(hand.x, bed.x, 0.6), y: lerp(hand.y, bed.y - (bed.r + ball.r) * 0.85, 0.6) } : hand;
			ball.held = held;
			carry(ball, dt, 24 - 10 * (ball.r / world.giant));
			ball.held = hand;
			ball.turn += ball.vx * 0.0012 * dt;
			if (Math.random() < dt * Math.abs(ball.vx) * 0.02) world.puff(ball.x, ball.y + ball.r * 0.8, 1, 14);
			return;
		}
		const top = 950 - 420 * (ball.r / world.giant);
		ball.vx = clamp((hand.x - ball.x) * 15, -top, top);
		this.roll(ball, dt);
		this.jostle(ball, Math.min(300, Math.abs(ball.vx)));
		this.shove(ball);
		if (ball.r >= world.giant) this.breakLoose(ball);
	}

	/** Nobody stands inside a ball: a rolled one pushes him along, a resting one gives way. */
	private shove(ball: Ball): void {
		const { w } = this.world.stage;
		for (const man of this.cast.men) {
			if (!man.whole || man.held || man.age < 1.5) continue;
			const lack = (ball.r + man.reach) * 0.86 - Math.abs(ball.x - man.x);
			if (lack <= 0 || ball.y < man.y - man.reach * 2) continue;
			const way = Math.sign(man.x - ball.x) || 1;
			const room = way > 0 ? w - man.reach - man.x : man.x - man.reach;
			const give = ball.held ? clamp(room, 0, lack) : 0;
			if (give > 0.4) man.pushed(way * give);
			ball.x -= way * Math.min(lack - give, ball.held ? lack : 1.2);
		}
	}

	/** One step along the ground: it turns, takes up snow and leaves a track. */
	private roll(ball: Ball, dt: number): void {
		const { world } = this;
		const { w } = world.stage;
		const from = ball.x;
		ball.x = clamp(ball.x + ball.vx * dt, Math.min(ball.r, w / 2), Math.max(w - ball.r, w / 2));
		const dx = ball.x - from;
		ball.turn += dx / ball.r;
		ball.vy = 0;
		ball.y = lerp(ball.y, world.floorAt(ball.x) - ball.r * (1 - SUNK), Math.min(1, dt * 26));
		this.gather(ball, Math.abs(dx));
		if (Math.random() < Math.abs(dx) * 0.12) world.puff(ball.x - Math.sign(dx) * ball.r * 0.7, ball.y + ball.r * 0.7, 1, 30, -ball.vx * 0.12, -36);
	}

	private gather(ball: Ball, way: number): void {
		if (way < 0.02 || ball.r >= this.world.giant) return;
		const { snow, k } = this.world;
		const carved = snow.carve(ball.x, ball.r * 0.55 + 2, Math.min(4 * k, way * 0.32));
		// Even a scraped-out track still gives a little, so that a patient player gets to the giant.
		const taken = Math.max(carved, way * 5 * k);
		ball.r = Math.min(this.world.giant, Math.sqrt(ball.r * ball.r + (taken * 1.05) / Math.PI));
	}

	private free(ball: Ball, dt: number): void {
		const { world } = this;
		if (ball.resting) {
			if (!ball.top) this.shove(ball);
			ball.y = lerp(ball.y, world.floorAt(ball.x) - ball.r * (1 - SUNK), Math.min(1, dt * 9));
			return;
		}
		if (ball.glass) return this.towardsGlass(ball, dt);
		const speed = Math.hypot(ball.vx, ball.vy);
		const { vx, vy } = ball;
		const floor = world.floorAt(ball.x) + ball.r * SUNK;
		const airborne = ball.y < floor - ball.r - 1.5;
		const { w } = world.stage;
		if (speed > 380 && (ball.x + vx * dt < ball.r || ball.x + vx * dt > w - ball.r)) return world.burst(ball, -vx, vy);
		const from = ball.x;
		const hit = moveBody(ball, world.stage, dt, { bounce: 0.26, friction: 2.1, floor });
		ball.turn += airborne ? ball.vx * 0.012 * dt * 4 : (ball.x - from) / ball.r;
		if (hit > 70) {
			if (speed > BREAKS && ball.r < world.giant * 0.62) return world.burst(ball, vx, -vy * 0.2);
			ball.squash.v += Math.min(6, hit * 0.012);
			world.puff(ball.x, ball.y + ball.r, 5 + ball.r * 0.4, 50, 0, -25);
			world.snow.carve(ball.x, ball.r * 0.6, hit * 0.006 * world.k);
		}
		if (airborne && vy > 0 && speed < 520 && this.settleOn(ball)) return;
		if (!airborne) this.gather(ball, Math.abs(ball.x - from) * 0.6);
		if (this.strikes(ball, vx, vy, speed, airborne)) return;
		if (!airborne && Math.abs(ball.vx) < 7 && Math.abs(ball.vy) < 20) {
			ball.vx = ball.vy = 0;
			ball.resting = true;
			ball.spares = null;
			ball.by = null;
		}
	}

	private towardsGlass(ball: Ball, dt: number): void {
		const { world } = this;
		const { pointer } = world.stage;
		moveBody(ball, { w: Infinity, h: Infinity }, dt);
		ball.turn += dt * 9;
		ball.fuse -= dt;
		// It comes closer to the eye as it flies.
		ball.r *= 1 + dt * 0.7;
		if (ball.fuse > 0) return;
		ball.glass = false;
		if (!pointer.inside || distance(ball, pointer) > 60 * world.k) return;
		world.removeBall(ball);
		world.splat(ball.x, Math.min(ball.y, world.stage.h - 20 * world.k), ball.r * 1.5);
	}

	// ---- running into things ----

	/** Returns whether the ball is gone. */
	private strikes(ball: Ball, vx: number, vy: number, speed: number, airborne: boolean): boolean {
		const { world, cast } = this;
		if (speed < HURTS) return this.jostle(ball, speed);
		for (const man of cast.men) {
			if (man === ball.by || man.held) continue;
			const { hat } = man.dress;
			const hatted = hat && Math.abs(ball.x - hat.x) < hat.size * 0.8 + ball.r * 0.6 && ball.y < hat.y && ball.y > hat.y - hat.size * 1.2 - ball.r * 0.6;
			const part = hatted ? man.head : man.parts.findLast((p) => distance(p, ball) < p.r + ball.r * 0.6);
			if (!part) continue;
			const from = ball.by ? (ball.by as Snowman).head : world.stage.pointer;
			if (!man.whole) man.head.vx += vx * 0.4;
			else if (ball.r > man.reach * 0.72 && speed > 260) man.shatter(world, vx);
			else man.hit(world, vx, vy, part === man.head ? "head" : "body", from, ball.by as Snowman | null, !ball.by || Math.random() < 0.6);
			world.burst(ball, vx * 0.4, vy);
			return true;
		}
		if (cast.penguin.contains(ball) && !cast.penguin.held) {
			cast.penguin.hit(vx);
			world.burst(ball, vx * 0.3, vy);
			return true;
		}
		if (this.jostle(ball, speed)) return true;
		if (!airborne || speed < 240 || ball.by) return false;
		const pine = cast.pines.find((t) => t !== ball.spares && t.contains(ball, world));
		if (pine) {
			pine.bend.v += clamp(vx * 0.006, -5, 5);
			cast.rustle(pine);
			world.burst(ball, vx * 0.2, vy * 0.3);
			return true;
		}
		const { cabin } = cast;
		if (cabin && cabin !== ball.spares && cabin.part(ball, world)) {
			cabin.hit(ball, ball.r, world);
			world.burst(ball, -vx * 0.2, 0);
			return true;
		}
		return false;
	}

	/** Balls push each other; hard enough, the smaller one breaks. */
	private jostle(ball: Ball, speed: number): boolean {
		for (const other of this.world.balls) {
			if (other === ball || other.held || other.run || other.glass || other === ball.top) continue;
			const d = distance(ball, other);
			const gap = ball.r + other.r;
			if (d >= gap * 0.96 || d === 0) continue;
			if (speed > 330) {
				const small = ball.r <= other.r ? ball : other;
				const big = small === ball ? other : ball;
				if (big.on || big.top) this.topple(big.top ?? big, ball.vx * 0.5);
				this.world.burst(small, ball.vx * 0.3, 0);
				big.squash.v += 4;
				return small === ball;
			}
			const nx = (other.x - ball.x) / d;
			const share = (ball.r * ball.r) / (ball.r * ball.r + other.r * other.r);
			const overlap = (gap * 0.96 - d) * 0.5;
			ball.x -= nx * overlap;
			if (other.on || other.top) {
				(other.top ?? other).sway.v += Math.sign(nx) * speed * 0.02;
				ball.vx *= -0.3;
				continue;
			}
			other.x += nx * overlap;
			if (Math.abs(ball.vx) < 12) continue;
			other.resting = false;
			other.vx += ball.vx * share * 1.4;
			ball.vx *= 0.35;
		}
		return false;
	}

	// ---- the one that got away ----

	private breakLoose(ball: Ball): void {
		const { world } = this;
		ball.held = null;
		ball.rolling = false;
		ball.run = this.prey(ball);
		ball.fuse = TREMBLE;
		ball.vx = 0;
		world.unstack(ball);
		world.peril = ball;
	}

	/** It heads for the closest snowman, out of spite. */
	private prey(ball: Ball): number {
		const away = (man: Snowman) => Math.abs(man.x - ball.x);
		const [closest] = [...this.cast.men].sort((a, b) => away(a) - away(b));
		if (closest) return closest.x < ball.x ? -1 : 1;
		return ball.x < this.world.stage.w / 2 ? 1 : -1;
	}

	private runAway(ball: Ball, dt: number): void {
		const { world } = this;
		if (ball.fuse > 0) {
			ball.fuse -= dt;
			ball.turn += Math.sin(ball.fuse * 60) * 0.05;
			ball.x += Math.sin(ball.fuse * 74) * 0.7 * world.k;
			ball.squash.target = 0.12;
			return;
		}
		ball.squash.target = 0;
		ball.vx += ball.run * 420 * world.k * dt;
		ball.vx = clamp(ball.vx, -430 * world.k, 430 * world.k);
		const from = ball.x;
		ball.x += ball.vx * dt;
		ball.turn += (ball.x - from) / ball.r;
		ball.y = lerp(ball.y, world.floorAt(ball.x) - ball.r * 0.9 - Math.abs(Math.sin(ball.x * 0.06)) * 2.5 * world.k, Math.min(1, dt * 24));
		world.snow.carve(ball.x, ball.r * 0.5, 0.9 * world.k);
		if (Math.random() < dt * 60) world.puff(ball.x - ball.run * ball.r * 0.8, ball.y + ball.r * 0.8, 2, 70, -ball.vx * 0.15, -60);
		this.flatten(ball);
		if (ball.x < ball.r || ball.x > world.stage.w - ball.r) this.crash(ball);
	}

	private flatten(ball: Ball): void {
		const { world, cast } = this;
		for (const man of cast.men) {
			if (man.whole && Math.abs(man.x - ball.x) < ball.r + man.reach * 0.5) man.shatter(world, ball.vx * 1.1);
		}
		for (const pine of cast.pines) {
			if (Math.abs(pine.x - ball.x) > 6 * world.k) continue;
			pine.bend.v = ball.run * 11;
			cast.rustle(pine);
		}
		if (cast.cabin && Math.abs(cast.cabin.x - ball.x) < 5 * world.k) cast.cabin.shake(world);
		const { penguin } = cast;
		if (penguin.here && !penguin.held && penguin.mode !== "airborne" && distance(penguin, ball) < ball.r + penguin.r) penguin.hit(ball.vx * 1.4);
		for (const other of [...world.balls]) {
			if (other !== ball && !other.held && distance(other, ball) < ball.r + other.r * 0.6) world.burst(other, ball.vx * 0.4, 0);
		}
		for (const item of cast.items()) {
			if (!item.loose || item.stuck || item.fresh > 0 || distance(item, ball) > ball.r * 1.05) continue;
			item.stuck = { to: ball, angle: Math.atan2(item.y - ball.y, item.x - ball.x) - ball.turn, far: ball.r * 0.94 };
		}
	}

	private crash(ball: Ball): void {
		const { world, cast } = this;
		const wall = ball.run > 0 ? world.stage.w : 0;
		world.peril = null;
		for (const item of cast.items()) {
			if (item.stuck?.to !== ball) continue;
			item.stuck = null;
			item.knockOff(-ball.run * between(60, 260), -between(260, 430));
		}
		for (let i = 0; i < 26; i++) {
			world.clump(wall - ball.run * between(4, ball.r * 1.6), ball.y - between(-0.5, 1) * ball.r, between(2.5, 6) * world.k, -ball.run * between(10, 230), -between(80, 420));
		}
		world.puff(ball.x, ball.y, 90, 260, -ball.run * 90, -120);
		world.snow.add(wall - ball.run * 26 * world.k, ball.r * ball.r * 1.1, 26 * world.k);
		world.removeBall(ball);
		for (const pine of cast.pines) pine.bend.v += between(2, 4) * (Math.random() < 0.5 ? -1 : 1);
		for (const man of cast.men) man.hop(130);
	}
}
