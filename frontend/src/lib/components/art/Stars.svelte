<svelte:options namespace="svg" />

<script module lang="ts">
	import { stars } from '$lib/backdrop-art';

	const list = stars(90, 5);
</script>

<script lang="ts">
	let { color, depth = 1 }: { color: string; /** Squeezes the stars towards the top. */ depth?: number } = $props();
</script>

{#each list as s, i (i)}
	<!-- Every ninth is a near one, so the sky does not look like even noise. -->
	<circle cx={s.x} cy={s.y * depth} r={i % 9 ? s.r : s.r * 2} fill={color} fill-opacity={s.o} />
{/each}
