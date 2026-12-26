/** The buried treasure and the crown in it. */
import { Bits, Spring, TAU, between, clamp, lerp, pick } from "./kit";
import type { Point } from "./stage";
import { glow, line, linear, oval, smooth, tone, type G } from "./summer-art";
import type { Toy, World } from "./summer-world";

const CHEST = { bottom: 12, height: 15, half: 11 };
const REBURY_SECONDS = 24;
const FRESH_SECONDS = 20;

/** An X in the sand. Whoever digs there finds out why. */
export class Treasure implements Toy {
	readonly cursor = "pointer";
	private lid = new Spring(0, 0, 90, 7);
	private rattle = new Spring(0, 0, 260, 6);
	private coins = new Bits({ gravity: 520, drag: 0.3, max: 40 });
	private found = false;
	/** How much longer the sand stays away from it. */
	private fresh = 0;
	private opened = 0;
	private crown: { x: number; y: number; k: number } | null = null;

	constructor(
		readonly world: World,
		public x: number,
		/** Whoever ends up with the crown. */
		private heir: Point & { crowned: boolean },
	) {}
	private get y(): number {
		return -CHEST.bottom;
	}
	private get bare(): boolean {
		const { shore } = this.world;
		return this.found && shore.ground(this.x) < CHEST.bottom + CHEST.height * 0.75;
	}
	step(dt: number): void {
		const { world: w } = this;
		this.lid.step(dt);
		this.rattle.step(dt);
		if (this.coins.list.length) this.coins.step(dt);
		for (const c of this.coins.list) if (c.vy > 0 && c.y > w.surfaceY(c.x)) c.life = Math.min(c.life, 0.12);
		if (!this.found && w.shore.ground(this.x) < CHEST.bottom + CHEST.height + 2) {
			this.found = true;
			this.fresh = FRESH_SECONDS;
			this.rattle.v = 9;
			w.sparks.burst(this.x, this.y - 12, 9, 60, () => ({ size: between(0.6, 1.2), color: "#ffe08a", life: 0.8 }));
		}
		if (this.found && !this.lid.target && Math.random() < dt * 0.6) this.rattle.v += 5;
		this.fresh -= dt;
		// Once hit upon, it shakes off the rest of the sand by itself.
		if (this.found && (this.fresh > 0 || this.opened > 0)) w.shore.dig(this.x, this.y - CHEST.height * 0.55, CHEST.half + 4, 26 * dt);
		if (this.opened > 0) {
			this.opened -= dt;
			if (this.opened <= 0) this.lid.target = 0;
		} else if (this.found && w.shore.ground(this.x) > CHEST.bottom + CHEST.height + 6) this.found = false;
		if (this.crown) this.carryCrown(this.crown, dt);
	}
	private carryCrown(c: { x: number; y: number; k: number }, dt: number): void {
		c.k += dt / 1.3;
		if (c.k < 1) return;
		this.heir.crowned = true;
		this.world.love(this.heir.x, this.heir.y - 14, 4);
		this.crown = null;
	}
	hit(p: Point): boolean {
		return this.bare && Math.abs(p.x - this.x) < CHEST.half + 2 && p.y < this.y + 2 && p.y > this.y - CHEST.height - 6;
	}
	greet(): void {
		this.rattle.v += 5;
	}
	press(): true {
		if (this.lid.target) {
			this.rattle.v += 6;
			return true;
		}
		this.lid.target = 1;
		this.opened = REBURY_SECONDS;
		for (let i = 0; i < 26; i++) this.coins.add({ x: this.x + between(-6, 6), y: this.y - 14, vx: between(-85, 85), vy: between(-330, -130), size: between(1.6, 2.5), spin: between(5, 14), turn: between(0, 6), color: pick(["#ffd34d", "#ffe58a", "#f5b52e"]), life: 2.6 });
		if (!this.heir.crowned) this.crown = { x: this.x, y: this.y - 14, k: 0 };
		return true;
	}

	/** Drawn before the sand, which hides it. */
	draw(g: G): void {
		const { world: w } = this;
		if (w.shore.ground(this.x) > CHEST.bottom + CHEST.height + 14) return;
		const c = (hex: string) => tone(hex, w.dark);
		const { half } = CHEST;
		g.fillStyle = w.dark ? "#2d2437" : "#a06f42";
		g.beginPath();
		g.ellipse(this.x, this.y - 8, half + 12, 22, 0, 0, TAU);
		g.fill();
		g.save();
		g.translate(this.x, this.y);
		g.rotate(this.rattle.x * 0.06);
		const open = clamp(this.lid.x, 0, 1.2);
		if (open > 0.1) glow(g, 0, -13, 26, "#ffd76a", 0.75 * open);
		g.save();
		g.translate(-half, -9);
		g.rotate(-open * 1.7);
		g.beginPath();
		g.moveTo(0, 0);
		g.quadraticCurveTo(0, -7, half, -7);
		g.quadraticCurveTo(half * 2, -7, half * 2, 0);
		g.closePath();
		g.fillStyle = linear(g, 0, -7, 0, 0, c("#b9753f"), c("#7d4527"));
		g.fill();
		line(g, c("#f0c052"), 1.3, () => {
			g.moveTo(0, 0);
			g.lineTo(half * 2, 0);
			g.moveTo(half, 0);
			g.lineTo(half, -6.6);
		});
		g.restore();
		if (open > 0.3) {
			g.fillStyle = "#ffd34d";
			for (let i = 0; i < 7; i++) {
				oval(g, -8 + i * 2.7, -9.4 - (i % 2) * 1.6, 2, 1.5);
				g.fill();
			}
		}
		g.fillStyle = linear(g, 0, -9, 0, 0, c("#a8653a"), c("#5f331f"));
		g.fillRect(-half, -9, half * 2, 9);
		g.fillStyle = c("#f0c052");
		for (const x of [-half, -1.2, half - 2]) g.fillRect(x, -9, 2.2, 9);
		oval(g, 0, -6.6, 2.1);
		g.fill();
		g.fillStyle = c("#3a2118");
		oval(g, 0, -6.4, 0.8);
		g.fill();
		g.restore();
	}
	/** The mark on the sand, and what flies out of the chest. */
	drawAbove(g: G): void {
		const { world: w } = this;
		if (!this.found && w.shore.wet[w.shore.column(this.x)] < 0.4) {
			const y = w.groundY(this.x) + 6.5;
			line(g, w.dark ? "rgba(226,92,78,0.7)" : "rgba(196,64,48,0.75)", 1.7, () => {
				g.moveTo(this.x - 4, y - 2.2);
				g.quadraticCurveTo(this.x + 0.6, y - 0.2, this.x + 4, y + 2.4);
				g.moveTo(this.x + 4.2, y - 2.4);
				g.quadraticCurveTo(this.x, y + 0.4, this.x - 3.8, y + 2.3);
			});
		}
		this.coins.draw(g, (_, b) => {
			g.scale(Math.cos(b.turn), 1);
			oval(g, 0, 0, b.size);
			g.fill();
			g.fillStyle = "rgba(150,80,10,0.5)";
			oval(g, 0, 0, b.size * 0.5);
			g.fill();
		});
		if (!this.crown) return;
		const k = this.crown.k * this.crown.k * (3 - 2 * this.crown.k);
		const x = lerp(this.crown.x, this.heir.x, k);
		const y = lerp(this.crown.y, this.heir.y - 16, k) - Math.sin(k * Math.PI) * 60;
		glow(g, x, y, 13, "#ffd76a", 0.6);
		g.save();
		g.translate(x, y);
		g.rotate(k * TAU);
		drawCrown(g, w.dark);
		g.restore();
	}
}
export function drawCrown(g: G, dark: boolean): void {
	smooth(g, [[-4, 1.6], [-4.6, -3.4], [-2, -0.8], [0, -4.6], [2, -0.8], [4.6, -3.4], [4, 1.6]]);
	g.fillStyle = linear(g, -4, 0, 4, 0, tone("#d9942a", dark), "#ffd34d", "#fff0a8");
	g.fill();
	oval(g, 0, -0.2, 0.8);
	g.fillStyle = "#e8415a";
	g.fill();
}
