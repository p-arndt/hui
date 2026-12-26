/** The squirrel in the hollow: fetches nuts, nibbles, buries them for winter, and scolds who shakes the tree. */
import type { Item } from "./autumn-loose";
import { paintItem } from "./autumn-loose";
import { HOLLOW } from "./autumn-tree";
import type { Actor, World } from "./autumn-world";
import { contactShadow, oval, ribbon } from "./autumn-world";
import { between, clamp, lerp, Spring } from "./kit";
import type { Cursor, Point } from "./stage";

type Mood = "home" | "scold" | "down" | "seek" | "nibble" | "bury" | "dig" | "flee" | "up";

const RUN = 105;
const FLEE = 170;
const CLIMB_SECONDS = 0.75;
const NIBBLE_SECONDS = 3;
const DIG_SECONDS = 1.5;
/** Hop length on the ground, in radians of the hop per unit. */
const HOP_RATE = 0.17;
const FIRST_LOOK = 1.3;
const MAX_SPROUTS = 4;
const SPROUTS_AFTER = 14;
const SPROUT_LIFE = 150;
/** Scolding this often in a row ends with a nut flying at the pointer. */
const PATIENCE = 2;

interface Sprout {
	x: number;
	age: number;
	sway: Spring;
}

export class Squirrel implements Actor {
	mood: Mood = "home";
	x: number;
	/** Height above the ground, in hops. */
	private y = 0;
	private vy = 0;
	private climb = 1;
	private left = 0;
	private dir = 1;
	private facing = new Spring(1, 1, 200, 18);
	private target: Item | null = null;
	private nut: "acorn" | "chestnut" | null = null;
	private spot = 0;
	private hop = 0;
	private running = 0;
	private tail = new Spring(0, 0, 90, 7);
	/** How far the head is out of the hollow. */
	private peek = new Spring(0, 0, 150, 12);
	private nextPeek = FIRST_LOOK;
	private out = false;
	private blink = 2;
	private scolded = 0;
	private rest = 0;
	sprouts: Sprout[] = [];

	constructor(private world: World) {
		this.x = world.tree.x;
	}
	private get size(): number {
		return this.world.layout.figure;
	}
	private get foot(): number {
		return this.world.tree.x + 11 * this.world.tree.size;
	}
	resize(): void {
		const { stage, stretch } = this.world;
		const { w } = stage;
		this.x = clamp(this.x * stretch, 8, Math.max(8, w - 8));
		this.spot = clamp(this.spot * stretch, 8, Math.max(8, w - 8));
		for (const s of this.sprouts) s.x = clamp(s.x * stretch, 6, Math.max(6, w - 6));
	}
	private enter(mood: Mood, seconds = 0): void {
		this.mood = mood;
		this.left = seconds;
	}

	/** Somebody shakes the tree. */
	scold(): void {
		if (this.mood !== "home") return;
		this.enter("scold", 2.3);
		this.scolded++;
		this.out = true;
	}

	step(dt: number): void {
		this.left -= dt;
		this.blink -= dt;
		if (this.blink < -0.12) this.blink = between(1, 4);
		this.facing.target = this.dir;
		this.facing.step(dt);
		this.tail.step(dt);
		this.running += (0 - this.running) * Math.min(1, dt * 9);
		this.vy -= 900 * dt;
		this.y = Math.max(0, this.y + this.vy * dt);
		if (this.y === 0) this.vy = 0;
		if (this.mood === "scold") this.rant();
		else this[this.mood](dt);
		this.peek.target = this.out ? 1 : 0;
		this.peek.step(dt);
		for (const s of this.sprouts) {
			s.age += dt;
			s.sway.target = this.world.weather.at(s.x) * 0.002;
			s.sway.step(dt);
		}
		if (this.sprouts.length > 0 && this.sprouts[0].age > SPROUT_LIFE) this.sprouts.shift();
	}

	private findNut(): Item | null {
		return this.world.loose.items.find((i) => (i.kind === "acorn" || i.kind === "chestnut") && !i.held && i.still > 0.9) ?? null;
	}
	private home(dt: number): void {
		const { stage, tree } = this.world;
		const at = tree.place(HOLLOW.x, HOLLOW.y);
		const { pointer } = stage;
		// Curious from afar, gone when the hand comes close.
		const close = this.world.pointerNear(at.x, at.y, 26 * tree.size);
		this.nextPeek -= dt;
		if (close) {
			this.out = false;
			this.nextPeek = 0.9;
		} else if (this.nextPeek <= 0) {
			this.out = !this.out;
			this.nextPeek = this.out ? between(4, 11) : between(2, 6);
		}
		if (pointer.inside) this.dir = pointer.x < at.x ? -1 : 1;
		this.rest -= dt;
		if (stage.t < 2.5 || this.rest > 0) return;
		this.target = this.findNut();
		if (!this.target) return;
		this.climb = 1;
		this.enter("down");
	}
	private rant(): void {
		this.tail.v += Math.sin(this.world.stage.t * 34) * 3;
		if (this.left > 0) return;
		if (this.scolded > PATIENCE) this.throwNut();
		this.out = true;
		this.nextPeek = 2;
		this.enter("home");
	}
	/** Enough is enough. */
	private throwNut(): void {
		this.scolded = 0;
		this.rest = 5;
		const { tree, stage, loose } = this.world;
		const from = tree.place(HOLLOW.x + 8, HOLLOW.y + 4);
		const seconds = 0.55;
		const aim = stage.pointer.inside ? stage.pointer : { x: from.x + 120, y: from.y };
		const vx = clamp((aim.x - from.x) / seconds, -420, 420);
		loose.add("acorn", from.x, from.y, vx, clamp((aim.y - from.y) / seconds - 450 * seconds, -520, 60));
	}
	private down(dt: number): void {
		this.out = false;
		this.climb -= dt / CLIMB_SECONDS;
		this.running = 1;
		if (this.climb > 0) return;
		this.climb = 0;
		this.x = this.foot;
		this.enter("seek");
	}
	private up(dt: number): void {
		this.climb += dt / CLIMB_SECONDS;
		this.running = 1;
		if (this.climb < 1) return;
		this.nut = null;
		this.climb = 1;
		this.nextPeek = 0.5;
		this.rest = between(1, 3);
		this.enter("home");
	}
	private runTo(x: number, speed: number, dt: number): boolean {
		const way = x - this.x;
		if (Math.abs(way) < 3) return true;
		this.dir = Math.sign(way);
		const pace = speed * (0.6 + 0.4 * this.size);
		this.x += clamp(way, -pace * dt, pace * dt);
		this.hop += pace * dt * HOP_RATE;
		this.running = Math.min(1, this.running + dt * 14);
		if (this.world.leaves.heightAt(this.x) > 1 && Math.random() < 0.07) this.world.leaves.explode(this.x, 6, 0.35, 0.4);
		return false;
	}
	private seek(dt: number): void {
		const nut = this.target;
		if (!nut || nut.held || !this.world.loose.items.includes(nut)) {
			this.target = this.findNut();
			if (!this.target) this.enter("flee");
			return;
		}
		if (!this.runTo(nut.x - Math.sign(nut.x - this.x) * 5, RUN, dt)) return;
		if (Math.abs(nut.y - (this.world.ground - nut.r)) > 14) return;
		this.world.loose.remove(nut);
		this.target = null;
		this.nut = nut.kind === "chestnut" ? "chestnut" : "acorn";
		this.tail.v += 5;
		this.enter("nibble", NIBBLE_SECONDS * between(0.6, 1));
	}
	private nibble(): void {
		if (Math.random() < 0.06) this.world.dust.add({ x: this.x + this.dir * 7 * this.size, y: this.world.ground - 13 * this.size, vx: between(-25, 25), vy: -20, size: 0.7, color: "#d9ab6c", life: 0.6 });
		if (Math.random() < 0.02) this.tail.v += between(-4, 4);
		if (this.left > 0) return;
		this.spot = this.buryPlace();
		this.enter("bury");
	}
	private buryPlace(): number {
		const { stage, puddle, layout } = this.world;
		const lo = Math.min(this.foot + 30, stage.w * 0.4);
		for (let tries = 0; tries < 8; tries++) {
			const x = clamp(this.x + between(35, 130) * (Math.random() < 0.5 ? -1 : 1), lo, Math.max(lo, stage.w - 12));
			if (puddle.wetness(x) === 0 && !layout.pumpkins.some((p) => Math.abs(p.x - x) < p.r + 6)) return x;
		}
		return lo;
	}
	private bury(dt: number): void {
		if (this.runTo(this.spot, RUN * 0.8, dt)) this.enter("dig", DIG_SECONDS);
	}
	private dig(): void {
		const { dust, ground, leaves } = this.world;
		if (Math.random() < 0.5) dust.add({ x: this.x + this.dir * 5 * this.size, y: ground, vx: -this.dir * between(20, 90), vy: -between(60, 170), size: between(0.7, 1.7), color: Math.random() < 0.5 ? "#7a5534" : "#a07a4c", life: 0.6 });
		if (Math.random() < 0.05) leaves.explode(this.x + this.dir * 5, 7, 0.4, 0.5);
		if (this.left > 0) return;
		if (this.nut === "acorn") {
			if (this.sprouts.length >= MAX_SPROUTS) this.sprouts.shift();
			this.sprouts.push({ x: this.x + this.dir * 7 * this.size, age: 0, sway: new Spring(0, 0, 110, 6) });
		}
		this.nut = null;
		this.target = this.findNut();
		this.enter(this.target ? "seek" : "flee");
	}
	/** Back to the tree, at a run when frightened. */
	private flee(dt: number): void {
		if (!this.runTo(this.foot, this.left > 0 ? FLEE : RUN, dt)) return;
		this.climb = 0;
		this.enter("up");
	}

	private get onTree(): boolean {
		return this.mood === "up" || this.mood === "down";
	}
	private get inside(): boolean {
		return this.mood === "home" || this.mood === "scold";
	}
	private hit(p: Point): boolean {
		if (this.inside) {
			const at = this.world.tree.place(HOLLOW.x, HOLLOW.y);
			return Math.hypot(p.x - at.x, p.y - at.y) < 8 * this.world.tree.size + 2;
		}
		const y = this.onTree ? this.climb * HOLLOW.y * this.world.tree.size : this.y;
		return Math.hypot(p.x - this.x, p.y - (this.world.ground - y - 10 * this.size)) < 13 * this.size;
	}
	private sproutAt(p: Point): Sprout | undefined {
		return this.sprouts.find((s) => s.age > SPROUTS_AFTER + 1 && Math.abs(s.x - p.x) < 7 && p.y > this.world.ground - 20 * this.size && p.y < this.world.ground);
	}
	hover(p: Point): Cursor | null {
		return this.hit(p) || this.sproutAt(p) ? "pointer" : null;
	}
	/** In the hollow he pays a nut to be left in peace; on the ground he leaps and runs. */
	press(p: Point): boolean | undefined {
		const { loose, dust, ground, tree } = this.world;
		if (this.hit(p)) {
			if (this.inside) {
				const at = tree.place(HOLLOW.x, HOLLOW.y);
				loose.add(Math.random() < 0.6 ? "acorn" : "chestnut", at.x + 5, at.y, between(50, 130), -between(90, 190));
				this.out = false;
				this.nextPeek = 1.2;
				this.rest = 3;
				this.enter("home");
			} else if (!this.onTree) {
				if (this.nut) loose.add(this.nut, this.x, ground - 14 * this.size, this.dir * 40, -160);
				this.nut = null;
				this.vy = 260;
				this.tail.v += 14;
				this.enter("flee", 4);
			}
			return true;
		}
		const sprout = this.sproutAt(p);
		if (!sprout) return undefined;
		this.sprouts.splice(this.sprouts.indexOf(sprout), 1);
		dust.burst(sprout.x, ground, 10, 110, () => ({ color: Math.random() < 0.6 ? "#7a5534" : "#8fb04a", size: between(0.8, 1.7), life: 0.7 }));
		loose.add("acorn", sprout.x, ground - 8, between(-40, 40), -250);
		return true;
	}
	busy(): boolean {
		return !this.inside && this.mood !== "nibble";
	}

	/** Behind the crown: in the hollow and on the trunk. */
	drawInTree(g: CanvasRenderingContext2D): void {
		const { tree, stage } = this.world;
		if (this.onTree) {
			const p = tree.place(HOLLOW.x + 7 * (1 - this.climb), HOLLOW.y * this.climb + 2);
			g.save();
			g.translate(p.x + 3, p.y);
			g.rotate(this.mood === "up" ? -Math.PI / 2 : Math.PI / 2);
			g.scale(this.size * 0.85, this.size * 0.85 * (this.mood === "up" ? 1 : -1));
			this.hop += 0.2;
			this.drawBody(g, 1);
			g.restore();
			return;
		}
		if (!this.inside || this.peek.x < 0.02) return;
		const at = tree.place(HOLLOW.x, HOLLOW.y);
		const mad = this.mood === "scold";
		const s = tree.size * 1.12;
		g.save();
		g.translate(at.x, at.y);
		g.rotate(tree.lean.x * 0.25);
		g.scale(s, s);
		g.save();
		g.beginPath();
		g.ellipse(0, 0, 5, 6, 0, 0, Math.PI);
		g.lineTo(-12, -20);
		g.lineTo(14, -20);
		g.closePath();
		g.clip();
		const rise = clamp(this.peek.x, 0, 1.15);
		const shiver = mad ? Math.sin(stage.t * 48) * 0.7 : 0;
		g.translate(shiver + rise * 0.8, 13 - rise * 13);
		g.scale(this.facing.x < 0 ? -1 : 1, 1);
		g.fillStyle = "#a94f24";
		oval(g, -0.4, 6.4, 4.4, 5.6);
		this.drawHead(g, mad);
		g.restore();
		if (mad) drawTemper(g, this.dir * 8, -7, stage.t, stage.dark);
		g.restore();
	}
	drawOnGround(g: CanvasRenderingContext2D): void {
		this.drawSprouts(g);
		if (this.inside || this.onTree) return;
		const { ground } = this.world;
		const hop = Math.abs(Math.sin(this.hop)) * 6 * this.running * this.size + this.y;
		contactShadow(g, this.x, ground + 0.8, 9 * this.size, hop / 50);
		g.save();
		g.translate(this.x, ground + 1 - hop);
		const turn = this.facing.x;
		g.scale((Math.sign(turn) || 1) * Math.max(0.25, Math.abs(turn)) * this.size, this.size);
		// Nose up on take-off, down on landing.
		g.rotate(-Math.cos(this.hop) * Math.sign(Math.sin(this.hop) || 1) * 0.24 * this.running);
		this.drawBody(g, this.running);
		g.restore();
	}
	/** Facing right on y = 0; run goes from sitting upright (0) to a full gallop (1). */
	private drawBody(g: CanvasRenderingContext2D, run: number): void {
		const { t } = this.world.stage;
		const digging = this.mood === "dig";
		const low = digging ? 0.75 : run;
		const wave = Math.sin(t * 2.3) * 0.5 + this.tail.x + Math.sin(this.hop * 2) * 1.6 * run;
		const tail: number[] = [];
		for (let i = 0; i < TAIL_SIT.length; i += 2) {
			const k = (i / TAIL_SIT.length) ** 1.4;
			tail.push(lerp(TAIL_SIT[i], TAIL_RUN[i], run) + wave * k * lerp(1.6, 0.4, run), lerp(TAIL_SIT[i + 1], TAIL_RUN[i + 1], run) + wave * k * lerp(0.4, 2.4, run));
		}
		const fur = g.createLinearGradient(-16, -22, 0, 0);
		fur.addColorStop(0, "#f09a52");
		fur.addColorStop(0.55, "#c9622c");
		fur.addColorStop(1, "#8b3c1a");
		g.fillStyle = fur;
		ribbon(g, tail, TAIL_WIDTHS);
		g.fill();
		g.fillStyle = "rgba(255,205,146,0.5)";
		ribbon(g, tail, TAIL_LIGHT);
		g.fill();
		const pitch = lerp(-1.25, -0.2, low);
		const cx = -3 + Math.cos(pitch) * 8.5;
		const cy = -5.4 + Math.sin(pitch) * 8.5;
		const scratch = digging ? Math.sin(t * 38) * 2.4 : 0;
		const stride = Math.sin(this.hop * 2) * 4 * run;
		g.strokeStyle = "#8b3c1a";
		g.lineCap = "round";
		g.lineWidth = 2.2;
		g.beginPath();
		if (low > 0.3) {
			g.moveTo(cx - 1, cy + 2);
			g.lineTo(cx + 2 + stride - scratch, -0.8);
		}
		g.stroke();
		const coat = g.createLinearGradient(-2, -16, 4, 0);
		coat.addColorStop(0, "#dd7b3a");
		coat.addColorStop(1, "#a94c22");
		g.fillStyle = coat;
		oval(g, (cx - 3) / 2, (cy - 5.4) / 2, 7.4, 4.6, pitch);
		g.fillStyle = "#fbe6c8";
		oval(g, (cx - 3) / 2 + 2.2, (cy - 5.4) / 2 + 1.2, 5.2, 2.5, pitch);
		g.fillStyle = coat;
		oval(g, -3.4, -4.6, 5, 4.6);
		g.fillStyle = "#8b3c1a";
		oval(g, -1.4 - stride * 0.8, -0.9, 3.9, 1.3, run * -0.2);
		g.save();
		g.translate(cx + lerp(2, 3.8, low), cy - lerp(4.4, 1.6, low));
		g.rotate(digging ? 0.55 : this.mood === "nibble" ? 0.12 + Math.sin(t * 24) * 0.03 : 0);
		this.drawHead(g, false);
		g.restore();
		g.strokeStyle = "#c9622c";
		g.lineWidth = 2;
		g.beginPath();
		g.moveTo(cx + 0.6, cy + 1.8);
		if (low > 0.3) g.lineTo(cx + 4.4 - stride + scratch, -0.6);
		else g.quadraticCurveTo(cx + 3.6, cy + 4, cx + 5.6, cy + 0.6);
		g.stroke();
		if (!this.nut || digging) return;
		g.save();
		g.translate(cx + lerp(6.8, 8.4, low), cy + lerp(0, -0.6, low));
		g.scale(0.72, 0.72);
		g.rotate(-0.3);
		paintItem(g, this.world, this.nut);
		g.restore();
	}
	private drawHead(g: CanvasRenderingContext2D, mad: boolean): void {
		const { pointer: p, t } = this.world.stage;
		g.fillStyle = "#a34a20";
		for (const x of [-2.6, 0.4]) {
			g.beginPath();
			g.moveTo(x - 1.4, -2.6);
			g.quadraticCurveTo(x - 1.6, -7, x - 0.8, -9.2);
			g.quadraticCurveTo(x + 1.6, -6.4, x + 1.8, -2.8);
			g.fill();
		}
		const fur = g.createRadialGradient(-1, -2.4, 0.5, 0, 0, 6);
		fur.addColorStop(0, "#f1a05c");
		fur.addColorStop(1, "#bf5a28");
		g.fillStyle = fur;
		oval(g, 0, 0, 4.7, 4.2);
		oval(g, 3, 1, 2.6, 2);
		g.fillStyle = "#fdeed6";
		oval(g, 2.4, 2, 2.9, 1.7, 0.1);
		g.fillStyle = "rgba(240,110,84,0.45)";
		oval(g, 0.4, 1.7, 1.2, 0.8);
		g.fillStyle = "#2b130c";
		oval(g, 5.3, 0.2, 0.95, 0.75);
		g.strokeStyle = "#5b2a16";
		g.lineWidth = 0.6;
		g.beginPath();
		if (mad) {
			g.fillStyle = "#6d1f18";
			oval(g, 3.7, 2.8, 1, 0.5 + Math.abs(Math.sin(t * 22)) * 1.2);
		} else {
			g.moveTo(4.9, 1.8);
			g.quadraticCurveTo(4, 2.8, 2.8, 2.2);
			g.stroke();
		}
		if (this.blink < 0 && !mad) {
			g.beginPath();
			g.arc(1.6, -0.9, 1.2, 0.2, Math.PI - 0.2);
			g.stroke();
			return;
		}
		g.fillStyle = "#1c0c08";
		oval(g, 1.6, -0.9, 1.35, 1.55);
		g.fillStyle = "#fff";
		const up = p.inside ? clamp((p.y - (this.world.ground - 25)) / 200, -0.5, 0.3) : 0;
		oval(g, 2.1, -1.4 + up, 0.55, 0.6);
		if (!mad) return;
		g.strokeStyle = "#4a1d10";
		g.lineWidth = 0.9;
		g.beginPath();
		g.moveTo(-0.4, -3.4);
		g.lineTo(3.2, -2.3);
		g.stroke();
	}
	private drawSprouts(g: CanvasRenderingContext2D): void {
		const { ground } = this.world;
		for (const s of this.sprouts) {
			g.save();
			g.translate(s.x, ground + 0.8);
			g.fillStyle = "#6b4a2c";
			oval(g, 0, 0, 4.5, 1.5);
			const k = clamp((s.age - SPROUTS_AFTER) / 3, 0, 1) * Math.min(1, (SPROUT_LIFE - s.age) * 0.5) * this.size;
			if (k > 0.01) {
				g.rotate(s.sway.x + Math.sin(s.age * 1.3) * 0.05);
				g.scale(k, k);
				g.strokeStyle = "#7d9a3d";
				g.lineWidth = 1.2;
				g.lineCap = "round";
				g.beginPath();
				g.moveTo(0, 0);
				g.quadraticCurveTo(1.5, -6, 0, -12);
				g.stroke();
				for (const [x, y, turn, tone] of [
					[-3.2, -9.4, 0.5, "#8fb04a"],
					[3.4, -11, -0.5, "#a9c45c"],
					[0.4, -15, 1.5, "#bdd36c"],
				] as const) {
					g.fillStyle = tone;
					oval(g, x, y, 3.8, 1.9, turn);
				}
			}
			g.restore();
		}
	}
}

/** The middle line of the tail, from its root: upright with a curl, and streaming behind. */
const TAIL_SIT = [-4, -3, -10, -3.4, -14.5, -8.5, -14, -16, -10.4, -21.6, -13, -26, -17, -25];
const TAIL_RUN = [-5, -6, -11, -8.4, -16.5, -11, -22, -11.6, -27, -10.4, -31, -10, -34, -11];
const TAIL_WIDTHS = [1.6, 3.8, 5.2, 5.6, 5.2, 3.8, 1.2];
const TAIL_LIGHT = [0.4, 1.4, 2.2, 2.6, 2.4, 1.5, 0.3];

/** Strokes of temper around an angry head. */
function drawTemper(g: CanvasRenderingContext2D, x: number, y: number, t: number, dark: boolean): void {
	g.strokeStyle = dark ? "#ffd27a" : "#b8451f";
	g.lineWidth = 1.2;
	g.lineCap = "round";
	const side = Math.sign(x);
	g.beginPath();
	for (let i = 0; i < 3; i++) {
		const a = -0.75 + i * 0.5;
		const near = 2.6 + Math.abs(Math.sin(t * 15 + i)) * 1.6;
		g.moveTo(x + side * Math.cos(a) * near, y + Math.sin(a) * near + 3);
		g.lineTo(x + side * Math.cos(a) * (near + 4.4), y + Math.sin(a) * (near + 4.4) + 3);
	}
	g.stroke();
}
