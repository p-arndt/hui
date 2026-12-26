/** The seasonal decoration: which season it is and what drifts through the window in it. */

export const seasons = ['winter', 'spring', 'summer', 'autumn'] as const;
export type Season = (typeof seasons)[number];
/** auto follows the calendar. */
export const seasonChoices = ['auto', ...seasons] as const;
export type SeasonChoice = (typeof seasonChoices)[number];

/** off; subtle: a small scene in a corner; playful: the whole start screen is the playground. */
export const seasonalStyles = ['off', 'subtle', 'playful'] as const;
export type SeasonalStyle = (typeof seasonalStyles)[number];

/** The meteorological season of the northern hemisphere: winter is December to February. */
export function seasonAt(date: Date): Season {
	return seasons[Math.floor(((date.getMonth() + 1) % 12) / 3)];
}

/** Christmas Eve to the 26th, when a sleigh crosses the window instead of a bird. */
export function isChristmas(date: Date): boolean {
	return date.getMonth() === 11 && date.getDate() >= 24 && date.getDate() <= 26;
}

export type DriftKind = 'snow' | 'petal' | 'mote' | 'leaf';

interface DriftSpec {
	kind: DriftKind;
	/** One particle per this many square pixels. */
	area: number;
	max: number;
	/** Fall speed range in px/s; negative rises. */
	speed: [number, number];
	size: [number, number];
	/** How far a particle swings sideways, in px/s. */
	sway: number;
}

export const drifts: Record<Season, DriftSpec> = {
	winter: { kind: 'snow', area: 7000, max: 120, speed: [14, 38], size: [0.8, 2.4], sway: 9 },
	spring: { kind: 'petal', area: 48000, max: 18, speed: [12, 24], size: [3, 4.6], sway: 16 },
	summer: { kind: 'mote', area: 34000, max: 22, speed: [-7, 4], size: [1.1, 1.9], sway: 12 },
	autumn: { kind: 'leaf', area: 48000, max: 18, speed: [16, 32], size: [4, 6.5], sway: 22 }
};

export interface Particle {
	x: number;
	y: number;
	size: number;
	speed: number;
	phase: number;
	/** Turns and tumbles at this rate, in rad/s. */
	spin: number;
	/** 0..1, picks the shade. */
	tint: number;
}

export function particleCount(season: Season, width: number, height: number): number {
	const { area, max } = drifts[season];
	return Math.min(max, Math.round((width * height) / area));
}

export function newParticle(season: Season, width: number, height: number, rand = Math.random): Particle {
	const { speed, size } = drifts[season];
	const near = rand();
	return {
		x: rand() * width,
		y: rand() * height,
		size: size[0] + near * (size[1] - size[0]),
		// Bigger reads as nearer, and nearer things pass faster.
		speed: speed[0] + near * (speed[1] - speed[0]),
		phase: rand() * Math.PI * 2,
		spin: 0.4 + rand() * 0.9,
		tint: rand()
	};
}

/** Moves a particle by dt seconds at time t; one that leaves on a side comes back on the opposite one. */
export function step(p: Particle, season: Season, t: number, dt: number, width: number, height: number): void {
	const edge = p.size * 2;
	const wrap = (v: number, end: number) => (v > end + edge ? -edge : v < -edge ? end + edge : v);
	p.x = wrap(p.x + Math.sin(t * 0.7 + p.phase) * drifts[season].sway * dt, width);
	p.y = wrap(p.y + p.speed * dt, height);
}
