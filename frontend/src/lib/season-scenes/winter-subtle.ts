/**
 * Winter, quietly: a snowman on a small mound of snow in the corner, a lantern on his arm, a pine
 * behind him and a robin that comes and goes. Everything is laid out in the vignette's own space
 * (x = 0 under the snowman, y = 0 the floor) and only placed on the stage here.
 */
import { between, Bits, clamp, distance, TAU } from "./kit";
import type { Cursor, Drag, Point, Scene, Stage } from "./stage";
import { Lantern, LittlePine, Mound, MOUND, moundAt, Powder } from "./winter-subtle-props";
import { SubtleRobin, type Perch } from "./winter-subtle-robin";
import { crystal, SubtleSnowman } from "./winter-subtle-snowman";

/** Room kept free at the sides, the crumbs beside the mound included. */
const AIR = 10;
const LEFT = MOUND.left - 10;
const RIGHT = MOUND.right + 9;
const CALM_SIZE = 0.88;
const FLAKES = 6;
/** Flakes appear and vanish within this height, well inside the stage. */
const SKY = -104;
const CLICK_SLACK = 4;
const QUIET: [number, number] = [11, 27];

type Moment = "sneeze" | "catch" | "doze" | "robin";

interface Flake extends Point {
	r: number;
	phase: number;
	pace: number;
	star: boolean;
	/** Seconds it has lain where it fell, 0 while it falls. */
	lying: number;
	age: number;
}

interface Target {
	who: object;
	cursor: Cursor;
	press: (p: Point) => Drag | boolean;
	nudge: () => void;
}

export class WinterSubtle implements Scene {
	readonly snowman = new SubtleSnowman();
	readonly robin = new SubtleRobin();
	readonly pine = new LittlePine();
	readonly lantern = new Lantern();
	private mound = new Mound();
	private snow = new Powder(() => (this.stage.dark ? "#eef4ff" : "#b3cae7"));
	private sparks = new Bits({ gravity: -12, drag: 1.4, max: 20 });
	private flakes: Flake[] = [];
	private k = 1;
	private x = 0;
	private over: object | null = null;
	private momentIn = between(9, 16);
	private last: Moment | null = null;
	/** The robin had to make room and comes back when he is done. */
	private strayed = false;

	constructor(private stage: Stage) {
		this.place();
		for (let i = 0; i < FLAKES; i++) this.flakes.push(this.newFlake(between(SKY, -20), i));
	}

	private place(): void {
		const { w, calm } = this.stage;
		this.k = Math.min(calm ? CALM_SIZE : 1, Math.max(0.3, (w - 2 * AIR) / (RIGHT - LEFT)));
		this.x = w - AIR - RIGHT * this.k;
	}

	/** From the stage into the vignette. */
	private local(p: Point): Point {
		return { x: (p.x - this.x) / this.k, y: (p.y - this.stage.h) / this.k };
	}
	/** Whether p, on the stage, is close enough to be looked at. */
	private watched(): Point | null {
		const { pointer } = this.stage;
		if (!pointer.inside) return null;
		const p = this.local(pointer);
		return p.x > LEFT - 60 && p.y > -170 ? p : null;
	}

	step(dt: number): void {
		const { stage, snowman, robin, lantern } = this;
		const watch = this.watched();
		const bird = robin.here && robin.perch === "arm" ? robin.eyes : null;
		// He has eyes for the bird now and then, when nobody else is about.
		const seen = watch ?? (bird && Math.sin(stage.t * 0.37) > 0.35 ? bird : null);
		snowman.step(dt, stage.t, seen, (at, way) => this.snow.puff(at.x, at.y, 13, 26, way * 62, 6));
		const hand = snowman.holding;
		lantern.x = hand.x;
		lantern.y = hand.y;
		lantern.step(dt, stage.t);
		this.pine.step(dt, stage.t);
		if (stage.t > 0.65 && stage.t < 1) robin.arrive("arm", 0.85);
		robin.step(dt, (perch) => this.spot(perch), watch);
		this.snow.step(dt);
		this.sparks.step(dt);
		for (const [i, f] of this.flakes.entries()) this.fall(f, dt, i);
		this.greet();
		this.pass(dt);
	}

	private spot(perch: Perch): Point {
		if (perch === "arm") return this.snowman.forearm;
		return perch === "hat" ? this.snowman.hatTop : this.pine.tip;
	}

	// ---- small moments ----

	private pass(dt: number): void {
		this.momentIn -= dt;
		if (this.strayed && !this.snowman.act && this.robin.perch) {
			this.strayed = false;
			this.robin.flit("arm");
		}
		if (this.robin.restless) this.changeOfScene();
		if (this.momentIn > 0 || this.snowman.act || this.snowman.hatOff || this.stage.pointer.down) return;
		this.momentIn = between(...QUIET);
		const others = (["catch", "sneeze", "doze", "robin"] as const).filter((m) => m !== this.last && (m !== "robin" || this.robin.here));
		const moment = others[Math.floor(Math.random() * others.length)];
		this.last = moment;
		this.play(moment);
	}

	play(moment: Moment): void {
		if (moment === "robin") this.robin.flit(this.elsewhere());
		else {
			// He will need that arm.
			if (moment === "sneeze" && this.robin.perch && this.robin.perch !== "pine") {
				this.robin.flit("pine");
				this.strayed = true;
			}
			this.snowman.play(moment);
		}
	}

	private elsewhere(): Perch {
		const free = (["arm", "hat", "pine"] as const).filter((p) => p !== this.robin.perch);
		return free[Math.random() < 0.5 ? 0 : 1];
	}

	private changeOfScene(): void {
		const { robin } = this;
		if (robin.here) {
			if (!robin.perch) return;
			robin.leave();
			robin.stayAway(between(16, 34));
		} else robin.arrive(Math.random() < 0.6 ? "arm" : "hat");
	}

	/** Whoever sits on the snowman waits in the air until he is done. */
	private disturb(seconds: number): void {
		if (this.robin.perch && this.robin.perch !== "pine") this.robin.flutter(seconds);
	}

	// ---- flakes ----

	private newFlake(y: number, i: number): Flake {
		return {
			x: between(LEFT + 8, RIGHT - 8),
			y,
			r: i < 2 ? between(1.9, 2.4) : between(0.8, 1.25),
			phase: Math.random() * TAU,
			pace: between(7, 11),
			star: i < 2,
			lying: 0,
			age: 0,
		};
	}

	private fall(f: Flake, dt: number, i: number): void {
		f.age += dt;
		if (f.lying > 0) {
			f.lying += dt;
			if (f.lying > 3.2) Object.assign(f, this.newFlake(between(SKY, SKY + 14), i));
			return;
		}
		f.y += f.pace * dt;
		f.x = clamp(f.x + Math.sin(f.age * 0.9 + f.phase) * 3.4 * dt, LEFT, RIGHT);
		const { snowman } = this;
		const top = snowman.hatTop;
		if (!snowman.hatOff && Math.abs(f.x - top.x) < 8 && Math.abs(f.y - top.y) < 1.5) {
			snowman.hatSnow = Math.min(0.85, snowman.hatSnow + 0.1);
			Object.assign(f, this.newFlake(SKY, i));
		} else if (f.y > -moundAt(f.x) - 0.4) f.lying = dt;
	}

	/** Falling ones pass behind the figures, so that none ends up as a spot on a face. */
	private drawFlakes(g: CanvasRenderingContext2D, fallen: boolean): void {
		const color = this.stage.dark ? "#f2f6ff" : "#8fb0d9";
		g.fillStyle = g.strokeStyle = color;
		for (const f of this.flakes) {
			if (f.lying > 0 !== fallen) continue;
			const alpha = Math.min(1, f.age * 0.8) * (f.lying > 0 ? Math.max(0, 1 - f.lying / 3.2) : 1) * 0.85;
			if (alpha < 0.03) continue;
			g.globalAlpha = alpha;
			if (f.star) crystal(g, f.x, f.y, f.r, f.phase + f.age * 0.35);
			else {
				g.beginPath();
				g.arc(f.x, f.y, f.r, 0, TAU);
				g.fill();
			}
		}
		g.globalAlpha = 1;
	}

	// ---- the hand ----

	private greet(): void {
		const { pointer } = this.stage;
		if (pointer.down) return;
		if (!pointer.inside) this.over = null;
		else if (pointer.vx || pointer.vy) {
			const target = this.find(this.local(pointer));
			if (target?.who !== this.over) target?.nudge();
			this.over = target?.who ?? null;
		}
	}

	hover(p: Point): Cursor | null {
		return this.find(this.local(p))?.cursor ?? null;
	}

	press(p: Point): Drag | boolean | undefined {
		return this.find(this.local(p))?.press(p);
	}

	/** What is under p, front to back. */
	private find(p: Point): Target | null {
		const { robin, lantern, snowman, pine, snow } = this;
		if (robin.contains(p)) return { who: robin, cursor: "pointer", press: () => (robin.chirp(), true), nudge: () => robin.nudge() };
		if (lantern.contains(p)) {
			return {
				who: lantern,
				cursor: "grab",
				press: (q) => this.dragOrClick(q, () => lantern.flareUp(this.sparks), (to) => lantern.pull(to), () => lantern.letGo()),
				nudge: () => lantern.push(0.55),
			};
		}
		const part = snowman.part(p);
		if (part === "hat") {
			const take = (to: Point) => {
				if (!snowman.hatOff) this.disturb(1.6);
				snowman.takeHat(this.within(to));
			};
			return { who: snowman, cursor: "grab", press: (q) => this.dragOrClick(q, () => this.tip(), take, () => snowman.dropHat()), nudge: () => snowman.nudge() };
		}
		if (part) {
			const press = () => (part === "nose" ? this.play("sneeze") : this.tip(), true);
			return { who: snowman, cursor: "pointer", press, nudge: () => snowman.nudge() };
		}
		if (pine.contains(p)) {
			return {
				who: pine,
				cursor: "grab",
				press: (q) => this.dragOrClick(q, () => this.shakePine(), (to) => pine.pull(to), () => pine.letGo(snow)),
				nudge: () => pine.nudge(),
			};
		}
		if (p.y > -moundAt(p.x) - 1 && moundAt(p.x) > 2) {
			const press = () => (snow.puff(p.x, -moundAt(p.x), 12, 22, 0, -30), true);
			return { who: this.mound, cursor: "pointer", press, nudge: () => snow.puff(p.x, -moundAt(p.x), 2, 9, 0, -10) };
		}
		return null;
	}

	/** Keeps something dragged clear of the stage's edges. */
	private within(p: Point): Point {
		const { w, h } = this.stage;
		const left = (AIR + 12 - this.x) / this.k;
		const right = (w - AIR - 12 - this.x) / this.k;
		return { x: clamp(p.x, left, Math.max(left, right)), y: clamp(p.y, -h / this.k + 24, -14) };
	}

	private tip(): void {
		if (this.snowman.act?.kind === "tip") return;
		this.disturb(2.1);
		this.snowman.play("tip");
	}

	private shakePine(): void {
		if (this.robin.perch === "pine") this.robin.flit("arm");
		this.pine.shake(this.snow);
	}

	/** Points come from the stage and are handed on in the vignette's space. */
	private dragOrClick(from: Point, click: () => void, move: (p: Point) => void, end: () => void): Drag {
		let dragging = false;
		return {
			move: (p) => {
				dragging ||= distance(from, p) > CLICK_SLACK;
				if (dragging) move(this.local(p));
			},
			end: () => (dragging ? end() : click()),
		};
	}

	// ---- the stage ----

	resize(): void {
		this.place();
		this.snowman.reset();
		this.lantern.letGo();
	}

	busy(): boolean {
		return this.stage.t < 1.8 || this.snowman.moving || this.robin.moving || this.pine.moving || this.lantern.moving || this.snow.moving;
	}

	draw(g: CanvasRenderingContext2D): void {
		const { dark, h, t } = this.stage;
		const { light } = this.lantern;
		g.save();
		g.translate(this.x, h);
		g.scale(this.k, this.k);
		this.drawFlakes(g, false);
		this.pine.draw(g, dark, light);
		this.snowman.draw(g, dark, light);
		const spread = 1 - (1 - clamp(t / 0.45, 0, 1)) ** 3;
		g.save();
		g.scale(spread, spread);
		this.mound.draw(g, dark, light);
		g.restore();
		this.drawFlakes(g, true);
		this.lantern.draw(g, dark);
		this.robin.draw(g, dark);
		this.snow.draw(g, dark);
		this.sparks.draw(g);
		g.restore();
	}
}

export function createWinterSubtle(stage: Stage): WinterSubtle {
	return new WinterSubtle(stage);
}
