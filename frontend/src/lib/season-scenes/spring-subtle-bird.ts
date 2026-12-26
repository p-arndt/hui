/** The bird on the bough: it looks about, sings when touched, and now and then nods off. */
import { Spring, between, clamp } from "./kit";
import { paintBird } from "./spring-bird-art";
import { Blink } from "./spring-world";
import type { Point } from "./stage";

const ARRIVES_AT = 0.55;
const ARRIVAL_S = 0.75;
const SONG_S = 1.8;
/** The song's notes: when, and which way the head goes with it. */
const NOTES = [
	{ at: 0.12, tilt: -0.34 },
	{ at: 0.6, tilt: 0.3 },
	{ at: 1.05, tilt: -0.4 },
];
const DOZE_S = 6.5;
/** How far the bough gives under the bird, awake and asleep. */
const WEIGHT = 4;
const SLEEPING_WEIGHT = 7.5;

type Mood = "arriving" | "awake" | "singing" | "dozing" | "pecking";

export interface BirdNews {
	note(p: Point): void;
	snore(p: Point): void;
	/** It has touched the bell next to it. */
	peck(): void;
	/** Its feet push the bough down, or up when negative, at this speed. */
	kick(v: number): void;
}

export class BoughBird {
	private mood: Mood = "arriving";
	private clock = 0;
	/** Height above the bough, for its little hops. */
	private lift = 0;
	private vy = 0;
	private squash = new Spring(1, 1, 270, 13);
	private tilt = new Spring(0, 0, 70, 9);
	private bow = new Spring(0, 0, 60, 11);
	private beak = new Spring(0, 0, 280, 20);
	private wings = new Spring(0, 0, 170, 12);
	private lid = new Spring(0, 0, 60, 14);
	private turn = new Spring(-1, -1, 120, 15);
	private gaze: Point = { x: 0, y: 0 };
	private blink = new Blink();
	private breath = 0;
	private sung = 0;
	private flap = 0;

	constructor(private news: BirdNews) {}

	get busy(): boolean {
		return this.mood === "arriving" || this.mood === "singing" || this.mood === "pecking" || this.lift > 0.2 || Math.abs(this.squash.v) > 0.4;
	}
	get resting(): boolean {
		return this.mood === "awake";
	}
	get asleep(): boolean {
		return this.mood === "dozing";
	}
	get weight(): number {
		if (this.mood === "arriving") return this.clock > ARRIVES_AT + ARRIVAL_S * 0.9 ? WEIGHT : 0;
		return this.asleep ? WEIGHT + (SLEEPING_WEIGHT - WEIGHT) * clamp(this.clock / 3.5, 0, 1) : WEIGHT;
	}
	hit(p: Point, perch: Point): boolean {
		return this.mood !== "arriving" && Math.hypot((p.x - perch.x) / 1.1, p.y - perch.y + 14) < 13.5;
	}

	greet(): void {
		if (this.asleep) return;
		this.tilt.v += 4;
		this.wings.v += 4;
	}
	sing(): void {
		if (this.mood === "arriving" || this.mood === "singing") return;
		const slept = this.asleep;
		this.be("singing");
		this.sung = 0;
		if (slept) this.hop(46);
	}
	doze(): void {
		if (this.resting) this.be("dozing");
	}
	/** Bends down to the bell beside it. */
	peck(): void {
		if (this.resting) this.be("pecking");
	}
	/** Turns to look behind itself for a moment. */
	lookRound(): void {
		if (this.resting) this.turn.target = -this.turn.target;
	}
	private be(mood: Mood): void {
		this.mood = mood;
		this.clock = 0;
		this.turn.target = -1;
	}
	private hop(v: number): void {
		this.vy = v;
		this.lift = Math.max(this.lift, 0.01);
		this.squash.v += 2.5;
		this.news.kick(v * 0.7);
	}
	/** The bough snaps up under it. */
	toss(v: number): void {
		if (this.mood === "arriving") return;
		if (this.asleep) this.wake();
		this.vy = clamp(v, 0, 90);
		this.lift = Math.max(this.lift, 0.01);
		this.wings.v += 12;
	}
	private wake(): void {
		this.be("awake");
		this.lid.x = 0;
		this.lid.v = 0;
		this.hop(62);
		this.wings.v += 16;
		this.tilt.v -= 5;
	}

	step(dt: number, look: Point, perch: Point): void {
		this.clock += dt;
		this.breath += dt;
		for (const s of [this.squash, this.tilt, this.bow, this.beak, this.wings, this.lid, this.turn]) s.step(dt);
		this.blink.step(dt);
		const eager = 1 - Math.exp(-6 * dt);
		const to = this.asleep ? { x: 0, y: 0.4 } : look;
		this.gaze.x += (to.x - this.gaze.x) * eager;
		this.gaze.y += (to.y - this.gaze.y) * eager;
		if (this.lift > 0) this.fall(dt);
		this.bow.target = 0;
		this.lid.target = 0;
		if (this.mood === "arriving") this.arrive(dt);
		else if (this.mood === "singing") this.song(perch);
		else if (this.mood === "dozing") this.nodOff(dt, perch);
		else if (this.mood === "pecking") this.nibble();
		else {
			// A tilted head is how a bird looks up at you.
			this.tilt.target = clamp(this.gaze.y * 0.45, -0.4, 0.3);
			if (this.turn.target > 0 && this.clock > 1 && Math.random() < 0.4 * dt) this.turn.target = -1;
		}
	}
	private fall(dt: number): void {
		this.vy -= 340 * dt;
		this.lift += this.vy * dt;
		if (this.lift > 0) return;
		this.lift = 0;
		this.squash.v -= 2.6;
		this.news.kick(26);
	}
	private arrive(dt: number): void {
		this.flap += dt * 30;
		if (this.clock < ARRIVES_AT + ARRIVAL_S) return;
		this.be("awake");
		this.squash.v -= 5;
		this.wings.v += 9;
		this.news.kick(62);
	}
	private song(perch: Point): void {
		const next = NOTES[this.sung];
		if (next && this.clock > next.at) {
			this.sung++;
			this.tilt.target = next.tilt;
			this.beak.v += 17;
			this.squash.v += 1.9;
			this.wings.v += 3.5;
			this.news.kick(9);
			this.news.note({ x: perch.x - 17, y: perch.y - 21 });
		}
		if (this.clock > SONG_S) this.be("awake");
	}
	private nibble(): void {
		const down = this.clock > 0.25 && this.clock < 0.95;
		this.bow.target = down ? 1 : 0;
		const before = this.sung;
		this.sung = this.clock > 0.62 && this.clock < 1.1 ? 1 : 0;
		if (this.sung > before) {
			this.beak.v += 10;
			this.news.peck();
		}
		if (this.clock > 1.7) this.be("awake");
	}
	private nodOff(dt: number, perch: Point): void {
		const deep = clamp(this.clock / 3, 0, 1);
		this.lid.target = this.clock > 0.5 ? 1 : 0.45;
		// The head sinks, comes up once more, and sinks for good.
		const caught = Math.exp(-(((this.clock - 1.9) / 0.32) ** 2));
		this.bow.target = deep * 0.36 * (1 - caught * 0.8);
		this.tilt.target = deep * 0.22;
		if (this.clock > 2.8 && this.clock < DOZE_S - 0.6 && Math.floor(this.clock / 1.5) !== Math.floor((this.clock - dt) / 1.5)) this.news.snore({ x: perch.x - 4, y: perch.y - 27 });
		if (this.clock > DOZE_S) this.wake();
	}

	draw(g: CanvasRenderingContext2D, perch: Point & { slope: number }): void {
		const arriving = this.mood === "arriving";
		const k = arriving ? clamp((this.clock - ARRIVES_AT) / ARRIVAL_S, 0, 1) : 1;
		if (k <= 0) return;
		const away = (1 - k) ** 2;
		const breath = Math.sin(this.breath * (this.asleep ? 1.5 : 2.3)) * (this.asleep ? 0.028 : 0.013);
		const tall = this.squash.x + breath;
		const face = clamp(this.turn.x, -1, 1);
		const beat = arriving && k < 0.94 ? Math.sin(this.flap) : null;
		const lifted = clamp(this.wings.x * 0.55, -0.12, 1.15);
		g.save();
		g.globalAlpha *= clamp(k * 3, 0, 1);
		g.translate(perch.x + away * 34, perch.y - this.lift - away * 34 - Math.sin(k * Math.PI) * 8);
		g.rotate(perch.slope * 0.6 * (arriving ? 0 : 1));
		// Edge-on for an instant when it turns, but never without a body.
		g.scale((Math.abs(face) < 0.25 ? 0.25 * (Math.sign(face) || 1) : face) * (2 - tall), tall);
		paintBird(g, {
			tucked: beat !== null || this.lift > 3,
			gliding: beat !== null || lifted > 0.4,
			bow: this.bow.x,
			farWing: beat !== null ? beat * 1.1 - 0.7 : lifted > 0.4 ? lifted * 1.2 : null,
			nearWing: beat !== null ? beat * 1.25 - 0.55 : lifted,
			beak: clamp(this.beak.x, 0, 1),
			tilt: this.tilt.x,
			lid: this.mood === "singing" ? 1 : Math.max(clamp(this.lid.x, 0, 1), this.blink.lid),
			look: this.gaze,
			ahead: this.gaze.x * Math.sign(face || 1),
		});
		g.restore();
	}
}

/** Seconds until the next small thing happens to it. */
export const pauseBetweenMoments = (): number => between(11, 28);
