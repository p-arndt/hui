<svelte:options namespace="svg" />

<!-- Hot-air balloons rising over a sea of cloud at first light. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';

	const ENVELOPE = 'M0 -32C20 -32 30 -17 28 -1C26 13 12 22 6.5 32H-6.5C-12 22 -26 13 -28 -1C-30 -17 -20 -32 0 -32Z';
	/** Gores: every other one in the second colour. */
	const GORES = 'M0 -32C12 -32 18.5 -17 17 -1C16 13 7.5 22 4.2 32H1.5C2.5 22 5.6 13 6 -1C6.5 -17 4 -32 0 -32ZM0 -32C-12 -32 -18.5 -17 -17 -1C-16 13 -7.5 22 -4.2 32H-1.5C-2.5 22 -5.6 13 -6 -1C-6.5 -17 -4 -32 0 -32Z';
	const balloons = [
		{ x: 114, y: 156, scale: 0.3, coat: 1 },
		{ x: 184, y: 102, scale: 0.5, coat: 2 },
		{ x: 310, y: 76, scale: 0.85, coat: 1 },
		{ x: 112, y: 80, scale: 1.08, coat: 0 }
	];
	const rand = seeded(151);
	/** A bank of cloud: puffs along a line, flat below. */
	const banks = [176, 218, 268, 326].map((base, i) => {
		let d = '';
		for (let x = -20; x < ART_WIDTH + 30; ) {
			const r = (13 + rand() * 17) * (1 + i * 0.28);
			const y = base + (rand() - 0.5) * 14;
			d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${(r * 0.8).toFixed(1)} 0 1 1 ${(2 * r).toFixed(1)} 0V${ART_HEIGHT}H${(x - r).toFixed(1)}Z`;
			x += r * 1.05;
		}
		return { base, d };
	});

	const DARK = {
		sky: ['#1a2350', '#4f3872', '#a35d70', '#2a2142'],
		sun: ['#ffd0a0', 0.4, '#ff9d7a', 0.16] as Light,
		coats: [['#ff6b57', '#ffe3b8'], ['#f2b13f', '#fff1cf'], ['#58c4c6', '#f3fbea']],
		shade: '#1a1038',
		shadeOpacity: 0.55,
		flame: ['#fff0b8', 0.75, '#ffb347', 0.2] as Light,
		basket: '#3b2233',
		clouds: ['#5f4675', '#463762', '#30284a', '#1f1931']
	};
	const LIGHT: typeof DARK = {
		sky: ['#a9d4f7', '#d8e9fb', '#ffe3d1', '#fdf6f2'],
		sun: ['#ffffff', 1, '#fff0d8', 0.5],
		coats: [['#ff6f5b', '#fff3dc'], ['#ffbe4a', '#fffaea'], ['#4fc0c4', '#f4fffb']],
		shade: '#a04a6a',
		shadeOpacity: 0.28,
		flame: ['#ffffff', 0.5, '#ffe9b8', 0.2],
		basket: '#8a5a4a',
		clouds: ['#ffffff', '#f6f1fb', '#ebe8f8', '#e2e6f6']
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<linearGradient id="{uid}-shade" x1="0.2" y1="0.1" x2="1" y2="0.6">
		<stop offset="0.3" stop-color={c.shade} stop-opacity="0" />
		<stop offset="1" stop-color={c.shade} stop-opacity={c.shadeOpacity} />
	</linearGradient>
	{#each banks as bank, i (bank.base)}
		<linearGradient id="{uid}-cloud{i}" gradientUnits="userSpaceOnUse" x1="0" y1={bank.base - 24} x2="0" y2={bank.base + 60}>
			<stop offset="0" stop-color={c.clouds[i]} />
			<stop offset="1" stop-color={c.clouds[Math.min(i + 1, 3)]} />
		</linearGradient>
	{/each}
</defs>
<Sky stops={c.sky} at={[0, 0.2, 0.42, 1]} />
<Glow x={60} y={150} r={220} light={c.sun} />
{#each balloons as b (b.x)}
	<g transform="translate({b.x} {b.y}) scale({b.scale})">
		<path d="M-6 32L-4 41M6 32L4 41M0 32V41" stroke={c.basket} stroke-width="0.7" />
		<path d="M-4.6 41H4.6L3.8 48Q0 49 -3.8 48Z" fill={c.basket} />
		<path d={ENVELOPE} fill={c.coats[b.coat][0]} />
		<path d={GORES} fill={c.coats[b.coat][1]} />
		<Glow x={0} y={24} r={26} light={c.flame} />
		<path d={ENVELOPE} fill="url(#{uid}-shade)" />
	</g>
{/each}
{#each banks as bank, i (bank.base)}
	<path d={bank.d} fill="url(#{uid}-cloud{i})" fill-opacity={i ? 1 : 0.85} />
{/each}
