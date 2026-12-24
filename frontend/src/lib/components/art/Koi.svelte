<svelte:options namespace="svg" />

<!-- Koi circling under lily pads, the pond seen from above. -->
<script module lang="ts">
	import { ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';

	const BODY = 'M37 1C35 -8 19 -12 3 -9.5C-13 -7 -26 1 -37 12C-24 12.5 -8 11 6 10C21 9 37 10 37 1Z';
	const TAIL = 'M-33 10C-42 6 -52 6 -63 -3C-60 9 -61 17 -58 31C-50 22 -42 17 -33 10Z';
	const FINS = 'M20 -10C16 -20 6 -25 -4 -26C0 -19 4 -13 9 -10ZM20 9C17 19 8 25 -2 27C1 20 5 14 9 9.5ZM-12 -5C-17 -11 -23 -13 -29 -12C-26 -8 -23 -3 -19 -2Z';
	/** Markings, clipped to the body. */
	const MARKS = ['M40 -9C30 -12 24 -4 28 3C32 9 40 8 42 4ZM16 -14C4 -14 -4 -8 2 -1C8 6 18 2 20 -4ZM-14 -9C-24 -6 -30 4 -22 9C-14 13 -6 4 -8 -3Z', 'M34 -10C18 -6 4 -5 -18 2C-10 6 14 2 36 3Z'];
	const fish = [
		{ x: 116, y: 78, turn: -24, scale: 1.15, coat: 0, mark: 0 },
		{ x: 118, y: 178, turn: 104, scale: 0.78, coat: 1, mark: 1 },
		{ x: 112, y: 262, turn: -76, scale: 0.6, coat: 0, mark: 0 },
		{ x: 330, y: 110, turn: -140, scale: 1, coat: 1, mark: 1 }
	];
	const pads = [
		{ x: 20, y: 122, r: 25, turn: 30 },
		{ x: 48, y: 152, r: 14, turn: 200 },
		{ x: 232, y: 98, r: 24, turn: 150 },
		{ x: 16, y: 20, r: 20, turn: 80 },
		{ x: 226, y: 262, r: 28, turn: 260 },
		{ x: 30, y: 292, r: 18, turn: 330 },
		{ x: 400, y: 60, r: 30, turn: 10 }
	];
	const RIPPLES = [
		{ x: 150, y: 104, r: [20, 38, 60] },
		{ x: 84, y: 250, r: [12, 26, 44] }
	];
	const rand = seeded(137);
	const glints = Array.from({ length: 34 }, () => ({ x: rand() * ART_WIDTH, y: rand() * 330, w: 5 + rand() * 14, o: 0.06 + rand() * 0.16 }));
	const VEINS = [20, 65, 110, 155, 200, 245, 290, 335];

	const DARK = {
		sky: ['#0f4a4e', '#0d3a42', '#071a20'],
		light: ['#7ff0dc', 0.3, '#2dd4bf', 0.1] as Light,
		coat: [['#fff6ea', '#ff6a2b'], ['#ff9a3d', '#ffe0a6']],
		fin: 0.55,
		pad: ['#3f8f5c', '#1d5540'],
		vein: '#9be0a8',
		petal: ['#ffd9e8', '#f58ab4'],
		shadow: '#021014',
		shadowOpacity: 0.5,
		ripple: '#c9fff4'
	};
	const LIGHT: typeof DARK = {
		sky: ['#a5e3dc', '#c0ece6', '#ebf9f7'],
		light: ['#ffffff', 0.85, '#dcfaf5', 0.4],
		coat: [['#ffffff', '#ff7438'], ['#ff9f47', '#fff0cf']],
		fin: 0.7,
		pad: ['#8fd49a', '#5fb584'],
		vein: '#e9ffe9',
		petal: ['#ffffff', '#ff9dc2'],
		shadow: '#2f7f80',
		shadowOpacity: 0.3,
		ripple: '#ffffff'
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<clipPath id="{uid}-body"><path d={BODY} /></clipPath>
	<linearGradient id="{uid}-pad" x1="0" y1="0" x2="1" y2="1">
		<stop offset="0" stop-color={c.pad[0]} />
		<stop offset="1" stop-color={c.pad[1]} />
	</linearGradient>
	<filter id="{uid}-soft" x="-30%" y="-50%" width="160%" height="200%">
		<feGaussianBlur stdDeviation="3" />
	</filter>
</defs>
<Sky stops={c.sky} />
<Glow x={120} y={60} r={230} light={c.light} />
{#each glints as g, i (i)}
	<path d="M{g.x} {g.y}q{g.w / 2} -2.5 {g.w} 0" stroke={c.ripple} stroke-width="0.8" stroke-opacity={g.o} stroke-linecap="round" />
{/each}
{#each fish as f (f.x)}
	<g transform="translate({f.x + 7} {f.y + 13}) rotate({f.turn}) scale({f.scale})" fill={c.shadow} fill-opacity={c.shadowOpacity} filter="url(#{uid}-soft)">
		<path d={BODY + TAIL} />
	</g>
	<g transform="translate({f.x} {f.y}) rotate({f.turn}) scale({f.scale})">
		<path d={TAIL + FINS} fill={c.coat[f.coat][0]} fill-opacity={c.fin} />
		<path d={BODY} fill={c.coat[f.coat][0]} />
		<path d={MARKS[f.mark]} fill={c.coat[f.coat][1]} clip-path="url(#{uid}-body)" />
		<path d="M20 0C6 0 -12 3 -30 10" stroke={c.shadow} stroke-width="0.7" stroke-opacity="0.3" />
		<circle cx="30" cy="-4.6" r="1.3" fill="#141414" />
		<circle cx="30.5" cy="6" r="1.3" fill="#141414" />
	</g>
{/each}
{#each RIPPLES as ripple (ripple.x)}
	{#each ripple.r as r, i (r)}
		<ellipse cx={ripple.x} cy={ripple.y} rx={r} ry={r * 0.86} stroke={c.ripple} stroke-width="0.8" stroke-opacity={0.32 - i * 0.09} />
	{/each}
{/each}
{#each pads as pad (pad.x)}
	<g transform="translate({pad.x} {pad.y}) rotate({pad.turn}) scale({pad.r})">
		<path d="M0.04 0.2L0.34 0.98A1 1 0 1 0 -0.1 1Z" transform="translate(0.2 0.28)" fill={c.shadow} fill-opacity={c.shadowOpacity * 0.6} />
		<path d="M0 0L0.24 0.97A1 1 0 1 0 -0.24 0.97Z" fill="url(#{uid}-pad)" />
		{#each VEINS as a (a)}
			<path d="M0 0V-0.82" transform="rotate({a + 180})" stroke={c.vein} stroke-width="0.025" stroke-opacity="0.45" />
		{/each}
	</g>
{/each}
<g transform="translate(24 116) scale(11)">
	{#each VEINS as a, i (a)}
		<path d="M0 0C-0.42 -0.35 -0.32 -0.85 0 -1.1C0.32 -0.85 0.42 -0.35 0 0Z" transform="rotate({a}) scale({i % 2 ? 0.78 : 1})" fill={c.petal[i % 2]} fill-opacity="0.92" />
	{/each}
	<circle r="0.2" fill="#ffd166" />
</g>
