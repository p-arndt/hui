<svelte:options namespace="svg" />

<!-- Dunes in the last sun: lit flanks, sharp crests, long shadows on the lee side. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';

	/** Share of a dune's length that climbs slowly; the rest is the steeper slip face. */
	const CLIMB = 0.66;
	const rand = seeded(88);
	const rows = Array.from({ length: 5 }, (_, i) => {
		const base = 124 + i * 44 + i * i * 3;
		const length = 165 + i * 48;
		const amp = 17 + i * 9;
		const shift = rand() * length;
		const crestY = (x: number) => {
			const t = ((x + shift) % length) / length;
			const rise = t < CLIMB ? (t / CLIMB) ** 1.8 : (1 - (t - CLIMB) / (1 - CLIMB)) ** 1.6;
			return base - amp * rise + 4 * Math.sin(x / 70 + i);
		};
		const p = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
		let crest = '';
		for (let x = 0; x <= ART_WIDTH; x += 3) crest += `${x ? 'L' : 'M'}${p(x, crestY(x))}`;
		let shade = '';
		for (let peak = CLIMB * length - shift; peak < ART_WIDTH; peak += length) {
			if (peak < 0) continue;
			const top = crestY(peak);
			const foot = peak + (1 - CLIMB) * length;
			shade += `M${p(peak, top)}`;
			for (let x = peak + 3; x < foot; x += 3) shade += `L${p(x, crestY(x))}`;
			// The ridge line winds down towards the viewer.
			shade += `Q${p(foot - length * 0.06, base + amp)} ${p(peak + length * 0.16, base + amp * 1.9)}`;
			shade += `C${p(peak + length * 0.3, base + amp * 0.7)} ${p(peak - length * 0.06, base - amp * 0.1)} ${p(peak, top)}Z`;
		}
		return { base, amp, crest, shade, d: `${crest}V${ART_HEIGHT}H0Z` };
	});

	const DARK = {
		sky: ['#2c1b34', '#713c39', '#a8653f', '#1a120f'],
		sun: ['#ffe6b0', 0.8, '#ffab5c', 0.28] as Light,
		disc: 0.9,
		sand: ['#75492f', '#5a3525', '#43271c', '#301c14', '#20130e'],
		foot: ['#573424', '#43271c', '#301c14', '#22140f', '#170e0a'],
		shade: '#1d0f14',
		shadeOpacity: 0.55,
		crest: '#ffdca6',
		crestOpacity: 0.5
	};
	const LIGHT: typeof DARK = {
		sky: ['#c4e1f2', '#ffe9cc', '#ffd9a6', '#fff5e8'],
		sun: ['#fffbe8', 1, '#ffd48a', 0.5],
		disc: 1,
		sand: ['#fbdcae', '#f6cd98', '#efbd83', '#e7ad71', '#de9e62'],
		foot: ['#f6cd98', '#efbd83', '#e7ad71', '#de9e62', '#e9bd90'],
		shade: '#b5653a',
		shadeOpacity: 0.36,
		crest: '#fffaf0',
		crestOpacity: 0.95
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	{#each rows as row, i (i)}
		<linearGradient id="{uid}-sand{i}" gradientUnits="userSpaceOnUse" x1="0" y1={row.base - row.amp} x2="0" y2={row.base + 70}>
			<stop offset="0" stop-color={c.sand[i]} />
			<stop offset="1" stop-color={c.foot[i]} />
		</linearGradient>
		<linearGradient id="{uid}-shade{i}" gradientUnits="userSpaceOnUse" x1="0" y1={row.base - row.amp} x2="0" y2={row.base + row.amp * 1.7}>
			<stop offset="0" stop-color={c.shade} stop-opacity={c.shadeOpacity} />
			<stop offset="1" stop-color={c.shade} stop-opacity="0" />
		</linearGradient>
	{/each}
</defs>
<Sky stops={c.sky} at={[0, 0.16, 0.28, 1]} />
<Glow x={112} y={74} r={180} light={c.sun} />
<circle cx="112" cy="74" r="19" fill={c.sun[0]} fill-opacity={c.disc} />
{#each rows as row, i (i)}
	<path d={row.d} fill="url(#{uid}-sand{i})" />
	<path d={row.shade} fill="url(#{uid}-shade{i})" />
	<path d={row.crest} stroke={c.crest} stroke-width="0.8" stroke-opacity={c.crestOpacity * (1 - i * 0.18)} />
{/each}
