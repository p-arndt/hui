/** The molehill. Whoever lives there does not like being bonked. */
import { Spring, TAU, between, clamp, moveBody, type Body } from "./kit";
import { Blink, eye, glance, linear, radial, type Toy, type World } from "./spring-world";
import type { Point } from "./stage";

const WIDE = 17;
/** After this many hits it comes back with a helmet, and after that many it has had enough. */
const HELMET_AT = 3;
const GIVES_UP_AT = 6;
const DIG_SPEED = 190;

type Mode = "under" | "up" | "stunned" | "dig" | "peace";

export class Mole implements Toy {
	readonly cursor = "pointer";
	x: number;
	private mode: Mode = "under";
	private up = new Spring(0, 0, 190, 13);
	private hill = new Spring(0, 1, 90, 9);
	private squash = new Spring(1, 1, 340, 10);
	private timer = between(6, 14);
	private hits = 0;
	/** The game cools down when nobody plays. */
	private calmDown = 0;
	private goal = 0;
	private helmet = false;
	private flying: (Body & { turn: number; life: number }) | null = null;
	private blink = new Blink();
	private smug = 0;

	constructor(
		x: number,
		private world: World,
	) {
		this.x = x;
	}
	get lively(): boolean {
		return this.mode === "stunned" || this.mode === "dig" || !!this.flying || this.hits > 0;
	}
	private get floor(): number {
		return this.world.ground(this.x) + 2;
	}
	private get headUp(): boolean {
		return this.mode === "up" || this.mode === "peace";
	}
	hit(p: Point): boolean {
		if (this.mode === "dig" || this.mode === "stunned") return false;
		const k = this.world.size;
		const top = this.headUp ? 33 : 13;
		return Math.abs(p.x - this.x) < (WIDE - 1) * k && p.y > this.floor - top * k && p.y < this.floor + 3;
	}
	greet(): void {
		this.hill.v += 3;
		if (this.mode === "under") this.world.fx.dirt(this.x, this.floor - 9 * this.world.size, 3, 45);
	}
	press(p: Point): true {
		const inHead = this.headUp && p.y < this.floor - 9 * this.world.size;
		if (this.mode === "peace") this.world.fx.heart(this.x, this.floor - 32 * this.world.size);
		else if (inHead) this.bonk();
		else this.popUp(2.6);
		return true;
	}
	private popUp(seconds: number): void {
		const { fx, size } = this.world;
		this.mode = "up";
		this.up.target = 1;
		this.timer = seconds;
		this.hill.v -= 5;
		fx.dirt(this.x, this.floor - 9 * size, 7, 105);
	}
	private bonk(): void {
		const { fx, size } = this.world;
		this.hits++;
		this.calmDown = 9;
		this.squash.v -= 13;
		const top = this.floor - 28 * size;
		if (this.helmet && this.hits < GIVES_UP_AT - 1) {
			// Clonk. It has come prepared.
			fx.star(this.x, top, 3);
			this.smug = 1.4;
			this.timer = Math.max(this.timer, 1.6);
			return;
		}
		if (this.helmet) {
			this.helmet = false;
			this.flying = { x: this.x, y: top, vx: between(-90, 90), vy: -270, r: 5, turn: 0, life: 3 };
			fx.star(this.x, top, 8);
			this.timer = Math.max(this.timer, 1.6);
			return;
		}
		fx.star(this.x, top, 7);
		this.mode = "stunned";
		this.timer = 0.42;
	}
	resize(wider: number): void {
		this.x = this.place(this.x * wider);
		if (this.mode === "dig") this.mode = "under";
		this.up.target = this.headUp ? 1 : 0;
		this.hill.target = 1;
		this.flying = null;
	}
	private place(x: number): number {
		const edge = 22 * this.world.size;
		return clamp(x, edge, Math.max(edge, this.world.stage.w - edge));
	}

	step(dt: number): void {
		for (const s of [this.up, this.hill, this.squash]) s.step(dt);
		this.blink.step(dt);
		this.timer -= dt;
		this.smug -= dt;
		if ((this.calmDown -= dt) < 0 && this.mode !== "peace") {
			this.hits = 0;
			this.helmet = false;
		}
		this.fling(dt);
		if (this.mode === "dig") return this.dig(dt);
		if (this.mode === "up") this.watch();
		if (this.timer > 0) return;
		if (this.mode === "stunned") this.flee();
		else if (this.mode === "under") {
			if (this.hits >= GIVES_UP_AT) this.surrender();
			else this.popUp(this.hits > 0 ? between(1.5, 2.3) : between(2.6, 5));
		} else {
			if (this.mode === "peace") this.hits = 0;
			this.mode = "under";
			this.up.target = 0;
			this.timer = this.hits > 0 ? 0.8 : between(20, 48);
		}
	}
	/** Out of the hole on its own, it ducks from a hand that comes too fast. */
	private watch(): void {
		const { pointer: q } = this.world.stage;
		if (this.hits > 0 || !q.inside || Math.hypot(q.vx, q.vy) < 1100) return;
		if (Math.hypot(q.x - this.x, q.y - this.floor) < 70) this.timer = Math.min(this.timer, 0.05);
	}
	private flee(): void {
		const { stage, size } = this.world;
		this.mode = "dig";
		this.up.target = 0;
		this.hill.target = 0;
		if (this.hits >= HELMET_AT) this.helmet = this.hits < GIVES_UP_AT - 1;
		const far = Math.max(50 * size, stage.w * 0.16);
		let x = this.x;
		for (let i = 0; i < 12 && Math.abs(x - this.x) < far; i++) x = this.place(between(0, 1) * stage.w);
		this.goal = x;
	}
	private dig(dt: number): void {
		const { fx, size } = this.world;
		if (this.up.x > 0.15) return;
		const left = this.goal - this.x;
		this.x += Math.sign(left) * Math.min(Math.abs(left), DIG_SPEED * size * dt);
		if (Math.random() < 34 * dt) fx.dirt(this.x, this.floor - 1, 1, 60);
		this.world.brush(this.x, this.floor, 12, Math.sign(left) * 0.5);
		if (Math.abs(left) > 1) return;
		this.hill.target = 1;
		this.hill.v = 6;
		fx.dirt(this.x, this.floor - 4, 9, 95);
		this.mode = "under";
		this.timer = between(0.35, 0.8);
	}
	/** The white flag, and flowers to make up. */
	private surrender(): void {
		const { garden, fx, stage, size } = this.world;
		this.popUp(6.5);
		this.mode = "peace";
		this.helmet = false;
		for (const side of [-2, -1, 1, 2]) {
			const x = this.x + side * 17 * size + between(-3, 3);
			if (x > 6 && x < stage.w - 6) garden.sow({ x, y: this.floor - 34 - Math.abs(side) * 14 });
		}
		fx.sparkle(this.x, this.floor - 30 * size, 14, 90);
		for (let i = 0; i < 3; i++) fx.heart(this.x + between(-10, 10), this.floor - 32 * size);
	}
	private fling(dt: number): void {
		const { flying: f, world } = this;
		if (!f) return;
		moveBody(f, world.stage, dt, { gravity: 620, bounce: 0.5, friction: 2, floor: world.ground(f.x) });
		f.turn += f.vx * 0.09 * dt + (Math.abs(f.vy) > 5 ? 7 * dt : 0);
		if ((f.life -= dt) < 0) this.flying = null;
	}

	// ---- drawing ----
	draw(g: CanvasRenderingContext2D): void {
		const k = this.world.size;
		const rise = clamp(this.hill.x, 0, 1.4);
		if (rise > 0.03) {
			g.save();
			g.translate(this.x, this.floor);
			g.scale(k, k);
			const lid = -10.5 * rise;
			g.fillStyle = soilBack(g);
			hillPath(g, rise);
			g.fill();
			g.fillStyle = "#2b1a14";
			g.beginPath();
			g.ellipse(0, lid + 0.4, 9.6, 2.7 * Math.min(1, rise), 0, 0, TAU);
			g.fill();
			if (this.up.x > 0.02) {
				g.save();
				// Only what is above the front edge of the hole shows.
				g.beginPath();
				g.rect(-30, -70, 60, 70 + lid);
				g.ellipse(0, lid + 0.2, 9.4, 2.6, 0, 0, Math.PI);
				g.clip();
				g.translate(0, lid + 24 * (1 - this.up.x));
				const flat = clamp(this.squash.x, 0.4, 1.4);
				g.scale(2 - flat, flat);
				this.drawMole(g);
				g.restore();
			}
			g.fillStyle = soilFront(g);
			g.beginPath();
			g.moveTo(-9.6, lid + 0.6);
			g.quadraticCurveTo(0, lid + 6, 9.6, lid + 0.6);
			g.bezierCurveTo(13, -7 * rise, 17, -2.4 * rise, 20, 0.6);
			g.quadraticCurveTo(0, 5, -20, 0.6);
			g.bezierCurveTo(-17, -2.4 * rise, -13, -7 * rise, -9.6, lid + 0.6);
			g.fill();
			crumbs(g, rise);
			if (this.up.x > 0.5) this.paws(g, lid);
			g.restore();
		}
		if (this.flying) {
			g.save();
			g.globalAlpha = clamp(this.flying.life * 2, 0, 1);
			g.translate(this.flying.x, this.flying.y);
			g.rotate(this.flying.turn);
			g.scale(k, k);
			paintHelmet(g);
			g.restore();
		}
	}
	/** From the hole's edge at the origin upwards. */
	private drawMole(g: CanvasRenderingContext2D): void {
		const { stage } = this.world;
		const look = glance(stage, this.x, this.floor - 20);
		const stunned = this.mode === "stunned";
		if (this.mode === "peace") this.flag(g);
		g.fillStyle = fur(g);
		g.beginPath();
		g.moveTo(-8.4, 6);
		g.bezierCurveTo(-9.4, -8, -7.4, -18.6, 0, -18.6);
		g.bezierCurveTo(7.4, -18.6, 9.4, -8, 8.4, 6);
		g.fill();
		g.fillStyle = "rgba(255, 235, 250, 0.2)";
		g.beginPath();
		g.ellipse(-3.6, -14, 2.7, 1.5, -0.6, 0, TAU);
		g.fill();
		g.save();
		g.translate(look.x * 1.7, look.y * 1.1);
		g.fillStyle = "#c9b3c9";
		g.beginPath();
		g.ellipse(0, -6.4, 5.4, 4.2, 0, 0, TAU);
		g.fill();
		g.fillStyle = "#5b2f45";
		g.beginPath();
		if (this.smug > 0) {
			g.moveTo(-2.6, -4.8);
			g.quadraticCurveTo(0.8, -2.4, 3.4, -5.8);
			g.quadraticCurveTo(0.6, -3.8, -2.6, -4.8);
		} else if (this.mode === "peace") g.arc(0, -5.2, 2.2, 0, Math.PI);
		else g.ellipse(0, -4.4, stunned ? 1.7 : 1.1, stunned ? 2 : 0.8, 0, 0, TAU);
		g.fill();
		if (this.mode !== "stunned") {
			g.fillStyle = "#fffdf5";
			g.fillRect(-1.1, -5, 1, 1.5);
			g.fillRect(0.15, -5, 1, 1.5);
		}
		g.strokeStyle = "rgba(255, 245, 255, 0.55)";
		g.lineWidth = 0.35;
		g.beginPath();
		for (const s of [-1, 1])
			for (const y of [-1, 0.6]) {
				g.moveTo(s * 3.4, -7 + y * 0.5);
				g.lineTo(s * 9, -7.4 + y * 2.4);
			}
		g.stroke();
		g.fillStyle = nose(g);
		g.beginPath();
		g.ellipse(0, -8.4, 2.7, 2.1, 0, 0, TAU);
		g.fill();
		g.fillStyle = "rgba(255, 255, 255, 0.75)";
		g.beginPath();
		g.ellipse(-0.8, -9.2, 0.8, 0.5, -0.3, 0, TAU);
		g.fill();
		if (stunned) dazed(g);
		else {
			const lid = this.smug > 0 || this.mode === "peace" ? 1 : this.blink.lid;
			glasses(g);
			eye(g, -3.3 + look.x * 0.5, -12 + look.y * 0.4, 1.35, lid, look);
			eye(g, 3.3 + look.x * 0.5, -12 + look.y * 0.4, 1.35, lid, look);
		}
		g.restore();
		if (this.helmet) {
			g.translate(0, -15.4);
			g.rotate(Math.sin(stage.t * 2) * 0.03);
			g.scale(1.45, 1.45);
			paintHelmet(g);
		}
	}
	private paws(g: CanvasRenderingContext2D, lid: number): void {
		for (const s of [-1, 1]) {
			g.fillStyle = "#f0a5a8";
			g.beginPath();
			g.ellipse(s * 7.8, lid + 1.4, 3, 2, s * 0.35, 0, TAU);
			g.fill();
			g.strokeStyle = "#fff0e8";
			g.lineWidth = 0.8;
			g.lineCap = "round";
			g.beginPath();
			for (const x of [-1.5, 0, 1.5]) {
				g.moveTo(s * 7.8 + x, lid + 2.6);
				g.lineTo(s * 7.8 + x * 1.2, lid + 4);
			}
			g.stroke();
		}
	}
	private flag(g: CanvasRenderingContext2D): void {
		const wave = Math.sin(this.world.stage.t * 7);
		g.save();
		g.translate(9, 0);
		g.rotate(0.24 + wave * 0.13);
		g.strokeStyle = "#a9784c";
		g.lineWidth = 1.2;
		g.lineCap = "round";
		g.beginPath();
		g.moveTo(0, 2);
		g.lineTo(0, -27);
		g.stroke();
		g.fillStyle = "#ffffff";
		g.strokeStyle = "rgba(120, 130, 170, 0.6)";
		g.lineWidth = 0.4;
		g.beginPath();
		g.moveTo(0.4, -27);
		g.quadraticCurveTo(5, -29 - wave * 2, 13, -26.6 + wave * 1.6);
		g.lineTo(12.6, -18.4 + wave * 1.6);
		g.quadraticCurveTo(5, -20.6 - wave * 2, 0.4, -18.6);
		g.closePath();
		g.fill();
		g.stroke();
		g.restore();
	}
}

const soilBack = linear(0, -12, 0, 2, "#6d4a33", "#4a3021");
const soilFront = linear(-12, -10, 10, 3, "#a87a52", "#7c5438", "#553723");
const fur = radial(-3, -14, 24, "#a08cab", "#6f5c7d", "#43354f");
const nose = radial(-0.8, -9.4, 4, "#ffc3cc", "#f27f96", "#c9506c");
const helmetFill = linear(-6, -7, 5, 1, "#fff0a0", "#ffc93a", "#dd8a12");

function hillPath(g: CanvasRenderingContext2D, rise: number): void {
	g.beginPath();
	g.moveTo(-20, 0.6);
	g.bezierCurveTo(-15, -3 * rise, -13, -11.6 * rise, -7, -12.4 * rise);
	g.quadraticCurveTo(0, -14 * rise, 7, -12.4 * rise);
	g.bezierCurveTo(13, -11.6 * rise, 15, -3 * rise, 20, 0.6);
}
function crumbs(g: CanvasRenderingContext2D, rise: number): void {
	for (const [color, list] of [
		["rgba(222, 178, 130, 0.75)", [[-10, -5, 1.3], [-3, -2.6, 1.1], [6, -4, 1.4], [12, -1.6, 1], [-14.6, -1.6, 0.9]]],
		["rgba(60, 35, 25, 0.5)", [[-7, -2, 1.1], [1.6, -4.4, 1], [9.4, -1.8, 1.2], [-12, -3, 0.9]]],
	] as const) {
		g.fillStyle = color;
		g.beginPath();
		for (const [x, y, r] of list) {
			g.moveTo(x + r, y * rise);
			g.ellipse(x, y * rise, r, r * 0.75, 0, 0, TAU);
		}
		g.fill();
	}
}
function glasses(g: CanvasRenderingContext2D): void {
	g.fillStyle = "rgba(255, 255, 255, 0.92)";
	g.strokeStyle = "#ffc24a";
	g.lineWidth = 0.75;
	g.beginPath();
	g.arc(-3.3, -12, 2.7, 0, TAU);
	g.moveTo(6, -12);
	g.arc(3.3, -12, 2.7, 0, TAU);
	g.fill();
	g.stroke();
	g.beginPath();
	g.moveTo(-0.7, -12.4);
	g.lineTo(0.7, -12.4);
	g.stroke();
}
/** Crosses for eyes. */
function dazed(g: CanvasRenderingContext2D): void {
	g.strokeStyle = "#fff4e0";
	g.lineWidth = 0.95;
	g.lineCap = "round";
	g.beginPath();
	for (const x of [-3.3, 3.3]) {
		g.moveTo(x - 1.4, -13.4);
		g.lineTo(x + 1.4, -10.6);
		g.moveTo(x + 1.4, -13.4);
		g.lineTo(x - 1.4, -10.6);
	}
	g.stroke();
}
function paintHelmet(g: CanvasRenderingContext2D): void {
	g.fillStyle = helmetFill(g);
	g.beginPath();
	g.moveTo(-5.4, 0);
	g.bezierCurveTo(-5.4, -7.4, 5.4, -7.4, 5.4, 0);
	g.fill();
	g.fillStyle = "#e29a1c";
	g.beginPath();
	g.ellipse(0, 0.1, 7, 1.25, 0, 0, TAU);
	g.fill();
	g.fillStyle = "#ffe27a";
	g.beginPath();
	g.ellipse(0, -0.25, 6.6, 0.75, 0, 0, TAU);
	g.fill();
	g.strokeStyle = "rgba(255, 255, 255, 0.6)";
	g.lineWidth = 1.1;
	g.lineCap = "round";
	g.beginPath();
	g.moveTo(-2.9, -2);
	g.quadraticCurveTo(-2.4, -4.2, -0.8, -4.8);
	g.stroke();
}
