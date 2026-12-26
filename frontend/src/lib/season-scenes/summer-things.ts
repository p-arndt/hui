/** The loose toys: beach ball, sailing boat, message in a bottle, coconuts and driftwood. */
import { Spring, TAU, between, clamp, distance, easeOutBack, pick } from "./kit";
import type { Drag, Point } from "./stage";
import { glow, line, linear, mix, oval, smooth, tone, type G } from "./summer-art";
import { drawBeachBall } from "./summer-figures";
import { groundShadow } from "./summer-shore-art";
import { Entrance, Thing, carry, type Toy, type World } from "./summer-world";

export class Ball extends Thing implements Toy {
	readonly cursor = "grab";
	private entrance: Entrance;

	constructor(world: World, x: number, delay: number) {
		super(world, x, -Math.min(world.h - 20, 190), 11.5, { bounce: 0.68, friction: 0.7, density: 0.24, rolls: true, airDrag: 0.3 });
		this.entrance = new Entrance(delay, 0.3);
	}
	step(dt: number): void {
		this.entrance.step(dt);
		if (!this.entrance.open) return;
		super.step(dt);
		// The breeze keeps it from ending up at the far border for good.
		const { shore, w } = this.world;
		if (this.sunk) this.vx += (shore.edge + (w - shore.edge) * 0.28 - this.x) * 0.09 * dt;
	}
	hit(p: Point): boolean {
		return distance(p, this) < this.r + 3;
	}
	greet(): void {
		if (this.grounded || this.sunk) this.squash.v += 2.4;
	}
	press(p: Point): Drag {
		// A tap kicks it away from where it was touched.
		const side = clamp((this.x - p.x) / this.r, -1, 1);
		return carry(this.world, this, p, () => {
			this.vy = -between(340, 420);
			this.vx = side * 150 + between(-30, 30);
			this.spin = this.vx / 9;
			this.squash.v = 6;
		});
	}
	draw(g: G): void {
		const { r, world } = this;
		const size = this.entrance.size;
		if (!size) return;
		if (!this.sunk) {
			const height = clamp((world.groundY(this.x) - this.y - r) / 90, 0, 1);
			groundShadow(g, world, this.x, r * (1.05 - height * 0.4), 0.55 * (1 - height));
		}
		const s = clamp(this.squash.x, 0.6, 1.35);
		g.save();
		g.translate(this.x, this.y + r * (1 - s));
		g.scale(size / Math.sqrt(s), size * s);
		drawBeachBall(g, r, this.angle, world.dark);
		g.restore();
	}
}

/** Seconds it lies on its side before it rights itself. */
const CAPSIZED = 1.5;
const STRANDED_SECONDS = 14;
/** The angle at which the mast touches the water. */
const LYING = 1.6;
/** How far it drops into the sea when the scene opens. */
const LAUNCH_HEIGHT = 78;

export class Boat extends Thing implements Toy {
	readonly cursor = "grab";
	/** 1 when it sails to the right. */
	private heading = new Spring(1, 1, 110, 15);
	private belly = new Spring(1, 1, 60, 6);
	private duck = new Spring(0, 0, 210, 9);
	private tack = between(9, 16);
	private upsideDown = 0;
	private stranded = 0;
	private entrance = new Entrance(0.75, 0.4);

	constructor(world: World, x: number) {
		super(world, x, -LAUNCH_HEIGHT, 10, { bounce: 0.22, friction: 2.6, density: 0.46, rolls: false });
		this.angle = -0.25;
	}

	step(dt: number): void {
		this.entrance.step(dt);
		if (!this.entrance.open) return;
		super.step(dt);
		const { world: w } = this;
		const wind = w.wind(this.x, this.y - 18);
		this.heading.step(dt);
		this.belly.target = clamp(0.75 + Math.abs(wind) * 0.012, 0.5, 2.1);
		this.belly.step(dt);
		this.duck.step(dt);
		if (this.duck.x < 0) this.duck.x = this.duck.v = 0;
		if (this.sunk && !this.held) this.sail(dt, wind);
		this.strand(dt);
	}
	/** Stranded it lies on its side, and after a while the captain has enough of that. */
	private strand(dt: number): void {
		const { world: w } = this;
		if (this.sunk || this.held || !this.grounded) {
			this.stranded = 0;
			return;
		}
		this.stranded += dt;
		this.spin += this.heading.target * 78 * dt;
		if (this.stranded < STRANDED_SECONDS) return;
		this.stranded = 0;
		this.duck.v = 95;
		this.vy = -390;
		this.vx = (w.shore.edge + 60 - this.x) / 0.8;
		w.dust(this.x, w.groundY(this.x), 12, 150);
	}

	private sail(dt: number, wind: number): void {
		const { world: w } = this;
		const lying = Math.atan2(Math.sin(this.angle), Math.cos(this.angle));
		// The sail lies on the water; it cannot swing through to the seabed.
		if (Math.abs(lying) > LYING) this.spin -= (Math.sign(lying) * (Math.abs(lying) - LYING) * 90 + this.spin * 6) * dt;
		const tipped = Math.cos(this.angle) < 0.25;
		this.upsideDown = tipped ? this.upsideDown + dt : 0;
		if (tipped) {
			// It gurgles for a moment, then heaves itself round.
			if (Math.random() < 3 * dt) w.puffs.add({ x: this.x + between(-9, 9), y: this.y - 3, size: 4, color: w.pal.foam, life: 0.7 });
			if (this.upsideDown < CAPSIZED) return;
			this.spin += (Math.sin(this.angle) > 0 ? -1 : 1) * 34 * dt;
			if (this.upsideDown - dt < CAPSIZED) {
				this.vy = -110;
				w.splash(this.x, 170, 12);
			}
			return;
		}
		this.vx += (this.heading.target * 9 + clamp(wind, -300, 300) * 0.55) * dt;
		this.spin += clamp(wind, -300, 300) * 0.004 * dt * 60 * 0.12;
		this.tack -= dt;
		const near = w.shore.edge + 34;
		if (this.x < near) this.turn(1);
		else if (this.x > w.w - 30) this.turn(-1);
		else if (this.tack < 0) this.turn(-this.heading.target);
	}
	private turn(way: number): void {
		if (this.heading.target === way) return;
		this.heading.target = way;
		this.tack = between(14, 30);
	}

	hit(p: Point): boolean {
		const c = Math.cos(-this.angle);
		const s = Math.sin(-this.angle);
		const x = (p.x - this.x) * c - (p.y - this.y) * s;
		const y = (p.x - this.x) * s + (p.y - this.y) * c;
		return Math.abs(x) < 21 && y > -34 && y < 10 && (y > -8 || Math.abs(x) < 17);
	}
	greet(): void {
		this.duck.v = 34;
		this.belly.v += 5;
	}
	press(p: Point): Drag {
		return carry(this.world, this, p, () => {
			this.duck.v = 95;
			this.vy -= 90;
			this.spin += p.x < this.x ? -4 : 4;
			this.world.splash(this.x, 140, 10);
			this.turn(p.x < this.x ? 1 : -1);
		});
	}

	draw(g: G): void {
		const size = this.entrance.size;
		if (!size) return;
		const { world: w } = this;
		const c = (hex: string) => tone(hex, w.dark);
		const s = clamp(this.squash.x, 0.75, 1.2);
		// Turning round it is never as thin as paper.
		const way = Math.sign(this.heading.x) * Math.max(0.3, Math.abs(this.heading.x));
		if (!this.sunk && this.grounded) groundShadow(g, w, this.x, 20);
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.angle);
		if (w.dark) glow(g, -14 * way, -11, 26, "#ffb65c", 0.42 * Math.min(1, size));
		g.scale(way * size, size * s);
		this.drawSails(g, c);
		this.drawDuck(g, c);
		this.drawHull(g, c);
		g.restore();
	}

	private drawSails(g: G, c: (hex: string) => string): void {
		const b = this.belly.x;
		line(g, c("#7a4a2b"), 1.7, () => {
			g.moveTo(1, 0);
			g.lineTo(1, -34);
		});
		line(g, c("#7a4a2b"), 1.2, () => {
			g.moveTo(1, -7);
			g.lineTo(-14, -6.4);
		});
		// The big sail behind the mast, with a sun-bleached belly and two stripes.
		const main = () => {
			g.beginPath();
			g.moveTo(-0.2, -32.5);
			g.quadraticCurveTo(-9 - b * 3.4, -18, -14.5, -7.6);
			g.quadraticCurveTo(-7, -6 - b, -0.2, -8);
			g.closePath();
		};
		main();
		g.fillStyle = linear(g, -15, 0, 0, 0, c("#cfd4e2"), c("#fdf6e6"), c("#ffffff"));
		g.fill();
		g.save();
		main();
		g.clip();
		g.strokeStyle = c("#ea5a47");
		g.lineWidth = 2.7;
		for (const y of [-19, -12.6]) {
			g.beginPath();
			g.moveTo(-18, y + 1.4);
			g.quadraticCurveTo(-8, y + b, 1, y - 1);
			g.stroke();
		}
		g.restore();
		g.beginPath();
		g.moveTo(2.4, -31);
		g.quadraticCurveTo(9 + b * 3, -17, 16.4, -6);
		g.quadraticCurveTo(9, -7 + b, 2.4, -8.6);
		g.closePath();
		g.fillStyle = linear(g, 2, 0, 17, 0, c("#ffd98c"), c("#ffbd4a"), c("#f19a35"));
		g.fill();
		const wave = Math.sin(this.world.t * 5.3) * 1.3;
		g.beginPath();
		g.moveTo(1, -34.6);
		g.quadraticCurveTo(-4, -37 - wave, -9.4, -33.4 + wave);
		g.quadraticCurveTo(-4, -33 + wave, 1, -31.4);
		g.fillStyle = c("#ea5a47");
		g.fill();
	}

	/** The captain. */
	private drawDuck(g: G, c: (hex: string) => string): void {
		const { x: hop } = this.duck;
		const p = this.world.pointer;
		const looks = clamp(((p.x - this.x) / 60) * this.heading.x, -1, 1) * (p.inside ? 1 : 0.3);
		g.save();
		g.translate(-10.4, -5.4 - hop * 0.14);
		g.rotate(Math.sin(this.world.t * 1.7) * 0.05 + this.duck.v * 0.002);
		oval(g, 0, 0, 5, 3.8);
		g.fillStyle = linear(g, -5, 0, 5, 0, c("#e2a51d"), c("#ffd23f"), c("#ffe682"));
		g.fill();
		oval(g, 1.2, -4.9, 3.3);
		g.fill();
		g.beginPath();
		g.moveTo(3.6 + looks * 0.5, -5.6);
		g.quadraticCurveTo(7.4 + looks, -5, 3.7 + looks * 0.5, -3.6);
		g.fillStyle = c("#f2762e");
		g.fill();
		oval(g, 2.1 + looks * 0.7, -5.6, 0.75, 0.95);
		g.fillStyle = "#26180f";
		g.fill();
		oval(g, 2.35 + looks * 0.7, -5.95, 0.28);
		g.fillStyle = "#fff";
		g.fill();
		g.beginPath();
		g.ellipse(0.6, -7.6, 3, 1.7, -0.12, Math.PI, 0);
		g.fillStyle = c("#ffffff");
		g.fill();
		line(g, c("#2f5fa8"), 1, () => {
			g.moveTo(-2.4, -7.3);
			g.lineTo(3.5, -7.9);
		});
		g.restore();
	}

	private drawHull(g: G, c: (hex: string) => string): void {
		g.beginPath();
		g.moveTo(-18.5, -4.5);
		g.quadraticCurveTo(0, -1.4, 21, -6.4);
		g.quadraticCurveTo(17, 7.4, 6, 8);
		g.lineTo(-9, 8);
		g.quadraticCurveTo(-17, 7, -18.5, -4.5);
		g.closePath();
		g.fillStyle = linear(g, 0, -5, 0, 8, c("#d9534a"), c("#b93a3c"), c("#6f2036"));
		g.fill();
		g.save();
		g.clip();
		g.strokeStyle = c("#fff3df");
		g.lineWidth = 2;
		g.beginPath();
		g.moveTo(-19, -0.6);
		g.quadraticCurveTo(0, 2.4, 21, -2.2);
		g.stroke();
		g.fillStyle = "rgba(255,240,210,0.2)";
		g.fillRect(9, -8, 14, 18);
		g.restore();
		line(g, c("#f0b06a"), 1.7, () => {
			g.moveTo(-18.7, -4.6);
			g.quadraticCurveTo(0, -1.5, 21.2, -6.5);
		});
		for (const x of [-6, 1, 8]) {
			oval(g, x, 3.6, 1.35);
			g.fillStyle = this.world.dark ? "#ffd98a" : c("#7fd0e6");
			g.fill();
		}
		if (!this.world.dark) return;
		line(g, "#3c2b33", 0.9, () => {
			g.moveTo(-17.4, -4);
			g.lineTo(-17.8, -11);
		});
		oval(g, -17.8, -11.8, 1.7, 2);
		g.fillStyle = "#ffe2a0";
		g.fill();
	}
}

const MESSAGES = [
	["ssh sea@shore", "Last login: high tide"],
	["Permission denied", "(seaweed, driftwood)."],
	["Connection reset", "by pier"],
	["$ scp sun.tar.gz me:~", "100%  no clouds"],
	["ssh: no route to coast", "try swimming -v"],
	["The authenticity of host", "'atlantis' can't be sunk."],
	["Port 22?", "Starboard 2222!"],
	["$ tail -f /dev/ocean", "~ ~ ~ ~ ><> ~ ~"],
	["kex: shellfish-sha256", "crab@openssh.com"],
] as const;

type Afloat = "away" | "drifting" | "open" | "closing";

export class Bottle extends Thing implements Toy {
	readonly cursor = "grab";
	state: Afloat = "away";
	message: (typeof MESSAGES)[number] = MESSAGES[0];
	private timer = 5;
	private scroll = 0;
	private cork = { x: 0, y: 0, vx: 0, vy: 0, life: 0 };
	private fade = 0;

	constructor(world: World) {
		super(world, world.w - 16, -4, 7, { bounce: 0.3, friction: 2.5, density: 0.5, rolls: false });
	}
	private arrive(): void {
		const { world: w } = this;
		this.state = "drifting";
		this.message = pick(MESSAGES.filter((m) => m !== this.message));
		this.x = w.w - 14;
		this.y = w.groundY(this.x) - this.r;
		this.vx = this.vy = 0;
		this.angle = -0.5;
		this.fade = this.scroll = 0;
	}

	step(dt: number): void {
		this.timer -= dt;
		if (this.state === "away") {
			if (this.timer < 0) this.arrive();
			return;
		}
		super.step(dt);
		if (this.cork.life > 0) {
			this.cork.life -= dt;
			this.cork.vy += 700 * dt;
			this.cork.x += this.cork.vx * dt;
			this.cork.y += this.cork.vy * dt;
		}
		if (this.state === "closing") {
			this.scroll = Math.max(0, this.scroll - dt * 3);
			if (this.scroll) return;
			this.fade -= dt * 1.4;
			if (this.fade > 0) return;
			this.state = "away";
			this.timer = between(45, 90);
			return;
		}
		this.fade = Math.min(1, this.fade + dt * 2);
		if (this.state === "open") {
			this.scroll = Math.min(1, this.scroll + dt * 1.9);
			if (this.timer < 0) this.state = "closing";
		} else if (this.sunk && !this.held && this.x > this.world.shore.edge + 30) this.vx -= 13 * dt;
	}

	hit(p: Point): boolean {
		return this.state !== "away" && distance(p, this) < 13;
	}
	greet(): void {
		this.spin += 2.5;
		this.vy -= 24;
	}
	press(p: Point): Drag {
		return carry(this.world, this, p, () => {
			if (this.state === "open") {
				this.state = "closing";
				return;
			}
			this.state = "open";
			this.timer = 9;
			this.cork = { x: this.x + 10, y: this.y - 5, vx: between(40, 90), vy: -230, life: 1.2 };
			this.world.sparks.burst(this.x + 9, this.y - 6, 7, 70, () => ({ size: between(0.5, 1.1), color: "#ffe9a8", life: 0.6 }));
			this.spin -= 3;
		});
	}

	draw(g: G): void {
		if (this.state === "away") return;
		const { world: w } = this;
		if (this.grounded && !this.sunk) groundShadow(g, w, this.x, 11);
		g.save();
		g.globalAlpha = clamp(this.fade, 0, 1);
		g.translate(this.x, this.y);
		g.rotate(this.angle - 0.35);
		if (this.scroll < 0.2) {
			line(g, tone("#f3deb0", w.dark), 4.6, () => {
				g.moveTo(-5.5, 0.2);
				g.lineTo(3.5, 0.2);
			});
			line(g, tone("#d9534a", w.dark), 1.2, () => {
				g.moveTo(-1, -2);
				g.lineTo(-1, 2.4);
			});
		}
		g.beginPath();
		g.moveTo(-10, -3.2);
		g.quadraticCurveTo(-10.4, -4.8, -8, -4.8);
		g.lineTo(4, -4.8);
		g.quadraticCurveTo(7, -4.6, 8, -2);
		g.lineTo(12, -1.7);
		g.lineTo(12, 1.7);
		g.lineTo(8, 2);
		g.quadraticCurveTo(7, 4.6, 4, 4.8);
		g.lineTo(-8, 4.8);
		g.quadraticCurveTo(-10.4, 4.8, -10, 3.2);
		g.closePath();
		g.fillStyle = linear(g, 0, -5, 0, 5, "rgba(190,255,214,0.62)", "rgba(82,186,142,0.45)", "rgba(24,110,96,0.72)");
		g.fill();
		g.strokeStyle = w.dark ? "rgba(190,255,225,0.75)" : "rgba(20,120,100,0.75)";
		g.lineWidth = 0.7;
		g.stroke();
		line(g, "rgba(255,255,255,0.85)", 1, () => {
			g.moveTo(-7.4, -2.9);
			g.lineTo(2.5, -2.9);
		});
		if (this.state === "drifting") this.drawCork(g, 11, -1.8);
		g.restore();
		if (this.cork.life > 0) this.drawCork(g, this.cork.x, this.cork.y);
	}
	private drawCork(g: G, x: number, y: number): void {
		g.fillStyle = tone("#b5793f", this.world.dark);
		g.fillRect(x, y, 4, 3.6);
	}

	/** The message, unrolled above everything else. */
	drawScroll(g: G): void {
		if (this.scroll <= 0) return;
		const { world: w } = this;
		const open = easeOutBack(this.scroll);
		const font = (w.calm ? 12.5 : 7.6) / w.scale;
		g.save();
		g.font = `600 ${font}px ui-monospace, Menlo, Consolas, monospace`;
		const wide = Math.max(...this.message.map((l) => g.measureText(l).width)) + font * 3;
		const tall = font * 3.7 * open;
		const x = clamp(this.x, Math.min(w.w / 2, wide / 2 + 6), Math.max(w.w / 2, w.w - wide / 2 - 6));
		// Clear of the boat and of whoever sits on the horizon.
		g.translate(x, Math.min(this.y - 24, -74) - tall + Math.sin(w.t * 1.6) * 0.8);
		g.rotate(Math.sin(w.t * 0.9) * 0.012);
		g.globalAlpha = 0.22;
		g.fillStyle = "#140a1e";
		g.fillRect(-wide / 2 + 3, 3, wide - 2, tall);
		g.globalAlpha = 1;
		g.fillStyle = linear(g, -wide / 2, 0, wide / 2, 0, "#e3c78c", "#fbeac0", "#fdf0cd", "#ead09a");
		g.fillRect(-wide / 2 + 2, 0, wide - 4, tall);
		for (const y of [0, tall]) {
			g.fillStyle = linear(g, 0, y - 1.9, 0, y + 1.9, "#fff3d2", "#d5b173", "#a57b47");
			g.beginPath();
			g.ellipse(0, y, wide / 2 + 1, 1.9, 0, 0, TAU);
			g.fill();
		}
		g.globalAlpha = clamp(this.scroll * 3 - 2, 0, 1);
		g.fillStyle = "#4b2f1c";
		g.textAlign = "center";
		g.textBaseline = "middle";
		g.fillText(this.message[0], 0, tall * 0.33);
		g.fillStyle = "#93603a";
		g.font = `500 ${font * 0.88}px ui-monospace, Menlo, Consolas, monospace`;
		g.fillText(this.message[1], 0, tall * 0.67);
		g.restore();
	}
}

export class Coconut extends Thing implements Toy {
	readonly cursor = "grab";
	age = 0;
	constructor(world: World, x: number, y: number) {
		super(world, x, y, 5.4, { bounce: 0.34, friction: 1.4, density: 0.6, rolls: true });
	}
	step(dt: number): void {
		this.age += dt;
		super.step(dt);
	}
	hit(p: Point): boolean {
		return distance(p, this) < this.r + 4;
	}
	greet(): void {
		if (this.grounded) this.vx += between(-22, 22);
	}
	press(p: Point): Drag {
		return carry(this.world, this, p, () => {
			this.vy = -240;
			this.vx = between(-60, 60);
		});
	}
	draw(g: G): void {
		const { world: w } = this;
		if (this.grounded && !this.sunk) groundShadow(g, w, this.x, this.r * 1.1);
		const s = clamp(this.squash.x, 0.75, 1.2);
		g.save();
		g.translate(this.x, this.y);
		g.scale(1 / s, s);
		drawCoconut(g, this.r, this.angle, w.dark);
		g.restore();
	}
}
export function drawCoconut(g: G, r: number, angle: number, dark: boolean): void {
	const c = (hex: string) => tone(hex, dark);
	oval(g, 0, 0, r);
	g.fillStyle = linear(g, -r, r * 0.5, r, -r * 0.5, c("#3f2417"), c("#7b4a2a"), c("#b27a4a"));
	g.fill();
	g.save();
	g.rotate(angle);
	line(g, c("#5a331d"), 0.6, () => {
		for (const k of [-0.5, 0.05, 0.55]) {
			g.moveTo(-r * 0.7, r * k);
			g.quadraticCurveTo(0, r * (k - 0.28), r * 0.7, r * k);
		}
	});
	g.fillStyle = c("#2b160d");
	for (const [x, y] of [[-0.28, -0.42], [0.28, -0.42], [0, -0.02]]) {
		oval(g, x * r, y * r, r * 0.14);
		g.fill();
	}
	g.restore();
}

/** Firewood washed ashore. */
export class Driftwood extends Thing implements Toy {
	readonly cursor = "grab";
	private size = 0;
	constructor(world: World, x: number, y: number) {
		super(world, x, y, 4, { bounce: 0.3, friction: 3.5, density: 0.55, rolls: false });
		this.angle = between(-0.3, 0.3);
	}
	step(dt: number): void {
		this.size = Math.min(1, this.size + dt * 2.5);
		super.step(dt);
	}
	hit(p: Point): boolean {
		return Math.abs(p.x - this.x) < 13 && Math.abs(p.y - this.y) < 8;
	}
	greet(): void {
		this.spin += 2;
		this.vy -= 30;
	}
	press(p: Point): Drag {
		return carry(this.world, this, p, () => {
			this.vy = -190;
			this.spin = between(-9, 9);
		});
	}
	draw(g: G): void {
		const { world: w } = this;
		if (this.grounded && !this.sunk) groundShadow(g, w, this.x, 11, 0.4);
		g.save();
		g.translate(this.x, this.y + 0.8);
		g.rotate(this.angle);
		g.scale(this.size, this.size);
		smooth(g, [[-12, 0], [-10, -2.6], [-1, -2.1], [2, -5.6], [4, -5], [3.6, -2], [11, -2.4], [12.4, 0], [10, 2.3], [-2, 2.4], [-10, 2.6]]);
		g.fillStyle = linear(g, 0, -3, 0, 3, mix(tone("#c9a27a", w.dark), "#ffffff", 0.15), tone("#a97c55", w.dark), tone("#6b4630", w.dark));
		g.fill();
		line(g, tone("#7a5237", w.dark), 0.6, () => {
			g.moveTo(-8, 0.3);
			g.quadraticCurveTo(-2, -0.8, 7, 0.4);
		});
		g.restore();
	}
}
