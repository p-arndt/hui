/** A light breeze all the time, and now and then a gust that sweeps across the stage. */
import type { Actor, World } from "./autumn-world";
import { between, clamp } from "./kit";

const FIRST_GUST: [number, number] = [18, 30];
const PAUSE: [number, number] = [45, 100];
const LENGTH = 3.4;
const STRENGTH = 240;
/** How far the gust reaches ahead of and behind its front. */
const FRONT = 170;

export class Weather implements Actor {
	private next = between(...FIRST_GUST);
	private left = 0;
	private dir = 1;
	private streaks: { x: number; y: number; length: number; delay: number }[] = [];

	constructor(private world: World) {}

	/** Signed strength of the gust now blowing, 0 in between. */
	get gust(): number {
		if (this.left <= 0) return 0;
		const k = 1 - this.left / LENGTH;
		return this.dir * STRENGTH * Math.sin(Math.min(1, k * 1.15) * Math.PI);
	}
	private get front(): number {
		const { w } = this.world.stage;
		const k = 1 - this.left / LENGTH;
		const way = k * (w + FRONT * 2) - FRONT;
		return this.dir > 0 ? way : w - way;
	}
	/** Wind at x in units per second. */
	at(x: number): number {
		const breeze = Math.sin(this.world.stage.t * 0.35 + x * 0.004) * 7;
		if (this.left <= 0) return breeze;
		return breeze + this.gust * clamp(1.2 - Math.abs(x - this.front) / FRONT, 0.15, 1);
	}
	blow(dir: number): void {
		this.dir = dir;
		this.left = LENGTH;
		const { w } = this.world.stage;
		this.streaks = Array.from({ length: clamp(Math.round(w / 110), 2, 6) }, () => ({
			x: between(0, w),
			y: between(24, 78),
			length: between(46, 90),
			delay: between(0, 0.35),
		}));
	}
	step(dt: number): void {
		if (this.left > 0) this.left -= dt;
		this.next -= dt;
		if (this.next > 0) return;
		this.next = between(...PAUSE);
		this.blow(Math.random() < 0.7 ? 1 : -1);
	}
	busy(): boolean {
		return this.left > 0;
	}
	/** Lines the wind draws in the air, curling over at the end. */
	draw(g: CanvasRenderingContext2D): void {
		if (this.left <= 0) return;
		const { stage, ground } = this.world;
		const k = 1 - this.left / LENGTH;
		g.strokeStyle = stage.dark ? "#dfe9f5" : "#7f97b3";
		g.lineWidth = 1.1;
		g.lineCap = "round";
		for (const s of this.streaks) {
			const u = clamp((k - s.delay) / 0.55, 0, 1);
			if (u <= 0 || u >= 1) continue;
			g.save();
			g.globalAlpha = Math.sin(u * Math.PI) * 0.5;
			g.translate(s.x + this.dir * (u * 230 - 60), ground - s.y);
			g.scale(this.dir, 1);
			g.beginPath();
			g.moveTo(-s.length, 3);
			g.bezierCurveTo(-s.length * 0.6, -4, -s.length * 0.3, 6, 0, 0);
			g.bezierCurveTo(10, -3, 12, -13, 4, -13);
			g.bezierCurveTo(-2, -13, -2, -6, 3, -6.5);
			g.stroke();
			g.restore();
		}
	}
}
