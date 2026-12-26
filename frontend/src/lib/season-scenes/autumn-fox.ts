/** A fox who cannot resist a heap somebody raked up: he stalks it, leaps, and dives in head first. */
import type { Actor, World } from "./autumn-world";
import { contactShadow, oval, ribbon } from "./autumn-world";
import { between, clamp, lerp, Spring } from "./kit";
import type { Cursor, Point } from "./stage";

type Mood = "away" | "come" | "aim" | "leap" | "buried" | "out" | "leave";

const TROT = 92;
const GRAVITY = 900;
const LEAP_SECONDS = 0.62;
const AIM_SECONDS = 1.25;
const BURIED_SECONDS = 8;
/** Height a heap needs at full figure size, and the time it has to be left alone. */
const TEMPTING = 14;
const PATIENCE = 0.9;
const PAUSE: [number, number] = [35, 80];
const OFFSTAGE = 34;

export class Fox implements Actor {
	mood: Mood = "away";
	x = -100;
	private y = 0;
	private vx = 0;
	private vy = 0;
	private dir = 1;
	private left = 0;
	private heap = 0;
	private gait = 0;
	private pitch = new Spring(0, 0, 260, 22);
	private wag = 0;
	private crouch = new Spring(0, 0, 120, 12);
	private notBefore = 0;

	constructor(private world: World) {}

	private get size(): number {
		return this.world.layout.figure * 0.95;
	}
	private get tempting(): number {
		return TEMPTING * this.world.layout.figure ** 2;
	}
	resize(): void {
		if (this.mood === "away") return;
		const { stage, stretch } = this.world;
		const { w } = stage;
		this.x = clamp(this.x * stretch, -OFFSTAGE, w + OFFSTAGE);
		this.heap = clamp(this.heap * stretch, 10, Math.max(10, w - 10));
	}
	private enter(mood: Mood, seconds = 0): void {
		this.mood = mood;
		this.left = seconds;
	}

	step(dt: number): void {
		this.left -= dt;
		this.pitch.step(dt);
		this.crouch.step(dt);
		this.wag += dt * (this.mood === "aim" ? 13 : this.mood === "buried" ? 7.5 : 4);
		if (this.mood !== "buried" && (this.y > 0 || this.vy > 0)) {
			this.vy -= GRAVITY * dt;
			this.y += this.vy * dt;
			this.x += this.vx * dt;
			if (this.y <= 0) this.land();
		} else this.act(dt);
	}
	private act(dt: number): void {
		switch (this.mood) {
			case "away":
				return this.watch();
			case "come": {
				const from = this.heap - this.dir * 68 * this.size;
				if ((from - this.x) * this.dir <= 2) {
					this.crouch.target = 1;
					return this.enter("aim", AIM_SECONDS);
				}
				return this.trot(dt);
			}
			case "aim":
				if (this.left > 0) return;
				return this.leap();
			case "buried":
				if (this.left <= 0) this.emerge();
				return;
			case "out":
				this.pitch.target = 0;
				if (this.left <= 0) this.enter("leave");
				return;
			case "leave":
				this.trot(dt);
				if (this.x > -OFFSTAGE && this.x < this.world.stage.w + OFFSTAGE) return;
				this.enter("away");
				this.notBefore = this.world.stage.t + between(...PAUSE);
		}
	}
	private watch(): void {
		const { leaves, stage } = this.world;
		const { raked } = leaves;
		if (!raked || stage.t - raked.t < PATIENCE || stage.t < this.notBefore) return;
		leaves.raked = null;
		const peak = leaves.peakNear(raked.x, 34);
		if (peak.height < this.tempting) return;
		this.heap = peak.x;
		// From the side where he has room for the run-up.
		this.dir = this.heap > stage.w / 2 ? 1 : -1;
		this.x = this.dir > 0 ? -OFFSTAGE : stage.w + OFFSTAGE;
		this.enter("come");
	}
	private trot(dt: number): void {
		const pace = TROT * (0.55 + 0.45 * this.size);
		this.x += this.dir * pace * dt;
		this.gait += pace * dt * 0.16;
		if (Math.random() < 0.06 && this.world.leaves.heightAt(this.x) > 1) this.world.leaves.explode(this.x, 9, 0.35, 0.4);
	}
	private leap(): void {
		this.crouch.target = 0;
		this.crouch.v = -9;
		this.vx = (this.heap - this.x) / LEAP_SECONDS;
		this.vy = (GRAVITY * LEAP_SECONDS) / 2;
		this.y = 0.01;
		this.pitch.v = -3;
		this.enter("leap");
	}
	private land(): void {
		const { leaves, ground, dust } = this.world;
		this.y = 0;
		this.vy = 0;
		if (this.mood !== "leap") {
			this.pitch.v = 0;
			return;
		}
		this.x = this.heap;
		leaves.explode(this.heap, 38 * this.size, 1.05, 0.5);
		dust.burst(this.heap, ground - 8, 8, 120, () => ({ color: "#c79a5c", size: between(0.8, 1.6), life: 0.6 }));
		this.enter("buried", BURIED_SECONDS);
	}
	/** Shoots out again with what he found down there. */
	private emerge(): void {
		const { leaves, loose, ground } = this.world;
		leaves.explode(this.heap, 30 * this.size, 0.95, 0.6);
		loose.add("chestnut", this.x, ground - 20, -this.dir * between(60, 120), -260);
		this.vx = this.dir * 92 * this.size;
		this.vy = 250;
		this.y = 0.01;
		this.pitch.x = -0.5;
		this.pitch.target = 0;
		this.enter("out", 1);
	}

	private hit(p: Point): boolean {
		if (this.mood === "away") return false;
		const { ground } = this.world;
		return Math.abs(p.x - this.x) < 23 * this.size && p.y < ground && p.y > ground - this.y - 36 * this.size;
	}
	hover(p: Point): Cursor | null {
		return this.hit(p) ? "pointer" : null;
	}
	press(p: Point): boolean | undefined {
		if (!this.hit(p)) return undefined;
		if (this.mood === "buried") this.emerge();
		else if (this.y === 0) {
			this.vx = this.mood === "aim" ? 0 : this.dir * 60;
			this.vy = 230;
			this.y = 0.01;
			this.pitch.v = -4;
		}
		return true;
	}
	busy(): boolean {
		return this.mood !== "away" && this.mood !== "buried";
	}

	/** Before the leaves, so that the heap covers his front half. */
	drawBuried(g: CanvasRenderingContext2D): void {
		if (this.mood !== "buried") return;
		const { ground, leaves, stage } = this.world;
		const s = this.size;
		const kick = Math.max(0, Math.sin(stage.t * 2.1)) * Math.sin(stage.t * 23) * 3;
		const swing = Math.sin(this.wag) * 8 + Math.sin(this.wag * 0.37) * 3;
		g.save();
		g.translate(this.x, ground - Math.max(1, leaves.heightAt(this.x) - 5 * s));
		g.scale(this.dir * s, s);
		g.rotate(Math.sin(this.wag) * 0.05);
		g.fillStyle = "#3a211b";
		for (const [x, k] of [
			[4, kick],
			[-4.4, -kick],
		]) {
			ribbon(g, [x, -6, x + 3 + k * 0.4, -14, x + 5 + k, -20, x + 8.4 + k, -21], [2.6, 1.9, 1.7, 1.5]);
			g.fill();
		}
		g.fillStyle = this.fur(g, -20, 2);
		oval(g, 0, -4, 9.4, 11.5);
		this.drawTail(g, [-2, -13, -5 + swing * 0.2, -21, -6 + swing * 0.5, -30, -2 + swing * 0.9, -38, 3 + swing * 1.4, -44]);
		g.restore();
	}
	draw(g: CanvasRenderingContext2D): void {
		if (this.mood === "away" || this.mood === "buried") return;
		const { ground } = this.world;
		const s = this.size;
		contactShadow(g, this.x, ground + 0.9, 20 * s, this.y / 70);
		g.save();
		g.translate(this.x, ground + 1 - this.y - 13 * s);
		g.scale(this.dir * s, s);
		if (this.mood === "leap") this.pitch.target = clamp(-this.vy * 0.0052, -0.8, 1.4);
		g.rotate(this.pitch.x);
		g.translate(0, 13);
		this.drawBody(g);
		g.restore();
	}
	private fur(g: CanvasRenderingContext2D, top: number, bottom: number): CanvasGradient {
		const fur = g.createLinearGradient(0, top, 0, bottom);
		fur.addColorStop(0, "#ffa04c");
		fur.addColorStop(0.5, "#e8702a");
		fur.addColorStop(1, "#b04a18");
		return fur;
	}
	private drawTail(g: CanvasRenderingContext2D, xy: number[]): void {
		ribbon(g, xy, [2, 4.8, 6.3, 5, 0.9]);
		g.fill();
		const n = xy.length;
		const tip: number[] = [];
		for (let k = 0; k <= 3; k++) {
			const u = k / 3;
			tip.push(lerp((xy[n - 4] + xy[n - 6]) / 2, xy[n - 2], u), lerp((xy[n - 3] + xy[n - 5]) / 2, xy[n - 1], u));
		}
		g.fillStyle = "#fff3df";
		ribbon(g, tip, [4.4, 4.6, 3.1, 0.7]);
		g.fill();
	}
	/** Facing right with the feet on y = 0. */
	private drawBody(g: CanvasRenderingContext2D): void {
		const c = clamp(this.crouch.x, -0.2, 1.1);
		const air = clamp(this.y / 14, 0, 1);
		const down = c * 5.5;
		const rump = Math.sin(this.wag) * c * 1.8;
		const bob = this.mood === "come" || this.mood === "leave" ? Math.abs(Math.sin(this.gait)) * 1.2 : 0;
		const walking = this.mood === "come" || this.mood === "leave" ? 1 : 0;
		const leg = (x: number, top: number, phase: number, colour: string, forward: number) => {
			const swing = Math.sin(this.gait + phase) * 5 * walking * (1 - air) + forward * air * 9;
			const up = Math.max(0, Math.cos(this.gait + phase)) * 3 * walking + air * 4;
			g.fillStyle = colour;
			ribbon(g, [x, top, x + swing * 0.35 + 0.6, top * 0.5 - up * 0.3, x + swing, -1.4 - up, x + swing + 2.6, -0.9 - up], [2.9, 1.8, 1.4, 1.1]);
			g.fill();
			g.fillStyle = "#38201a";
			ribbon(g, [x + swing * 0.6, top * 0.32 - up * 0.6, x + swing, -1.6 - up, x + swing + 3, -0.9 - up], [1.6, 1.5, 1.1]);
			g.fill();
		};
		const top = -14.5 + down * 0.8;
		leg(-9, top - rump, Math.PI, "#a34516", -1);
		leg(9, top + 1, 0, "#a34516", 1);
		g.save();
		g.translate(0, -3);
		g.fillStyle = this.fur(g, -24, -4);
		const sway = Math.sin(this.wag * (c > 0.4 ? 1 : 0.7)) * (2 + c * 3);
		this.drawTail(g, [-12, -14 + down - rump, -19, -13 + down - rump + sway * 0.3, -26, -13 + down + sway * 0.7, -33, -16 + down + sway, -40, -19 + down + sway * 1.3]);
		g.fillStyle = this.fur(g, -22, -5);
		ribbon(g, [-15, -14 + down * 0.6 - rump, -8, -15 + down * 0.7 - rump - bob, 2, -14 + down - bob, 11, -16 + down * 1.15 - bob, 16, -19 + down * 1.2 - bob], [3.6, 6.8, 6, 6.4, 4.4]);
		g.fill();
		g.fillStyle = "#fff0da";
		oval(g, 13, -13.6 + down * 1.15 - bob, 3.5, 5.2, 0.5);
		g.restore();
		leg(-6.5, top - rump, 0, "#e8702a", -1);
		leg(11.5, top + 1.4, Math.PI, "#e8702a", 1);
		g.save();
		g.translate(18, -25.5 + down * 1.3 - bob * 1.4);
		g.rotate(c * 0.12 - this.pitch.x * 0.3);
		this.drawHead(g);
		g.restore();
	}
	private drawHead(g: CanvasRenderingContext2D): void {
		for (const [x, tone] of [
			[-4.6, "#b04a18"],
			[0, "#e8702a"],
		] as const) {
			g.fillStyle = tone;
			g.beginPath();
			g.moveTo(x - 2.6, -3.6);
			g.quadraticCurveTo(x - 1.6, -9, x - 0.6, -11.4);
			g.quadraticCurveTo(x + 2.4, -8.4, x + 3, -3.6);
			g.fill();
			g.fillStyle = "#38201a";
			g.beginPath();
			g.moveTo(x - 1.5, -8.4);
			g.lineTo(x - 0.6, -11.4);
			g.quadraticCurveTo(x + 0.8, -10, x + 1.5, -8.2);
			g.fill();
		}
		g.fillStyle = this.fur(g, -7, 7);
		g.beginPath();
		g.moveTo(-7.4, -1);
		g.bezierCurveTo(-6.6, -7, 1.4, -7.4, 4.4, -3.2);
		g.quadraticCurveTo(8, -0.4, 12.4, 1.2);
		g.quadraticCurveTo(13, 2.8, 11.2, 3.2);
		g.quadraticCurveTo(4, 6.4, -2, 5.6);
		g.quadraticCurveTo(-7.4, 4.6, -7.4, -1);
		g.fill();
		g.fillStyle = "#fff3df";
		g.beginPath();
		g.moveTo(11.4, 2.4);
		g.quadraticCurveTo(5.4, 0.6, 2.6, 1.6);
		g.quadraticCurveTo(-2.4, 1.6, -6, 3.4);
		g.quadraticCurveTo(-4, 6.2, -1, 5.8);
		g.quadraticCurveTo(5, 6.2, 11.4, 3);
		g.fill();
		g.fillStyle = "#23120d";
		oval(g, 12.2, 1.4, 1.35, 1.1);
		oval(g, 3, -1.2, 1.1, 1.45, 0.2);
		g.fillStyle = "#fff";
		oval(g, 3.4, -1.7, 0.42, 0.48);
	}
}
