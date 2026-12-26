/** What the hedgehog of the vignette does: sits, looks, dozes, sneezes his leaf away, and curls up when touched. */
import { drawSnooze } from "./autumn-hedgehog";
import type { Prop, Scenery } from "./autumn-subtle";
import { drawFallenLeaf, Glide } from "./autumn-subtle-leaves";
import { BALL, drawArm, drawFeatures, HEAD, type Look, paintBall, paintHead, paintSitting } from "./autumn-subtle-hedgehog-art";
import { between, type Bits, clamp, easeOutBack, Spring } from "./kit";
import type { Cursor, Point } from "./stage";

type Act = "sit" | "sneeze" | "doze" | "yawn" | "curl" | "greet";

/** From the units he is drawn in to those of the group. */
const SIZE = 1.1;
const HEIGHT = 56;
/** The leaf in his paws. */
const TREASURE = { kind: 0, tone: 0, size: 6.6 };
const PAUSE: [number, number] = [11, 28];

/** The sneeze, in seconds: he sniffs, draws breath, and lets go. */
const INHALE = 1.7;
const ACHOO = 2.5;
const LEAF_BACK = 7.4;
const SNEEZE_ENDS = 8.6;
const YAWN_SECONDS = 2.6;
const GREET_SECONDS = 1.2;
/** Curling up: tucked in, eyes out, and open again. */
const TUCKED = 0.13;
const PEEKS = 0.85;
const OPENS = 2.15;
const CURL_ENDS = 2.6;

export class SubtleHedgehog implements Prop {
	act: Act = "sit";
	private at = 0;
	private next = between(6, 12);
	private squash = new Spring(1, 1, 210, 11);
	private lean = new Spring(0, 0, 46, 9);
	private headX = new Spring(0, 0, 60, 13);
	private headY = new Spring(0, 0, 60, 13);
	private tilt = new Spring(0, 0, 70, 9);
	private lids = new Spring(0, 0, 260, 28);
	private wide = new Spring(0, 0, 160, 16);
	private paws = new Spring(0, 0, 60, 11);
	private peek = new Spring(0, 0, 170, 15);
	private rock = new Spring(0, 0, 60, 4);
	private blink = between(1.5, 4);
	private glance = { x: -0.4, y: 0, left: 2 };
	private hot = false;
	/** The leaf on its way through the air; null while he holds it. */
	private flight: Glide | null = null;

	constructor(
		private scenery: Scenery,
		readonly x: number,
		private puff: Bits,
	) {}

	get curled(): boolean {
		return this.act === "curl" && this.at > TUCKED && this.at < OPENS;
	}
	private enter(act: Act): void {
		this.act = act;
		this.at = 0;
	}

	step(dt: number): void {
		this.at += dt;
		this.blink -= dt;
		if (this.blink < -0.13) this.blink = between(1.8, 5.5);
		this.look(dt);
		this.play(dt);
		for (const s of [this.squash, this.lean, this.headX, this.headY, this.tilt, this.lids, this.wide, this.paws, this.peek, this.rock]) s.step(dt);
		if (this.flight?.step(dt)) this.flight = null;
	}

	/** Eyes and head go to the pointer, to a leaf in the air, or idly somewhere. */
	private look(dt: number): void {
		const { pointer } = this.scenery;
		const eyes = { x: this.x + HEAD.x * SIZE, y: HEAD.y * SIZE };
		let to: Point | null = null;
		const near = pointer !== null && Math.hypot(pointer.x - eyes.x, pointer.y - eyes.y) < 135;
		if (this.flight && this.act === "sneeze") to = { x: this.x + this.flight.x * SIZE, y: this.flight.y * SIZE };
		else if (near) to = pointer;
		else if (this.scenery.falling) to = this.scenery.falling;
		this.glance.left -= dt;
		if (this.glance.left <= 0) this.glance = { x: between(-0.9, 0.5), y: between(-0.3, 0.35), left: between(1.6, 5) };
		const gx = to ? clamp((to.x - eyes.x) / 55, -1, 1) : this.glance.x;
		const gy = to ? clamp((to.y - eyes.y) / 45, -1, 0.8) : this.glance.y;
		this.headX.target = gx * 2.6;
		this.headY.target = gy * 1.8;
		this.tilt.target = gx * 0.05;
		const hot = pointer !== null && this.hit(pointer);
		if (hot && !this.hot && this.act !== "curl") {
			this.wide.v += 6;
			this.squash.v += 0.8;
			if (this.act === "doze") this.enter("sit");
		}
		this.hot = hot;
	}

	private play(dt: number): void {
		this.lean.target = 0;
		this.lids.target = this.blink < 0 ? 1 : 0;
		this.wide.target = this.hot ? 0.7 : 0;
		this.paws.target = 0;
		this.peek.target = 0;
		const before = this.at - dt;
		const passes = (t: number) => before < t && this.at >= t;
		switch (this.act) {
			case "sit":
				this.next -= dt;
				if (this.next > 0) return;
				this.next = between(...PAUSE);
				return this.moment(Math.random());
			case "greet":
				this.paws.target = 0.35;
				this.lids.target = 1;
				if (this.at > GREET_SECONDS) this.enter("sit");
				return;
			case "yawn":
				this.lids.target = this.at < YAWN_SECONDS * 0.8 ? 1 : 0;
				this.headY.target = -2.4;
				this.squash.target = this.at < YAWN_SECONDS * 0.6 ? 1.035 : 1;
				if (this.at > YAWN_SECONDS) this.enter("sit");
				return;
			case "doze":
				// Leaning against the pumpkin.
				this.lean.target = 0.11;
				this.lids.target = this.at > 0.6 ? 1 : 0.5;
				this.headX.target = 1.6;
				this.headY.target = 2.6;
				this.tilt.target = 0.13;
				if (this.at > this.next) this.wake();
				return;
			case "sneeze":
				return this.sneeze(passes);
			case "curl":
				return this.curl(passes);
		}
	}
	/** One small thing out of the ordinary; which one depends on a random number 0..1. */
	moment(which: number): void {
		if (this.act !== "sit") return;
		if (which < 0.4 && !this.flight) return this.enter("sneeze");
		if (which >= 0.7) return this.enter("yawn");
		this.next = between(9, 16);
		this.enter("doze");
	}
	private wake(): void {
		this.next = between(...PAUSE);
		this.wide.v += 5;
		this.enter("sit");
	}
	private sneeze(passes: (t: number) => boolean): void {
		if (this.at < ACHOO) {
			this.paws.target = 1;
			this.lids.target = this.at < INHALE ? 0.25 : 1;
			this.headY.target = this.at < INHALE ? 1.6 : -3.2;
			this.tilt.target = this.at < INHALE ? -0.06 : 0.1;
			this.squash.target = this.at < INHALE ? 1 : 1.04;
			return;
		}
		this.squash.target = 1;
		if (passes(ACHOO)) {
			this.squash.v = -2.6;
			this.headY.v = 62;
			this.headX.v = -34;
			this.tilt.v = -2;
			const paws = { x: HEAD.x - 2, y: HEAD.y + 12 };
			this.flight = new Glide(paws, { x: paws.x - 30, y: -66 }, { x: -5, y: -21 }, 0.7, LEAF_BACK - ACHOO - 0.7);
			for (let i = 0; i < 5; i++) this.puff.add({ x: this.x + (HEAD.x - 5) * SIZE, y: (HEAD.y + 5) * SIZE, vx: between(-70, -30), vy: between(-22, 18), size: between(0.6, 1.2), color: this.scenery.dark ? "#e8eef8" : "#a9b6c8", life: 0.5 });
		}
		if (this.at < ACHOO + 0.35) this.lids.target = 1;
		else if (this.at < LEAF_BACK - 0.6) this.wide.target = 1;
		else {
			// Holds out his paws and is glad to have it back.
			this.paws.target = this.at < LEAF_BACK + 0.2 ? 0.55 : 0.2;
			this.lids.target = this.at > LEAF_BACK ? 1 : 0;
		}
		if (passes(LEAF_BACK)) this.squash.v = -0.9;
		if (this.at > SNEEZE_ENDS) this.enter("sit");
	}
	private curl(passes: (t: number) => boolean): void {
		if (this.at < TUCKED) this.squash.target = 0.72;
		else this.squash.target = 1;
		if (passes(TUCKED)) {
			this.squash.x = 0.86;
			this.squash.v = 2.4;
			this.rock.v = 1.5;
		}
		this.peek.target = this.at > PEEKS && this.at < OPENS ? 1 : 0;
		if (this.at > PEEKS + 0.15 && this.at < PEEKS + 1) this.headX.target = Math.sin((this.at - PEEKS) * 7) * 2.6;
		if (passes(OPENS - 0.12)) this.squash.v = -3;
		if (passes(OPENS)) {
			this.squash.x = 0.8;
			this.squash.v = 3.4;
			this.wide.v = 4;
		}
		if (this.at > OPENS) this.wide.target = 0.4;
		if (this.at > CURL_ENDS) {
			this.next = Math.max(this.next, 8);
			this.enter("greet");
		}
	}

	private hit(p: Point): boolean {
		return Math.abs(p.x - this.x - 2) < 24 * SIZE && p.y > -HEIGHT * SIZE && p.y < 0;
	}
	hover(p: Point): Cursor | null {
		return this.hit(p) ? "pointer" : null;
	}
	/** He rolls up, peeks out after a while, and sits up again; poking the ball makes him wait longer. */
	press(p: Point): boolean {
		if (!this.hit(p)) return false;
		if (this.act === "curl" && this.at < CURL_ENDS) {
			if (this.curled) this.at = TUCKED;
			this.rock.v += p.x < this.x ? 1.8 : -1.8;
			this.squash.v -= 1.4;
			return true;
		}
		this.flight = null;
		this.enter("curl");
		return true;
	}
	busy(): boolean {
		return this.act === "curl" || (this.act === "sneeze" && this.at > INHALE && this.at < ACHOO + 0.8);
	}

	draw(g: CanvasRenderingContext2D, t: number): void {
		const grown = easeOutBack((t - 0.5) / 0.55);
		if (grown <= 0) return;
		const breath = Math.sin(t * (this.act === "doze" ? 1.5 : 2.2)) * 0.009;
		g.save();
		g.translate(this.x, -0.8);
		g.scale(grown * SIZE * (2 - this.squash.x), grown * SIZE * (this.squash.x + breath));
		if (this.curled) this.drawCurled(g);
		else this.drawSitting(g, t);
		g.restore();
		if (this.flight) {
			g.save();
			g.translate(this.x, 0);
			g.scale(SIZE, SIZE);
			this.flight.draw(g, this.scenery.sprites, TREASURE);
			g.restore();
		}
	}
	private features(t: number): Look {
		const sniffing = this.act === "sneeze" && this.at < INHALE;
		const idle = Math.max(0, Math.sin(t * 0.9) - 0.8) * 3;
		const mouth = this.act === "yawn" ? Math.sin(clamp(this.at / YAWN_SECONDS, 0, 1) * Math.PI) : this.act === "sneeze" && this.at > INHALE && this.at < ACHOO + 0.25 ? 0.6 : 0;
		return {
			lids: clamp(this.lids.x, 0, 1),
			glad: this.act === "greet" || (this.act === "sneeze" && this.at > LEAF_BACK),
			wide: clamp(this.wide.x, 0, 1.4),
			x: clamp(this.headX.x / 2.6, -1, 1),
			y: clamp(this.headY.x / 1.8, -1, 1),
			nose: Math.sin(t * 17) * (sniffing ? 0.7 : idle * 0.5),
			mouth,
		};
	}
	private drawSitting(g: CanvasRenderingContext2D, t: number): void {
		const { sprites } = this.scenery;
		g.rotate(this.lean.x);
		g.save();
		g.translate(0, -32);
		sprites.draw(g, "sitting", 76, 70, (s) => {
			s.translate(0, 32);
			paintSitting(s);
		});
		g.restore();
		g.save();
		g.translate(HEAD.x + this.headX.x, HEAD.y + this.headY.x);
		g.rotate(this.tilt.x);
		this.drawHat(g);
		sprites.draw(g, "head", 48, 44, paintHead);
		drawFeatures(g, this.features(t));
		g.restore();
		const lift = clamp(this.paws.x, -0.1, 1.1);
		const y = -14.6 - lift * 8;
		const x = -5.4 + this.headX.x * 0.3;
		if (!this.flight) {
			g.save();
			g.translate(x + 0.3, y - 0.5);
			g.rotate(0.12 + Math.sin(t * 1.3) * 0.03 - lift * 0.1);
			g.translate(0, -5.6);
			drawFallenLeaf(g, sprites, TREASURE);
			g.restore();
		}
		drawArm(g, -15.5, x - 2.6, y + 1);
		drawArm(g, 9, x + 3.2, y + 1.2);
		if (this.act === "doze" && this.at > 1.6) {
			g.save();
			g.scale(1.3, 1.3);
			drawSnooze(g, -14, -40, t);
			g.restore();
		}
	}
	/** The leaf that got caught on his spikes. */
	private drawHat(g: CanvasRenderingContext2D): void {
		g.save();
		g.translate(10.5, -21);
		g.rotate(0.62);
		drawFallenLeaf(g, this.scenery.sprites, { kind: 0, tone: 1, size: 7.2 });
		g.restore();
	}
	private drawCurled(g: CanvasRenderingContext2D): void {
		const { sprites } = this.scenery;
		g.translate(BALL.x, 0);
		g.rotate(this.rock.x * 0.16);
		g.translate(0, BALL.y);
		sprites.draw(g, "ball", 62, 62, paintBall);
		const open = clamp(this.peek.x, 0, 1.1);
		if (open > 0.03) {
			g.save();
			g.translate(-6, 5 - open * 1.5);
			g.scale(0.74, 0.74 * open);
			sprites.draw(g, "head", 48, 44, paintHead);
			drawFeatures(g, { ...this.features(0), lids: 0, nose: 0, mouth: 0, wide: 0.6 });
			g.restore();
		}
		this.drawHat(g);
	}
}
