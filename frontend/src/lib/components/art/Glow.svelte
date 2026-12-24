<svelte:options namespace="svg" />

<script lang="ts">
	import type { Light } from '$lib/backdrop-art';

	let { x, y, r, light }: { x: number; y: number; r: number; light: Light } = $props();
	const uid = $props.id();
</script>

<radialGradient id={uid}>
	<stop offset="0" stop-color={light[0]} stop-opacity={light[1]} />
	<stop offset="0.4" stop-color={light[2]} stop-opacity={light[3]} />
	<stop offset="1" stop-color={light[2]} stop-opacity="0" />
</radialGradient>
<circle cx={x} cy={y} {r} fill="url(#{uid})" />
