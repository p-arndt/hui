/** The snow on the floor: a height field that can be carved, piled up and that slowly heals. */
import { clamp, lerp, TAU } from "./kit";
import { seeded } from "./winter-art";

/** Width of one column in scene units. */
const CELL = 3;
/** What is left of the snow where everything was scraped away, so the floor never shows. */
const LEAST = 2.6;
const HIGHEST = 34;
const REST_DEPTH = 11.5;
/** Steepest step between two columns before the snow slides. */
const REPOSE = CELL * 1.05;
/** Per second: fresh snow fills tracks slowly enough that they stay a memory for a while. */
const HEAL = 0.014;
/** Piles sink in faster, or a well-shaken forest would drown. */
const SETTLE = 0.045;

export interface Glint {
	x: number;
	depth: number;
	phase: number;
	pace: number;
}

export class Snow {
	private heights: number[] = [];
	private rest: number[] = [];
	readonly glints: Glint[] = [];
	/** Far away, on the ridge at the back. */
	private firs: { x: number; tall: number }[] = [];
	/** Usual depth; a small scene gets more of it, or there would be too little to take hold of. */
	depth: number;

	constructor(
		private width: number,
		private k: number,
	) {
		this.depth = usualDepth(k);
		this.rest = this.profile();
		this.heights = [...this.rest];
		this.scatter();
	}

	/** Fits the snow to a new stage; what was built stays where it was, relative to the width. */
	resize(width: number, k: number): void {
		const old = { heights: this.heights, rest: this.rest, k: this.k };
		this.width = width;
		this.k = k;
		this.depth = usualDepth(k);
		this.rest = this.profile();
		const last = Math.max(1, this.rest.length - 1);
		this.heights = this.rest.map((rest, i) => {
			const from = Math.round((i / last) * (old.rest.length - 1));
			return Math.max(LEAST, rest + ((old.heights[from] - old.rest[from]) * k) / old.k);
		});
		this.scatter();
	}

	private profile(): number[] {
		const n = Math.max(2, Math.ceil(this.width / CELL) + 1);
		return Array.from({ length: n }, (_, i) => {
			const x = (i * CELL) / this.k;
			const edge = Math.min(i, n - 1 - i) * CELL;
			const bank = 5 * Math.max(0, 1 - edge / 70) ** 2;
			return this.depth + (2.2 * Math.sin(x * 0.021 + 1) + 1.2 * Math.sin(x * 0.053 + 4) + bank) * this.k;
		});
	}

	private scatter(): void {
		const next = seeded(11);
		this.firs = [];
		for (let x = 14 * this.k; x < this.width; x += (next() < 0.6 ? 9 + next() * 9 : 45 + next() * 80) * this.k) {
			this.firs.push({ x, tall: (11 + next() * 10) * this.k });
		}
		this.glints.length = 0;
		const n = Math.min(60, Math.round(this.width / 13));
		for (let i = 0; i < n; i++) {
			this.glints.push({
				x: Math.random() * this.width,
				depth: 1.5 + Math.random() * 7 * this.k,
				phase: Math.random() * TAU,
				pace: 0.4 + Math.random() * 0.9,
			});
		}
	}

	/** Depth of the snow at x. */
	at(x: number): number {
		return this.read(this.heights, x);
	}

	private read(field: number[], x: number): number {
		const at = clamp(x / CELL, 0, field.length - 1);
		const i = Math.min(Math.floor(at), field.length - 2);
		return lerp(field[i], field[i + 1], at - i);
	}

	/** Piles area (square units) of snow around x. */
	add(x: number, area: number, spread: number): void {
		const reach = Math.max(CELL, spread);
		const from = Math.max(0, Math.floor((x - reach * 2) / CELL));
		const to = Math.min(this.heights.length - 1, Math.ceil((x + reach * 2) / CELL));
		const weight = (i: number) => Math.exp(-(((i * CELL - x) / reach) ** 2));
		let sum = 0;
		for (let i = from; i <= to; i++) sum += weight(i);
		if (sum < 1e-6) return;
		const top = HIGHEST * this.k;
		for (let i = from; i <= to; i++) {
			const h = this.heights[i];
			this.heights[i] = Math.max(h, Math.min(top, h + (area * weight(i)) / (sum * CELL)));
		}
	}

	/** Scrapes up to depth off the snow within half of x and returns the area that came off. */
	carve(x: number, half: number, depth: number): number {
		const from = Math.max(0, Math.ceil((x - half) / CELL));
		const to = Math.min(this.heights.length - 1, Math.floor((x + half) / CELL));
		let taken = 0;
		for (let i = from; i <= to; i++) {
			const round = Math.sqrt(Math.max(0, 1 - ((i * CELL - x) / (half + CELL)) ** 2));
			const off = clamp(depth * round, 0, Math.max(0, this.heights[i] - LEAST));
			this.heights[i] -= off;
			taken += off * CELL;
		}
		return taken;
	}

	step(dt: number): void {
		const h = this.heights;
		for (let i = 0; i < h.length; i++) {
			const lack = this.rest[i] - h[i];
			h[i] += lack * (lack > 0 ? HEAL : SETTLE) * dt;
		}
		for (let i = 0; i < h.length - 1; i++) {
			const d = h[i] - h[i + 1];
			const over = Math.abs(d) - REPOSE;
			if (over <= 0) continue;
			const move = Math.sign(d) * over * 0.22;
			h[i] -= move;
			h[i + 1] += move;
		}
	}

	/** The far ridge. It is never carved, so it shows as the back wall of a track. */
	drawBack(g: CanvasRenderingContext2D, floor: number, rise: number, dark: boolean): void {
		const lift = (x: number) => 5 * this.k + 3.5 * this.k * Math.sin(x * 0.013 + 2.2);
		const top = floor - this.depth - 14 * this.k;
		const fill = g.createLinearGradient(0, top, 0, floor);
		fill.addColorStop(0, dark ? "#7f97c4" : "#d6e4f5");
		fill.addColorStop(1, dark ? "#566c9c" : "#a9c1df");
		g.fillStyle = dark ? "#465a89" : "#bcd0e8";
		g.beginPath();
		for (const f of this.firs) {
			const y = floor - (this.read(this.rest, f.x) + lift(f.x) - 2) * rise;
			const h = f.tall * rise;
			for (let i = 0; i < 3; i++) {
				const foot = y - h * 0.27 * i;
				const half = h * (0.25 - i * 0.055);
				g.moveTo(f.x - half, foot);
				g.lineTo(f.x, foot - h * 0.46);
				g.lineTo(f.x + half, foot);
			}
		}
		g.fill();
		this.trace(g, this.rest, floor, rise, lift);
		g.fillStyle = fill;
		g.fill();
	}

	drawFront(g: CanvasRenderingContext2D, floor: number, rise: number, dark: boolean): void {
		const top = floor - this.depth - 9 * this.k;
		const fill = g.createLinearGradient(0, top, 0, floor);
		fill.addColorStop(0, dark ? "#f3f8ff" : "#ffffff");
		fill.addColorStop(0.45, dark ? "#d3e0f5" : "#e4eefa");
		fill.addColorStop(1, dark ? "#93abd4" : "#b4cbe6");
		this.trace(g, this.heights, floor, rise);
		g.fillStyle = fill;
		g.fill();
		this.trace(g, this.heights, floor, rise, undefined, true);
		g.strokeStyle = dark ? "rgba(255,255,255,0.85)" : "rgba(120,152,194,0.75)";
		g.lineWidth = dark ? 1.1 : 0.8;
		g.stroke();
	}

	drawGlints(g: CanvasRenderingContext2D, floor: number, t: number, dark: boolean): void {
		g.fillStyle = dark ? "#ffffff" : "#6fa3e0";
		for (const s of this.glints) {
			const shine = Math.sin(t * s.pace + s.phase) ** 24;
			if (shine < 0.06) continue;
			const y = floor - Math.max(1, this.at(s.x) - s.depth);
			g.globalAlpha = shine;
			g.beginPath();
			for (let i = 0; i < 8; i++) {
				const reach = (i % 2 ? 0.35 : 1.9) * shine;
				g.lineTo(s.x + Math.cos((i * Math.PI) / 4) * reach, y + Math.sin((i * Math.PI) / 4) * reach);
			}
			g.fill();
		}
		g.globalAlpha = 1;
	}

	private trace(
		g: CanvasRenderingContext2D,
		field: number[],
		floor: number,
		rise: number,
		lift: (x: number) => number = () => 0,
		open = false,
	): void {
		const y = (i: number) => floor - (field[i] + lift(i * CELL)) * rise;
		g.beginPath();
		if (open) g.moveTo(-4, y(0));
		else {
			g.moveTo(-4, floor + 2);
			g.lineTo(-4, y(0));
		}
		for (let i = 0; i < field.length - 1; i++) {
			g.quadraticCurveTo(i * CELL, y(i), (i + 0.5) * CELL, (y(i) + y(i + 1)) / 2);
		}
		g.lineTo(this.width + 6, y(field.length - 1));
		if (open) return;
		g.lineTo(this.width + 6, floor + 2);
		g.closePath();
	}
}

function usualDepth(k: number): number {
	return REST_DEPTH * (k < 0.7 ? k + 0.25 : k);
}
