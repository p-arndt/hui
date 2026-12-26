/** Leaves: flying ones flutter, lying ones pile up like sand on a height field, and the pointer is the wind. */
import { drawLeaf, LEAF_KINDS, LEAF_TONES, leafAtlas } from "./autumn-leaf-art";
import { Heap } from "./autumn-heap";
import type { Actor, World } from "./autumn-world";
import { between, type Body, clamp, Spring, TAU } from "./kit";
import type { Cursor, Drag, Point } from "./stage";

export interface Leaf extends Point {
	vx: number;
	vy: number;
	size: number;
	kind: number;
	tone: number;
	turn: number;
	spin: number;
	/** Tumbling: the leaf is seen from the front at 0 and from its edge at a quarter turn. */
	phase: number;
	rate: number;
	/** How flat it is seen, -1..1; the back shows below 0. */
	tilt: number;
	rest: number;
	/** Falls this much faster: the first leaves hurry in. */
	hurry: number;
	airborne: boolean;
	/** Where it lies; x follows when the heap slumps. */
	at: number;
	level: number;
	/** Drawn in front of the animals, so that they wade. */
	front: boolean;
	/** 1 deep in a heap, where it is darker. */
	look: number;
}

/** Width of a column of the height field and the thickness one leaf adds to it. */
const COLUMN = 5;
const LAYER = 1.15;
/** Leaves by which a column may top its neighbour before it slumps. */
const REPOSE = 3;
const SLUMPS_PER_STEP = 24;
const WIND_REACH = 42;
const WIND_MIN = 110;
const FALL = 46;
const MAX_SPEED = 520;
const RAKE_LENGTH = 50;
const MIN_LEAVES = 40;
const MAX_LEAVES = 520;

export class Leaves implements Actor {
	/** In the order they came to lie, so later ones are on top. */
	readonly lying: Leaf[] = [];
	readonly flying: Leaf[] = [];
	private counts = new Int16Array(1);
	private slumping = new Int8Array(1);
	private moved: Leaf[] = [];
	/** Behind the animals and in front of them. */
	private heaps = [new Heap<Leaf>(), new Heap<Leaf>()];
	private shown: Leaf[][] = [[], []];
	private lifted = false;
	/** The rake in the player's hand; x is where it was in the last step. */
	private rake: { x: number; tx: number; y: number; lean: Spring; dir: number } | null = null;
	/** Where the player last raked, for the fox to find. */
	raked: { x: number; t: number } | null = null;

	constructor(private world: World) {
		this.resize();
		this.scatter();
	}

	get total(): number {
		return this.lying.length + this.flying.length;
	}
	private get usual(): number {
		return Math.round(clamp(this.world.stage.w * 0.46, MIN_LEAVES, MAX_LEAVES));
	}

	resize(): void {
		const { stage, stretch, ground } = this.world;
		for (let extra = this.total - this.usual * 1.1; extra > 0 && this.lying.length > 0; extra--) this.lying.splice(Math.floor(Math.random() * this.lying.length), 1);
		const columns = Math.max(3, Math.ceil(stage.w / COLUMN));
		this.counts = new Int16Array(columns);
		this.slumping = new Int8Array(columns);
		for (const l of this.lying) {
			l.at = clamp(l.at * stretch, 3, stage.w - 3);
			l.x = l.at;
			this.counts[this.column(l.at)]++;
			l.y = ground - this.counts[this.column(l.at)] * LAYER;
		}
		for (const l of this.flying) {
			l.x = clamp(l.x * stretch, 0, stage.w);
			l.y = Math.min(l.y, ground);
		}
		// A larger stage would look swept clean.
		if (this.total > 0) while (this.total < this.usual * 0.8) this.spawn(between(4, stage.w - 4), ground - between(20, 90), 0, 60).hurry = 3;
	}

	private scatter(): void {
		const { layout, stage, ground } = this.world;
		const n = this.usual;
		for (let i = 0; i < n; i++) {
			let share = Math.random();
			let x = between(4, stage.w - 4);
			for (const heap of layout.heaps) {
				if (share >= 0 && share < heap.share) x = heap.x + (between(-1, 1) + between(-1, 1)) * 19 * layout.figure;
				share -= heap.share;
			}
			const leaf = this.spawn(clamp(x, 4, stage.w - 4), ground - between(20, 95), 0, 60);
			leaf.hurry = between(2.2, 4);
		}
	}

	/** A new flying leaf; over the cap, one from the bottom of a heap is used again. */
	spawn(x: number, y: number, vx: number, vy: number): Leaf {
		if (this.total >= this.usual * 1.35) {
			const old = this.lying.findIndex((l) => !l.airborne);
			if (old >= 0) this.lying.splice(old, 1);
			else this.flying.shift();
		}
		const leaf: Leaf = {
			x,
			y,
			vx,
			vy,
			size: between(3.6, 5) * (0.72 + 0.28 * this.world.layout.figure),
			kind: Math.floor(Math.random() * LEAF_KINDS),
			tone: Math.floor(Math.random() * LEAF_TONES),
			turn: between(0, TAU),
			spin: between(-2.4, 2.4),
			phase: between(0, TAU),
			rate: between(3, 6.5),
			tilt: 1,
			rest: between(0.45, 0.95) * (Math.random() < 0.3 ? -1 : 1),
			hurry: 1,
			airborne: true,
			at: x,
			level: 0,
			front: Math.random() < 0.35,
			look: 0,
		};
		this.flying.push(leaf);
		return leaf;
	}

	private column(x: number): number {
		return clamp(Math.floor(x / COLUMN), 0, this.counts.length - 1);
	}
	/** Height of the heap at x. */
	heightAt(x: number): number {
		return this.counts[this.column(x)] * LAYER;
	}
	/** The highest heap within reach of x. */
	peakNear(x: number, reach: number): { x: number; height: number } {
		let best = this.column(x);
		for (let c = this.column(x - reach); c <= this.column(x + reach); c++) if (this.counts[c] > this.counts[best]) best = c;
		return { x: (best + 0.5) * COLUMN, height: this.counts[best] * LAYER };
	}

	private lift(l: Leaf, vx: number, vy: number): void {
		if (l.airborne) return;
		l.airborne = true;
		l.hurry = 1;
		l.vx = clamp(vx, -MAX_SPEED, MAX_SPEED);
		l.vy = clamp(vy, -MAX_SPEED, -20);
		l.phase = Math.acos(clamp(l.tilt, -1, 1));
		l.spin = between(-5, 5);
		this.flying.push(l);
		this.lifted = true;
	}
	/** Throws up the leaves within reach of x; power 1 is a hearty kick. */
	explode(x: number, reach: number, power: number, share = 0.85): void {
		for (const l of this.lying) {
			const d = Math.abs(l.x - x);
			if (d > reach || Math.random() > share) continue;
			const k = (1 - d / reach) * 0.7 + 0.3;
			this.lift(l, ((l.x - x) / reach) * 190 * power + between(-70, 70), -between(90, 330) * power * k);
		}
	}
	/** Something rolls, falls or is dragged through the leaves; they slow it down and fly. */
	plough(b: Body): number {
		const speed = Math.hypot(b.vx, b.vy);
		if (speed < 60 || b.y + b.r < this.world.ground - this.heightAt(b.x) - 4) return 0;
		const reach = b.r + 3 + speed * 0.015;
		let n = 0;
		for (const l of this.lying) {
			if (l.airborne || Math.abs(l.x - b.x) > reach || l.y < b.y - reach) continue;
			if (Math.random() > 0.55) continue;
			const side = (l.x - b.x) / reach;
			this.lift(l, b.vx * 0.32 + side * speed * 0.3 + between(-40, 40), -between(0.15, 0.6) * speed - 45);
			n++;
		}
		b.vx *= 1 - Math.min(0.22, n * 0.012);
		return n;
	}
	/** Takes a leaf away from around p, for spikes to pick up. */
	take(p: Point, reach: number): Leaf | undefined {
		const near = (l: Leaf) => Math.hypot(l.x - p.x, l.y - p.y) < reach;
		let i = this.flying.findIndex(near);
		if (i >= 0) return this.flying.splice(i, 1)[0];
		i = this.lying.findIndex((l) => !l.airborne && near(l));
		return i >= 0 ? this.lying.splice(i, 1)[0] : undefined;
	}

	step(dt: number): void {
		this.blow(dt);
		this.pull();
		this.settleLifted();
		this.pile(dt);
		this.fly(dt);
		if (this.rake) this.rake.lean.step(dt);
	}

	/** Drops the leaves from the heap that took off since the last step. */
	private settleLifted(): void {
		if (!this.lifted) return;
		this.lifted = false;
		let kept = 0;
		for (const l of this.lying) if (!l.airborne) this.lying[kept++] = l;
		this.lying.length = kept;
	}

	private blow(dt: number): void {
		const { pointer: p } = this.world.stage;
		const speed = Math.hypot(p.vx, p.vy);
		if (p.inside && !p.down && speed > WIND_MIN) {
			const force = Math.min(1, speed / 1000);
			for (const l of this.lying) {
				const d = Math.hypot(l.x - p.x, l.y - p.y);
				if (l.airborne || d > WIND_REACH) continue;
				const k = (1 - d / WIND_REACH) * force;
				const buried = this.counts[this.column(l.at)] - l.level;
				l.turn += between(-1, 1) * k * 0.3;
				if (Math.random() < (k * 1.1) / (1 + buried * 0.4)) this.lift(l, p.vx * 0.3 + between(-70, 70), -between(70, 130 + 290 * force) + Math.min(0, p.vy * 0.25));
			}
			for (const l of this.flying) {
				const dx = l.x - p.x;
				const dy = l.y - p.y;
				const d = Math.hypot(dx, dy);
				if (d > WIND_REACH * 1.5) continue;
				const k = (1 - d / (WIND_REACH * 1.5)) * force * dt;
				// Around the pointer as well as along with it: that is what makes them whirl.
				const swirl = (p.vx >= 0 ? 1 : -1) * 2600;
				l.vx += (p.vx * 4 + (dy / (d + 6)) * -swirl) * k;
				l.vy += (p.vy * 4 + (dx / (d + 6)) * swirl - 900) * k;
			}
		}
		const gust = this.world.weather.gust;
		if (Math.abs(gust) < 30) return;
		for (const l of this.lying) {
			const wind = this.world.weather.at(l.x);
			const buried = this.counts[this.column(l.at)] - l.level;
			if (!l.airborne && Math.random() < (Math.abs(wind) * 0.011 * dt) / (1 + buried)) this.lift(l, wind * between(0.4, 1), -between(60, 210));
		}
	}

	private pile(dt: number): void {
		const { ground } = this.world;
		this.counts.fill(0);
		for (const l of this.lying) {
			const c = this.column(l.at);
			l.level = this.counts[c]++;
			const y = ground - 0.6 - l.level * LAYER;
			l.y += y > l.y ? Math.min(y - l.y, 80 * dt) : (y - l.y) * Math.min(1, dt * 14);
			l.x += (l.at - l.x) * Math.min(1, dt * 9);
			l.tilt += (l.rest - l.tilt) * Math.min(1, dt * 8);
		}
		this.slump();
		this.slump();
	}
	/** Moves leaves from the top of steep columns to the lower neighbour. */
	private slump(): void {
		const { counts, slumping } = this;
		const last = counts.length - 1;
		let steep = 0;
		for (let c = 0; c <= last; c++) {
			const left = c > 0 ? counts[c - 1] : counts[c];
			const right = c < last ? counts[c + 1] : counts[c];
			slumping[c] = counts[c] - Math.min(left, right) > REPOSE ? (left < right || (left === right && c % 2 === 0) ? -1 : 1) : 0;
			if (slumping[c] !== 0) steep++;
		}
		if (steep === 0) return;
		this.moved.length = 0;
		for (let i = this.lying.length - 1; i >= 0 && this.moved.length < SLUMPS_PER_STEP; i--) {
			const l = this.lying[i];
			const c = this.column(l.at);
			if (slumping[c] === 0) continue;
			l.at = clamp(l.at + slumping[c] * COLUMN, 3, this.world.stage.w - 3);
			slumping[c] = 0;
			this.lying.splice(i, 1);
			this.moved.push(l);
		}
		this.lying.push(...this.moved);
	}

	private fly(dt: number): void {
		const { stage, ground, weather } = this.world;
		let kept = 0;
		for (const l of this.flying) {
			const speed = Math.hypot(l.vx, l.vy);
			const drag = Math.min(1, (1.5 + speed * 0.006) * dt);
			l.phase += l.rate * (1 + Math.min(2, speed * 0.004)) * dt;
			const edge = Math.sin(l.phase);
			// Edge on, a leaf drops and glides sideways; seen flat it hangs in the air.
			l.vx += (weather.at(l.x) - l.vx) * drag + Math.cos(l.phase * 0.5) * 95 * dt;
			l.vy += (FALL * l.hurry * (0.55 + 0.9 * edge * edge) - l.vy) * drag * (l.vy < 0 ? 1.5 : 1.8);
			l.x += l.vx * dt;
			l.y += l.vy * dt;
			l.turn += (l.spin + l.vx * 0.012) * dt;
			l.tilt = Math.cos(l.phase);
			if (l.x < 3 || l.x > stage.w - 3) {
				l.x = clamp(l.x, 3, Math.max(3, stage.w - 3));
				l.vx *= -0.4;
			}
			if (l.vy > 0 && l.y >= ground - 0.6 - this.heightAt(l.x)) {
				l.airborne = false;
				l.hurry = 1;
				l.at = l.x;
				this.lying.push(l);
			} else this.flying[kept++] = l;
		}
		this.flying.length = kept;
	}

	/** Pushes the leaves the rake passed over ahead of it. */
	private pull(): void {
		const r = this.rake;
		if (!r) return;
		const from = r.x;
		const dx = r.tx - from;
		r.x = r.tx;
		r.lean.target = clamp(dx * -0.09, -0.6, 0.6);
		if (Math.abs(dx) < 0.05 || r.y < this.world.ground - this.heightAt(r.x) - 26) return;
		r.dir = Math.sign(dx);
		const lo = Math.min(from, r.x) - 5;
		const hi = Math.max(from, r.x) + 5;
		let pushed = 0;
		this.moved.length = 0;
		let kept = 0;
		for (const l of this.lying) {
			if (l.airborne || l.at < lo || l.at > hi) {
				this.lying[kept++] = l;
				continue;
			}
			pushed++;
			l.turn += dx * 0.04;
			this.moved.push(l);
		}
		// The more there is, the longer the slope it slides down ahead of the rake.
		const slope = 7 + Math.sqrt(pushed) * 5;
		for (const l of this.moved) l.at = clamp(r.x + r.dir * (4 + slope * Math.random() ** 1.7), 3, this.world.stage.w - 3);
		this.lying.length = kept;
		this.lying.push(...this.moved);
		if (pushed > 0) this.raked = { x: r.x, t: this.world.stage.t };
		// A hasty stroke flings some of them.
		if (Math.abs(dx) > 9) for (const l of this.moved) if (Math.random() < 0.07) this.lift(l, dx * 14, -between(60, 170));
	}

	private onHeap(p: Point): boolean {
		const { ground } = this.world;
		const height = this.heightAt(p.x);
		return height > 0 && p.y > ground - height - 3;
	}
	hover(p: Point): Cursor | null {
		return this.onHeap(p) ? "grab" : null;
	}
	press(p: Point): Drag | undefined {
		if (!this.onHeap(p)) return undefined;
		const { stage } = this.world;
		const rake = { x: p.x, tx: p.x, y: p.y, lean: new Spring(0, 0, 120, 11), dir: 1 };
		const put = (q: Point) => {
			rake.tx = clamp(q.x, 4, Math.max(4, stage.w - 4));
			rake.y = q.y;
			if (Math.hypot(q.x - p.x, q.y - p.y) > 3) this.rake = rake;
		};
		return {
			move: put,
			end: () => {
				if (!this.rake) this.explode(p.x, 20, 0.8);
				this.rake = null;
			},
		};
	}
	busy(): boolean {
		return this.rake !== null || this.flying.some((l) => Math.abs(l.vx) + Math.abs(l.vy) > 90);
	}

	/** The heap, once behind the animals and once in front of them; flying leaves come with the front. */
	draw(g: CanvasRenderingContext2D, front: boolean): void {
		const atlas = leafAtlas(this.world.sprites);
		const put = (to: CanvasRenderingContext2D, l: Leaf) => {
			const cos = Math.cos(l.turn);
			const sin = Math.sin(l.turn);
			const flat = Math.sign(l.tilt || 1) * Math.max(0.12, Math.abs(l.tilt));
			to.transform(cos, sin * (l.airborne ? 1 : 0.8), -sin * flat, cos * flat, l.x, l.y);
			drawLeaf(to, atlas, l.kind, l.tone, l.look === 1 || l.tilt < 0, l.size);
		};
		const heap = this.shown[front ? 1 : 0];
		heap.length = 0;
		for (const l of this.lying) {
			if (l.front !== front || l.airborne) continue;
			l.look = this.counts[this.column(l.at)] - l.level > 4 ? 1 : 0;
			heap.push(l);
		}
		this.heaps[front ? 1 : 0].draw(g, this.world.ground, heap, put);
		if (!front) return;
		for (const l of this.flying) {
			l.look = 0;
			g.save();
			put(g, l);
			g.restore();
		}
	}
	drawRake(g: CanvasRenderingContext2D): void {
		const r = this.rake;
		if (!r) return;
		const y = Math.min(this.world.ground, Math.max(r.y + 6, this.world.ground - 60));
		g.save();
		g.translate(r.x, y);
		g.rotate(r.lean.x - r.dir * 0.3);
		g.lineCap = "round";
		g.strokeStyle = "#7a4a26";
		g.lineWidth = 2.4;
		g.beginPath();
		g.moveTo(0, -7);
		g.lineTo(0, -RAKE_LENGTH);
		g.stroke();
		g.strokeStyle = "#c98d52";
		g.lineWidth = 1;
		g.beginPath();
		g.moveTo(-0.5, -8);
		g.lineTo(-0.5, -RAKE_LENGTH + 1);
		g.stroke();
		g.strokeStyle = "#3f9c8f";
		g.lineWidth = 1.2;
		g.beginPath();
		for (let i = -4; i <= 4; i++) {
			g.moveTo(i * 0.4, -9);
			g.quadraticCurveTo(i * 1.9, -5, i * 2.1, -0.5);
			g.lineTo(i * 2.1 + r.dir * 1.4, 0.6);
		}
		g.moveTo(-5.6, -4);
		g.quadraticCurveTo(0, -5.4, 5.6, -4);
		g.stroke();
		g.fillStyle = "#2c7268";
		g.fillRect(-2, -11, 4, 4);
		g.restore();
	}
}
