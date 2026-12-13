<script lang="ts" module>
	let lastKeyWasTab = false;
	if (typeof window !== "undefined") {
		window.addEventListener("keydown", (e) => (lastKeyWasTab = e.key === "Tab"), true);
		window.addEventListener("pointerdown", () => (lastKeyWasTab = false), true);
	}
</script>

<script lang="ts">
	// A ghost icon button with its label as tooltip (and aria-label), plus an optional shortcut.
	import type { Snippet } from "svelte";
	import { Button, type ButtonProps } from "$lib/components/ui/button";
	import { Kbd } from "$lib/components/ui/kbd";
	import { cn } from "$lib/utils";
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

	let open = $state(false);
	let trigger = $state<HTMLElement | null>(null);

	// Focus also lands here when a dialog or menu this button opened closes again. Only Tab is
	// someone looking for the button; otherwise the tooltip pops up and stays after Esc.
	function onOpenChange(next: boolean) {
		if (next && !lastKeyWasTab && !trigger?.matches(":hover")) open = false;
	}
</script>

<Tooltip.Root bind:open {onOpenChange}>
	<Tooltip.Trigger bind:ref={trigger}>
		{#snippet child({ props })}
			<Button {...props} {...rest} class={cn("hover:bg-hover hover:text-foreground", rest.class)} {variant} {size} aria-label={label}>
				{@render children()}
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content {side}>
		{label}
		{#if shortcut}<Kbd>{shortcut}</Kbd>{/if}
	</Tooltip.Content>
</Tooltip.Root>
