<svelte:options namespace="svg" />

<!-- Pine rows stepping out of the morning mist, light falling between them. -->
<script module lang="ts">
	import { ART_WIDTH, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';
	import { pineRow } from './pines';

	const rows = [
		{ base: 122, size: 13, seed: 61 },
		{ base: 156, size: 18, seed: 62 },
		{ base: 200, size: 25, seed: 63 },
		{ base: 254, size: 34, seed: 64 },
		{ base: 356, size: 44, seed: 65 }
	].map((row) => ({ ...row, d: pineRow(row.base, row.size, row.seed) }));
	const SHAFTS = ['M104 40L-30 250L30 280Z', 'M110 44L60 300L120 310Z', 'M118 44L170 300L226 280Z', 'M122 40L280 260L340 220Z'];

	const DARK = {
		sky: ['#143a33', '#2a6350', '#0b1713'],
		sun: ['#f2ffc4', 0.6, '#86e0a0', 0.2] as Light,
		disc: 0.55,
		pines: ['#2c5f4e', '#214b3c', '#17382d', '#112a22', '#0a1a15'],
		mist: '#a9e8cd',
		mistOpacity: 0.12,
		shaft: 0.07
	};
	const LIGHT: typeof DARK = {
		sky: ['#cfeedb', '#eaf8d8', '#eef8ee'],
		sun: ['#fffde0', 1, '#e4f9b8', 0.5],
		disc: 1,
		pines: ['#bfe3cb', '#a3d3b4', '#88c29d', '#71b28a', '#5fa47c'],
		mist: '#f4fff6',
		mistOpacity: 0.6,
		shaft: 0.22
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<linearGradient id="{uid}-mist" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color={c.mist} stop-opacity="0" />
		<stop offset="0.4" stop-color={c.mist} stop-opacity={c.mistOpacity} />
		<stop offset="1" stop-color={c.mist} stop-opacity="0" />
	</linearGradient>
	<filter id="{uid}-soft">
		<feGaussianBlur stdDeviation="6" />
	</filter>
</defs>
<Sky stops={c.sky} />
<Glow x={112} y={58} r={190} light={c.sun} />
<circle cx="112" cy="58" r="17" fill={c.sun[0]} fill-opacity={c.disc} />
{#each rows as row, i (row.seed)}
	<path d={row.d} fill={c.pines[i]} />
	<rect y={row.base - 22} width={ART_WIDTH} height={60 + i * 12} fill="url(#{uid}-mist)" />
{/each}
<g filter="url(#{uid}-soft)" fill={c.sun[0]} fill-opacity={c.shaft}>
	{#each SHAFTS as d (d)}
		<path {d} />
	{/each}
</g>
