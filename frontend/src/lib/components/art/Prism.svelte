<svelte:options namespace="svg" />

<!-- Facets of coloured glass, lit from the top left. -->
<script module lang="ts">
	import { ART_HEIGHT, ART_WIDTH, seeded } from '$lib/backdrop-art';

	const CELL = 40;
	const rand = seeded(157);
	const cols = Math.ceil(ART_WIDTH / CELL) + 1;
	const rowCount = Math.ceil(ART_HEIGHT / CELL) + 1;
	const points = Array.from({ length: rowCount + 1 }, (_, j) =>
		Array.from({ length: cols + 1 }, (_, i) => ({
			x: (i - 0.5 + (rand() - 0.5) * 0.75) * CELL,
			y: (j - 0.5 + (rand() - 0.5) * 0.75) * CELL
		}))
	);
	type Point = { x: number; y: number };
	const facet = (a: Point, b: Point, c: Point) => ({
		d: `M${[a, b, c].map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`,
		/** Where in the palette it sits, along a bent diagonal. */
		hue: Math.min(0.999, Math.max(0, (a.x + b.x + c.x) / 3 / 420 + Math.sin((a.y + b.y + c.y) / 260) * 0.22 + (rand() - 0.5) * 0.12)),
		/** -1 in shadow, 1 facing the light. */
		light: (rand() - 0.5) * 2
	});
	const facets = points.slice(1).flatMap((row, j) =>
		row.slice(1).flatMap((br, i) => {
			const [tl, tr, bl] = [points[j][i], points[j][i + 1], row[i]];
			return rand() < 0.5 ? [facet(tl, tr, br), facet(tl, br, bl)] : [facet(tl, tr, bl), facet(tr, br, bl)];
		})
	);

	function mix(palette: string[], t: number): string {
		const at = t * (palette.length - 1);
		const i = Math.floor(at);
		const channel = (hex: string, k: number) => parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16);
		const rgb = [0, 1, 2].map((k) =>
			Math.round(channel(palette[i], k) + (channel(palette[i + 1], k) - channel(palette[i], k)) * (at - i))
		);
		return `rgb(${rgb.join(' ')})`;
	}

	const DARK = {
		glass: ['#2b6cb0', '#5a45c4', '#a3379f', '#d1476a', '#e0803f'],
		lit: 0.2,
		shadow: 0.42,
		edge: 0.14,
		fade: ['#120d1c', 0.86] as [string, number]
	};
	const LIGHT: typeof DARK = {
		glass: ['#8fc7f5', '#b3a7f7', '#eba6e3', '#ffafbd', '#ffd0a1'],
		lit: 0.5,
		shadow: 0.07,
		edge: 0.55,
		fade: ['#fbf8fd', 0.75]
	};
</script>

<script lang="ts">
	let { dark }: { dark: boolean } = $props();
	const uid = $props.id();
	const c = $derived(dark ? DARK : LIGHT);
</script>

<defs>
	<!-- Calmer towards the bottom, where the host list needs an even ground. -->
	<linearGradient id="{uid}-fade" x1="0" y1="0" x2="0" y2="1">
		<stop offset="0" stop-color={c.fade[0]} stop-opacity={c.fade[1] * 0.2} />
		<stop offset="0.5" stop-color={c.fade[0]} stop-opacity={c.fade[1]} />
	</linearGradient>
</defs>
{#each facets as f, i (i)}
	{@const color = mix(c.glass, f.hue)}
	<path d={f.d} fill={color} stroke={color} stroke-width="0.6" />
	<path
		d={f.d}
		fill={f.light > 0 ? '#ffffff' : '#0a0618'}
		fill-opacity={f.light > 0 ? f.light * c.lit : -f.light * c.shadow}
		stroke="#ffffff"
		stroke-width="0.4"
		stroke-opacity={c.edge}
	/>
{/each}
<rect width="100%" height="100%" fill="url(#{uid}-fade)" />
