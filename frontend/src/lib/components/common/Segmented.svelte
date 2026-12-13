<script lang="ts" generics="T extends string">
	// A single choice out of a few, drawn as one segmented control. Controlled: clicking the
	// chosen segment again (which a toggle group reports as "") changes nothing.
	import * as ToggleGroup from "$lib/components/ui/toggle-group";
	import { cn } from "$lib/utils";

	let {
		value,
		options,
		onchange,
		label,
		class: className,
	}: {
		value: T;
		options: readonly { value: T; label: string }[];
		onchange: (value: T) => void;
		label: string;
		/** Width and placement; full width by default. */
		class?: string;
	} = $props();
</script>

<ToggleGroup.Root
	type="single"
	bind:value={() => value, (v) => v && onchange(v as T)}
	aria-label={label}
	class={cn("grid w-full auto-cols-fr grid-flow-col rounded-lg bg-foreground/[0.05] p-0.5 shadow-[inset_0_1px_2px_rgb(0_0_0/0.12)]", className)}
>
	{#each options as o (o.value)}
		<ToggleGroup.Item
			value={o.value}
			class="h-7 rounded-md! px-2.5 text-[13px] font-normal text-muted-foreground transition-[background-color,color,box-shadow] duration-(--dur-short) hover:bg-transparent hover:text-foreground data-[state=on]:bg-raised data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_3px_rgb(0_0_0/0.25),0_0_0_1px_rgb(0_0_0/0.06),inset_0_1px_0_rgb(255_255_255/0.06)]"
		>
			{o.label}
		</ToggleGroup.Item>
	{/each}
</ToggleGroup.Root>
