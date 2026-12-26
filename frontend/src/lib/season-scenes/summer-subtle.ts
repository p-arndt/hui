/**
 * Summer for people who want it quiet: one small vignette that stands on the status bar. A crab on
 * holiday under its parasol, a sandcastle, and at night a lantern a little apart.
 */
import { between, clamp, easeOutBack, pick } from "./kit";
import type { Cursor, Point, Scene, Stage } from "./stage";
import { paletteOf, type G } from "./summer-art";
import { Lounger, type Act } from "./summer-subtle-crab";
import { HEAP, Lantern, SmallCastle, SmallParasol, drawHeap, drawShell, halo, sand } from "./summer-subtle-props";

/** Air kept to the stage's sides. */
const MARGIN = 9;
/** Beside open tabs it is a little smaller. */
const CALM_SIZE = 0.92;
/** The crab takes notice of a pointer this close. */
const NOTICE = 62;
const PLACE = { parasol: -27, crab: -9, castle: 37, stroll: 34, lantern: -78 };
/** When each figure shows up, and how long it takes to. */
const ENTER = { heap: 0, parasol: 0.2, castle: 0.45, crab: 0.65, flag: 0.85, lantern: 0.8 };
const ENTER_SPAN = 0.45;
const SETTLED = 1.5;

type Figure = "crab" | "ice" | "flag" | "castle" | "lantern" | "parasol";
type Moment = Extract<Act, "doze" | "stroll" | "lick"> | "breeze";
const MOMENTS: Moment[] = ["doze", "stroll", "lick", "breeze"];

export class SummerSubtle implements Scene {
	readonly crab: Lounger;
	readonly castle = new SmallCastle(PLACE.castle);
	readonly parasol = new SmallParasol(PLACE.parasol);
	readonly lantern = new Lantern(PLACE.lantern);
	private t = 0;
	private size = 1;
	private middle = 0;
	private hovered: Figure | null = null;
	private nextMoment = between(10, 15);
	private lastMoment: Moment = "stroll";
	/** Heap and castle never move, so they are painted once. */
	private still: { canvas: HTMLCanvasElement; key: string } | null = null;

	constructor(private stage: Stage) {
		this.crab = new Lounger(PLACE.crab, PLACE.stroll, sand, stage.dark);
		this.resize();
	}
	resize(): void {
		const { stage } = this;
		this.size = stage.calm ? CALM_SIZE : 1;
		this.middle = stage.w - (HEAP.right + 6) * this.size - MARGIN;
	}
	private local(p: Point): Point {
		return { x: (p.x - this.middle) / this.size, y: (p.y - this.stage.h) / this.size };
	}
	private entered(when: number): number {
		return easeOutBack((this.t - when) / ENTER_SPAN);
	}

	step(dt: number): void {
		const { stage, crab, castle, parasol } = this;
		const { pointer } = stage;
		this.t += dt;
		crab.theme(stage.dark);
		const p = this.local(pointer);
		const near = pointer.inside && Math.hypot(p.x - crab.x, p.y + 26) < NOTICE;
		if (!pointer.inside) this.hovered = null;
		crab.step(dt, this.t, near ? p : null);
		castle.step(dt);
		parasol.step(dt, this.t);
		if (stage.dark) this.lantern.step(dt);
		this.passTime(dt);
	}
	private passTime(dt: number): void {
		if (!this.crab.resting || this.stage.pointer.down) return;
		this.nextMoment -= dt;
		if (this.nextMoment > 0) return;
		this.enact(pick(MOMENTS.filter((m) => m !== this.lastMoment)));
	}
	/** One of the small things that happen by themselves. */
	enact(moment: Moment): void {
		this.lastMoment = moment;
		this.nextMoment = between(10, 26);
		if (moment !== "breeze") return this.crab.start(moment);
		this.parasol.nudge(0.5);
		this.castle.nudge();
		this.lantern.nudge();
	}

	private figureAt(p: Point): Figure | null {
		const own = this.crab.hit(p);
		if (own && !this.crab.behind) return own;
		const built = this.castle.hit(p);
		if (built) return built;
		if (own) return own;
		if (this.stage.dark && this.lantern.hit(p)) return "lantern";
		return this.parasol.hit(p) ? "parasol" : null;
	}
	hover(q: Point): Cursor | null {
		const figure = this.figureAt(this.local(q));
		if (figure && figure !== this.hovered) this.nudge(figure);
		this.hovered = figure;
		return figure && "pointer";
	}
	private nudge(figure: Figure): void {
		if (figure === "crab" || figure === "ice") this.crab.nudge(figure);
		else if (figure === "parasol") this.parasol.nudge();
		else if (figure === "lantern") this.lantern.nudge();
		else this.castle.nudge();
	}
	press(q: Point): boolean | undefined {
		const p = this.local(q);
		const figure = this.figureAt(p);
		if (!figure) return undefined;
		this.nextMoment = Math.max(this.nextMoment, 8);
		switch (figure) {
			case "crab":
				this.crab.start("greet");
				return true;
			case "ice":
				this.crab.start("treat");
				return true;
			case "flag":
				this.castle.twirl();
				return true;
			case "castle":
				this.castle.extend();
				return true;
			case "parasol":
				this.parasol.snap();
				if (this.crab.resting) this.crab.start("glance");
				return true;
			case "lantern":
				this.lantern.brighten();
				return true;
		}
	}
	busy(): boolean {
		const { crab, castle, parasol, stage } = this;
		return this.t < SETTLED || crab.lively || castle.lively || parasol.lively || (stage.dark && this.lantern.lively);
	}

	draw(g: G): void {
		const { stage, t, crab, castle } = this;
		const { dark } = stage;
		const pal = paletteOf(dark);
		g.save();
		g.translate(this.middle, stage.h);
		g.scale(this.size, this.size);
		if (dark) this.lantern.drawLight(g, t, PLACE.lantern - (MARGIN - this.middle) / this.size + MARGIN - 1, clamp(t - ENTER.lantern, 0, 1));
		else halo(g, 6, -34, 64, "#ffcf5a", 0.3 * clamp(t / 1.2, 0, 1));
		this.parasol.draw(g, dark, this.entered(ENTER.parasol));
		if (crab.behind) crab.draw(g, 1, pal.sandShade);
		castle.drawTurret(g, dark);
		this.drawStill(g);
		castle.drawFlag(g, dark, t, this.entered(ENTER.flag));
		if (!crab.behind) crab.draw(g, this.entered(ENTER.crab), pal.sandShade);
		if (dark) this.lantern.draw(g, t, this.entered(ENTER.lantern));
		g.restore();
	}

	private paintStill(g: G, heap: number, walls: number): void {
		const { dark } = this.stage;
		this.castle.drawWalls(g, dark, walls);
		drawHeap(g, paletteOf(dark), heap);
		if (heap >= 1) drawShell(g, 12, dark);
	}
	private drawStill(g: G): void {
		if (this.t < SETTLED) return this.paintStill(g, clamp(this.entered(ENTER.heap), 0, 1.2), this.entered(ENTER.castle));
		const m = g.getTransform();
		const key = `${m.a} ${this.stage.dark}`;
		const box = { x: HEAP.left - 14, y: -46, w: HEAP.right - HEAP.left + 28, h: 46 };
		if (this.still?.key !== key) {
			const canvas = this.still?.canvas ?? document.createElement("canvas");
			canvas.width = Math.ceil(box.w * m.a);
			canvas.height = Math.ceil(box.h * m.a);
			const own = canvas.getContext("2d");
			if (!own) return this.paintStill(g, 1, 1);
			own.setTransform(m.a, 0, 0, m.a, -box.x * m.a, -box.y * m.a);
			this.paintStill(own, 1, 1);
			this.still = { canvas, key };
		}
		// On whole pixels, or the picture goes soft.
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.drawImage(this.still.canvas, Math.round(m.e + box.x * m.a), Math.round(m.f + box.y * m.a));
		g.setTransform(m);
	}
}

export function createSummerSubtle(stage: Stage): Scene {
	return new SummerSubtle(stage);
}
