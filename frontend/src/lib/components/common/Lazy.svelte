<script lang="ts">
	// Something the first frame does not need: its code is loaded the first time it is wanted. From
	// then on it stays mounted, so a dialog can still play its closing animation.
	import type { Component } from "svelte";

	let { wanted, load }: { wanted: boolean; load: () => Promise<{ default: Component }> } = $props();

	let Content = $state.raw<Component | null>(null);
	$effect(() => {
		if (wanted && !Content) void load().then((m) => (Content = m.default));
	});
</script>

{#if Content}<Content />{/if}
