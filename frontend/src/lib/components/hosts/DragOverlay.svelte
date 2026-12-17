<script lang="ts">
	// The dragged row or folder heading, lifted and following the pointer; on release it settles
	// into the gap the list opened for it.
	import { cn } from "$lib/utils";
	import { ws } from "$lib/state/workspace.svelte";
	import { settings } from "$lib/state/settings.svelte";
	import StatusDot from "$lib/components/common/StatusDot.svelte";
	import { slotText } from "./sections";

	interface Props {
		kind: "host" | "folder";
		/** The host alias or folder name. */
		id: string;
		/** Width of the pressed item, so the overlay matches it. */
		width: number;
		/** Top left corner: following the pointer, or the landing spot once released. */
		x: number;
		y: number;
		landing: boolean;
	}
	let { kind, id, width, x, y, landing }: Props = $props();

	const h = $derived(kind === "host" ? ws.hosts.find((x) => x.alias === id) : undefined);
</script>

<div
	class="pointer-events-none fixed top-0 left-0 z-50"
	style:width="{width}px"
	style:transform="translate3d({x}px, {y}px, 0)"
	style:transition={landing ? "transform 150ms var(--ease-out)" : "none"}
>
	<div
		class={cn(
			"flex items-start gap-2.5 rounded-md bg-popover/95 ring-1 ring-foreground/10 backdrop-blur-sm transition-[scale,box-shadow] duration-150",
			landing ? "scale-100 shadow-(--shadow-raise)" : "scale-[1.03] shadow-lg",
			kind === "host" ? "px-2.5 py-1" : "h-6 px-2",
		)}
	>
		{#if h}
			<span class="flex h-6 shrink-0 items-center"><StatusDot status={ws.statuses[h.alias]} /></span>
			{@const side = slotText(h, settings.hostRowSide)}
			{@const second = slotText(h, settings.hostRowSecond)}
			<!-- Same lines as the row, so it fits the gap it lands in. -->
			<div class="flex min-w-0 flex-1 flex-col">
				<div class="flex h-6 min-w-0 items-center gap-2.5">
					<span class="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{h.alias}</span>
					{#if side}<span class="measured max-w-[45%] shrink truncate text-right text-[11.5px] text-muted-foreground/70">{side}</span>{/if}
				</div>
				{#if second}<span class="-mt-0.5 truncate pb-0.5 text-[11.5px] leading-tight text-muted-foreground/70">{second}</span>{/if}
			</div>
		{:else}
			<span class="section-label min-w-0 truncate tracking-[0.08em] text-foreground">{id}</span>
		{/if}
	</div>
</div>
