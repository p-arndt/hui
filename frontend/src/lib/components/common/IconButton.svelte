<script lang="ts">
	// A ghost icon button with its label as tooltip (and aria-label), plus an optional shortcut.
	import type { Snippet } from "svelte";
	import { Button, type ButtonProps } from "$lib/components/ui/button";
	import { Kbd } from "$lib/components/ui/kbd";
	import * as Tooltip from "$lib/components/ui/tooltip";

	let {
		label,
		shortcut,
		side = "bottom",
		variant = "ghost",
		size = "icon-sm",
		children,
		...rest
	}: Omit<ButtonProps, "children"> & {
		label: string;
		shortcut?: string;
		side?: "top" | "bottom" | "left" | "right";
		children: Snippet;
	} = $props();
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button {...props} {...rest} {variant} {size} aria-label={label}>
				{@render children()}
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content {side}>
		{label}
		{#if shortcut}<Kbd>{shortcut}</Kbd>{/if}
	</Tooltip.Content>
</Tooltip.Root>
