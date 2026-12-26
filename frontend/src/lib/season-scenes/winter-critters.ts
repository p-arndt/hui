/** The visitor: a penguin that passes through on its belly. */
import { between, clamp, distance, lerp, moveBody, Spring, TAU } from "./kit";
import type { Point } from "./stage";
import type { Item, ItemKind, Wearer } from "./winter-items";
import { carry, type Ball, type Loose, type World } from "./winter-world";

type G = CanvasRenderingContext2D;

/** Body height of the standing penguin in units, before scaling. */
const TALL = 25;

export class Penguin implements Loose, Wearer {
	x = -100;
	y = 0;
	vx = 0;
	vy = 0;
	r = 9;
	held: Point | null = null;
	dress: Partial<Record<ItemKind, Item>> = {};
	mode: "away" | "sliding" | "standing" | "walking" | "airborne" | "leaving" = "away";
	private left = between(9, 16);
	/** 0 upright, 1 flat on its belly. */
	private pose = new Spring(1, 1, 110, 12);
	private squash = new Spring(0, 0, 220, 10);
	private tumble = 0;
	private way = 1;
	private flap = 0;
	private look: Point = { x: 1, y: 0 };
	private errands = 0;
	private target: Ball | null = null;
	private walkTo = 0;
	private blinkIn = 2;

	get here(): boolean {
		return this.mode !== "away";
	}
	get moving(): boolean {
		return this.here && (this.mode !== "standing" || !!this.held);
	}
	get headSize(): number {
		return this.r * 0.74;
	}

	spot(kind: ItemKind): { x: number; y: number; turn: number } | null {
		if (!this.here || kind !== "hat") return null;
		if (this.flat) {
			const k = this.r / 9;
			return { x: this.x + this.way * 10 * k, y: this.y - 10.5 * k, turn: this.way * 0.16 };
		}
		return { ...this.point(0, -TALL * 0.93), turn: this.angle() * 0.6 };
	}

	/** On its belly, rather than on its feet or head over heels. */
	private get flat(): boolean {
		return this.pose.x > 0.55 && !this.held && this.mode !== "airborne";
	}

	private angle(): number {
		return this.tumble + this.way * this.pose.x * 1.42;
	}
	/** A point of its body, given as if it stood upright. */
	private point(px: number, py: number): Point {
		const k = this.r / 9;
		const a = this.angle();
		const oy = py + TALL * 0.4;
		return { x: this.x + (px * Math.cos(a) - oy * Math.sin(a)) * k, y: this.y + (px * Math.sin(a) + oy * Math.cos(a)) * k };
	}

	contains(p: Point): boolean {
		if (this.flat) return this.here && Math.abs(p.x - this.x) < this.r * 1.9 && Math.abs(p.y - this.y) < this.r * 1.2;
		return this.here && (distance(p, this) < this.r * 1.35 || distance(p, this.point(0, -TALL * 0.8)) < this.r * 0.8);
	}

	enter(world: World): void {
		if (this.here) return;
		this.r = 9 * world.k;
		this.way = Math.random() < 0.5 ? -1 : 1;
		this.x = this.way > 0 ? -20 * world.k : world.stage.w + 20 * world.k;
		this.y = world.floorAt(this.x) - this.r * 0.8;
		this.vx = this.way * Math.min(330, Math.sqrt(2 * 120 * between(0.3, 0.7) * world.stage.w) + 40);
		this.vy = 0;
		this.pose.x = this.pose.target = 1;
		this.tumble = 0;
		this.errands = Math.floor(between(1, 3));
		this.mode = "sliding";
	}

	click(): void {
		if (this.mode === "airborne") return;
		this.pose.target = 0;
		this.vy = -230;
		this.vx *= 0.4;
		this.squash.v = -3;
		this.mode = "airborne";
	}

	/** Struck by a ball or run over. */
	hit(vx: number): void {
		this.vx = vx * 0.5;
		this.vy = -200;
		this.mode = "airborne";
	}

	letGo(): void {
		this.mode = "airborne";
	}

	step(dt: number, world: World): void {
		this.flap += dt * (this.held || this.mode === "airborne" ? 30 : 9);
		this.blinkIn -= dt;
		if (this.blinkIn < 0) this.blinkIn = between(1.5, 4.5);
		this.pose.step(dt);
		this.squash.step(dt);
		if (this.mode === "away") {
			this.left -= dt;
			if (this.left <= 0) this.enter(world);
			return;
		}
		const { pointer } = world.stage;
		const d = distance(pointer, this) + 30;
		this.look.x = lerp(this.look.x, pointer.inside ? (pointer.x - this.x) / d : this.way * 0.7, dt * 6);
		this.look.y = lerp(this.look.y, pointer.inside ? (pointer.y - this.y) / d : 0, dt * 6);
		if (this.held) {
			carry(this, dt, 18);
			this.pose.target = 0;
			this.tumble = lerp(this.tumble, clamp(this.vx * 0.0015, -0.9, 0.9), dt * 9);
			return;
		}
		if (this.mode === "airborne") return this.fall(dt, world);
		this.y = lerp(this.y, world.floorAt(this.x) - this.r * (0.62 + 0.5 * (1 - this.pose.x)), Math.min(1, dt * 22));
		if (this.mode === "sliding" || this.mode === "leaving") this.slide(dt, world);
		else if (this.mode === "walking") this.walk(dt, world);
		else this.stand(dt, world);
	}

	private fall(dt: number, world: World): void {
		const hit = moveBody(this, world.stage, dt, { bounce: 0.34, friction: 1.5, floor: world.floorAt(this.x) });
		this.tumble += clamp(this.vx * 0.02, -9, 9) * dt * (Math.abs(this.vx) > 140 ? 1 : 0.1);
		if (hit > 100) {
			world.puff(this.x, this.y + this.r, 7, 60, 0, -30);
			this.squash.v += 4;
		}
		if (this.y < world.floorAt(this.x) - this.r - 1 || hit > 60) return;
		const upright = Math.round(this.tumble / TAU) * TAU;
		this.tumble = lerp(this.tumble, upright, 0.35);
		if (Math.abs(this.tumble - upright) > 0.05) return;
		this.tumble = 0;
		if (Math.abs(this.vx) > 90) {
			this.way = Math.sign(this.vx);
			this.pose.target = 1;
			this.mode = "sliding";
		} else this.rise();
	}

	private rise(): void {
		this.mode = "standing";
		this.pose.target = 0;
		this.left = between(1.6, 3.4);
	}

	private slide(dt: number, world: World): void {
		const leaving = this.mode === "leaving";
		if (leaving) {
			if (this.pose.x > 0.8) this.vx = clamp(this.vx + this.way * 420 * dt, -340, 340);
		} else this.vx -= Math.sign(this.vx) * Math.min(Math.abs(this.vx), 120 * dt);
		this.x += this.vx * dt;
		if (Math.abs(this.vx) > 90 && Math.random() < dt * 26) world.puff(this.x + this.way * this.r, world.floorAt(this.x), 1, 26, this.vx * 0.35, -46);
		world.snow.carve(this.x, this.r * 0.7, 9 * dt);
		const { w } = world.stage;
		const past = this.way > 0 ? this.x > w + 24 : this.x < -24;
		if (leaving && past) {
			this.mode = "away";
			this.left = between(35, 80);
			this.vx = 0;
			return;
		}
		if (leaving) return;
		if (this.x < this.r * 1.5 && this.vx < 0) this.vx *= -0.6;
		if (this.x > w - this.r * 1.5 && this.vx > 0) this.vx *= -0.6;
		if (this.vx) this.way = Math.sign(this.vx);
		const inside = this.x > this.r * 2 && this.x < w - this.r * 2;
		if (Math.abs(this.vx) < 24 && inside) this.rise();
		else if (Math.abs(this.vx) < 24) this.vx = (this.x < w / 2 ? 1 : -1) * 60;
	}

	private stand(dt: number, world: World): void {
		this.x = clamp(this.x, this.r, Math.max(this.r, world.stage.w - this.r));
		if (Math.abs(this.look.x) > 0.3) this.way = Math.sign(this.look.x);
		this.left -= dt;
		if (this.left > 0) return;
		if (this.errands-- <= 0) return this.leave(world);
		const toys = world.balls.filter((b) => b.resting && !b.on && !b.top && b.r < this.r * 1.3 && !b.held);
		this.target = toys.sort((a, b) => Math.abs(a.x - this.x) - Math.abs(b.x - this.x))[0] ?? null;
		this.walkTo = clamp(this.x + between(-90, 90) * world.k, this.r * 2, Math.max(this.r * 2, world.stage.w - this.r * 2));
		this.mode = "walking";
	}

	private leave(world: World): void {
		this.mode = "leaving";
		this.way = this.x < world.stage.w / 2 ? -1 : 1;
		this.vx = this.way * 40;
		this.pose.target = 1;
	}

	private walk(dt: number, world: World): void {
		const ball = this.target && world.balls.includes(this.target) && this.target.resting ? this.target : null;
		const goal = ball ? ball.x - Math.sign(ball.x - this.x) * (ball.r + this.r * 0.7) : this.walkTo;
		const dx = goal - this.x;
		if (Math.abs(dx) > 3) {
			this.way = Math.sign(dx);
			this.x += this.way * 36 * world.k * dt;
			return;
		}
		if (ball) {
			this.way = Math.sign(ball.x - this.x) || 1;
			ball.vx = this.way * between(170, 330);
			ball.vy = -between(120, 260);
			ball.resting = false;
			this.squash.v = 4;
			world.puff(ball.x, ball.y + ball.r, 6, 50);
			this.target = null;
		}
		this.rise();
	}

	resize(sx: number, sk: number, world: World): void {
		this.held = null;
		this.r *= sk;
		if (!this.here) return;
		this.x = clamp(this.x * sx, this.r, Math.max(this.r, world.stage.w - this.r));
		this.y = Math.min(this.y, world.floorAt(this.x) - this.r);
		if (this.mode === "airborne") this.vx = this.vy = 0;
	}

	draw(g: G, dark: boolean): void {
		if (!this.here) return;
		if (this.flat) return this.drawFlat(g, dark);
		const k = this.r / 9;
		const walking = this.mode === "walking";
		const step = walking ? Math.sin(this.flap * 1.4) : 0;
		const panic = !!this.held || this.mode === "airborne";
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.angle() + step * 0.12);
		g.scale(k * (1 + this.squash.x * 0.4), k * (1 - this.squash.x * 0.4));
		g.translate(0, TALL * 0.4);
		this.drawFeet(g, step, panic ? Math.sin(this.flap) * 2.4 : 0);
		const coat = plumage(g, dark);
		this.drawWing(g, -1, panic, coat);
		g.fillStyle = coat;
		g.beginPath();
		g.moveTo(0, -TALL);
		g.bezierCurveTo(7, -TALL, 6.6, -17.5, 7.6, -13);
		g.bezierCurveTo(9.6, -5, 7, 0, 0, 0);
		g.bezierCurveTo(-7, 0, -9.6, -5, -7.6, -13);
		g.bezierCurveTo(-6.6, -17.5, -7, -TALL, 0, -TALL);
		g.fill();
		const shift = this.pose.x > 0.5 ? this.way * 1.5 : this.look.x * 1.6;
		g.fillStyle = "#f4f8ff";
		g.beginPath();
		g.ellipse(shift * 0.8, -7.4, 5.6, 7, 0, 0, TAU);
		g.fill();
		this.drawFace(g, shift, panic);
		this.drawWing(g, 1, panic, coat);
		g.restore();
	}

	/** Seen from the side: belly down, chin up, feet trailing. Drawn heading right. */
	private drawFlat(g: G, dark: boolean): void {
		const k = this.r / 9;
		const coat = plumage(g, dark);
		const kick = Math.sin(this.flap * 1.1) * 1.4;
		g.save();
		g.translate(this.x, this.y);
		g.scale(this.way * k, k);
		g.rotate((this.pose.x - 1) * 0.9 + Math.sin(this.flap * 0.5) * 0.03);
		g.fillStyle = "#f29a38";
		for (const [y, lift] of [
			[1.5, kick],
			[3.6, -kick],
		]) {
			g.beginPath();
			g.ellipse(-14.5, y + lift * 0.5, 3.4, 1.5, 0.25 + lift * 0.12, 0, TAU);
			g.fill();
		}
		g.fillStyle = coat;
		g.beginPath();
		g.moveTo(-14.5, 1.5);
		g.bezierCurveTo(-11, -7.5, 1, -8.5, 7, -5);
		g.lineTo(11, 4);
		g.bezierCurveTo(4, 8.4, -9, 8, -14.5, 1.5);
		g.fill();
		g.fillStyle = "#f4f8ff";
		g.beginPath();
		g.moveTo(-10.5, 3.8);
		g.bezierCurveTo(-4, 2, 4, 3.4, 9.5, 0.5);
		g.lineTo(11.4, 3.4);
		g.bezierCurveTo(5, 8.2, -6, 8, -10.5, 3.8);
		g.fill();
		g.fillStyle = coat;
		g.beginPath();
		g.arc(10, -4.6, 6.4, 0, TAU);
		g.fill();
		g.save();
		// The upright face, set onto the raised head and looking ahead.
		g.translate(9.6, 14.2);
		const { x } = this.look;
		this.look.x = Math.abs(x);
		this.drawFace(g, 1.6, false);
		this.look.x = x;
		g.restore();
		g.save();
		g.translate(-1, -3);
		g.rotate(1.15 + Math.sin(this.flap * 0.7) * 0.16);
		g.fillStyle = dark ? "#2f3d6b" : "#26325a";
		g.beginPath();
		g.ellipse(-1, 5, 2.2, 6.4, 0, 0, TAU);
		g.fill();
		g.restore();
		g.restore();
	}

	private drawFeet(g: G, step: number, kick: number): void {
		g.fillStyle = "#f29a38";
		for (const side of [-1, 1]) {
			g.beginPath();
			g.ellipse(side * 3.6 + kick * side, 0.2 - Math.max(0, step * side) * 2 + Math.abs(kick) * 0.4, 3.2, 1.5, kick * 0.1, 0, TAU);
			g.fill();
		}
	}

	private drawWing(g: G, side: number, panic: boolean, coat: CanvasGradient): void {
		const lift = panic ? 1.3 + Math.sin(this.flap) * 0.7 : this.pose.x > 0.5 ? 0.75 : 0.2 + Math.max(0, Math.sin(this.flap * 0.23)) * 0.2;
		g.save();
		g.translate(side * 6.8, -14);
		g.rotate(-side * lift);
		g.fillStyle = coat;
		g.beginPath();
		g.ellipse(side * 0.6, 4.6, 2, 5.6, -side * 0.12, 0, TAU);
		g.fill();
		g.restore();
	}

	private drawFace(g: G, shift: number, panic: boolean): void {
		g.fillStyle = "#f4f8ff";
		g.beginPath();
		g.ellipse(shift - 2.3, -19.2, 2.9, 3.2, 0, 0, TAU);
		g.ellipse(shift + 2.3, -19.2, 2.9, 3.2, 0, 0, TAU);
		g.fill();
		const open = this.blinkIn < 0.12 ? 0.12 : 1;
		for (const side of [-1, 1]) {
			g.fillStyle = "#1b2138";
			g.beginPath();
			g.ellipse(shift + side * 2.1 + this.look.x * 0.5, -19.8 + this.look.y * 0.5, panic ? 1.35 : 1.05, (panic ? 1.5 : 1.2) * open, 0, 0, TAU);
			g.fill();
			g.fillStyle = "#ffffff";
			g.beginPath();
			g.arc(shift + side * 2.1 - 0.3 + this.look.x * 0.5, -20.3 + this.look.y * 0.5, 0.36 * open, 0, TAU);
			g.fill();
			g.fillStyle = "rgba(246,140,140,0.55)";
			g.beginPath();
			g.arc(shift + side * 3.9, -17.6, 1, 0, TAU);
			g.fill();
		}
		g.fillStyle = "#f29a38";
		g.beginPath();
		g.moveTo(shift - 1.7, -18.3);
		g.quadraticCurveTo(shift + this.look.x * 1.5, -19.4, shift + 1.7, -18.3);
		g.quadraticCurveTo(shift + this.look.x * 2.4, panic ? -14.4 : -15.8, shift - 1.7, -18.3);
		g.fill();
		if (!panic) return;
		g.fillStyle = "#8c3b2a";
		g.beginPath();
		g.ellipse(shift + this.look.x * 1.2, -17.2, 0.8, 0.9, 0, 0, TAU);
		g.fill();
	}
}

function plumage(g: G, dark: boolean): CanvasGradient {
	const coat = g.createLinearGradient(-9, -20, 9, 0);
	coat.addColorStop(0, dark ? "#7186b8" : "#5a6d9d");
	coat.addColorStop(0.45, dark ? "#42548a" : "#34436f");
	coat.addColorStop(1, dark ? "#2a3764" : "#1f2a4c");
	return coat;
}
