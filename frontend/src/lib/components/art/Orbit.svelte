<svelte:options namespace="svg" />

<!-- A ringed planet, its moons and the tracks they keep. -->
<script module lang="ts">
	import type { Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';
	import Stars from './Stars.svelte';

	const TRACKS = [104, 150, 205, 270];
	/** A point on track `r`, `a` degrees round. */
	const on = (r: number, a: number) => ({
		x: r * Math.cos((a * Math.PI) / 180),
		y: r * 0.42 * Math.sin((a * Math.PI) / 180)
	});
	const MOONS = [
		{ ...on(104, 150), r: 3.5 },
		{ ...on(150, 38), r: 5 },
		{ ...on(205, 128), r: 4 }
	];
	const SMALL = on(205, 62);
	const RINGS = [
		{ r: 54, width: 3, o: 0.4 },
		{ r: 61, width: 6, o: 0.7 },
		{ r: 70, width: 2, o: 0.9 }
	];
	const BANDS = [
		{ y: -22, h: 7, o: 0.16 },
		{ y: -9, h: 4, o: 0.22 },
		{ y: 1, h: 9, o: 0.14 },
		{ y: 17, h: 5, o: 0.2 }
	];

	const DARK = {
		sky: ['#15153a', '#101029', '#090914'],
		haze: ['#7c6cf8', 0.42, '#4f46e5', 0.18] as Light,
		planet: ['#dfe4ff', '#7d79ec', '#1b1846'],
		band: '#ffffff',
		ring: '#cfc4ff',
		small: ['#ffd0c2', '#e2667a', '#4a1531'],
		track: '#a5b4fc',
		trackOpacity: 0.3,
		star: '#eef0ff'
	};
	const LIGHT: typeof DARK = {
		sky: ['#d9ddff', '#e8e9ff', '#f7f7fd'],
		haze: ['#ffffff', 0.9, '#a5b0ff', 0.35],
		planet: ['#ffffff', '#a5a8fb', '#5f61d6'],
		band: '#5b52d6',
		ring: '#7c6df0',
		small: ['#fff0ea', '#ff9aa8', '#d8506f'],
		track: '#6366f1',
		trackOpacity: 0.4,
		star: '#ffffff'
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	{#each [['planet', c.planet], ['small', c.small]] as const as [name, ball] (name)}
		<radialGradient id="{uid}-{name}" cx="0.3" cy="0.26" r="0.82">
			<stop offset="0" stop-color={ball[0]} />
			<stop offset="0.42" stop-color={ball[1]} />
			<stop offset="1" stop-color={ball[2]} />
		</radialGradient>
	{/each}
	<clipPath id="{uid}-ball"><circle r="36" /></clipPath>
	<!-- The near half of the rings, drawn again over the planet. -->
	<clipPath id="{uid}-near"><rect x="-90" y="0" width="180" height="40" /></clipPath>
</defs>

{#snippet rings()}
	{#each RINGS as ring (ring.r)}
		<ellipse rx={ring.r} ry={ring.r * 0.26} stroke={c.ring} stroke-width={ring.width} stroke-opacity={ring.o} />
	{/each}
{/snippet}

<Sky stops={c.sky} />
<Glow x={114} y={88} r={220} light={c.haze} />
<Stars color={c.star} />
<g transform="translate(114 88) rotate(-18)">
	{#each TRACKS as r, i (r)}
		<ellipse rx={r} ry={r * 0.42} stroke={c.track} stroke-width="0.7" stroke-opacity={c.trackOpacity * (1 - i * 0.15)} />
	{/each}
	{#each MOONS as moon, i (i)}
		<circle cx={moon.x} cy={moon.y} r={moon.r} fill="url(#{uid}-planet)" />
	{/each}
	<circle cx={SMALL.x} cy={SMALL.y} r="10" fill="url(#{uid}-small)" />
	{@render rings()}
	<circle r="36" fill="url(#{uid}-planet)" />
	<g clip-path="url(#{uid}-ball)">
		{#each BANDS as band (band.y)}
			<path d="M-40 {band.y}Q0 {band.y + 9} 40 {band.y}V{band.y + band.h}Q0 {band.y + band.h + 9} -40 {band.y + band.h}Z" fill={c.band} fill-opacity={band.o * 0.7} />
		{/each}
		<ellipse cy="5" rx="60" ry="15.5" stroke={c.planet[2]} stroke-width="4" stroke-opacity="0.45" />
	</g>
	<g clip-path="url(#{uid}-near)">{@render rings()}</g>
</g>
