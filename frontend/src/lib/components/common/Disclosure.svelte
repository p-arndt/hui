<script lang="ts">
	// A heading that folds the content below it: chevron, label, and a short slide.
	import type { Snippet } from "svelte";
	import { slide } from "svelte/transition";
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import * as Collapsible from "$lib/components/ui/collapsible";
	import { cn } from "$lib/utils";

	let {
		open = $bindable(false),
		label,
		children,
		class: className,
		triggerClass,
		tabindex,
	}: {
		open?: boolean;
		label: Snippet;
		children: Snippet;
		class?: string;
		triggerClass?: string;
		tabindex?: number;
	} = $props();
</script>

<Collapsible.Root bind:open class={className}>
	<Collapsible.Trigger
		{tabindex}
		class={cn(
			"flex w-full items-center gap-1.5 text-left text-[11px] font-medium tracking-wider text-muted-foreground uppercase transition-colors duration-(--dur-micro) hover:text-foreground",
			triggerClass,
		)}
	>
		<ChevronDownIcon
			class={cn("size-3.5 shrink-0 transition-transform duration-(--dur-short) ease-(--ease-out)", !open && "-rotate-90")}
		/>
		{@render label()}
	</Collapsible.Trigger>
	<Collapsible.Content forceMount>
		{#snippet child({ props, open })}
			{#if open}
				<div {...props} transition:slide={{ duration: 200 }}>
					{@render children()}
				</div>
			{/if}
		{/snippet}
	</Collapsible.Content>
</Collapsible.Root>
