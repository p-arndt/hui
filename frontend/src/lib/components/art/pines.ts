import { ART_HEIGHT, ART_WIDTH, seeded } from '$lib/backdrop-art';

/** A row of pines on uneven ground, as one path. */
export function pineRow(base: number, size: number, seed: number): string {
	const rand = seeded(seed);
	const phase = rand() * 6;
	const ground = (x: number) => base + 7 * Math.sin(x / 48 + phase) + 3 * Math.sin(x / 17 + phase);
	let d = `M0 ${ART_HEIGHT}`;
	for (let x = 0; x <= ART_WIDTH; x += 8) d += `L${x} ${ground(x).toFixed(1)}`;
	d += `L${ART_WIDTH} ${ART_HEIGHT}Z`;
	for (let x = -size / 2; x < ART_WIDTH + size; ) {
		const width = size * (0.7 + rand() * 0.6);
		d += pine(x, ground(x) + 4, width, width * (1.9 + rand() * 1.3), rand);
		x += width * (0.45 + rand() * 0.75);
	}
	return d;
}

/** One tree: five drooping tiers, each side a little different. */
function pine(x: number, foot: number, width: number, height: number, rand: () => number): string {
	const tiers = 5;
	const left: string[] = [];
	const right: string[] = [];
	for (let t = 0; t < tiers; t++) {
		const out = (width / 2) * (1 - t / tiers) ** 0.85;
		const y = foot - (height * t) / tiers;
		const notch = foot - (height * (t + 0.8)) / tiers;
		const side = (sign: number) => {
			const tip = out * (0.85 + rand() * 0.3);
			return [
				`${(x + sign * tip).toFixed(1)} ${(y + rand() * 1.5).toFixed(1)}`,
				`${(x + sign * out * 0.42).toFixed(1)} ${notch.toFixed(1)}`
			];
		};
		left.push(...side(-1));
		right.unshift(...side(1).reverse());
	}
	return `M${left.join('L')}L${x.toFixed(1)} ${(foot - height * 1.06).toFixed(1)}L${right.join('L')}Z`;
}
