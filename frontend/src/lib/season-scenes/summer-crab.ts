/** The crab: curious, easily offended, and never lets go of a finger by itself. */
import { Spring, between, clamp, distance, lerp, pick } from "./kit";
import type { Drag, Point } from "./stage";
import { gaze, linear, line, mix, oval, tone, type G } from "./summer-art";
import { groundShadow } from "./summer-shore-art";
import { drawCrown } from "./summer-treasure";
import { Thing, carry, type Toy, type World } from "./summer-world";

export type Mood = "idle" | "walk" | "threat" | "dance" | "work" | "buried" | "cling" | "loose";

/** From the claw that pinches down to the middle of the body. */
const HANG = 16;
const CLING_SECONDS = 12;
const SHAKE_OFF = 5200;
const PERSONAL_SPACE = 46;
const HEAT = 27;
const RED = "#ee5a41";

export class Crab extends Thing implements Toy {
	readonly cursor = "grab";
	mood: Mood = "buried";
	crowned = false;
	private timer = 1.35;
	private goal = 0;
	private pace = 0;
	/** 0 stands on the sand, 1 is all the way in it. */
	private depth = new Spring(1.25, 1.25, 120, 12);
	private claws = new Spring(0, 0, 160, 11);
	private snap = new Spring(0.4, 0.4, 260, 12);
	private lean = new Spring(0, 0, 130, 10);
	private blink = 2;
	private stride = 0;
	private annoyed = 0;
	private shaken = 0;
	private lastWind = { x: 0, y: 0 };

	constructor(world: World, x: number) {
		super(world, x, 0, 6.5, { bounce: 0.25, friction: 5, density: 1.35, rolls: false });
		this.y = world.groundY(x) - this.r;
	}
	private get afoot(): boolean {
		return this.mood !== "cling" && this.mood !== "loose";
	}
	private get reach(): [number, number] {
		return [Math.min(12, this.world.w * 0.1), this.world.shore.edge - 4];
	}
	get moving(): boolean {
		return this.mood === "cling" || this.mood === "loose" || this.pace > 40;
	}

	step(dt: number): void {
		const { world: w } = this;
		this.claws.step(dt);
		this.snap.step(dt);
		this.lean.step(dt);
		this.squash.step(dt);
		this.depth.step(dt);
		this.annoyed = Math.max(0, this.annoyed - dt);
		this.blink -= dt;
		if (this.blink < -0.13) this.blink = between(1.4, 5.5);
		if (this.held && this.afoot) this.lift();
		if (this.mood === "cling") return this.cling(dt);
		if (this.mood === "loose") return this.fall(dt);
		this.timer -= dt;
		this.watch();
		this.act(dt);
		// Feet stay on the ground whatever happens to the sand.
		const ground = w.groundY(this.x) - this.r;
		if (ground - this.y > 9) this.drop(0, 0);
		else this.y = lerp(this.y, ground, Math.min(1, 20 * dt));
		if (this.depth.x > 0.6 && this.mood !== "buried") this.squash.v += 1;
	}

	private watch(): void {
		const { pointer: p } = this.world;
		if (!p.inside || this.mood === "buried" || this.mood === "walk") return;
		const d = distance(p, this);
		if (d > PERSONAL_SPACE + 14) {
			if (this.mood === "threat" && this.timer < 0) this.rest();
			return;
		}
		if (d > PERSONAL_SPACE) return;
		if (Math.hypot(p.vx, p.vy) > 420 && !this.annoyed) this.flee(p.x);
		else if (this.mood !== "threat") {
			this.mood = "threat";
			this.timer = between(1.6, 3);
			this.squash.v += 2;
		} else if (this.timer < 0) this.flee(p.x);
	}
	private rest(): void {
		this.mood = "idle";
		this.pace = 0;
		this.timer = between(1.5, 5);
	}
	private flee(from: number): void {
		const [min, max] = this.reach;
		let way = this.x >= from ? 1 : -1;
		if (this.x + way * 40 > max || this.x + way * 40 < min) way = -way;
		this.walkTo(this.x + way * between(50, 110), 1.8);
	}
	private walkTo(x: number, hurry = 1): void {
		const [min, max] = this.reach;
		const { fire } = this.world;
		// It may hurry past the fire, but nobody stops in it.
		const hot = fire.power > 0 && Math.abs(x - fire.x) < HEAT;
		this.goal = clamp(hot ? fire.x + (x < fire.x ? -HEAT : HEAT) : x, min, max);
		this.pace = 52 * hurry;
		this.mood = "walk";
		this.timer = between(1.5, 4);
	}
	/** Something loud or bright happened. */
	startle(from: Point): void {
		if (!this.afoot || this.mood === "buried") return;
		if (distance(from, this) < 90) this.drop(clamp(this.x - from.x, -1, 1) * 90, -260);
		else this.celebrate();
	}
	celebrate(): void {
		if (!this.afoot || this.mood === "buried") return;
		this.mood = "dance";
		this.timer = 3.2;
	}

	/** Sends it to a building site; true while it is there and at work. */
	workAt(x: number): boolean {
		if (this.mood === "work") {
			this.timer = 0.5;
			return true;
		}
		if (this.mood === "idle" && Math.abs(this.x - x) < 3) this.mood = "work";
		else if (this.mood === "idle") this.walkTo(x, 1.3);
		return false;
	}

	private act(dt: number): void {
		const { world: w } = this;
		switch (this.mood) {
			case "idle":
				this.claws.target = 0;
				this.snap.target = 0.35;
				if (this.timer > 0) return;
				return this.decide();
			case "walk": {
				const left = this.goal - this.x;
				const way = Math.sign(left);
				this.lean.target = way * 0.12;
				this.claws.target = this.pace > 70 ? 0.7 : 0.25;
				this.x += way * Math.min(Math.abs(left), this.pace * dt);
				this.stride += this.pace * dt * 0.22;
				if (Math.random() < this.pace * 0.05 * dt) w.dust(this.x, this.y + this.r, 1, 40);
				if (w.shore.water(this.x) > 2 && Math.random() < 6 * dt) w.shore.ripple(this.x, 1);
				if (Math.abs(left) > 1) return;
				this.lean.target = 0;
				return this.rest();
			}
			case "threat": {
				const p = w.pointer;
				this.claws.target = 1;
				this.lean.target = clamp((p.x - this.x) * 0.003, -0.14, 0.14);
				if (Math.random() < 3 * dt) this.pinch();
				return;
			}
			case "dance":
				this.claws.target = 0.6 + 0.4 * Math.sin(w.t * 11);
				this.lean.target = Math.sin(w.t * 5.5) * 0.2;
				this.stride += 9 * dt;
				if (this.timer < 0) {
					this.lean.target = 0;
					this.rest();
				}
				return;
			case "work":
				this.claws.target = 0.5 + 0.5 * Math.sin(w.t * 14);
				this.lean.target = Math.sin(w.t * 7) * 0.12;
				if (this.timer < 0) this.rest();
				return;
			case "buried":
				this.depth.target = 1;
				if (this.timer > 0) return;
				if (w.pointer.inside && distance(w.pointer, this) < 60 && this.timer > -8) return;
				return this.emerge();
			default:
		}
	}
	private decide(): void {
		const { x, world: w } = this;
		const roll = Math.random();
		if (w.shore.water(x) > 3) return this.walkTo(w.shore.edge - between(30, 70));
		if (roll < 0.55) return this.walkTo(x + pick([-1, 1]) * between(18, 75), between(0.6, 1.1));
		if (roll < 0.7) {
			this.pinch();
			this.claws.v = 9;
			this.timer = between(0.6, 1.4);
			return;
		}
		if (roll < 0.8) return this.celebrate();
		if (roll < 0.92) return this.bury(between(5, 12));
		this.timer = between(1, 3);
	}
	private pinch(): void {
		this.snap.x = 1;
		this.snap.v = -16;
	}
	private bury(seconds: number): void {
		this.mood = "buried";
		this.timer = seconds;
		this.world.dust(this.x, this.y + this.r, 9, 80);
	}
	private emerge(): void {
		this.depth.target = 0;
		this.depth.v = -6;
		this.world.dust(this.x, this.y + this.r, 10, 120);
		this.squash.v += 4;
		this.rest();
	}

	private lift(): void {
		this.depth.target = 0;
		this.world.dust(this.x, this.y + this.r, 5, 80);
		this.mood = "cling";
		this.timer = CLING_SECONDS;
		this.shaken = 0;
		this.annoyed = 4;
		this.pinch();
	}
	/** It hangs on the pointer by one claw, pressed or not, until it is shaken off. */
	private cling(dt: number): void {
		const { pointer: p } = this.world;
		const force = Math.hypot(p.vx - this.lastWind.x, p.vy - this.lastWind.y);
		this.lastWind = { x: p.vx, y: p.vy };
		this.shaken = Math.max(0, this.shaken + force - 900 * dt);
		if (!p.down) this.timer -= dt;
		// A pendulum that the pointer's movement drags along.
		const hang = clamp(-p.vx * 0.0021, -1.3, 1.3);
		this.spin += (Math.sin(hang - this.angle) * 75 - this.spin * 2.6) * dt;
		this.angle += this.spin * dt;
		this.stride += (5 + Math.abs(this.spin) * 2) * dt;
		this.claws.target = 0.7;
		this.snap.target = 0.1;
		const x = p.x - Math.sin(this.angle) * HANG;
		const y = p.y + Math.cos(this.angle) * HANG;
		this.vx = (x - this.x) / dt;
		this.vy = (y - this.y) / dt;
		this.x = x;
		this.y = y;
		if (y > this.world.surfaceY(x)) this.world.shore.stir(x, p.vx, p.vy, dt);
		if (!p.inside || this.timer < 0) this.drop(0, 0);
		else if (this.shaken > SHAKE_OFF) this.drop(clamp(p.vx * 0.6, -520, 520), clamp(p.vy * 0.5, -480, 120) - 90);
	}
	private drop(vx: number, vy: number): void {
		this.mood = "loose";
		this.held = null;
		this.vx = vx;
		this.vy = vy;
		this.spin = clamp(vx * 0.02, -9, 9);
		this.timer = 0;
		this.depth.target = 0;
	}
	private fall(dt: number): void {
		const { world: w } = this;
		super.step(dt);
		this.stride += 14 * dt;
		this.claws.target = 1;
		if (this.sunk > 0.5) {
			this.vy *= 1 - 3 * dt;
			if (Math.random() < 5 * dt) w.ring(this.x, 2);
		}
		if (!this.grounded || Math.abs(this.vx) > 40) return;
		this.timer += dt;
		if (this.timer < 0.25) return;
		if (Math.abs(Math.sin(this.angle)) > 0.35) {
			// Lying on its back it kicks until it flips over.
			this.spin += -Math.sin(this.angle) * 30;
			this.vy = -130;
			this.timer = 0.1;
			return;
		}
		this.angle = 0;
		if (w.pointer.inside && !this.annoyed) this.rest();
		else this.flee(w.pointer.x);
	}

	hit(p: Point): boolean {
		if (this.mood === "buried") return Math.abs(p.x - this.x) < 9 && Math.abs(p.y - this.y + 3) < 9;
		return Math.hypot((p.x - this.x) / 1.5, p.y - this.y + 2) < 11.5;
	}
	greet(): void {
		if (this.mood === "idle") this.squash.v += 2.5;
	}
	press(p: Point): Drag {
		if (this.mood === "cling") {
			return {
				end: (_, v) => {
					if (Math.hypot(v.x, v.y) > 230) this.drop(clamp(v.x, -700, 700), clamp(v.y, -700, 700));
				},
			};
		}
		return carry(this.world, this, p, () => {
			if (this.mood === "buried") {
				this.emerge();
				this.drop(0, -230);
				return;
			}
			// Poked, it jumps and snaps at whoever did it.
			this.pinch();
			this.annoyed = 2;
			this.drop(clamp(this.x - p.x, -1, 1) * 40, -210);
			this.spin = 0;
		});
	}

	draw(g: G): void {
		const { world: w } = this;
		const { dark } = w;
		const c = (hex: string) => tone(hex, dark);
		const down = this.mood === "buried" || this.depth.x > 0.05 ? Math.max(0, this.depth.x) : 0;
		if (this.afoot && down < 0.4) groundShadow(g, w, this.x, 13);
		const s = clamp(this.squash.x, 0.7, 1.3);
		const bob = this.mood === "walk" || this.mood === "dance" ? Math.abs(Math.sin(this.stride)) * 1.5 : Math.sin(w.t * 2.1) * 0.3;
		g.save();
		if (down > 0) {
			// The sand it digs into swallows it from below.
			g.beginPath();
			g.rect(this.x - 40, this.y - 60, 80, 60 + this.r + 0.5);
			g.clip();
		}
		g.translate(this.x, this.y + down * 11.5);
		g.rotate(this.angle + (this.afoot ? this.lean.x + w.tilt(this.x, 8, "ground") * 0.7 : 0));
		g.translate(0, this.r - bob);
		g.scale((this.mood === "cling" ? 0.96 : 1) / s, s);
		g.translate(0, -this.r);
		this.drawLegs(g, c, bob);
		this.drawClaw(g, c, -1);
		this.drawClaw(g, c, 1);
		this.drawBody(g, c);
		this.drawEyes(g, c);
		if (this.crowned) {
			g.save();
			g.translate(0.4, -15.4 + this.squash.v * 0.12);
			g.rotate(-0.14);
			g.scale(1.25, 1.25);
			drawCrown(g, dark);
			g.restore();
		}
		g.restore();
	}
	private drawLegs(g: G, c: (hex: string) => string, bob: number): void {
		const dangling = !this.afoot;
		for (const side of [-1, 1]) {
			for (let i = 0; i < 3; i++) {
				const phase = this.stride + i * 2.1 + (side > 0 ? 1 : 0);
				const step = this.mood === "walk" || this.mood === "dance" || dangling ? Math.sin(phase) : 0;
				const lift = Math.max(0, step) * 2.6;
				const knee = { x: side * (10.5 + i * 0.9), y: (dangling ? 1 : -1.6) + i * 1.5 - lift * 0.6 };
				const foot = { x: side * (13.2 - i * 2 + Math.cos(phase) * (step ? 1.7 : 0)), y: 6.6 + (dangling ? 1.5 + step * 2 : bob) - lift };
				line(g, c(mix(RED, "#5c1230", 0.42 - i * 0.1)), 2.1 - i * 0.12, () => {
					g.moveTo(side * 6, 1 + i * 0.9);
					g.quadraticCurveTo(side * 9, knee.y - 1.4, knee.x, knee.y);
					g.lineTo(foot.x, foot.y);
				});
			}
		}
	}
	private drawClaw(g: G, c: (hex: string) => string, side: number): void {
		const pinching = this.mood === "cling" && side > 0;
		const up = clamp(this.claws.x, -0.2, 1.3) + (this.mood === "dance" ? Math.sin(this.world.t * 11 + side) * 0.3 : 0);
		// The pinching claw holds on to the pointer straight above.
		const at = pinching ? { x: 1.4, y: -HANG + 2.6 } : { x: side * (12.6 + up * 1.2), y: -3.4 - up * 9 };
		const open = pinching ? 0.12 : clamp(this.snap.x, 0.05, 1);
		line(g, c(mix(RED, "#7a1c34", 0.25)), 2.6, () => {
			g.moveTo(side * 7, -1);
			g.quadraticCurveTo(side * 12.5, pinching ? -4 : 0.5 - up * 4, at.x, at.y + 1.5);
		});
		g.save();
		g.translate(at.x, at.y);
		g.rotate(pinching ? 0 : side * (0.5 - up * 0.45));
		g.scale(side, 1);
		g.fillStyle = linear(g, -4, 2, 4, -6, c(mix(RED, "#7a1c34", 0.3)), c(RED), c("#ffa07c"));
		for (const jaw of [-1, 1]) {
			g.save();
			g.rotate(jaw * open * 0.42);
			g.beginPath();
			g.moveTo(jaw * 0.2, 1.8);
			g.bezierCurveTo(jaw * 5.4, 1.6, jaw * 5, -5, jaw * 0.7, -7.4);
			g.quadraticCurveTo(jaw * 1.8, -3.6, jaw * 0.1, -1.2);
			g.closePath();
			g.fill();
			g.restore();
		}
		oval(g, 0, 0.6, 2.9, 2.5);
		g.fill();
		g.restore();
	}
	private drawBody(g: G, c: (hex: string) => string): void {
		g.beginPath();
		g.moveTo(-9.6, -1.4);
		g.bezierCurveTo(-9, -7.4, 9, -7.4, 9.6, -1.4);
		g.bezierCurveTo(9.6, 4.4, 5, 6.2, 0, 6.2);
		g.bezierCurveTo(-5, 6.2, -9.6, 4.4, -9.6, -1.4);
		g.fillStyle = linear(g, -7, 6, 6, -7, c(mix(RED, "#6d1532", 0.5)), c(RED), c("#ff9672"));
		g.fill();
		oval(g, 0, 4.2, 5.6, 1.7);
		g.fillStyle = "rgba(255,214,180,0.35)";
		g.fill();
		g.fillStyle = "rgba(255,225,200,0.65)";
		for (const [x, y, r] of [[4.6, -4.4, 0.9], [6.5, -2.8, 0.55], [2.3, -5, 0.5]]) {
			oval(g, x, y, r);
			g.fill();
		}
		g.fillStyle = "rgba(255,120,130,0.6)";
		for (const x of [-5.4, 5.4]) {
			oval(g, x, 1.1, 1.7, 1.1);
			g.fill();
		}
		const cross = this.mood === "threat" || this.mood === "cling" || this.mood === "loose";
		line(g, "#4a1020", 0.9, () => {
			if (cross) {
				g.moveTo(-1.8, 2.3);
				g.quadraticCurveTo(0, 0.4, 1.8, 2.3);
			} else {
				g.moveTo(-2.2, 0.9);
				g.quadraticCurveTo(0, 3.2, 2.2, 0.9);
			}
		});
	}
	private drawEyes(g: G, c: (hex: string) => string): void {
		const { pointer: p, t } = this.world;
		const away = { x: this.x + Math.sin(t * 0.7) * 60, y: this.y - 12 + Math.sin(t * 0.41) * 14 };
		const target = p.inside && distance(p, this) < 420 ? p : away;
		const shut = this.blink < 0;
		const cross = this.mood === "threat" || this.mood === "cling";
		for (const side of [-1, 1]) {
			const x = side * 3.9 + Math.sin(t * 1.3 + side) * 0.25;
			const y = -11 + (side > 0 ? Math.sin(t * 1.1) * 0.35 : 0);
			line(g, c(RED), 1.7, () => {
				g.moveTo(side * 3, -5);
				g.lineTo(x, y);
			});
			oval(g, x, y - 0.6, 2.75);
			g.fillStyle = shut ? c(RED) : "#fffaf2";
			g.fill();
			if (shut) {
				line(g, "#5c1230", 0.7, () => {
					g.moveTo(x - 2, y - 0.3);
					g.quadraticCurveTo(x, y + 0.8, x + 2, y - 0.3);
				});
				continue;
			}
			const [gx, gy] = gaze(this.x + x, this.y + y, target.x, target.y, 1.15);
			// Its own turn must not turn its gaze.
			const cos = Math.cos(-this.angle);
			const sin = Math.sin(-this.angle);
			const px = x + gx * cos - gy * sin;
			const py = y - 0.6 + gx * sin + gy * cos;
			oval(g, px, py, 1.5);
			g.fillStyle = "#23121c";
			g.fill();
			oval(g, px + 0.45, py - 0.5, 0.48);
			g.fillStyle = "#fff";
			g.fill();
			if (!cross) continue;
			g.save();
			g.translate(x, y - 0.6);
			g.rotate(side * -0.42);
			g.beginPath();
			g.arc(0, 0, 3, Math.PI + 0.45, -0.45);
			g.closePath();
			g.fillStyle = c(RED);
			g.fill();
			g.restore();
		}
	}
}
