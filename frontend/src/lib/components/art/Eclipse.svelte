<svelte:options namespace="svg" />

<!-- Totality: a dark disc, its corona streaming out and one bead of sun at the rim. -->
<script module lang="ts">
	import { seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';
	import Stars from './Stars.svelte';

	const DISC = { x: 114, y: 90, r: 40 };
	const BEAD = { x: DISC.x + DISC.r * Math.cos(-0.75), y: DISC.y + DISC.r * Math.sin(-0.75) };

	/** Spikes around the disc, each `width` wide at the rim. */
	function streamers(count: number, width: number, reach: number, seed: number): string {
		const rand = seeded(seed);
		const at = (angle: number, r: number) =>
			`${(DISC.x + Math.cos(angle) * r).toFixed(1)} ${(DISC.y + Math.sin(angle) * r).toFixed(1)}`;
		let d = '';
		for (let i = 0; i < count; i++) {
			const angle = ((i + rand() * 0.8) / count) * 2 * Math.PI;
			const half = width * (0.6 + rand() * 0.8);
			// The corona is stretched along the sun's equator, here tilted a little.
			const stretch = 1 + 0.45 * Math.abs(Math.cos(angle + 0.4));
			const tip = DISC.r * (1.1 + reach * stretch * (0.4 + rand() * 0.6));
			d += `M${at(angle - half, DISC.r * 0.96)}Q${at(angle - half * 0.3, DISC.r * 1.3)} ${at(angle, tip)}Q${at(angle + half * 0.3, DISC.r * 1.3)} ${at(angle + half, DISC.r * 0.96)}Z`;
		}
		return d;
	}
	const fine = streamers(110, 0.03, 1, 71);
	const broad = streamers(13, 0.2, 1.9, 72);

	const DARK = {
		sky: ['#17120c', '#20180d', '#0c0a07'],
		halo: ['#ffe6ad', 0.8, '#e09a2e', 0.2] as Light,
		rays: '#ffe3a8',
		raysOpacity: 0.75,
		disc: ['#0a0806', '#050403'],
		rim: '#fff3d1',
		star: '#fff6e0'
	};
	const LIGHT: typeof DARK = {
		sky: ['#fcefc9', '#fdeab8', '#fdf9ec'],
		halo: ['#ffffff', 1, '#ffc34d', 0.45],
		rays: '#ffffff',
		raysOpacity: 0.95,
		disc: ['#e0a94f', '#cf9238'],
		rim: '#ffffff',
		star: ''
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<radialGradient id="{uid}-rays" gradientUnits="userSpaceOnUse" cx={DISC.x} cy={DISC.y} r={DISC.r * 3.4}>
		<stop offset="0.28" stop-color={c.rays} stop-opacity={c.raysOpacity} />
		<stop offset="0.55" stop-color={c.rays} stop-opacity={c.raysOpacity * 0.28} />
		<stop offset="1" stop-color={c.rays} stop-opacity="0" />
	</radialGradient>
	<radialGradient id="{uid}-disc">
		<stop offset="0.5" stop-color={c.disc[1]} />
		<stop offset="1" stop-color={c.disc[0]} />
	</radialGradient>
	<filter id="{uid}-soft" x="-50%" y="-50%" width="200%" height="200%">
		<feGaussianBlur stdDeviation="3.5" />
	</filter>
	<filter id="{uid}-fine" x="-50%" y="-50%" width="200%" height="200%">
		<feGaussianBlur stdDeviation="0.9" />
	</filter>
</defs>
<Sky stops={c.sky} />
{#if c.star}<Stars color={c.star} />{/if}
<Glow x={DISC.x} y={DISC.y} r={190} light={c.halo} />
<path d={broad} fill="url(#{uid}-rays)" filter="url(#{uid}-soft)" />
<path d={fine} fill="url(#{uid}-rays)" filter="url(#{uid}-fine)" />
<circle cx={DISC.x} cy={DISC.y} r={DISC.r + 1.5} fill={c.rim} filter="url(#{uid}-soft)" />
<circle cx={DISC.x} cy={DISC.y} r={DISC.r} fill="url(#{uid}-disc)" stroke={c.rim} stroke-width="0.9" />
<Glow x={BEAD.x} y={BEAD.y} r={26} light={[c.rim, 1, c.rim, 0.25]} />
<circle cx={BEAD.x} cy={BEAD.y} r="3" fill={c.rim} />
