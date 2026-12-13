<script lang="ts">
	import { cn, type WithElementRef } from "$lib/utils.js";
	import type { HTMLAttributes } from "svelte/elements";

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLElement>> = $props();
</script>

<kbd
	bind:this={ref}
	data-slot="kbd"
	class={cn(
		"bg-foreground/[0.07] text-muted-foreground shadow-[inset_0_-1px_0_var(--color-rule)] h-5 w-fit min-w-5 gap-1 rounded-[var(--radius-chip)] px-1.5 font-sans leading-none text-[11px] font-medium tracking-[0.01em] [&_svg:not([class*='size-'])]:size-3 pointer-events-none inline-flex items-center justify-center select-none",
		className
	)}
	{...restProps}
>
	{@render children?.()}
</kbd>
