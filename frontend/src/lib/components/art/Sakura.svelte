<svelte:options namespace="svg" />

<!-- Cherry branches reaching in from the corner, petals coming loose. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';

	/** One petal, two units tall around the origin, notched at the tip. */
	const PETAL = 'M0 1C-0.8 0.5 -0.85 -0.5 -0.3 -1L0 -0.75L0.3 -1C0.85 -0.5 0.8 0.5 0 1Z';
	const TURNS = [0, 72, 144, 216, 288];

	const rand = seeded(53);
	/** Where blossoms bunch up; none around the sidebar's header buttons. */
	const CLUSTERS = [
		[24, 12, 3], [60, 36, 4], [84, 14, 3], [97, 60, 5], [140, 98, 5], [118, 82, 2], [205, 84, 4], [224, 132, 4], [250, 116, 3]
	];
	const blossoms = CLUSTERS.flatMap(([x, y, n]) =>
		Array.from({ length: n }, (_, i) => ({
			x: x + (rand() - 0.5) * 26,
			y: y + (rand() - 0.5) * 20,
			size: 5 + (i / n) * 4 + rand() * 2,
			angle: rand() * 72,
			o: 0.55 + (0.45 * (i + 1)) / n
		}))
	);
	const buds = [[46, 18], [72, 20], [112, 71], [128, 90], [212, 104], [216, 118], [166, 74], [238, 108]];
	const petals = Array.from({ length: 30 }, () => ({
		x: rand() * ART_WIDTH,
		y: ART_HEIGHT * (0.26 + rand() * 0.6),
		size: 1.8 + rand() * 2.8,
		angle: rand() * 360,
		o: 0.25 + rand() * 0.45
	}));
	/** Out of focus, close to the eye. */
	const near = [{ x: 26, y: 262, size: 24, angle: 20 }, { x: 214, y: 318, size: 32, angle: 50 }];

	const DARK = {
		sky: ['#38182f', '#43203a', '#170c15'],
		moon: ['#ffd3e2', 0.4, '#f472b6', 0.15] as Light,
		branch: '#1b0b14',
		bark: '#6b3a50',
		petal: ['#e8709b', '#ffd5e2'],
		heart: '#b0295c',
		near: 0.14
	};
	const LIGHT: typeof DARK = {
		sky: ['#ffdbe7', '#ffd0df', '#fff4f7'],
		moon: ['#ffffff', 0.95, '#ffe3ec', 0.5],
		branch: '#8a5a68',
		bark: '#c495a3',
		petal: ['#f0628f', '#ffc4d6'],
		heart: '#c2255c',
		near: 0.22
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<radialGradient id="{uid}-petal" gradientUnits="userSpaceOnUse" cx="0" cy="1" r="2">
		<stop offset="0.1" stop-color={c.petal[0]} />
		<stop offset="0.8" stop-color={c.petal[1]} />
	</radialGradient>
	<filter id="{uid}-blur" x="-50%" y="-50%" width="200%" height="200%">
		<feGaussianBlur stdDeviation="5" />
	</filter>
</defs>

{#snippet blossom(x: number, y: number, size: number, angle: number, o: number)}
	<g transform="translate({x} {y}) rotate({angle}) scale({size})" opacity={o}>
		{#each TURNS as turn (turn)}
			<path d={PETAL} transform="rotate({turn}) translate(0 -0.58) scale(0.58)" fill="url(#{uid}-petal)" />
			<path d="M0 0V-0.42" transform="rotate({turn + 20})" stroke={c.heart} stroke-width="0.06" />
			<circle cx="0" cy="-0.44" r="0.07" transform="rotate({turn + 20})" fill={c.heart} />
		{/each}
		<circle r="0.15" fill={c.heart} />
	</g>
{/snippet}

<Sky stops={c.sky} />
<Glow x={130} y={84} r={210} light={c.moon} />
<g fill={c.branch}>
	<path d="M-8 -6C36 12 66 48 118 54C160 58 200 76 252 118L251 119.5C198 82 158 66 117 62C62 58 30 24 -8 10Z" />
	<g fill="none" stroke={c.branch} stroke-linecap="round">
		<path d="M84 52C100 64 112 86 142 100" stroke-width="2.6" />
		<path d="M34 20C50 24 66 22 88 12" stroke-width="2.4" />
		<path d="M194 78C208 96 206 114 226 134" stroke-width="2" />
	</g>
</g>
<path d="M-8 -5C36 13 66 49 118 55C160 59 200 77 250 117" stroke={c.bark} stroke-width="0.8" stroke-opacity="0.7" />
{#each buds as [x, y], i (i)}
	<ellipse cx={x} cy={y} rx="1.9" ry="2.8" transform="rotate({i * 47} {x} {y})" fill={c.petal[0]} />
{/each}
{#each blossoms as b, i (i)}
	{@render blossom(b.x, b.y, b.size, b.angle, b.o)}
{/each}
{#each petals as p, i (i)}
	<path d={PETAL} transform="translate({p.x} {p.y}) rotate({p.angle}) scale({p.size})" fill={c.petal[1]} fill-opacity={p.o} />
{/each}
<g filter="url(#{uid}-blur)">
	{#each near as b, i (i)}
		{@render blossom(b.x, b.y, b.size, b.angle, c.near)}
	{/each}
</g>
