<svelte:options namespace="svg" />

<!-- Paper lanterns let go into the evening, the far ones only sparks. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';

	const rand = seeded(127);
	/** Placed by hand near the eye, in the gaps the host list leaves; the rest are far away. */
	const near = [
		{ x: 112, y: 78, scale: 1.7, turn: -4 },
		{ x: 116, y: 150, scale: 0.9, turn: 6 },
		{ x: 188, y: 106, scale: 0.72, turn: 5 },
		{ x: 290, y: 66, scale: 1.4, turn: -6 },
		{ x: 108, y: 206, scale: 0.6, turn: -7 },
		{ x: 119, y: 256, scale: 0.45, turn: 5 }
	];
	const far = Array.from({ length: 46 }, () => ({
		x: rand() * ART_WIDTH,
		y: ART_HEIGHT * (0.04 + rand() * 0.72),
		scale: 0.1 + rand() ** 2 * 0.3,
		turn: (rand() - 0.5) * 16
	}));
	const BODY = 'M-11 -13C-9 -18 9 -18 11 -13C12 -4 10 6 8 12Q0 14.5 -8 12C-10 6 -12 -4 -11 -13Z';

	const DARK = {
		sky: ['#1b1740', '#3d2560', '#120d1f'],
		dusk: ['#ff9d6b', 0.22, '#b4488c', 0.12] as Light,
		paper: ['#fff1c4', '#ffb84d', '#e4572e'],
		aura: ['#ffb347', 0.5, '#ff7a3d', 0.14] as Light,
		rib: '#a33a1c',
		far: '#ffc46b'
	};
	const LIGHT: typeof DARK = {
		sky: ['#cfd4ff', '#ffdcd6', '#fff6ee'],
		dusk: ['#ffffff', 0.85, '#ffd9c2', 0.4],
		paper: ['#fffbe6', '#ffc861', '#f97b4f'],
		aura: ['#ffffff', 0.75, '#ffd08a', 0.3],
		rib: '#d9602f',
		far: '#f98a4b'
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<!-- The flame sits at the opening, so the paper is brightest there. -->
	<radialGradient id="{uid}-paper" cx="0.5" cy="0.92" r="0.95">
		<stop offset="0" stop-color={c.paper[0]} />
		<stop offset="0.45" stop-color={c.paper[1]} />
		<stop offset="1" stop-color={c.paper[2]} />
	</radialGradient>
</defs>
<Sky stops={c.sky} />
<Glow x={120} y={150} r={240} light={c.dusk} />
{#each far as l, i (i)}
	<g transform="translate({l.x} {l.y}) rotate({l.turn}) scale({l.scale})">
		<circle r="26" fill={c.far} fill-opacity="0.12" />
		<path d={BODY} fill={c.far} fill-opacity={0.35 + l.scale * 0.8} />
	</g>
{/each}
{#each near as l (l.x)}
	<g transform="translate({l.x} {l.y}) rotate({l.turn}) scale({l.scale})">
		<Glow x={0} y={3} r={44} light={c.aura} />
		<path d={BODY} fill="url(#{uid}-paper)" />
		<path d="M-4 -16.4C-5 -6 -4 6 -3 13.3M4 -16.4C5 -6 4 6 3 13.3M-11.3 -6Q0 -3.5 11.3 -6" stroke={c.rib} stroke-width="0.5" stroke-opacity="0.45" />
		<ellipse cy="12.2" rx="7.6" ry="1.6" fill={c.paper[0]} />
	</g>
{/each}
