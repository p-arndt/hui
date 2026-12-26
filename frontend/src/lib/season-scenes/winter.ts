/**
 * Winter: a snowed-in clearing to play in. Roll the snow into balls, throw them, build snowmen that
 * come alive, and mind the one who stands there already. This file sets the stage and hands out the
 * presses; what things do is in the winter-*.ts next to it.
 */
import { between, clamp, distance, pick, Spring, TAU } from "./kit";
import type { Cursor, Drag, Point, Scene, Stage } from "./stage";
import { contactShadow, snowball, splat, WOOLS } from "./winter-art";
import { Balls, type Cast } from "./winter-balls";
import { Cabin } from "./winter-cabin";
import { Penguin, Robin, type Perch } from "./winter-critters";
import type { Item } from "./winter-items";
import { Pine } from "./winter-pines";
import { randomLook, Snowman } from "./winter-snowman";
import { release, World, type Loose } from "./winter-world";

const RESIDENT = [18.6, 13.6, 11.8];
const MOST_MEN = { calm: 3, wide: 4 };
/** Moving less than this between press and release is a click. */
const CLICK_SLACK = 4;
/** How far a head stretches before it comes off, in its own radii. */
const HEAD_GIVES = 1.35;

interface Flake extends Point {
	r: number;
	vx: number;
	vy: number;
	phase: number;
	/** Whirled up by the pointer rather than fallen from the sky: gone once it lands. */
	stray: boolean;
}

interface Target {
	who: object;
	cursor: Cursor;
	press: (p: Point) => Drag | boolean;
	/** What it does when the pointer comes over it. */
	nudge?: () => void;
}

interface Layout {
	cabin: number | null;
	pines: { x: number; tall: number; seed: number; lights: boolean }[];
	man: number;
}

/** Who stands where. Narrow stages keep the resident and lose the rest one by one. */
function arrange(w: number, k: number, december: boolean): Layout {
	const pines: Layout["pines"] = [];
	const add = (x: number, tall: number, seed: number, lights = false) => pines.push({ x, tall: tall * k, seed, lights: lights && december });
	if (w < 185) {
		add(w - 15 * k, 66, 3, true);
		return { cabin: null, pines, man: w * 0.42 };
	}
	if (w < 420) {
		add(w - 22 * k, 80, 1, true);
		if (w > 330) add(w - 58 * k, 48, 4);
		return { cabin: 47 * k, pines, man: w * 0.58 };
	}
	add(21 * k, 72, 2);
	add(141 * k, 50, 4);
	add(w - 34 * k, 85, 1, true);
	add(w - 76 * k, 46, 5);
	if (w > 900) add(166 * k, 74, 6);
	if (w > 760) add(w - 108 * k, 66, 7);
	if (w > 1150) {
		add(w * 0.53, 44, 8);
		add(w * 0.53 + 26, 62, 9);
	}
	return { cabin: 82 * k, pines, man: w * (w > 700 ? 0.7 : 0.66) };
}

export class Winter implements Scene {
	readonly world: World;
	readonly men: Snowman[] = [];
	readonly penguin = new Penguin();
	readonly robin = new Robin();
	readonly balls: Balls;
	pines: Pine[] = [];
	cabin: Cabin | null = null;
	private flakes: Flake[] = [];
	private over: object | null = null;
	private width: number;
	private rise = 0;
	private feudIn = between(35, 70);
	private readonly cast: Cast;

	constructor(
		private stage: Stage,
		private december: boolean,
	) {
		this.world = new World(stage);
		this.width = stage.w;
		const { k } = this.world;
		const man = this.furnish();
		const look = { hat: "top", hatWool: WOOLS[0], scarf: WOOLS[0] } as const;
		this.men.push(new Snowman(man, this.world.floorAt(man), RESIDENT.map((r) => r * k), look, "dropped"));
		this.world.wearers = [...this.men, this.penguin];
		const scene = this;
		this.cast = {
			men: this.men,
			get pines() {
				return scene.pines;
			},
			get cabin() {
				return scene.cabin;
			},
			penguin: this.penguin,
			items: () => this.men.flatMap((m) => m.items),
			rustle: (pine) => this.rustle(pine),
			alive: (x, radii) => this.bringToLife(x, radii),
		};
		this.balls = new Balls(this.world, this.cast);
		this.leaveSomeBalls();
		for (let i = 0; i < this.flakeCount(); i++) this.flakes.push(this.newFlake(Math.random() * stage.h));
	}

	/** Puts up cabin and trees for the present size; returns where the resident belongs. */
	private furnish(): number {
		const { stage, world } = this;
		const plan = arrange(stage.w, world.k, this.december);
		if (plan.cabin === null) this.cabin = null;
		else if (this.cabin) this.cabin.x = plan.cabin;
		else this.cabin = new Cabin(plan.cabin);
		const before = this.pines;
		this.pines = plan.pines.map((p) => {
			const known = before.find((t) => t.seed === p.seed);
			if (!known) return new Pine(p.x, p.tall, p.seed, p.lights);
			known.x = p.x;
			known.tall = p.tall;
			known.letGo();
			return known;
		});
		return plan.man;
	}

	/** Two balls somebody left behind, so that the first thing found is how to play. */
	private leaveSomeBalls(): void {
		const { stage, world } = this;
		if (stage.w < 230) return;
		const spots = stage.w < 420 ? [[0.8 * this.resident.x, 5]] : [[stage.w * 0.41, 9], [stage.w * 0.46, 6]];
		spots.forEach(([x, r], i) => {
			const ball = world.addBall(x, 0, r * world.k);
			ball.y = world.floorAt(x) - 78 - i * 22;
		});
	}

	private get resident(): Snowman {
		return this.men[0];
	}

	// ---- time ----

	step(dt: number): void {
		const { world } = this;
		this.rise = Math.min(1, this.rise + dt / 0.7);
		world.step(dt);
		this.balls.step(dt);
		for (const pine of this.pines) pine.step(dt, world);
		this.cabin?.step(dt, world);
		for (const man of this.men) man.step(dt, world);
		this.keepApart(dt);
		this.penguin.step(dt, world);
		for (const man of this.men) for (const item of man.items) item.step(dt, world);
		this.penguinDropsHat();
		this.robin.step(dt, world, () => this.somewhere(), this.treetop(this.pines[0]));
		this.stepFlakes(dt);
		this.plough();
		this.greet();
		this.feud(dt);
	}

	/** Snowmen make room for each other rather than stand in one another. */
	private keepApart(dt: number): void {
		const { men } = this;
		for (let i = 0; i < men.length; i++) {
			for (let j = i + 1; j < men.length; j++) {
				const [a, b] = [men[i], men[j]];
				if (a.held || b.held || !a.whole || !b.whole) continue;
				const lack = (a.reach + b.reach) * 1.05 - Math.abs(a.x - b.x);
				if (lack <= 0) continue;
				const way = Math.sign(b.x - a.x) || 1;
				const push = Math.min(lack, 60 * dt);
				a.x -= way * push * 0.5;
				b.x += way * push * 0.5;
			}
		}
	}

	/** Left the stage in somebody's hat? The hat comes back from above. */
	private penguinDropsHat(): void {
		const { hat } = this.penguin.dress;
		if (!hat || this.penguin.here) return;
		hat.knockOff(0, 0);
		hat.fresh = 0;
		const head = hat.home.spot("hat");
		hat.x = head?.x ?? this.stage.w / 2;
		hat.y = -20;
	}

	/** Now and then two snowmen start a fight of their own. */
	private feud(dt: number): void {
		if (this.men.length < 2) return;
		this.feudIn -= dt;
		if (this.feudIn > 0) return;
		const thrower = pick(this.men);
		const thrown = thrower.attack(pick(this.men.filter((m) => m !== thrower)));
		this.feudIn = thrown ? between(40, 95) : 1;
	}

	private bringToLife(x: number, radii: [number, number, number]): void {
		const { stage, world, men } = this;
		const most = stage.calm ? MOST_MEN.calm : MOST_MEN.wide;
		if (men.length >= most) {
			const [oldest] = men.splice(1, 1);
			for (const p of oldest.parts) world.puff(p.x, p.y, 26, 110);
			world.snow.add(oldest.x, oldest.reach ** 2 * 2, oldest.reach * 1.5);
		}
		const man = new Snowman(x, world.floorAt(x), radii, randomLook(this.december), "built");
		men.push(man);
		world.wearers = [...men, this.penguin];
		man.grow();
		for (const m of men) if (m !== man) m.hop(120);
	}

	// ---- the robin ----

	private rustle(pine: Pine): void {
		const shaken = pine.shake(this.world, 0);
		if (shaken) this.robin.leave(pine.at(0.6, this.world), this.somewhere());
	}

	private treetop(pine: Pine): Perch {
		return () => (this.pines.includes(pine) ? pine.top(this.world) : null);
	}

	private somewhere(): Perch {
		const perches: Perch[] = this.pines.filter((p) => !p.lights).map((p) => this.treetop(p));
		for (const man of this.men) {
			perches.push(() => {
				const { hat } = man.dress;
				return hat && man.whole && !man.held ? { x: hat.x, y: hat.y - hat.size * 1.22 } : null;
			});
		}
		return pick(perches);
	}

	// ---- air ----

	private flakeCount(): number {
		return this.stage.calm ? 9 : clamp(Math.round(this.stage.w / 42), 8, 24);
	}

	private newFlake(y: number): Flake {
		return { x: Math.random() * this.stage.w, y, r: between(0.7, 1.7), vx: 0, vy: 0, phase: Math.random() * TAU, stray: false };
	}

	private stepFlakes(dt: number): void {
		const { stage, world, flakes } = this;
		const { pointer, t } = stage;
		const wind = pointer.inside && !pointer.down ? Math.hypot(pointer.vx, pointer.vy) : 0;
		if (wind > 700 && flakes.length < 46 && Math.random() < dt * 24) {
			flakes.push({ ...this.newFlake(0), x: pointer.x + between(-16, 16), y: pointer.y + between(-16, 16), stray: true });
		}
		let gone = false;
		for (const f of flakes) {
			if (wind > 120) this.swirl(f, dt);
			const fall = 15 + f.r * 11;
			f.vx += (Math.sin(t * 0.8 + f.phase) * 7 - f.vx) * dt * 1.7;
			f.vy += (fall - f.vy) * dt * 1.7;
			f.x += f.vx * dt;
			f.y += f.vy * dt;
			if (f.x < -4) f.x = stage.w + 3;
			if (f.x > stage.w + 4) f.x = -3;
			if (!this.lands(f)) continue;
			if (f.stray) gone = true;
			else Object.assign(f, this.newFlake(-4));
		}
		if (gone) this.flakes = flakes.filter((f) => !f.stray || f.y < world.floorAt(f.x));
	}

	private swirl(f: Flake, dt: number): void {
		const { pointer } = this.stage;
		const dx = f.x - pointer.x;
		const dy = f.y - pointer.y;
		const near = 1 - Math.hypot(dx, dy) / 75;
		if (near <= 0) return;
		const turn = Math.sign(pointer.vx) * 6;
		f.vx += (pointer.vx * 0.9 - dy * turn) * near * dt * 7;
		f.vy += (pointer.vy * 0.9 + dx * turn) * near * dt * 7;
	}

	private lands(f: Flake): boolean {
		const { world } = this;
		for (const man of this.men) {
			const { hat } = man.dress;
			if (!hat || Math.abs(f.x - hat.x) > hat.size * 0.7 || Math.abs(f.y - (hat.y - hat.size * 1.2)) > 3) continue;
			hat.snow = Math.min(1, hat.snow + 0.09);
			return true;
		}
		if (f.y < world.floorAt(f.x)) return false;
		world.snow.add(f.x, f.r * 2.2, 4);
		return true;
	}

	/** Sweeping the pointer through the snow pushes it along. */
	private plough(): void {
		const { stage, world } = this;
		const { x, y, vx, inside, down } = stage.pointer;
		if (!inside || down || Math.abs(vx) < 140 || y < world.floorAt(x) - 2) return;
		const way = Math.sign(vx);
		const taken = world.snow.carve(x, 6 * world.k, clamp(Math.abs(vx) * 0.0011, 0, 0.9) * world.k);
		world.snow.add(x + way * 12 * world.k, taken * 0.85, 6 * world.k);
		if (Math.random() < 0.4) world.puff(x + way * 4, world.floorAt(x), 1, 30, vx * 0.16, -60);
	}

	// ---- the hand ----

	/** Things answer the pointer as it comes over them. */
	private greet(): void {
		const { pointer } = this.stage;
		if (pointer.down) return;
		if (!pointer.inside) this.over = null;
		else if (pointer.vx || pointer.vy) {
			const target = this.find(pointer);
			if (target?.who !== this.over) target?.nudge?.();
			this.over = target?.who ?? null;
		}
	}

	hover(p: Point): Cursor | null {
		return this.find(p)?.cursor ?? null;
	}

	press(p: Point): Drag | boolean | undefined {
		return this.find(p)?.press(p);
	}

	/** What lies under p, front to back. */
	private find(p: Point): Target | null {
		const { world, robin, penguin } = this;
		for (const man of this.men) {
			for (const item of man.items) if (item.contains(p) && !(item.worn && item.kind === "scarf")) return this.itemTarget(item);
		}
		if (robin.contains(p, world.k)) {
			return { who: robin, cursor: "pointer", press: () => (robin.flyTo(this.somewhere()), true) };
		}
		if (penguin.contains(p)) {
			return { who: penguin, cursor: "grab", press: (q) => this.dragOrClick(q, () => penguin.click(), () => this.carryPenguin()) };
		}
		const ball = this.balls.at(p);
		if (ball) return { who: ball, cursor: "grab", press: (q) => this.balls.hold(ball, q), nudge: () => (ball.squash.v += 2) };
		const man = this.men.findLast((m) => m.contains(p));
		if (man) return this.manTarget(man, p);
		return this.sceneryTarget(p) ?? this.snowTarget(p);
	}

	private snowTarget(p: Point): Target | null {
		const { world } = this;
		if (p.y < world.floorAt(p.x) - 7) return null;
		return { who: world.snow, cursor: "grab", press: (q) => this.balls.scoop(q) };
	}

	private sceneryTarget(p: Point): Target | null {
		const { world, cabin } = this;
		if (p.y > world.floorAt(p.x)) return null;
		const lit = this.pines.find((t) => t.onStar(p, world));
		if (lit) return { who: lit.star, cursor: "pointer", press: () => (lit.nextMode(), true), nudge: () => lit.hover() };
		const pine = this.pines.findLast((t) => t.contains(p, world));
		if (pine) {
			return { who: pine, cursor: "grab", press: (q) => this.dragOrClick(q, () => this.shakePine(pine, q), () => this.bendPine(pine)) };
		}
		const part = cabin?.part(p, world);
		if (!cabin || !part) return null;
		return { who: cabin, cursor: "pointer", press: () => (cabin.press(part, world), true) };
	}

	private itemTarget(item: Item): Target {
		const wearer = this.men.find((m) => m === item.worn);
		const click = () => {
			if (!wearer) item.vy = -170;
			else if (item.kind === "carrot") wearer.sneeze();
			else wearer.click();
		};
		return {
			who: item,
			cursor: "grab",
			press: (p) => this.dragOrClick(p, click, () => this.carryItem(item)),
			nudge: () => (item.worn ? (item.lift.v += 3) : (item.vy = -70)),
		};
	}

	private manTarget(man: Snowman, p: Point): Target {
		const { scarf } = man.dress;
		if (scarf?.contains(p)) {
			return { who: scarf, cursor: "grab", press: (q) => this.dragOrClick(q, () => man.giggle(), () => this.carryItem(scarf)) };
		}
		const head = man.contains(p) === "head";
		const press = (q: Point) => this.dragOrClick(q, () => man.click(), () => (head ? this.carryHead(man, q) : this.carryMan(man, q)));
		return { who: man, cursor: "grab", press, nudge: () => (man.squash.v += 1.2) };
	}

	/** Decides by how far the hand moved whether a press was a click or takes hold of something. */
	private dragOrClick(from: Point, click: () => void, grab: () => Drag): Drag {
		let drag: Drag | null = null;
		return {
			move: (p) => {
				if (!drag && distance(from, p) > CLICK_SLACK) drag = grab();
				drag?.move?.(p);
			},
			end: (p, v) => (drag ? drag.end?.(p, v) : click()),
		};
	}

	private carryItem(item: Item): Drag {
		item.takeOff();
		item.stuck = null;
		// Held by its middle rather than by the point it sits on a head with.
		const offset = item.kind === "hat" ? 0.55 : 0;
		return {
			move: (p) => (item.held = { x: p.x, y: p.y + offset * item.size }),
			end: (_, v) => {
				release(item, v);
				item.spin = v.x * 0.012;
				const who = Math.hypot(v.x, v.y) < 500 ? item.headNear(this.world, 1.5) : null;
				if (who) item.putOn(who);
			},
		};
	}

	private carryPenguin(): Drag {
		return {
			move: (p) => (this.penguin.held = { x: p.x, y: p.y }),
			end: (_, v) => {
				release(this.penguin, v);
				this.penguin.letGo();
			},
		};
	}

	/** His head stretches off his neck, then comes away with a pop. */
	private carryHead(man: Snowman, from: Point): Drag {
		const { head } = man;
		const free = head.loose;
		if (free) head.back = null;
		return {
			move: (p) => {
				if (head.loose) {
					head.held = { ...p };
					return;
				}
				if (!man.whole) return;
				const dx = p.x - from.x;
				const dy = p.y - from.y;
				if (Math.hypot(dx, dy) > head.r * HEAD_GIVES) {
					man.behead(this.world);
					head.held = { ...p };
				} else {
					man.pull.x.target = man.pull.x.x = dx * 0.55;
					man.pull.y.target = man.pull.y.x = dy * 0.55;
				}
			},
			end: (_, v) => {
				man.pull.x.target = man.pull.y.target = 0;
				if (!head.loose) return;
				release(head as Loose, v);
				if (Math.hypot(v.x, v.y) < 500) man.rehead(this.world);
			},
		};
	}

	private carryMan(man: Snowman, from: Point): Drag {
		const grip = { x: man.x - from.x, y: man.y - from.y };
		return {
			move: (p) => {
				if (man.whole) man.held = { x: p.x + grip.x, y: p.y + grip.y };
			},
			end: (_, v) => {
				if (!man.held) return;
				man.held = null;
				man.vx = clamp(v.x, -900, 900) * 0.8;
				man.vy = clamp(v.y, -900, 900) * 0.8;
			},
		};
	}

	private shakePine(pine: Pine, p: Point): void {
		pine.bend.v += (p.x < pine.x ? 1 : -1) * 3.2;
		this.rustle(pine);
	}

	private bendPine(pine: Pine): Drag {
		return {
			move: (p) => (pine.held ? pine.pullTo(p, this.world) : pine.grab(p, this.world)),
			end: () => {
				const deep = Math.abs(pine.bend.x) > 0.3;
				pine.letGo();
				if (deep) this.rustle(pine);
			},
		};
	}

	// ---- the stage ----

	resize(): void {
		const { stage, world } = this;
		const sx = stage.w / this.width;
		this.width = stage.w;
		const sk = world.fit();
		const man = this.furnish();
		for (const m of this.men) m.resize(sx, sk, world);
		if (this.resident.whole) this.resident.x = man;
		for (const b of world.balls) {
			b.r = Math.min(b.r * sk, world.giant * 0.97);
			b.held = null;
			b.x = clamp(b.x * sx, b.r, Math.max(b.r, stage.w - b.r));
			b.y = Math.min(b.y, world.floorAt(b.x) - b.r);
		}
		for (const m of this.men) {
			for (const item of m.items) {
				item.held = null;
				if (item.worn) continue;
				item.x = clamp(item.x * sx, 0, stage.w);
				item.y = Math.min(item.y, world.floorAt(item.x));
			}
		}
		this.penguin.resize(sx, sk, world);
		world.splats = [];
		world.clumps = [];
		this.flakes = Array.from({ length: this.flakeCount() }, () => this.newFlake(Math.random() * stage.h));
	}

	busy(): boolean {
		const { world } = this;
		return (
			this.stage.t < 2.2 ||
			!!world.peril ||
			this.balls.moving ||
			world.powder.list.length > 0 ||
			world.clumps.length > 0 ||
			world.splats.length > 0 ||
			this.robin.flying ||
			this.penguin.moving ||
			!!this.cabin?.moving ||
			this.men.some((m) => m.moving || m.items.some((i) => i.moving)) ||
			this.pines.some((p) => p.moving)
		);
	}

	// ---- drawing ----

	draw(g: CanvasRenderingContext2D): void {
		const { stage, world, penguin } = this;
		const { dark, h } = stage;
		const rise = 1 - (1 - this.rise) ** 3;
		world.snow.drawBack(g, h, rise, dark);
		this.cabin?.draw(g, world);
		for (const pine of this.pines) pine.draw(g, world);
		for (const man of this.men) man.draw(g, world);
		for (const man of this.men) for (const item of man.items) if (!item.worn && !item.stuck && !item.held) item.draw(g);
		penguin.draw(g, dark);
		penguin.dress.hat?.draw(g);
		this.robin.draw(g, world.k);
		const flying = world.balls.filter((b) => b.held || b.glass || b.run);
		for (const b of world.balls) if (!flying.includes(b)) this.drawBall(g, b);
		for (const b of flying) if (!b.glass) this.drawBall(g, b);
		world.snow.drawFront(g, h, rise, dark);
		this.cabin?.drawSpill(g, world);
		this.drawShadows(g);
		world.snow.drawGlints(g, h, stage.t, dark);
		for (const man of this.men) for (const item of man.items) if (item.stuck || item.held) item.draw(g);
		for (const c of world.clumps) snowball(g, { ...c, turn: c.r, seed: 0 }, dark);
		world.powder.draw(g);
		this.drawFlakes(g);
		for (const b of flying) if (b.glass) this.drawBall(g, b);
		for (const s of world.splats) splat(g, s, dark);
	}

	private drawBall(g: CanvasRenderingContext2D, ball: { x: number; y: number; r: number; turn: number; seed: number; squash: Spring }): void {
		const q = ball.squash.x;
		snowball(g, ball, this.stage.dark, 1 + q * 0.7, 1 - q);
	}

	private drawShadows(g: CanvasRenderingContext2D): void {
		const { world } = this;
		for (const pine of this.pines) pine.drawShadow(g, world);
		for (const man of this.men) man.drawShadow(g, world);
		for (const b of world.balls) {
			if (b.on || b.glass) continue;
			const floor = world.floorAt(b.x);
			contactShadow(g, b.x, floor, b.r, Math.max(0, floor - b.y - b.r));
		}
		if (this.penguin.here) contactShadow(g, this.penguin.x, world.floorAt(this.penguin.x), this.penguin.r, Math.max(0, world.floorAt(this.penguin.x) - this.penguin.y - this.penguin.r));
	}

	private drawFlakes(g: CanvasRenderingContext2D): void {
		g.fillStyle = this.stage.dark ? "#ffffff" : "#a9c4e4";
		g.globalAlpha = 0.8;
		g.beginPath();
		for (const f of this.flakes) {
			g.moveTo(f.x + f.r, f.y);
			g.arc(f.x, f.y, f.r, 0, TAU);
		}
		g.fill();
		g.globalAlpha = 1;
	}
}

export function createWinter(stage: Stage): Winter {
	return new Winter(stage, new Date().getMonth() === 11);
}
