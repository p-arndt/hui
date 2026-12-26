/**
 * Spring, quietly: a small bouquet growing out of the edge of the status bar, a bird on the stem that
 * bends under it, and a butterfly now and then.
 */
import { clamp } from "./kit";
import { petalColor } from "./spring-blooms";
import { BoughBird, pauseBetweenMoments } from "./spring-subtle-bird";
import { Visitor } from "./spring-subtle-butterfly";
import { Album, BOUQUET, Bough, LONER, Stalk, drawTuft } from "./spring-subtle-flowers";
import { Effects } from "./spring-world";
import type { Cursor, Drag, Point, Scene, Stage } from "./stage";

/** The vignette is drawn around the bouquet's foot, which stands this far from the right side. */
const FROM_RIGHT = 62;
const CALM_SCALE = 0.86;
/** How far the bouquet's figures reach to the left of its foot. */
const REACH = 93;
const SIDE_AIR = 8;
/** The crocus opens for the first time after this many seconds, and then keeps its own hours. */
const MORNING = 6.5;
const DAY_S = 95;
const NIGHT_S = 14;

/** Something under the pointer. */
interface Target {
	name: string;
	greet(side: number): void;
	press(p: Point): Drag | true;
}

export function createSpringSubtle(stage: Stage): Scene {
	const album = new Album();
	const fx = new Effects();
	const bough = new Bough();
	const flowers = BOUQUET.map((plan, i) => new Stalk(`flower ${i}`, plan));
	const [poppy, tulip, daisy] = flowers;
	const crocus = new Stalk("crocus", LONER);
	const butterfly = new Visitor([tulip, daisy], 1.25);
	const bird = new BoughBird({
		note: (p) => fx.note(p.x, p.y),
		snore: (p) => fx.snooze(p.x, p.y),
		peck: () => bough.tap(),
		kick: (v) => (bough.sag.v += v),
	});
	let hours = MORNING;
	let moment = pauseBetweenMoments();
	let lastMoment = -1;
	let over: string | null = null;
	/** The flower held by its stem, and how far it is bent. */
	let held: { flower: Stalk; bend: number } | null = null;
	let dragged: number | null = null;

	const scale = () => (stage.calm ? CALM_SCALE : 1);
	const footX = () => stage.w - FROM_RIGHT * scale();
	const toLocal = (p: Point): Point => ({ x: (p.x - footX()) / scale(), y: (p.y - stage.h) / scale() });
	/** A sidebar can be too narrow for the crocus; the bouquet comes first. */
	const roomForLoner = () => footX() / scale() > REACH + SIDE_AIR;

	function pressFlower(flower: Stalk, at: Point): Drag {
		let bend = 0;
		flower.greet(at.x < flower.heart.x ? 1 : -1);
		return {
			move(q) {
				const p = toLocal(q);
				if (Math.hypot(p.x - at.x, p.y - at.y) < 4 && !held) return;
				bend = clamp((p.x - at.x) / Math.max(20, -flower.plan.tip.y), -0.42, 0.42);
				held = { flower, bend };
			},
			end() {
				if (!held) flower.change();
				held = null;
			},
		};
	}
	function pressBough(at: Point): Drag {
		return {
			move(q) {
				const down = toLocal(q).y - at.y;
				if (Math.abs(down) > 4 || dragged !== null) dragged = clamp(down * 0.6, -6, 15);
			},
			end() {
				if (dragged === null) return bough.ring();
				// Let go, it throws the bird up a little.
				if (dragged > 6) bird.toss(dragged * 5.5);
				dragged = null;
			},
		};
	}
	const flowerTarget = (flower: Stalk, name: string): Target => ({ name, greet: (side) => flower.greet(side), press: (p) => pressFlower(flower, p) });

	function targetAt(p: Point): Target | null {
		if (butterfly.hit(p)) return { name: "butterfly", greet: () => butterfly.greet(), press: () => (butterfly.press(), true) };
		if (bird.hit(p, bough.perch)) return { name: "bird", greet: () => bird.greet(), press: () => (bird.sing(), true) };
		if (bough.hit(p)) return { name: "bells", greet: (side) => bough.greet(side), press: pressBough };
		if (daisy.hit(p)) return flowerTarget(daisy, "daisy");
		if (tulip.hit(p)) return flowerTarget(tulip, "tulip");
		if (poppy.hit(p)) return flowerTarget(poppy, "poppy");
		if (roomForLoner() && crocus.hit(p)) return flowerTarget(crocus, "crocus");
		return null;
	}
	/** What the pointer comes upon moves a little, away from it. */
	function greet(p: Point): void {
		const q = stage.pointer;
		if (q.down) return;
		const now = q.inside ? targetAt(p) : null;
		if (now && now.name !== over) now.greet(q.vx < 0 ? -1 : 1);
		over = now?.name ?? null;
	}

	function look(p: Point): Point {
		if (!stage.pointer.inside) return { x: 0, y: 0 };
		const dx = p.x - bough.perch.x;
		const dy = p.y - bough.perch.y + 18;
		const far = Math.hypot(dx, dy) + 22;
		return { x: dx / far, y: dy / far };
	}
	/** Every now and then, and never the same thing twice in a row. */
	function passTime(dt: number): void {
		if ((hours -= dt) < 0) {
			const day = crocus.rest < 1;
			crocus.rest = day ? 1 : LONER.open;
			hours = day ? DAY_S : NIGHT_S;
			if (day && roomForLoner()) fx.sparkle(crocus.heart.x, crocus.heart.y - 4, 4, 26);
		}
		if (!bird.resting) return;
		if ((moment -= dt) > 0) return;
		moment = pauseBetweenMoments();
		const moments = [() => bird.doze(), () => bird.peck(), () => bird.lookRound()];
		let next = Math.floor(Math.random() * moments.length);
		if (next === lastMoment) next = (next + 1) % moments.length;
		lastMoment = next;
		moments[next]();
	}

	function stepFlower(flower: Stalk, dt: number, breeze: number): void {
		if (!flower.step(dt, breeze, held?.flower === flower ? held.bend : null)) return;
		const { x, y } = flower.heart;
		const [color, accent] = flower.dyes;
		fx.sparkle(x, y, 6, 48, [petalColor({ ...flower.plan.gene, color }), petalColor({ ...flower.plan.gene, color: accent }), "#fff6c2"]);
	}

	return {
		step(dt) {
			const p = toLocal(stage.pointer);
			greet(p);
			const { t } = stage;
			const breeze = Math.sin(t * 0.8) * 0.014 + Math.sin(t * 0.31 + 1) * 0.02;
			passTime(dt);
			flowers.forEach((f, i) => stepFlower(f, dt, breeze * (1 - i * 0.15) + Math.sin(t * 0.93 + i * 1.9) * 0.008));
			stepFlower(crocus, dt, breeze * 0.7);
			bough.step(dt, breeze, dragged ?? bird.weight, (at) => {
				fx.sparkle(at.x, at.y, 2, 24, ["#fff6c2", "#e6d5ff"]);
			});
			bird.step(dt, look(p), bough.perch);
			butterfly.step(dt, -footX() / scale() + SIDE_AIR + 10);
			fx.step(dt);
		},
		draw(g) {
			g.save();
			g.translate(footX(), stage.h);
			g.scale(scale(), scale());
			album.open(g);
			const { t, dark } = stage;
			const lean = Math.sin(t * 0.7) * 0.025 + Math.sin(t * 0.27) * 0.03;
			drawTuft(g, album, "behind", lean, t, dark);
			poppy.draw(g, album);
			tulip.draw(g, album);
			bough.draw(g, album);
			bird.draw(g, bough.perch);
			daisy.draw(g, album);
			drawTuft(g, album, "before", lean * 1.3, t, dark);
			if (roomForLoner()) {
				crocus.draw(g, album);
				drawTuft(g, album, "loner", lean * 1.2, t, dark);
			}
			butterfly.draw(g);
			fx.draw(g);
			g.restore();
		},
		press(p) {
			const at = toLocal(p);
			return targetAt(at)?.press(at);
		},
		hover: (p): Cursor | null => (targetAt(toLocal(p)) ? "pointer" : null),
		resize() {
			held = null;
			dragged = null;
		},
		busy: () => held !== null || dragged !== null || bird.busy || bough.busy || butterfly.busy || crocus.busy || flowers.some((f) => f.busy),
	};
}
