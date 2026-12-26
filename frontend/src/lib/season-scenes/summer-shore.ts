/**
 * The shore: a sand height field and the water moving over it. The water is a one-dimensional
 * shallow-water simulation rather than a row of springs, so waves really run up the beach, drain
 * back, and fill whatever was dug. Heights count upwards from the floor; the scene's y axis has the
 * floor at 0 and points down, so a height h is drawn at y = -h.
 */
import { clamp, lerp } from "./kit";

/** Width of a column. */
export const DX = 3;
/** Height of the calm sea above the floor. */
export const LEVEL = 30;

const SUBSTEPS = 2;
const WAVE_GRAVITY = 270;
/** Water may cross less than half a column per substep, or the simulation blows up. */
const MAX_FLOW = 160;
const VISCOSITY = 0.05;
const DUNE_RISE = 13;
const SEABED = 5;
const SAND_FLOOR = 4;
export const SAND_CEILING = 72;
const WATER_CEILING = 88;
/** Below this a column counts as dry. */
export const FILM = 0.25;
const MOST_FOAM = 1.1;
const DRY_SECONDS = 16;
const REPOSE = { dry: 0.75, wet: 1.4, under: 0.7 };

export class Shore {
	n = 0;
	/** Where the calm sea meets the beach. */
	edge = 0;
	sand = new Float32Array(0);
	depth = new Float32Array(0);
	/** Flow over the left border of each column. */
	flow = new Float32Array(0);
	foam = new Float32Array(0);
	wet = new Float32Array(0);
	/** Vertical speed of the surface, upwards. */
	rise = new Float32Array(0);
	/** How stirred up the sea is: about 0.5 when calm, above 4 when somebody plays in it. */
	energy = 0;
	private rest = new Float32Array(0);
	private before = new Float32Array(0);
	private carried = new Float32Array(0);

	constructor(public w: number) {
		this.build(w);
	}

	/** The beach before anybody dug in it. */
	private profile(x: number): number {
		const { edge, w } = this;
		if (x < edge) {
			const dune = 1 - Math.exp(-(edge - x) / 42);
			return LEVEL + DUNE_RISE * dune + Math.sin(x * 0.045 + 1) * 1.3 * dune + Math.sin(x * 0.11) * 0.5 * dune;
		}
		const shelf = Math.min(150, (w - edge) * 0.62);
		const k = clamp((x - edge) / shelf, 0, 1);
		return LEVEL - (LEVEL - SEABED) * (1 - (1 - k) ** 2) * (0.55 + 0.45 * k) + Math.sin(x * 0.07) * k;
	}

	private build(w: number): void {
		this.w = w;
		this.edge = w * (w > 700 ? 0.42 : 0.455);
		this.n = Math.max(8, Math.ceil(w / DX) + 1);
		const zero = () => new Float32Array(this.n);
		this.rest = Float32Array.from({ length: this.n }, (_, i) => this.profile(i * DX));
		this.sand = this.rest.slice();
		this.depth = this.sand.map((s) => Math.max(0, LEVEL - s));
		this.flow = new Float32Array(this.n + 1);
		this.foam = zero();
		this.wet = this.depth.map((d) => (d > 0 ? 1 : 0));
		this.rise = zero();
		this.before = zero();
		this.carried = zero();
	}

	/** Fits the shore to a new width, stretching what was dug and heaped along with it. */
	resize(w: number): void {
		const old = { n: this.n, sand: this.sand, rest: this.rest, wet: this.wet };
		this.build(w);
		for (let i = 0; i < this.n; i++) {
			const j = Math.min(old.n - 1, Math.round((i / (this.n - 1)) * (old.n - 1)));
			this.sand[i] = clamp(this.sand[i] + old.sand[j] - old.rest[j], SAND_FLOOR, SAND_CEILING);
			this.depth[i] = Math.max(0, LEVEL - this.sand[i]);
			this.wet[i] = Math.max(this.wet[i], old.wet[j]);
		}
	}

	private sample(list: Float32Array, x: number): number {
		const at = clamp(x / DX, 0, this.n - 1.001);
		const i = Math.floor(at);
		return lerp(list[i], list[i + 1], at - i);
	}
	column(x: number): number {
		return clamp(Math.round(x / DX), 0, this.n - 1);
	}
	ground(x: number): number {
		return this.sample(this.sand, x);
	}
	water(x: number): number {
		return this.sample(this.depth, x);
	}
	/** Height of the water's surface, or of the sand where it is dry. */
	surface(x: number): number {
		return this.ground(x) + this.water(x);
	}
	flowAt(x: number): number {
		return this.flow[this.column(x)];
	}
	/** Slope of the ground or the surface over a span, positive where it climbs to the right. */
	slope(x: number, span: number, of: "ground" | "surface"): number {
		return (this[of](x + span) - this[of](x - span)) / (2 * span);
	}

	/** swell lifts the open sea at the right border, from where waves travel to the beach. */
	step(dt: number, swell: number): void {
		for (let i = 0; i < this.n; i++) this.before[i] = this.sand[i] + this.depth[i];
		for (let s = 0; s < SUBSTEPS; s++) this.move(dt / SUBSTEPS, swell);
		this.age(dt);
		this.settle(dt);
	}

	private move(dt: number, swell: number): void {
		const { n, sand, depth, flow } = this;
		for (let i = 1; i < n; i++) {
			const left = sand[i - 1] + depth[i - 1];
			const right = sand[i] + depth[i];
			const passage = Math.max(left, right) - Math.max(sand[i - 1], sand[i]);
			if (passage < 0.05) {
				flow[i] = 0;
				continue;
			}
			const u = flow[i];
			const along = u > 0 ? u - flow[i - 1] : flow[i + 1] - u;
			let v = u - (dt / DX) * (WAVE_GRAVITY * (right - left) + u * along);
			v += VISCOSITY * (flow[i - 1] - 2 * u + flow[i + 1]);
			// Sand holds a thin film back much more than it holds the deep sea.
			v /= 1 + dt * (0.2 + 2 / (passage + 0.6));
			flow[i] = clamp(v, -MAX_FLOW, MAX_FLOW);
		}
		flow[0] = flow[n] = 0;
		let q = 0;
		for (let i = 0; i < n; i++) {
			const next = i + 1 < n ? this.passing(i + 1) : 0;
			this.carried[i] = depth[i] - (dt / DX) * (next - q);
			q = next;
		}
		const open = Math.max(4, Math.round(n * 0.05));
		for (let i = 0; i < n; i++) {
			let d = Math.max(0, this.carried[i]);
			const toLevel = LEVEL - sand[i] - d;
			if (i >= n - open) d += (toLevel + swell) * Math.min(1, 5 * dt);
			else if (sand[i] < LEVEL - 6 && i * DX > this.edge - 24) d += toLevel * 0.05 * dt;
			else if (sand[i] + d > LEVEL + 1) d -= 0.5 * dt;
			depth[i] = clamp(d, 0, WATER_CEILING - sand[i]);
		}
	}
	/** Water crossing the left border of column i, taken from the side it comes from. */
	private passing(i: number): number {
		const { sand, depth, flow } = this;
		const u = flow[i];
		const from = u > 0 ? i - 1 : i;
		const sill = Math.max(sand[i - 1], sand[i]) - sand[from];
		return u * Math.max(0, depth[from] - sill);
	}

	private age(dt: number): void {
		const { n, sand, depth, flow, foam, wet } = this;
		let stirred = 0;
		let sea = 0;
		for (let i = 0; i < n; i++) {
			const top = sand[i] + depth[i];
			this.rise[i] = (top - this.before[i]) / dt;
			const u = flow[i];
			if (depth[i] > FILM) {
				wet[i] = 1;
				const steep = i > 0 ? Math.abs(top - sand[i - 1] - depth[i - 1]) / DX : 0;
				const rush = depth[i] < 6 ? Math.max(0, Math.abs(u) - 12) * 0.035 : Math.max(0, Math.abs(u) - 62) * 0.03;
				foam[i] = Math.min(MOST_FOAM, foam[i] + (Math.max(0, steep - 0.34) * 4.5 + rush) * dt);
			} else {
				wet[i] = Math.max(0, wet[i] - dt / DRY_SECONDS);
				foam[i] *= 1 - 2 * dt;
			}
			if (sand[i] < LEVEL - 2) {
				stirred += Math.abs(top - LEVEL) + Math.abs(u) * 0.12;
				sea++;
			}
		}
		this.energy = lerp(this.energy, stirred / Math.max(1, sea), 2.5 * dt);
		// Foam drifts with the water below it.
		for (let i = 0; i < n; i++) this.carried[i] = this.sample(foam, i * DX - flow[i] * dt);
		for (let i = 0; i < n; i++) foam[i] = this.carried[i] * (1 - 0.8 * dt);
	}

	/** Too steep sand slides, and moving water slowly restores the beach. */
	private settle(dt: number): void {
		const { n, sand, depth, wet, flow, rest } = this;
		for (let i = 0; i < n - 1; i++) {
			const under = depth[i] > 2;
			const most = DX * (under ? REPOSE.under : lerp(REPOSE.dry, REPOSE.wet, wet[i] * (depth[i] > FILM ? 0.3 : 1)));
			const over = sand[i] - sand[i + 1];
			const excess = Math.abs(over) - most;
			if (excess <= 0) continue;
			const moved = Math.min(excess * 0.4, 0.8) * Math.sign(over) * 0.5;
			sand[i] -= moved;
			sand[i + 1] += moved;
		}
		// Loose grains round off every peak and pit.
		for (let i = 1; i < n - 1; i++) {
			const bump = sand[i - 1] + sand[i + 1] - 2 * sand[i];
			this.carried[i] = Math.abs(bump) > 0.35 ? bump * 0.09 : 0;
		}
		for (let i = 1; i < n - 1; i++) {
			sand[i] += this.carried[i] * 2;
			sand[i - 1] -= this.carried[i];
			sand[i + 1] -= this.carried[i];
		}
		for (let i = 0; i < n; i++) {
			const wash = depth[i] > FILM ? Math.min(0.5, Math.abs(flow[i]) * 0.006) : 0;
			const shift = (rest[i] - sand[i]) * (0.003 + wash) * dt;
			sand[i] += shift;
			if (depth[i] > FILM) depth[i] = Math.max(0, depth[i] - shift);
		}
	}

	/** Takes sand out of a round hole at (x, y) and returns how much came out. */
	dig(x: number, y: number, r: number, most: number): number {
		let taken = 0;
		const [from, to] = this.range(x, r);
		for (let i = from; i <= to; i++) {
			const d = i * DX - x;
			const bottom = -y - Math.sqrt(Math.max(0, r * r - d * d));
			const gone = clamp(this.sand[i] - Math.max(bottom, SAND_FLOOR), 0, most);
			this.sand[i] -= gone;
			taken += gone * DX;
		}
		return taken;
	}
	heap(x: number, volume: number, spread = 6): void {
		const [from, to] = this.range(x, spread * 2);
		let sum = 0;
		for (let i = from; i <= to; i++) sum += Math.exp(-(((i * DX - x) / spread) ** 2));
		if (!sum) return;
		for (let i = from; i <= to; i++) {
			const add = (volume / DX / sum) * Math.exp(-(((i * DX - x) / spread) ** 2));
			this.sand[i] = Math.min(SAND_CEILING, this.sand[i] + add);
		}
	}
	private range(x: number, r: number): [number, number] {
		return [clamp(Math.ceil((x - r) / DX), 0, this.n - 1), clamp(Math.floor((x + r) / DX), 0, this.n - 1)];
	}

	/** Something of this radius hit the water: it is pushed apart and closes again as waves. */
	splash(x: number, speed: number, radius: number): void {
		const reach = radius * 1.8 + 5;
		const [from, to] = this.range(x, reach);
		for (let i = from; i <= to; i++) {
			if (this.depth[i] < 1) continue;
			const d = (i * DX - x) / reach;
			this.flow[i] = clamp(this.flow[i] + Math.sin(Math.PI * d) * speed * 0.36, -MAX_FLOW, MAX_FLOW);
			this.foam[i] = Math.min(MOST_FOAM, this.foam[i] + (speed / 500) * (1 - Math.abs(d)));
		}
	}
	/** A hand moving through the water drags it along. */
	stir(x: number, vx: number, vy: number, dt: number): void {
		const reach = 16;
		const [from, to] = this.range(x, reach);
		for (let i = from; i <= to; i++) {
			if (this.depth[i] < 1) continue;
			const d = (i * DX - x) / reach;
			const near = 1 - Math.abs(d);
			const along = (clamp(vx * 0.6, -150, 150) - this.flow[i]) * Math.min(1, 9 * near * dt * Math.min(1, Math.abs(vx) / 60));
			this.flow[i] = clamp(this.flow[i] + along + Math.sign(d) * clamp(vy, -500, 500) * near * 1.6 * dt, -MAX_FLOW, MAX_FLOW);
		}
	}
	/** A gentle dent, for drops and small feet. */
	ripple(x: number, size: number): void {
		const i = this.column(x);
		if (this.depth[i] < 1.5 || i < 1 || i > this.n - 2) return;
		const d = Math.min(size, this.depth[i] * 0.3);
		this.depth[i] -= d;
		this.depth[i - 1] += d / 2;
		this.depth[i + 1] += d / 2;
	}
}
