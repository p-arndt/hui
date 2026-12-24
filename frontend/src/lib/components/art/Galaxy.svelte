<svelte:options namespace="svg" />

<!-- A spiral galaxy seen at a slant, its arms made of stars. -->
<script module lang="ts">
	import { seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';
	import Stars from './Stars.svelte';

	const rand = seeded(131);
	/** Roughly normal, around 0. */
	const spread = () => rand() + rand() + rand() - 1.5;
	const TURNS = 6.4;
	const at = (t: number, arm: number) => {
		const angle = arm * Math.PI + t * TURNS;
		const r = 10 + 122 * t ** 1.05;
		return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
	};
	/** Zero-length strokes with round caps: hundreds of dots in a handful of paths. */
	const dots = ['', '', '', ''];
	for (let i = 0; i < 1900; i++) {
		const t = rand() ** 0.8;
		const { x, y } = at(t, i % 2);
		const loose = 9 + t * 13;
		dots[Math.floor(rand() ** 1.4 * 4)] += `M${(x + spread() * loose).toFixed(1)} ${(y + spread() * loose).toFixed(1)}h0`;
	}
	const arms = [0, 1].map((arm) => {
		let d = '';
		for (let t = 0; t <= 1; t += 0.025) {
			const { x, y } = at(t, arm);
			d += `${t ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
		}
		return d;
	});
	const SIZES = [0.7, 1, 1.4, 2.1];

	const DARK = {
		sky: ['#0f1030', '#0d0c24', '#080812'],
		haze: ['#7c5cff', 0.3, '#3b2f8f', 0.16] as Light,
		core: ['#fff4dc', 1, '#ffb38a', 0.45] as Light,
		arms: ['#d264c8', '#5b8cff'],
		armOpacity: 0.42,
		dots: ['#b9c6ff', '#ffc9ec', '#ffffff', '#fff1d0'],
		star: '#e6e9ff'
	};
	const LIGHT: typeof DARK = {
		sky: ['#dcdcff', '#ece6ff', '#f8f7fe'],
		haze: ['#ffffff', 0.8, '#cdc2ff', 0.4],
		core: ['#ffffff', 1, '#ffc7a8', 0.6],
		arms: ['#e58ad8', '#7fa2ff'],
		armOpacity: 0.5,
		dots: ['#6f6be0', '#c05cc0', '#ffffff', '#ffffff'],
		star: '#ffffff'
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<filter id="{uid}-blur" x="-30%" y="-30%" width="160%" height="160%">
		<feGaussianBlur stdDeviation="9" />
	</filter>
</defs>
<Sky stops={c.sky} />
<Stars color={c.star} />
<Glow x={118} y={92} r={230} light={c.haze} />
<g transform="translate(118 92) rotate(-24) scale(1 0.5)">
	<g filter="url(#{uid}-blur)" stroke-width="17" stroke-opacity={c.armOpacity} stroke-linecap="round">
		{#each arms as d, i (i)}
			<path {d} stroke={c.arms[i]} />
		{/each}
	</g>
	<Glow x={0} y={0} r={62} light={c.core} />
	{#each dots as d, i (i)}
		<path {d} stroke={c.dots[i]} stroke-width={SIZES[i]} stroke-opacity="0.62" stroke-linecap="round" />
	{/each}
</g>
<Glow x={118} y={92} r={20} light={c.core} />
