<svelte:options namespace="svg" />

<!-- Shell characters raining down in columns, a bright one leading each. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';

	const GLYPHS = '0123456789$#~/<>|&;*=+-_{}[]:.abcdefhkxz';
	const STEP = 9;
	const rand = seeded(139);
	/** One <text> per column: x and y lists place every character. */
	const columns = Array.from({ length: Math.ceil(ART_WIDTH / 8) }, (_, i) => {
		const near = rand() < 0.4;
		const length = 8 + Math.floor(rand() * 18);
		const head = 40 + rand() * (ART_HEIGHT * 0.78);
		const chars = Array.from({ length }, () => GLYPHS[Math.floor(rand() * GLYPHS.length)]);
		return {
			x: 4 + i * 8,
			text: chars.join(''),
			xs: chars.map(() => 4 + i * 8).join(' '),
			ys: chars.map((_, k) => (head - (length - 1 - k) * STEP).toFixed(1)).join(' '),
			head,
			lead: chars[length - 1],
			// Quieter where the host list sits.
			o: (near ? 0.95 : 0.45) * (head > 130 ? 0.42 : 1)
		};
	});

	const DARK = {
		sky: ['#0a2416', '#0a1c13', '#060d09'],
		glow: ['#4ade80', 0.24, '#16a34a', 0.1] as Light,
		rain: '#3fe07f',
		lead: '#e6ffee',
		strength: 0.8
	};
	const LIGHT: typeof DARK = {
		sky: ['#cdf3da', '#dff7e6', '#f3fbf5'],
		glow: ['#ffffff', 0.85, '#b9f0cb', 0.4],
		rain: '#1f9d57',
		lead: '#0b6b38',
		strength: 0.6
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<linearGradient id="{uid}-trail" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color={c.rain} stop-opacity="0" />
		<stop offset="1" stop-color={c.rain} stop-opacity={c.strength} />
	</linearGradient>
	<filter id="{uid}-bloom" x="-10%" y="-10%" width="120%" height="120%">
		<feGaussianBlur stdDeviation="3" />
	</filter>
</defs>
<Sky stops={c.sky} />
<Glow x={120} y={70} r={240} light={c.glow} />
<g filter="url(#{uid}-bloom)" fill={c.rain}>
	{#each columns as col (col.x)}
		<circle cx={col.x} cy={col.head - 3} r="4" fill-opacity={col.o * 0.7} />
	{/each}
</g>
<g font-size="9" text-anchor="middle" font-weight="600" style="font-family: var(--font-outlier), monospace">
	{#each columns as col (col.x)}
		<text x={col.xs} y={col.ys} fill="url(#{uid}-trail)" fill-opacity={col.o}>{col.text}</text>
		<text x={col.x} y={col.head} fill={c.lead} fill-opacity={col.o}>{col.lead}</text>
	{/each}
</g>
