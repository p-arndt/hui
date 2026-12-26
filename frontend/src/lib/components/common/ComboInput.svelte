<script lang="ts">
	// A text field with a list of common answers: pick one, or type anything else. For settings
	// where the usual values are known but nothing should be ruled out (the remote editor).
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import CheckIcon from "@lucide/svelte/icons/check";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
	import { cn } from "$lib/utils";

	let {
		id,
		value,
		options,
		label,
		note = "Or type any command into the field.",
		class: className,
		onchange,
	}: {
		id?: string;
		value: string;
		/** The common answers; hint is shown muted next to the value. */
		options: { value: string; hint?: string }[];
		/** Accessible name of the list button. */
		label: string;
		/** The line under the list, saying what else can be typed. */
		note?: string;
		class?: string;
		/** Called with the new value when the field is committed or an option picked. */
		onchange: (value: string) => void;
	} = $props();

	let text = $state("");
	$effect(() => {
		text = value;
	});
	let open = $state(false);

	function commit() {
		if (text.trim() !== value) onchange(text.trim());
	}
</script>

<div
	class={cn(
		"flex h-8 items-center rounded-md border-0 bg-foreground/5 transition-colors duration-(--dur-micro) hover:bg-foreground/7",
		className,
	)}
>
	<input
		{id}
		class="measured h-full min-w-0 flex-1 bg-transparent pl-2.5 text-[13px]"
		autocomplete="off"
		spellcheck={false}
		bind:value={text}
		onchange={commit}
		onkeydown={(e) => {
			if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
			if (e.key === "ArrowDown" && e.altKey) open = true;
		}}
	/>
	<DropdownMenu.Root bind:open>
		<DropdownMenu.Trigger
			class="grid h-full w-7 shrink-0 place-items-center rounded-r-md text-muted-foreground hover:bg-hover hover:text-foreground"
			aria-label={label}
		>
			<ChevronDownIcon class="size-3.5" />
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="popover-surface w-64">
			{#each options as o (o.value)}
				<DropdownMenu.Item
					class="gap-2"
					onSelect={() => {
						text = o.value;
						if (o.value !== value) onchange(o.value);
					}}
				>
					<span class="measured shrink-0 whitespace-nowrap">{o.value}</span>
					{#if o.hint}<span class="truncate text-xs text-muted-foreground">{o.hint}</span>{/if}
					{#if o.value === value}<CheckIcon class="ml-auto size-3.5" />{/if}
				</DropdownMenu.Item>
			{/each}
			<DropdownMenu.Separator />
			<p class="px-2 py-1.5 text-xs text-muted-foreground">{note}</p>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
</div>
