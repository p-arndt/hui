<svelte:options namespace="svg" />

<!-- Jellyfish drifting up through the last of the daylight. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';

	const BELL = 'M-27 7C-31 -28 31 -28 27 7C23 2 19 10 13.5 6C8 2 5 10 0 6C-5 2 -8 10 -13.5 6C-19 10 -23 2 -27 7Z';
	const rand = seeded(113);
	const wavy = (x: number, length: number, sway: number, phase: number) => {
		let d = `M${x} 4`;
		for (let y = 10; y <= length; y += 6) {
			d += `L${(x * (1 - y / length / 3) + Math.sin(y / 13 + phase) * sway * (y / length)).toFixed(1)} ${y}`;
		}
		return d;
	};
	const tentacles = Array.from({ length: 11 }, (_, i) => wavy(-22 + i * 4.4, 74 + rand() * 46, 9, 0.6 + rand())).join('');
	const arms = [-8, -2, 4, 9].map((x) => wavy(x, 52 + rand() * 14, 7, 2 + rand())).join('');
	const jellies = [
		{ x: 34, y: 196, scale: 0.42, turn: -12, o: 0.35 },
		{ x: 212, y: 152, scale: 0.55, turn: 16, o: 0.4 },
		{ x: 316, y: 90, scale: 0.8, turn: -10, o: 0.7 },
		{ x: 112, y: 80, scale: 1.15, turn: 8, o: 1 }
	];
	const bubbles = Array.from({ length: 26 }, () => ({ x: rand() * ART_WIDTH, y: 30 + rand() * 330, r: 0.8 + rand() ** 3 * 3.4, o: 0.15 + rand() * 0.4 }));
	const RAYS = ['M20 -10L-60 330H10Z', 'M80 -10L60 380H130Z', 'M130 -10L200 360H280Z', 'M190 -10L360 340H430Z'];

	const DARK = {
		sky: ['#1a6a86', '#0f3f63', '#07122a'],
		light: ['#a5f3fc', 0.42, '#38bdf8', 0.12] as Light,
		ray: 0.1,
		bell: ['#ffe1fb', '#e879f9', '#6d4be0'],
		bellOpacity: 0.85,
		thread: '#f0abfc',
		aura: ['#e879f9', 0.42, '#818cf8', 0.14] as Light,
		bubble: '#cffafe'
	};
	const LIGHT: typeof DARK = {
		sky: ['#a8e6f2', '#c9eef7', '#eef9fc'],
		light: ['#ffffff', 0.95, '#d5f7fd', 0.4],
		ray: 0.35,
		bell: ['#ffffff', '#f5a3ea', '#a78bfa'],
		bellOpacity: 0.8,
		thread: '#c65fd8',
		aura: ['#ffffff', 0.7, '#f5d0fe', 0.3],
		bubble: '#ffffff'
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<radialGradient id="{uid}-bell" cx="0.4" cy="0.25" r="0.85">
		<stop offset="0" stop-color={c.bell[0]} />
		<stop offset="0.45" stop-color={c.bell[1]} />
		<stop offset="1" stop-color={c.bell[2]} />
	</radialGradient>
	<linearGradient id="{uid}-thread" gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="112">
		<stop offset="0" stop-color={c.thread} stop-opacity="0.85" />
		<stop offset="1" stop-color={c.thread} stop-opacity="0" />
	</linearGradient>
	<linearGradient id="{uid}-ray" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="340">
		<stop offset="0" stop-color={c.light[0]} stop-opacity={c.ray * 2} />
		<stop offset="1" stop-color={c.light[0]} stop-opacity="0" />
	</linearGradient>
	<filter id="{uid}-soft">
		<feGaussianBlur stdDeviation="7" />
	</filter>
</defs>
<Sky stops={c.sky} at={[0, 0.34, 1]} />
<Glow x={110} y={-20} r={260} light={c.light} />
<g filter="url(#{uid}-soft)" fill="url(#{uid}-ray)">
	{#each RAYS as d (d)}
		<path {d} />
	{/each}
</g>
{#each jellies as j (j.x)}
	<g transform="translate({j.x} {j.y}) rotate({j.turn}) scale({j.scale})" opacity={j.o}>
		<Glow x={0} y={0} r={74} light={c.aura} />
		<path d={tentacles} stroke="url(#{uid}-thread)" stroke-width="0.8" />
		<path d={arms} stroke="url(#{uid}-thread)" stroke-width="3" stroke-linejoin="round" />
		<path d={BELL} fill="url(#{uid}-bell)" fill-opacity={c.bellOpacity} />
		<path d="M-14 1C-14 -15 14 -15 14 1M-20 3C-21 -21 21 -21 20 3M-6 1C-6 -9 6 -9 6 1" stroke={c.bell[0]} stroke-width="0.8" stroke-opacity="0.5" />
	</g>
{/each}
{#each bubbles as b, i (i)}
	<circle cx={b.x} cy={b.y} r={b.r} stroke={c.bubble} stroke-width="0.6" stroke-opacity={b.o} fill={c.bubble} fill-opacity={b.o * 0.3} />
{/each}
