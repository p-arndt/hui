<svelte:options namespace="svg" />

<script lang="ts">
	/** The scene's ground: colours from top to bottom, over the whole frame. */
	let { stops, at = [0, 0.3, 1] }: { stops: string[]; at?: number[] } = $props();
	const uid = $props.id();
</script>

<linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
	{#each stops as color, i (i)}
		<stop offset={at[i]} stop-color={color} />
	{/each}
</linearGradient>
<rect width="100%" height="100%" fill="url(#{uid})" />
