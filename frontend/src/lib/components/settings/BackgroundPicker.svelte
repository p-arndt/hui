<script lang="ts">
	// Every background as a small tile, and one large picture beside them of the tile under the
	// pointer or the keyboard focus, else of the chosen one. Two dozen labelled tiles pushed the rest
	// of the page out of sight; this way they all fit in a few short rows, and are seen bigger.
	import BanIcon from "@lucide/svelte/icons/ban";
	import ImageUpIcon from "@lucide/svelte/icons/image-up";
	import * as ToggleGroup from "$lib/components/ui/toggle-group";
	import BackdropArt from "$lib/components/BackdropArt.svelte";
	import type { Background } from "$lib/appearance";
	import { appearance } from "$lib/state/appearance.svelte";
	import { ARTS } from "./catalog";

	let { onphoto }: { /** Asks for a photo; called when there is none to show yet. */ onphoto: () => void } = $props();

	const CHOICES: { value: Background; label: string }[] = [...ARTS, { value: "custom", label: "Photo" }, { value: "none", label: "None" }];

	let pointed = $state<Background | null>(null);
	const shown = $derived(pointed ?? appearance.background);
	const label = $derived(CHOICES.find((c) => c.value === shown)?.label);

	function pick(value: string): void {
		if (!value) return;
		if (value === "custom" && !appearance.image) onphoto();
		else appearance.set({ background: value as Background });
	}
</script>

{#snippet picture(value: Background, iconSize: string, klass: string)}
	{#if value === "none"}
		<span class={["grid place-items-center bg-chrome text-muted-foreground/60", klass]}><BanIcon class={iconSize} /></span>
	{:else if value === "custom" && !appearance.image}
		<span class={["grid place-items-center text-muted-foreground", klass]}><ImageUpIcon class={iconSize} /></span>
	{:else}
		<BackdropArt variant={value} class={klass} />
	{/if}
{/snippet}

<div class="flex items-stretch gap-4">
	<div class="relative min-h-36 w-1/3 shrink-0 overflow-hidden rounded-lg ring-1 ring-foreground/10" aria-hidden="true">
		{@render picture(shown, "size-6", "absolute inset-0 size-full")}
		<span class="absolute bottom-2 left-2 rounded-md bg-black/55 px-2 py-0.5 text-[11.5px] font-medium text-white">
			{label}
		</span>
	</div>

	<ToggleGroup.Root
		type="single"
		bind:value={() => appearance.background, pick}
		aria-label="Background"
		class="grid min-w-0 flex-1 grid-cols-6 content-between gap-2.5"
		onpointerleave={() => (pointed = null)}
		onfocusout={() => (pointed = null)}
	>
		{#each CHOICES as c (c.value)}
			<ToggleGroup.Item
				value={c.value}
				aria-label={c.label}
				class="art-choice h-auto min-w-0 rounded-lg! p-0! hover:bg-transparent data-[state=on]:bg-transparent"
				onpointerenter={() => (pointed = c.value)}
				onfocus={() => (pointed = c.value)}
			>
				{@render picture(c.value, "size-3.5", "art-tile w-full")}
			</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
</div>
