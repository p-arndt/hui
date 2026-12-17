<script lang="ts">
	// A "Color" submenu for a dropdown: no colour, or one of the tab colours. The current one is
	// checked; picking it again changes nothing.
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import { TAB_COLORS, tabColorLabel, tabColorValue, type TabColor } from "$lib/tab-colors";
	import PaletteIcon from "@lucide/svelte/icons/palette";
	import CheckIcon from "@lucide/svelte/icons/check";

	let {
		value,
		inherited,
		onpick,
	}: {
		/** The colour set here; undefined for none. */
		value: TabColor | undefined;
		/** What applies without one of its own (a host's folder colour), shown on "None". */
		inherited?: TabColor;
		onpick: (c: TabColor | undefined) => void;
	} = $props();
</script>

<DropdownMenu.Sub>
	<DropdownMenu.SubTrigger>
		<PaletteIcon />
		Color
		{#if value ?? inherited}
			<span class="ml-auto size-2.5 rounded-full" style:background={tabColorValue((value ?? inherited)!)}></span>
		{/if}
	</DropdownMenu.SubTrigger>
	<DropdownMenu.SubContent class="w-40">
		<DropdownMenu.Item onSelect={() => onpick(undefined)}>
			{#if inherited}
				<span class="size-2.5 shrink-0 rounded-full opacity-60" style:background={tabColorValue(inherited)}></span>
				<span class="flex-1">From folder</span>
			{:else}
				<span class="size-2.5 shrink-0 rounded-full border border-muted-foreground/50"></span>
				<span class="flex-1">None</span>
			{/if}
			{#if !value}<CheckIcon class="ml-auto" />{/if}
		</DropdownMenu.Item>
		<DropdownMenu.Separator />
		{#each TAB_COLORS as c (c)}
			<DropdownMenu.Item onSelect={() => onpick(c)}>
				<span class="size-2.5 shrink-0 rounded-full" style:background={tabColorValue(c)}></span>
				<span class="flex-1">{tabColorLabel(c)}</span>
				{#if value === c}<CheckIcon class="ml-auto" />{/if}
			</DropdownMenu.Item>
		{/each}
	</DropdownMenu.SubContent>
</DropdownMenu.Sub>
