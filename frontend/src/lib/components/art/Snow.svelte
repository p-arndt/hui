<svelte:options namespace="svg" />

<!-- A cabin with its lights on below snowy peaks, flakes coming down. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded, type Light } from '$lib/backdrop-art';
	import Glow from './Glow.svelte';
	import Sky from './Sky.svelte';
	import { pineRow } from './pines';

	const rand = seeded(101);
	const p = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
	/** Peaks as [x, y, half width]: rock, its shaded side and the snow on top. */
	const peaks = [[30, 104, 62], [196, 100, 70], [300, 88, 84], [440, 100, 80], [112, 74, 86]].map(([x, y, half]) => {
		const height = 200 - y;
		const edge = (side: number) =>
			[0.16, 0.3, 0.45, 0.62, 0.8, 1].map((t) => p(x + side * half * t * (0.88 + rand() * 0.24), y + height * t));
		const left = edge(-1);
		const right = edge(1);
		const cap = height * 0.4;
		const w = half * 0.36;
		const hem = [0.95, 0.55, 0.3, -0.05, -0.4, -0.65, -0.95]
			.map((k, i) => p(x + w * k, y + cap * (i % 2 ? 1.25 : 0.85) * (1 - 0.1 * Math.abs(k))))
			.join('L');
		return {
			x,
			rock: `M${p(x, y)}L${right.join('L')}L${[...left].reverse().join('L')}Z`,
			shade: `M${p(x, y)}L${right.join('L')}L${p(x + half * 0.2, 200)}L${p(x - 5, y + height * 0.55)}L${p(x + 5, y + height * 0.3)}Z`,
			snow: `M${p(x, y)}L${hem}Z`
		};
	});
	const rows = [pineRow(172, 10, 104), pineRow(194, 15, 105), pineRow(218, 22, 106)];
	const HILL = `M0 226C50 206 110 214 160 224S300 250 ${ART_WIDTH} 214V${ART_HEIGHT}H0Z`;
	const HILL_NEAR = `M0 290C80 262 170 270 240 290S400 316 ${ART_WIDTH} 280V${ART_HEIGHT}H0Z`;
	const flakes = Array.from({ length: 130 }, () => {
		const close = rand() ** 4;
		return { x: rand() * ART_WIDTH, y: rand() * ART_HEIGHT * 0.85, r: 0.6 + close * 2.4, o: 0.8 - close * 0.45 - rand() * 0.3 };
	});

	const DARK = {
		sky: ['#101d3a', '#2d4a78', '#0c1422'],
		moon: ['#f2f6ff', 0.6, '#8fb8f0', 0.18] as Light,
		rock: '#41608f',
		shade: '#2c4570',
		snow: '#a3bae0',
		pines: ['#2f4a70', '#223853', '#172940'],
		hill: ['#41608c', '#1d2d47'],
		near: ['#2c4364', '#111d30'],
		wood: '#1a1a26',
		roof: '#e4eeff',
		window: '#ffc868',
		warm: ['#ffc868', 0.55, '#ff9f45', 0.16] as Light,
		smoke: '#c9d8f0'
	};
	const LIGHT: typeof DARK = {
		sky: ['#b9d6f5', '#dcecfb', '#f3f8fd'],
		moon: ['#ffffff', 1, '#ffffff', 0.45],
		rock: '#a9c4e3',
		shade: '#8fb0d6',
		snow: '#ffffff',
		pines: ['#9dbbdc', '#83a7cf', '#6d95c2'],
		hill: ['#ffffff', '#d9e8f7'],
		near: ['#f7fbff', '#e6f0fa'],
		wood: '#8a6a58',
		roof: '#ffffff',
		window: '#ffb84a',
		warm: ['#ffd38a', 0.7, '#ffc46b', 0.2],
		smoke: '#ffffff'
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	{#each [['hill', c.hill], ['near', c.near]] as const as [name, snow] (name)}
		<linearGradient id="{uid}-{name}" x1="0" y1="0" x2="0" y2="0.5">
			<stop offset="0" stop-color={snow[0]} />
			<stop offset="1" stop-color={snow[1]} />
		</linearGradient>
	{/each}
	<filter id="{uid}-soft" x="-100%" y="-50%" width="300%" height="200%">
		<feGaussianBlur stdDeviation="2" />
	</filter>
</defs>
<Sky stops={c.sky} />
<Glow x={60} y={50} r={130} light={c.moon} />
<circle cx="60" cy="50" r="11" fill={c.moon[0]} fill-opacity="0.95" />
{#each peaks as peak (peak.x)}
	<path d={peak.rock} fill={c.rock} />
	<path d={peak.shade} fill={c.shade} />
	<path d={peak.snow} fill={c.snow} fill-opacity="0.9" />
{/each}
{#each rows as d, i (i)}
	<path {d} fill={c.pines[i]} />
{/each}
<path d={HILL} fill="url(#{uid}-hill)" />
<path d="M127 196C119 184 137 176 127 164S135 146 128 136" stroke={c.smoke} stroke-width="5" stroke-opacity="0.45" stroke-linecap="round" filter="url(#{uid}-soft)" />
<Glow x={114} y={212} r={56} light={c.warm} />
<g transform="translate(114 218)">
	<path d="M10 -24H16V-10H10Z" fill={c.wood} />
	<path d="M-17 0V-11L0 -22L17 -11V0Z" fill={c.wood} />
	<path d="M-22 -8L0 -24L22 -8L20 -5.5L0 -19.5L-20 -5.5Z" fill={c.roof} />
	<path d="M-12 -8H-5V-2H-12ZM5 -8H12V-2H5ZM-2.5 -8.5H2.5V0H-2.5Z" fill={c.window} />
</g>
<path d={HILL_NEAR} fill="url(#{uid}-near)" />
{#each flakes as f, i (i)}
	<circle cx={f.x} cy={f.y} r={f.r} fill="#ffffff" fill-opacity={f.o} />
{/each}
