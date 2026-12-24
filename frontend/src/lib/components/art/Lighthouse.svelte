<svelte:options namespace="svg" />

<!-- A lighthouse on its rock, the beam reaching out over a dark sea. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';
	import Stars from './Stars.svelte';

	const HORIZON = 158;
	const LAMP = { x: 112, y: 62 };
	const rand = seeded(149);
	/** Short strokes of light on the water, longer and further apart towards the viewer. */
	const strokes = { glitter: '', swell: '' };
	for (let i = 0; i < 90; i++) {
		const depth = rand() ** 1.5;
		const y = HORIZON + 4 + depth * 210;
		const w = 4 + depth * 26;
		const line = (x: number) => `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}`;
		if (i % 3) strokes.swell += line(rand() * ART_WIDTH);
		else strokes.glitter += line(210 + (rand() - 0.5) * (50 + depth * 150));
	}
	const ROCK = 'M-5 178L4 160L22 154L34 144L58 140L74 132L98 129L132 130L150 137L158 146L176 151L186 163L206 170L214 180L236 190L-5 214Z';
	const ROCK_LIT = 'M98 129L132 130L150 137L158 146L176 151L186 163L206 170L214 180L180 174L160 160L140 154L128 142Z';

	const DARK = {
		sky: ['#0d1836', '#223a68', '#54608f', '#54608f'],
		star: '#eef3ff',
		sea: ['#33487a', '#13213f', '#080f1e'],
		swell: '#9fb7e8',
		glitter: '#ffe2a0',
		beam: '#fff0c2',
		beamOpacity: 0.6,
		lamp: ['#fff8dc', 1, '#ffd67a', 0.3] as Light,
		rock: ['#1a2338', '#35456a'],
		tower: ['#f3efe6', '#8d93ab'],
		band: ['#d8483f', '#7c2836'],
		iron: '#141a2b'
	};
	const LIGHT: typeof DARK = {
		sky: ['#b8d8f5', '#d9e8f8', '#ffe8d4', '#ffe8d4'],
		star: '',
		sea: ['#a3cfe9', '#c3e1f1', '#edf6fb'],
		swell: '#ffffff',
		glitter: '#ffffff',
		beam: '#fffbe8',
		beamOpacity: 0.95,
		lamp: ['#ffffff', 1, '#fff0c4', 0.6],
		rock: ['#b1bfd4', '#c8d3e2'],
		tower: ['#ffffff', '#d3dbe8'],
		band: ['#ee6a5f', '#cf4d4d'],
		iron: '#56617a'
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<linearGradient id="{uid}-sea" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color={c.sea[0]} />
		<stop offset="0.35" stop-color={c.sea[1]} />
		<stop offset="1" stop-color={c.sea[2]} />
	</linearGradient>
	<radialGradient id="{uid}-beam" gradientUnits="userSpaceOnUse" cx={LAMP.x} cy={LAMP.y} r="330">
		<stop offset="0" stop-color={c.beam} stop-opacity={c.beamOpacity} />
		<stop offset="0.35" stop-color={c.beam} stop-opacity={c.beamOpacity * 0.35} />
		<stop offset="1" stop-color={c.beam} stop-opacity="0" />
	</radialGradient>
	{#each [['tower', c.tower], ['band', c.band]] as const as [name, side] (name)}
		<linearGradient id="{uid}-{name}" gradientUnits="userSpaceOnUse" x1="100" y1="0" x2="126" y2="0">
			<stop offset="0.2" stop-color={side[0]} />
			<stop offset="1" stop-color={side[1]} />
		</linearGradient>
	{/each}
	<clipPath id="{uid}-shaft"><path d="M105.5 72H118.5L123 131H101Z" /></clipPath>
	<filter id="{uid}-soft"><feGaussianBlur stdDeviation="2.5" /></filter>
</defs>
<Sky stops={c.sky} at={[0, 0.2, 0.36, 1]} />
{#if c.star}<Stars color={c.star} depth={0.42} />{/if}
<rect y={HORIZON} width="100%" height={ART_HEIGHT - HORIZON} fill="url(#{uid}-sea)" />
<path d={strokes.swell} stroke={c.swell} stroke-width="0.8" stroke-opacity="0.22" stroke-linecap="round" />
<path d={strokes.glitter} stroke={c.glitter} stroke-width="1" stroke-opacity="0.5" stroke-linecap="round" />
<g filter="url(#{uid}-soft)" fill="url(#{uid}-beam)">
	<path d="M112 60L480 40V150L112 64Z" />
	<path d="M112 60L-120 20V80L112 64Z" />
</g>
<path d={ROCK} fill={c.rock[0]} />
<path d={ROCK_LIT} fill={c.rock[1]} />
<g clip-path="url(#{uid}-shaft)">
	<rect x="96" y="70" width="32" height="64" fill="url(#{uid}-tower)" />
	<path d="M96 82H128V93H96ZM96 105H128V117H96Z" fill="url(#{uid}-band)" />
	<path d="M110.5 97h3v4h-3zM110.5 121h3v10h-3z" fill={c.iron} />
</g>
<Glow x={LAMP.x} y={LAMP.y} r={52} light={c.lamp} />
<path d="M102 70.5H122V73H102ZM107 57H117V70.5H107ZM105.5 57L112 49.5L118.5 57ZM111.6 46H112.4V50H111.6Z" fill={c.iron} />
<rect x="108.3" y="58.4" width="7.4" height="10" fill={c.lamp[0]} />
<path d="M102.5 66.5H121.5M104 66.5V71M120 66.5V71" stroke={c.iron} stroke-width="0.6" />
