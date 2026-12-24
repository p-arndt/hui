<svelte:options namespace="svg" />

<!-- A slit sun going down behind an endless neon grid. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';
	import Stars from './Stars.svelte';

	const HORIZON = 140;
	const SUN = { x: 112, y: 92, r: 54 };

	/** What is left of the sun between its slits, which widen towards the horizon. */
	const bands = [{ y: SUN.y - SUN.r, h: 50 }];
	for (let y = SUN.y - SUN.r + 50, i = 0; y < HORIZON; i++) {
		const gap = 1.6 + i * 0.7;
		const h = Math.max(3, 10 - i * 1.3);
		bands.push({ y: y + gap, h });
		y += gap + h;
	}

	const paths = { grid: '', peaks: '', facets: '' };
	for (let k = -14; k <= 32; k++) {
		paths.grid += `M${SUN.x + k * 18} ${HORIZON}L${SUN.x + k * 120} ${ART_HEIGHT}`;
	}
	for (let j = 1; j <= 14; j++) {
		paths.grid += `M0 ${(HORIZON + (ART_HEIGHT - HORIZON) * (j / 14) ** 2.1).toFixed(1)}H${ART_WIDTH}`;
	}

	/** Peaks either side of the sun, with the facets of an old wireframe. */
	const rand = seeded(67);
	for (const [from, to] of [[-10, 62], [160, 490]]) {
		paths.peaks += `M${from} ${HORIZON}`;
		for (let x = from + 12; x < to; ) {
			const low = HORIZON - 3 - rand() * 6;
			const top = HORIZON - 14 - rand() * 24;
			const half = 10 + rand() * 9;
			paths.peaks += `L${x.toFixed(1)} ${top.toFixed(1)}L${Math.min(to, x + half).toFixed(1)} ${low.toFixed(1)}`;
			paths.facets += `M${x.toFixed(1)} ${top.toFixed(1)}L${(x - 3).toFixed(1)} ${HORIZON}M${x.toFixed(1)} ${top.toFixed(1)}L${(x + half * 0.6).toFixed(1)} ${HORIZON}`;
			x += half * 2;
		}
		paths.peaks += `L${to} ${HORIZON}Z`;
	}

	const DARK = {
		sky: ['#150a30', '#56145f', '#b42a74', '#b42a74'],
		sun: ['#ffe066', '#ff7a59', '#ff2e93'],
		halo: ['#ff5fa8', 0.55, '#b026b8', 0.2] as Light,
		floor: ['#34104c', '#120820', '#0d0616'],
		peak: '#1d0b36',
		grid: '#ff5fd2',
		gridOpacity: 0.75,
		horizon: '#ffb3ec',
		star: '#ffe6fb'
	};
	const LIGHT: typeof DARK = {
		sky: ['#dccfff', '#ffc4e8', '#ffdccb', '#ffdccb'],
		sun: ['#ffd23f', '#ff8a5c', '#ff4f9a'],
		halo: ['#ffffff', 0.7, '#ffb0da', 0.35],
		floor: ['#f3bfee', '#f7dcf7', '#faf0fb'],
		peak: '#d9a6ea',
		grid: '#d02bb0',
		gridOpacity: 0.55,
		horizon: '#ffffff',
		star: ''
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<linearGradient id="{uid}-sun" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color={c.sun[0]} />
		<stop offset="0.5" stop-color={c.sun[1]} />
		<stop offset="0.9" stop-color={c.sun[2]} />
	</linearGradient>
	<linearGradient id="{uid}-floor" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color={c.floor[0]} />
		<stop offset="0.35" stop-color={c.floor[1]} />
		<stop offset="1" stop-color={c.floor[2]} />
	</linearGradient>
	<!-- Brightest at the horizon: further down the grid runs behind the host list. -->
	<linearGradient id="{uid}-grid" gradientUnits="userSpaceOnUse" x1="0" y1={HORIZON} x2="0" y2={ART_HEIGHT}>
		<stop offset="0" stop-color={c.grid} stop-opacity={c.gridOpacity} />
		<stop offset="0.5" stop-color={c.grid} stop-opacity={c.gridOpacity * 0.45} />
		<stop offset="1" stop-color={c.grid} stop-opacity={c.gridOpacity * 0.3} />
	</linearGradient>
	<clipPath id="{uid}-bands">
		{#each bands as b, i (i)}
			<rect y={b.y} width={ART_WIDTH} height={b.h} />
		{/each}
	</clipPath>
	<filter id="{uid}-blur" x="-10%" y="-400%" width="120%" height="900%">
		<feGaussianBlur stdDeviation="3" />
	</filter>
</defs>
<Sky stops={c.sky} at={[0, 0.2, 0.32, 1]} />
{#if c.star}<Stars color={c.star} depth={0.34} />{/if}
<Glow x={SUN.x} y={SUN.y} r={170} light={c.halo} />
<circle cx={SUN.x} cy={SUN.y} r={SUN.r} fill="url(#{uid}-sun)" clip-path="url(#{uid}-bands)" />
<path d={paths.peaks} fill={c.peak} stroke={c.grid} stroke-width="0.7" stroke-opacity="0.8" />
<path d={paths.facets} stroke={c.grid} stroke-width="0.4" stroke-opacity="0.45" />
<rect y={HORIZON} width="100%" height={ART_HEIGHT - HORIZON} fill="url(#{uid}-floor)" />
<path d={paths.grid} stroke="url(#{uid}-grid)" stroke-width="0.8" />
<rect y={HORIZON - 1.5} width="100%" height="3" fill={c.horizon} filter="url(#{uid}-blur)" />
<rect y={HORIZON - 0.4} width="100%" height="0.8" fill={c.horizon} />
