<script lang="ts">
	// Text from an agent, with every control and invisible character spelled out and marked.
	import { revealHidden } from "$lib/state/agent.svelte";

	let { text }: { text: string } = $props();
</script>

{#each revealHidden(text ?? "") as p, i (i)}{#if p.hidden}<mark class="rounded-[3px] bg-warn/20 px-0.5 text-warn" title="Hidden character">{p.text}</mark>{:else}{p.text}{/if}{/each}
