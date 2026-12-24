<svelte:options namespace="svg" />

<!-- Towers in the haze under a huge moon, windows still lit. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';

	const rand = seeded(97);
	const rows = [
		{ top: 92, spread: 50, width: 16 },
		{ top: 132, spread: 52, width: 20 },
		{ top: 182, spread: 50, width: 26 },
		{ top: 240, spread: 44, width: 34 }
	].map((row, i) => {
		let d = `M0 ${ART_HEIGHT}`;
		/** Lit windows, one path per colour. */
		const lit = ['', ''];
		const beacons: { x: number; y: number }[] = [];
		const [w, h] = [1.3 + i * 0.35, 2 + i * 0.55];
		for (let x = -8; x < ART_WIDTH; ) {
			const width = Math.round(row.width * (0.75 + rand() * 0.7));
			const top = Math.round(row.top + rand() ** 0.8 * row.spread);
			const mid = x + width / 2;
			const kind = rand();
			d += `L${x} ${top}`;
			if (kind < 0.22) {
				d += `H${mid - 0.5}V${top - 15}H${mid + 0.5}V${top}`;
				beacons.push({ x: mid, y: top - 15 });
			} else if (kind < 0.45) {
				// Set back towards the top, like an old high-rise.
				d += `H${x + width * 0.2}V${top - 7}H${x + width * 0.35}V${top - 12}H${x + width * 0.65}V${top - 7}H${x + width * 0.8}V${top}`;
			} else if (kind < 0.6) d += `L${x + width} ${top - 9}`;
			d += `H${x + width}`;
			if (i > 0) {
				// Some buildings are mostly awake, most are asleep; whole floors go dark together.
				const awake = rand() < 0.3 ? 0.5 : 0.16;
				const step = w * 2.3;
				const columns = Math.floor((width - 5) / step);
				const left = x + (width - columns * step + step - w) / 2;
				for (let y = top + 6; y < top + 120; y += h * 2.1) {
					if (rand() < 0.3) continue;
					for (let k = 0; k < columns; k++) {
						if (rand() < awake) lit[rand() < 0.86 ? 0 : 1] += `M${(left + k * step).toFixed(1)} ${y.toFixed(1)}h${w}v${h}h-${w}z`;
					}
				}
			}
			x += width;
		}
		return { ...row, d: `${d}V${ART_HEIGHT}Z`, lit, beacons };
	});
	const LIT = [0, 0.55, 0.75, 0.6];

	const DARK = {
		sky: ['#12143a', '#453079', '#823c74', '#0b0d1a'],
		glow: ['#ffc2d8', 0.5, '#d05a9c', 0.25] as Light,
		moon: ['#fff0e6', '#f7a8b8'],
		moonOpacity: 0.85,
		towers: ['#432f6c', '#2a2351', '#191838', '#0f1026'],
		haze: '#c25f9e',
		hazeOpacity: 0.12,
		lit: ['#ffd37a', '#8be9f7'],
		beacon: '#ff6b7f'
	};
	const LIGHT: typeof DARK = {
		sky: ['#cdd6ff', '#e9d5f7', '#ffd9e2', '#f3f4fc'],
		glow: ['#ffffff', 0.9, '#ffe6ee', 0.5],
		moon: ['#ffffff', '#fff1ea'],
		moonOpacity: 0.95,
		towers: ['#d3cdf3', '#bcbdee', '#a6abe5', '#949bdc'],
		haze: '#ffeaf3',
		hazeOpacity: 0.5,
		lit: ['#fff6d6', '#e6fbff'],
		beacon: '#ff7d92'
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<linearGradient id="{uid}-moon" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color={c.moon[0]} />
		<stop offset="1" stop-color={c.moon[1]} />
	</linearGradient>
	<linearGradient id="{uid}-haze" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color={c.haze} stop-opacity="0" />
		<stop offset="1" stop-color={c.haze} stop-opacity={c.hazeOpacity} />
	</linearGradient>
</defs>
<Sky stops={c.sky} at={[0, 0.18, 0.36, 1]} />
<Glow x={112} y={88} r={180} light={c.glow} />
<circle cx="112" cy="88" r="36" fill="url(#{uid}-moon)" fill-opacity={c.moonOpacity} />
{#each rows as row, i (row.top)}
	<path d={row.d} fill={c.towers[i]} />
	{#each row.lit as d, k (k)}
		<path {d} fill={c.lit[k]} fill-opacity={LIT[i]} />
	{/each}
	{#each row.beacons as b (b.x)}
		<circle cx={b.x} cy={b.y} r="1.1" fill={c.beacon} />
	{/each}
	{#if i < 3}
		<rect y={row.top + 10} width={ART_WIDTH} height="90" fill="url(#{uid}-haze)" />
		<rect y={row.top + 100} width={ART_WIDTH} height={ART_HEIGHT} fill={c.haze} fill-opacity={c.hazeOpacity} />
	{/if}
{/each}
