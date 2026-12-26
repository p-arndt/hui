/** The cabin: a lamp, a smoking chimney, a cat behind the door and somebody at the window. */
import { between, Bits, clamp, easeOutBack, lerp, Spring, TAU } from "./kit";
import type { Point } from "./stage";
import { glow, mist } from "./winter-art";
import type { World } from "./winter-world";

type G = CanvasRenderingContext2D;

const WALL = 32;
const EAVE = 28;
const PEAK = 55;
const DOOR = { x: -14, w: 14, h: 22 };
const PANE = { x: 13, y: -17, w: 17, h: 14 };
const CHIMNEY = { x: 19, w: 10, top: 66 };
const LAMP = "255,196,104";

export class Cabin {
	/** The lamp: 0 is dark, 1 is lit. */
	lit = true;
	private lamp = new Spring(1, 1, 120, 16);
	private peek = new Spring(0, 0, 140, 12);
	private peekLeft = 0;
	private grumpy = false;
	private door = new Spring(0, 0, 110, 15);
	private doorLeft = 0;
	private roof = 1;
	private jolt = new Spring(0, 0, 260, 9);
	private smoke = new Bits({ gravity: -22, drag: 0.7, max: 70 });
	private smokeIn = 0;
	private eyes: Point = { x: 0, y: 0 };
	private flicker = 1;
	private stains: { x: number; y: number; r: number; left: number }[] = [];
	private age = 0;

	constructor(public x: number) {}

	get moving(): boolean {
		return this.age < 1.5 || Math.abs(this.jolt.v) > 0.5 || Math.abs(this.door.v) > 0.5;
	}

	private local(p: Point, world: World): Point {
		return { x: (p.x - this.x) / world.k, y: (p.y - this.ground(world)) / world.k };
	}
	private ground(world: World): number {
		return world.stage.h - world.snow.depth + world.k;
	}

	part(p: Point, world: World): "chimney" | "door" | "window" | "roof" | "wall" | null {
		const { x, y } = this.local(p, world);
		if (Math.abs(x - CHIMNEY.x) < CHIMNEY.w * 0.8 && y < -44 && y > -CHIMNEY.top - 6) return "chimney";
		if (Math.abs(x - DOOR.x) < DOOR.w / 2 + 1 && y > -DOOR.h - 1 && y < 0) return "door";
		if (Math.abs(x - PANE.x) < PANE.w / 2 + 3 && Math.abs(y - PANE.y) < PANE.h / 2 + 3) return "window";
		const line = -PEAK + (Math.abs(x) * (PEAK - EAVE)) / WALL;
		if (Math.abs(x) < WALL + 9 && y > line - 9 && y < line + 5) return "roof";
		return Math.abs(x) < WALL && y > line && y < 2 ? "wall" : null;
	}

	press(part: NonNullable<ReturnType<Cabin["part"]>>, world: World): void {
		this.jolt.v += 1.5;
		if (part === "chimney") return this.ring(world);
		if (part === "door") {
			this.doorLeft = this.doorLeft > 0 ? 0 : 3.4;
			return;
		}
		if (part === "roof") this.shed(world);
		else this.lit = !this.lit;
		this.lookOut(false);
	}

	lookOut(grumpy: boolean): void {
		this.peekLeft = between(2.6, 3.8);
		this.grumpy = grumpy;
	}

	/** Struck by a snowball. */
	hit(at: Point, r: number, world: World): void {
		const p = this.local(at, world);
		if (this.stains.length > 5) this.stains.shift();
		this.stains.push({ x: clamp(p.x, -26, 26), y: clamp(p.y, -34, -6), r: r / world.k, left: 5 });
		this.jolt.v += 4;
		this.lit = true;
		this.lookOut(true);
		if (p.y < -30) this.shed(world);
	}

	shake(world: World): void {
		this.jolt.v += 7;
		this.shed(world);
		this.lookOut(true);
	}

	private shed(world: World): void {
		if (this.roof < 0.45) return;
		const { k } = world;
		for (const side of [-1, 1]) {
			for (let i = 0; i < 7; i++) {
				const along = between(0.25, 1);
				world.clump(this.x + side * along * 40 * k, this.ground(world) - (PEAK - along * 26) * k, between(2, 4) * k, side * between(20, 80), between(-40, 0));
			}
		}
		this.roof = 0.25;
	}

	private ring(world: World): void {
		const { k } = world;
		const y = this.ground(world) - (CHIMNEY.top + 3) * k;
		for (let i = 0; i < 20; i++) {
			const a = (i / 20) * TAU;
			this.smoke.add({
				x: this.x + (CHIMNEY.x + Math.cos(a) * 4) * k,
				y,
				vx: Math.cos(a) * 26 * k,
				vy: (Math.sin(a) * 9 - 50) * k,
				size: 1.5 * k,
				life: 1.9,
			});
		}
	}

	step(dt: number, world: World): void {
		const { pointer, t } = world.stage;
		this.age += dt;
		this.lamp.target = this.lit ? 1 : 0;
		this.peekLeft -= dt;
		this.doorLeft -= dt;
		this.peek.target = this.peekLeft > 0 ? 1 : 0;
		this.door.target = this.doorLeft > 0 ? 1 : 0;
		for (const s of [this.lamp, this.peek, this.door, this.jolt]) s.step(dt);
		this.roof = Math.min(1, this.roof + dt * 0.016);
		this.flicker = lerp(this.flicker, 0.86 + 0.09 * Math.sin(t * 7.3) * Math.sin(t * 2.9) + Math.random() * 0.12, dt * 9);
		const away = { x: pointer.x - this.x, y: pointer.y - this.ground(world) + 20 };
		const d = Math.hypot(away.x, away.y) + 40;
		this.eyes = { x: lerp(this.eyes.x, pointer.inside ? away.x / d : 0, dt * 6), y: lerp(this.eyes.y, pointer.inside ? away.y / d : 0, dt * 6) };
		for (const s of this.stains) {
			s.left -= dt;
			s.y += dt * 0.9;
		}
		if (this.stains.some((s) => s.left <= 0)) this.stains = this.stains.filter((s) => s.left > 0);
		this.fume(dt, world);
	}

	private fume(dt: number, world: World): void {
		const { k, stage } = world;
		this.smokeIn -= dt;
		if (this.smokeIn <= 0 && this.age > 0.9) {
			this.smokeIn = between(0.12, 0.34);
			this.smoke.add({
				x: this.x + (CHIMNEY.x + between(-2, 2)) * k,
				y: this.ground(world) - (CHIMNEY.top + 2) * k,
				vx: between(0, 4) * k,
				vy: between(-15, -10) * k,
				size: between(1.8, 3) * k,
				life: between(1.8, 2.6),
			});
		}
		const { pointer } = stage;
		const windy = pointer.inside && Math.abs(pointer.vx) > 250;
		for (const s of this.smoke.list) {
			s.vx += (5 + Math.sin(stage.t * 0.6) * 5) * dt * k;
			if (windy && Math.hypot(s.x - pointer.x, s.y - pointer.y) < 45) s.vx += pointer.vx * dt * 1.6;
		}
		this.smoke.step(dt);
	}

	draw(g: G, world: World): void {
		const { stage, k } = world;
		const up = easeOutBack((this.age - 0.1) / 0.5);
		if (up <= 0) return;
		const ground = this.ground(world);
		this.drawSmoke(g, stage.dark);
		g.save();
		g.translate(this.x, ground + 3 * k);
		g.scale(k * (1 + (1 - up) * 0.25), k * up);
		g.scale(1 + this.jolt.x * 0.05, 1 - this.jolt.x * 0.05);
		const light = clamp(this.lamp.x, 0, 1.2) * this.flicker;
		if (stage.dark) glow(g, 4, -18, 74, LAMP, 0.16 * light);
		this.drawChimney(g);
		this.drawWalls(g);
		this.drawDoor(g, light, stage.t);
		this.drawWindow(g, light, stage.dark, stage.t);
		this.drawStains(g, stage.dark);
		this.drawRoof(g, stage.dark);
		g.restore();
	}

	/** The lamp's light on the snow in front, drawn once the snow is there. */
	drawSpill(g: G, world: World): void {
		const light = clamp(this.lamp.x, 0, 1) * this.flicker * (world.stage.dark ? 0.5 : 0.22) * clamp((this.age - 0.4) * 2, 0, 1);
		const { k } = world;
		g.save();
		g.translate(this.x + PANE.x * k, world.floorAt(this.x + PANE.x * k) + 4 * k);
		g.scale(1, 0.24);
		glow(g, 0, 0, 34 * k, LAMP, light);
		if (this.door.x > 0.05) glow(g, (DOOR.x - PANE.x) * k, 0, 26 * k, LAMP, light * this.door.x * 1.4);
		g.restore();
	}

	private drawSmoke(g: G, dark: boolean): void {
		for (const s of this.smoke.list) {
			const age = 1 - s.life / s.span;
			mist(g, s.x, s.y, s.size * (2.1 + age * 3.6), dark ? "176,192,224" : "138,158,190", 0.7 * Math.min(1, age * 6) * (1 - age));
		}
	}

	private drawChimney(g: G): void {
		const { x, w, top } = CHIMNEY;
		const brick = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
		brick.addColorStop(0, "#c98873");
		brick.addColorStop(1, "#7c4a44");
		g.fillStyle = brick;
		g.fillRect(x - w / 2, -top, w, 34);
		g.strokeStyle = "rgba(70,34,34,0.45)";
		g.lineWidth = 0.6;
		g.beginPath();
		for (let i = 0; i < 6; i++) {
			const y = -top + 4 + i * 4;
			g.moveTo(x - w / 2, y);
			g.lineTo(x + w / 2, y);
			g.moveTo(x + (i % 2 ? -2 : 2), y);
			g.lineTo(x + (i % 2 ? -2 : 2), y + 4);
		}
		g.stroke();
		g.fillStyle = "#8f584e";
		g.fillRect(x - w / 2 - 1.4, -top - 0.5, w + 2.8, 3);
		g.fillStyle = "#ffffff";
		g.beginPath();
		g.moveTo(x - w / 2 - 2, -top);
		g.bezierCurveTo(x - w / 2 - 1.5, -top - 4.5, x + w / 2 + 1.5, -top - 4.5, x + w / 2 + 2, -top);
		g.quadraticCurveTo(x + 2, -top + 1.4, x - w / 2 - 2, -top);
		g.fill();
	}

	private drawWalls(g: G): void {
		const wood = g.createLinearGradient(-WALL, 0, WALL, 0);
		wood.addColorStop(0, "#c08a5a");
		wood.addColorStop(0.5, "#9c6841");
		wood.addColorStop(1, "#70472f");
		g.fillStyle = wood;
		g.beginPath();
		g.moveTo(-WALL, 4);
		g.lineTo(-WALL, -EAVE);
		g.lineTo(0, -PEAK);
		g.lineTo(WALL, -EAVE);
		g.lineTo(WALL, 4);
		g.fill();
		for (const [dy, color, width] of [
			[0, "rgba(64,34,20,0.55)", 0.9],
			[-1, "rgba(255,220,170,0.2)", 0.7],
		] as const) {
			g.strokeStyle = color;
			g.lineWidth = width;
			g.beginPath();
			for (let y = -4.6; y > -PEAK + 6; y -= 4.9) {
				const half = y > -EAVE ? WALL : (WALL * (PEAK + y)) / (PEAK - EAVE);
				g.moveTo(-half, y + dy);
				g.lineTo(half, y + dy);
			}
			g.stroke();
		}
		for (let y = -2.2; y > -EAVE; y -= 4.9) {
			for (const x of [-WALL, WALL]) {
				g.fillStyle = x < 0 ? "#d9a878" : "#94643f";
				g.beginPath();
				g.arc(x, y, 2.5, 0, TAU);
				g.fill();
				g.strokeStyle = "rgba(80,42,24,0.6)";
				g.lineWidth = 0.5;
				g.beginPath();
				g.arc(x, y, 1.3, 0, TAU);
				g.stroke();
			}
		}
		const shade = g.createLinearGradient(0, -EAVE - 6, 0, -EAVE + 12);
		shade.addColorStop(0, "rgba(40,18,24,0.45)");
		shade.addColorStop(1, "rgba(40,18,24,0)");
		g.fillStyle = shade;
		g.fillRect(-WALL, -EAVE - 1, WALL * 2, 12);
	}

	private drawDoor(g: G, light: number, t: number): void {
		const { x, w, h } = DOOR;
		g.fillStyle = "#5a3524";
		g.beginPath();
		g.roundRect(x - w / 2 - 1.6, -h - 1.6, w + 3.2, h + 6, [4, 4, 0, 0]);
		g.fill();
		const open = clamp(this.door.x, 0, 1);
		if (open > 0.02) {
			g.fillStyle = light > 0.3 ? "#ffcf7a" : "#3b2a3c";
			g.beginPath();
			g.roundRect(x - w / 2, -h, w, h + 4, [3, 3, 0, 0]);
			g.fill();
			drawCat(g, x + 1, -2.6, this.eyes, Math.sin(t * 2.2), light > 0.3);
		}
		g.save();
		g.translate(x - w / 2, 0);
		g.scale(1 - open * 0.78, 1);
		const paint = g.createLinearGradient(0, 0, w, 0);
		paint.addColorStop(0, "#d2574a");
		paint.addColorStop(1, "#96302f");
		g.fillStyle = paint;
		g.beginPath();
		g.roundRect(0, -h, w, h + 4, [3, 3, 0, 0]);
		g.fill();
		g.strokeStyle = "rgba(70,14,20,0.4)";
		g.lineWidth = 0.6;
		g.beginPath();
		for (const px of [w / 3, (w / 3) * 2]) {
			g.moveTo(px, -h + 0.5);
			g.lineTo(px, 4);
		}
		g.stroke();
		drawWreath(g, w / 2, -h + 7.5);
		g.fillStyle = "#ffd76b";
		g.beginPath();
		g.arc(w - 2.4, -9, 1, 0, TAU);
		g.fill();
		g.restore();
	}

	private drawWindow(g: G, light: number, dark: boolean, t: number): void {
		const { x, y, w, h } = PANE;
		const left = x - w / 2;
		const top = y - h / 2;
		g.fillStyle = "#2f7d68";
		for (const sx of [left - 5.2, left + w + 1]) g.fillRect(sx, top - 0.6, 4.2, h + 1.2);
		g.strokeStyle = "rgba(10,48,44,0.5)";
		g.lineWidth = 0.6;
		g.beginPath();
		for (const sx of [left - 5.2, left + w + 1]) {
			for (let i = 1; i < 5; i++) {
				g.moveTo(sx + 0.6, top + i * 3);
				g.lineTo(sx + 3.6, top + i * 3);
			}
		}
		g.stroke();
		g.fillStyle = "#5a3524";
		g.fillRect(left - 1.5, top - 1.5, w + 3, h + 3);
		g.save();
		g.beginPath();
		g.rect(left, top, w, h);
		g.clip();
		g.fillStyle = "#26304e";
		g.fillRect(left, top, w, h);
		if (light > 0.02) {
			const warm = g.createRadialGradient(x, y - 1, 1, x, y, w * 0.8);
			warm.addColorStop(0, "#fff3c4");
			warm.addColorStop(0.5, "#ffcf72");
			warm.addColorStop(1, "#ee8f3e");
			g.globalAlpha = clamp(light, 0, 1);
			g.fillStyle = warm;
			g.fillRect(left, top, w, h);
			g.globalAlpha = 1;
		}
		if (light > 0.35) this.drawHost(g, x, top + h);
		else if (this.peek.x > 0.05) {
			g.translate(x, y + 2 + (1 - this.peek.x) * 8);
			catEyes(g, this.eyes, t);
		}
		g.restore();
		if (dark) glow(g, x, y, 21, LAMP, 0.42 * light);
		g.fillStyle = "#6d4430";
		g.fillRect(x - 0.6, top, 1.2, h);
		g.fillRect(left, y - 0.9, w, 1.2);
		g.fillStyle = "#ffffff";
		g.beginPath();
		g.moveTo(left - 2.5, top + h + 1.8);
		g.quadraticCurveTo(left - 1, top + h - 1.8, x - 2, top + h - 0.6);
		g.quadraticCurveTo(x + 4, top + h - 2.6, left + w + 2.5, top + h + 1.8);
		g.closePath();
		g.fill();
	}

	/** Whoever lives here, coming up behind the pane. */
	private drawHost(g: G, x: number, sill: number): void {
		if (this.peek.x < 0.03) return;
		g.save();
		g.translate(x + this.eyes.x * 2.2, sill + 9 - this.peek.x * 14);
		g.scale(0.92, 0.92);
		g.fillStyle = "#8d4b3a";
		g.beginPath();
		g.ellipse(0, 9.5, 7, 5, 0, 0, TAU);
		g.fill();
		g.fillStyle = "#f3bf9b";
		g.beginPath();
		g.arc(0, 2, 4.4, 0, TAU);
		g.fill();
		g.fillStyle = "#ffffff";
		g.beginPath();
		g.moveTo(-4.6, 2.2);
		g.bezierCurveTo(-5.4, 9.5, 5.4, 9.5, 4.6, 2.2);
		g.quadraticCurveTo(2.2, 4.4, 0, 3.4);
		g.quadraticCurveTo(-2.2, 4.4, -4.6, 2.2);
		g.fill();
		g.fillStyle = "#e58a78";
		g.beginPath();
		g.arc(this.eyes.x * 0.8, 2.6, 1.1, 0, TAU);
		g.fill();
		g.fillStyle = "#26202c";
		for (const side of [-1, 1]) {
			g.beginPath();
			g.arc(side * 1.7 + this.eyes.x, 0.9 + this.eyes.y * 0.6, 0.62, 0, TAU);
			g.fill();
		}
		g.strokeStyle = "#ffffff";
		g.lineWidth = 0.8;
		g.beginPath();
		for (const side of [-1, 1]) {
			g.moveTo(side * 0.7, this.grumpy ? 0 : -0.7);
			g.lineTo(side * 2.9, this.grumpy ? -1.2 : -0.6);
		}
		g.stroke();
		g.fillStyle = "#c93636";
		g.beginPath();
		g.moveTo(-4.7, -0.8);
		g.bezierCurveTo(-4.4, -6.5, 3, -6.6, 5.6, -2.4);
		g.lineTo(6.4, 1.2);
		g.lineTo(4.7, -0.8);
		g.closePath();
		g.fill();
		g.fillStyle = "#ffffff";
		g.beginPath();
		g.roundRect(-5, -1.9, 10, 1.9, 0.9);
		g.arc(6.4, 1.6, 1.3, 0, TAU);
		g.fill();
		g.restore();
	}

	private drawStains(g: G, dark: boolean): void {
		for (const s of this.stains) {
			g.globalAlpha = Math.min(1, s.left);
			g.fillStyle = dark ? "#eaf1fd" : "#ffffff";
			g.beginPath();
			for (let i = 0; i < 6; i++) {
				const a = (i / 6) * TAU + s.x;
				const far = i % 2 ? 0.55 : 0.8;
				g.moveTo(s.x, s.y);
				g.arc(s.x + Math.cos(a) * s.r * far, s.y + Math.sin(a) * s.r * far, s.r * 0.55, 0, TAU);
			}
			g.fill();
		}
		g.globalAlpha = 1;
	}

	private drawRoof(g: G, dark: boolean): void {
		const line = (x: number) => -PEAK - 1 + (Math.abs(x) * (PEAK - EAVE)) / WALL;
		g.strokeStyle = "#57341f";
		g.lineWidth = 4.6;
		g.lineCap = "butt";
		g.lineJoin = "miter";
		g.beginPath();
		g.moveTo(-41, line(41));
		g.lineTo(0, line(0));
		g.lineTo(41, line(41));
		g.stroke();
		const deep = 2 + 6.2 * this.roof;
		const snow = g.createLinearGradient(-41, -PEAK, 41, -20);
		snow.addColorStop(0, "#ffffff");
		snow.addColorStop(0.5, dark ? "#e9f0fc" : "#f2f7fe");
		snow.addColorStop(1, dark ? "#a8bce0" : "#b9cde8");
		g.fillStyle = snow;
		g.beginPath();
		g.moveTo(-44, line(42) + 1);
		g.quadraticCurveTo(-46, line(42) - deep * 0.7, -38, line(38) - deep);
		g.lineTo(-5, line(5) - deep);
		g.quadraticCurveTo(0, line(0) - deep - 1.5, 5, line(5) - deep);
		g.lineTo(38, line(38) - deep);
		g.quadraticCurveTo(46, line(42) - deep * 0.7, 44, line(42) + 1);
		// The lower edge sags in uneven drops.
		for (const [x, drop] of ROOF_DROPS) g.quadraticCurveTo(x + 3.5, line(x + 3.5) + drop * this.roof, x, line(x) - 0.8);
		g.closePath();
		g.fill();
		g.strokeStyle = dark ? "rgba(120,146,196,0.6)" : "rgba(120,152,194,0.55)";
		g.lineWidth = 0.5;
		g.stroke();
		g.fillStyle = dark ? "rgba(214,232,255,0.85)" : "rgba(160,192,228,0.9)";
		g.beginPath();
		for (const [x, long] of ICICLES) {
			const y = line(x) + 2;
			g.moveTo(x - 0.9, y);
			g.lineTo(x + 0.1, y + long);
			g.lineTo(x + 0.9, y);
		}
		g.fill();
	}
}

const ROOF_DROPS: readonly (readonly [number, number])[] = [
	[36, 4],
	[29, 1.5],
	[22, 3.4],
	[14, 1.2],
	[7, 3],
	[0, 1],
	[-7, 3.4],
	[-15, 1.4],
	[-22, 3.6],
	[-30, 1.2],
	[-37, 3.6],
	[-44, 2],
];
const ICICLES: readonly (readonly [number, number])[] = [
	[-39, 6],
	[-35.5, 4],
	[-31, 3],
	[30, 3.4],
	[34, 5.5],
	[38, 4],
];

function drawWreath(g: G, x: number, y: number): void {
	g.strokeStyle = "#2c7a55";
	g.lineWidth = 1.7;
	g.beginPath();
	g.arc(x, y, 2.7, 0, TAU);
	g.stroke();
	g.fillStyle = "#ffd76b";
	g.beginPath();
	for (let i = 0; i < 5; i++) {
		const a = (i / 5) * TAU;
		g.moveTo(x + Math.cos(a) * 2.7 + 0.4, y + Math.sin(a) * 2.7);
		g.arc(x + Math.cos(a) * 2.7, y + Math.sin(a) * 2.7, 0.45, 0, TAU);
	}
	g.fill();
}

function catEyes(g: G, look: Point, t: number): void {
	const open = Math.sin(t * 1.7) > 0.96 ? 0.1 : 1;
	for (const side of [-1, 1]) {
		g.fillStyle = "#ffe066";
		g.beginPath();
		g.ellipse(side * 2.7, 0, 1.7, 1.5 * open, 0, 0, TAU);
		g.fill();
		g.fillStyle = "#1a1f33";
		g.beginPath();
		g.ellipse(side * 2.7 + look.x * 0.8, look.y * 0.5, 0.5, 1.3 * open, 0, 0, TAU);
		g.fill();
	}
}

/** The cat behind the door, tail and all. */
function drawCat(g: G, x: number, y: number, look: Point, wag: number, lit: boolean): void {
	g.save();
	g.translate(x, y);
	g.fillStyle = lit ? "#3d2b3a" : "#171a2b";
	g.strokeStyle = g.fillStyle;
	g.lineWidth = 1.5;
	g.lineCap = "round";
	g.beginPath();
	g.moveTo(2.6, -1);
	g.quadraticCurveTo(6 + wag, -2, 4.6 + wag, -7);
	g.stroke();
	g.beginPath();
	g.ellipse(0, -3.6, 3.6, 5, 0, 0, TAU);
	g.arc(look.x, -9.4, 3.2, 0, TAU);
	g.fill();
	g.beginPath();
	for (const side of [-1, 1]) {
		g.moveTo(look.x + side * 3.1, -9.8);
		g.lineTo(look.x + side * 2.9, -13.8);
		g.lineTo(look.x + side * 0.6, -12);
	}
	g.fill();
	g.translate(look.x, -9.6);
	g.scale(0.55, 0.55);
	catEyes(g, look, wag);
	g.restore();
}
