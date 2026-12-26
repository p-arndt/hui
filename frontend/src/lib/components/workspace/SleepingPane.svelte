<script lang="ts">
	// A tab restored from the last run: it connects the first time it is shown, so a start with
	// many tabs does not ask for every password at once.
	import { untrack } from "svelte";
	import MoonIcon from "@lucide/svelte/icons/moon";
	import { Button } from "$lib/components/ui/button";
	import Connecting from "$lib/components/terminal/Connecting.svelte";
	import { ws, type Tab } from "$lib/state/workspace.svelte";

	let { tab, shown }: { tab: Tab; shown: boolean } = $props();

	$effect(() => {
		if (shown) untrack(() => void ws.wake(tab.id));
	});
</script>

<div class="h-full w-full overflow-hidden bg-work select-none">
	{#if tab.connecting}
		<Connecting {tab} />
	{:else}
		<div class="flex h-full flex-col items-center justify-center gap-3 text-[13px] text-muted-foreground">
			<MoonIcon class="size-5" aria-hidden="true" />
			<p>Not connected to {tab.alias}.</p>
			<Button size="sm" variant="secondary" onclick={() => void ws.wake(tab.id)}>Connect</Button>
		</div>
	{/if}
</div>
