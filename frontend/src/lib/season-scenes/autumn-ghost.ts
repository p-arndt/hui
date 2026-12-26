/** A small, shy ghost who lives in a lantern, floats after the pointer and hides his face when it comes close. */
import type { Ball } from "./autumn-loose";
import type { Actor, World } from "./autumn-world";
import { oval } from "./autumn-world";
import { between, clamp, Spring } from "./kit";
import type { Cursor, Point } from "./stage";

const STAY_SECONDS = 26;
const SHY = 46;
const KEEPS_AWAY = 58;
const HEM = 5;

export class Ghost implements Actor {
	/** 0 inside the lantern, 1 fully out. */
	private out = new Spring(0, 0, 60, 9);
	private left = 0;
	private home: Ball | null = null;
	private x = 0;
	private y = 0;
	private vx = 0;
	private vy = 0;
	/** Hands before the eyes. */
	private hide = new Spring(0, 0, 160, 14);
	private twirl = 0;
	private dir = 1;

	constructor(private world: World) {}

	get visible(): boolean {
		return this.home !== null;
	}
	/** Slips out of a lantern, unless he is out already. */
	leave(lantern: Ball): void {
		if (this.home) return;
		this.home = lantern;
		this.x = lantern.x;
		this.y = lantern.y;
		this.vy = -70;
		this.vx = lantern.x > this.world.stage.w / 2 ? -40 : 40;
		this.left = STAY_SECONDS;
		this.out.x = 0;
		this.out.target = 1;
	}
	step(dt: number): void {
		const { home } = this;
		if (!home) return;
		const { stage, ground } = this.world;
		const { pointer: p } = stage;
		this.left -= dt;
		this.out.step(dt);
		this.hide.step(dt);
		this.twirl = Math.max(0, this.twirl - dt * 1.4);
		const leaving = this.left < 0;
		let tx = home.x + Math.sin(stage.t * 0.5) * 24;
		let ty = home.y - 46 + Math.sin(stage.t * 1.3) * 5;
		if (leaving) {
			tx = home.x;
			ty = home.y;
		} else if (p.inside) {
			this.dir = p.x < this.x ? -1 : 1;
			tx = p.x - this.dir * KEEPS_AWAY;
			ty = Math.min(p.y - 8, ground - 26) + Math.sin(stage.t * 1.3) * 5;
		}
		const near = Math.hypot(p.x - this.x, p.y - this.y);
		const shy = !leaving && p.inside && near < SHY;
		this.hide.target = shy ? 1 : 0;
		const pull = leaving ? 7 : 2.4;
		this.vx += ((tx - this.x) * pull - this.vx * 2.6) * dt;
		this.vy += ((ty - this.y) * pull - this.vy * 2.6) * dt;
		if (shy) {
			this.vx += ((this.x - p.x) / (near + 4)) * 150 * dt;
			this.vy += ((this.y - p.y) / (near + 4)) * 90 * dt;
		}
		this.x = clamp(this.x + this.vx * dt, 10, Math.max(10, stage.w - 10));
		this.y = clamp(this.y + this.vy * dt, 16, ground - 12);
		if (!leaving) return;
		if (Math.hypot(home.x - this.x, home.y - this.y) < 14) this.out.target = 0;
		if (this.out.x < 0.06 || this.left < -4) this.home = null;
	}
	resize(): void {
		this.x = clamp(this.x, 10, Math.max(10, this.world.stage.w - 10));
	}
	private hit(p: Point): boolean {
		return this.home !== null && this.out.x > 0.5 && Math.hypot(p.x - this.x, p.y - this.y) < 15 * this.world.layout.figure;
	}
	hover(p: Point): Cursor | null {
		return this.hit(p) ? "pointer" : null;
	}
	/** Caught! He giggles, whirls round in a shower of sparks and scatters the leaves below. */
	press(p: Point): boolean | undefined {
		if (!this.hit(p)) return undefined;
		this.twirl = 1;
		this.vy = -130;
		this.vx = this.dir * -110;
		this.world.dust.burst(this.x, this.y, 16, 120, () => ({ color: Math.random() < 0.5 ? "#ffe9a8" : "#cfd8ff", size: between(0.7, 1.8), life: between(0.6, 1.3) }));
		this.world.leaves.explode(this.x, 46, 0.7, 0.5);
		return true;
	}

	draw(g: CanvasRenderingContext2D): void {
		if (!this.home) return;
		const { stage, layout } = this.world;
		const k = clamp(this.out.x, 0, 1.15);
		if (k < 0.02) return;
		const hide = clamp(this.hide.x, 0, 1);
		const s = k * 1.15 * layout.figure;
		g.save();
		g.translate(this.x, this.y);
		g.scale(s * Math.cos(this.twirl * Math.PI * 4) * this.dir, s * (1 + (1 - k) * 0.5));
		g.rotate(clamp(this.vx * 0.004 * this.dir, -0.4, 0.4));
		g.globalAlpha = (0.93 - hide * 0.42) * clamp(k * 1.5, 0, 1);
		paintGhost(g, stage.t, stage.dark, hide, this.twirl > 0);
		g.restore();
	}
}

/** The ghost around the origin; hide (0..1) is how far his hands cover his eyes. */
export function paintGhost(g: CanvasRenderingContext2D, t: number, dark: boolean, hide: number, amazed: boolean): void {
	const body = g.createLinearGradient(-8, -14, 8, 16);
	body.addColorStop(0, "#ffffff");
	body.addColorStop(0.55, dark ? "#dfe5fb" : "#e6eafc");
	body.addColorStop(1, dark ? "rgba(160,172,226,0.35)" : "rgba(140,152,212,0.55)");
	g.fillStyle = body;
	g.beginPath();
	g.moveTo(-9.5, 11);
	g.bezierCurveTo(-11, -4, -9, -14.5, 0, -14.5);
	g.bezierCurveTo(9, -14.5, 11, -4, 9.5, 11);
	for (let i = 0; i < HEM; i++) {
		const w = 19 / HEM;
		const x = 9.5 - i * w;
		const drop = 12 + Math.sin(t * 4 + i * 1.7) * 2;
		g.quadraticCurveTo(x - w * 0.25, drop + 5, x - w * 0.5, drop);
		g.quadraticCurveTo(x - w * 0.75, drop - 4, x - w, i === HEM - 1 ? 11 : drop - 1);
	}
	g.fill();
	g.strokeStyle = dark ? "rgba(255,255,255,0.5)" : "rgba(84,96,160,0.7)";
	g.lineWidth = 0.8;
	g.stroke();
	g.fillStyle = "rgba(244,140,150,0.55)";
	oval(g, -4.4, -1.6, 1.9, 1.1);
	oval(g, 6, -1.6, 1.9, 1.1);
	const blink = t % 3.7 < 0.12 ? 0.15 : 1;
	g.fillStyle = "#2a2d4a";
	oval(g, -2, -5, 1.4, 2.1 * blink);
	oval(g, 4, -5, 1.4, 2.1 * blink);
	g.fillStyle = "#fff";
	oval(g, -1.5, -5.8, 0.5, 0.6 * blink);
	oval(g, 4.5, -5.8, 0.5, 0.6 * blink);
	g.fillStyle = "#4b3a5c";
	oval(g, 1, -0.7, 1, amazed ? 1.9 : 0.8);
	g.fillStyle = "#f4f6ff";
	g.strokeStyle = "rgba(90,100,160,0.6)";
	g.lineWidth = 0.7;
	for (const side of [-1, 1]) {
		const wave = Math.sin(t * 2.4 + side) * 1.2;
		oval(g, side * (9 - hide * 6.4) + 0.8, 1.5 + wave * (1 - hide) - hide * 6, 3 + hide * 0.4, 2.3, side * -0.5);
		g.stroke();
	}
}
